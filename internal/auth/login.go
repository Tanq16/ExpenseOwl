package auth

import (
	"crypto/subtle"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/tanq16/expenseowl/internal/respond"
)

func (a *Auth) HandleSetupStatus(w http.ResponseWriter, r *http.Request, _ Access) {
	a.mu.Lock()
	pending := a.setupToken != ""
	a.mu.Unlock()
	respond.JSON(w, r, http.StatusOK, map[string]bool{"pending": pending})
}

func (a *Auth) HandleSetup(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Token    string `json:"token"`
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Token = strings.TrimSpace(in.Token)
	in.Username = strings.TrimSpace(in.Username)

	a.mu.Lock()
	stored := a.setupToken
	a.mu.Unlock()
	if stored == "" {
		respond.Error(w, r, http.StatusForbidden, "Setup is already complete")
		return
	}
	if subtle.ConstantTimeCompare([]byte(in.Token), []byte(stored)) != 1 {
		a.event(r, "login.failure", in.Username, "invalid setup token")
		respond.Error(w, r, http.StatusForbidden, "Invalid setup token")
		return
	}
	if msg := a.validateUsername(in.Username); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}
	if msg := validatePassword(in.Password); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}

	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(in.Password)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	if a.setupToken == "" || subtle.ConstantTimeCompare([]byte(in.Token), []byte(a.setupToken)) != 1 {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusForbidden, "Setup is already complete")
		return
	}
	if a.findUserByUsernameLocked(in.Username) != nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusConflict, "That username already exists")
		return
	}
	u := &User{
		ID:           uuid.New().String(),
		Username:     in.Username,
		PasswordHash: pwHash,
		Admin:        a.cfg.Multi,
	}
	a.users[u.ID] = u
	if err := a.saveFileLocked("users.json"); err != nil {
		delete(a.users, u.ID)
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	a.setupToken = ""
	if err := a.startSessionLocked(w, u.ID); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	a.mu.Unlock()

	a.event(r, "setup.completed", u.Username, "")
	respond.JSON(w, r, http.StatusOK, map[string]any{
		"id":       u.ID,
		"username": u.Username,
		"admin":    u.Admin,
	})
}

func (a *Auth) failed(r *http.Request, id, name, detail string) {
	a.mu.Lock()
	u := a.users[id]
	lockedNow := false
	if u != nil && a.cfg.Multi && !u.Admin && !u.Locked {
		u.FailedAttempts++
		lockedNow = u.FailedAttempts >= lockAt
		u.Locked = lockedNow
		a.saveLogged("users.json")
	}
	a.mu.Unlock()
	a.event(r, "login.failure", name, detail)
	if lockedNow {
		a.event(r, "account.locked", name, "")
	}
}

func (a *Auth) findUserByUsernameLocked(name string) *User {
	for _, u := range a.users {
		if u.Username == name {
			return u
		}
	}
	return nil
}

func (a *Auth) HandleLogin(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Username = strings.TrimSpace(in.Username)

	a.mu.Lock()
	u := a.findUserByUsernameLocked(in.Username)
	var id, phc string
	if u != nil {
		id = u.ID
		phc = u.PasswordHash
	}
	a.mu.Unlock()

	var ok, stale bool
	if err := a.hashed(r.Context(), func() {
		if id == "" {
			checkPassword(dummyHashOnce(), in.Password)
			return
		}
		ok, stale = checkPassword(phc, in.Password)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	if id == "" {
		a.failed(r, "", in.Username, "unknown user")
		respond.Error(w, r, http.StatusUnauthorized, "Wrong username or password")
		return
	}
	if !ok {
		a.failed(r, id, in.Username, "wrong password")
		respond.Error(w, r, http.StatusUnauthorized, "Wrong username or password")
		return
	}

	var rehash string
	if stale {
		if err := a.hashed(r.Context(), func() {
			rehash = hashPassword(in.Password)
		}); err != nil {
			respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
			return
		}
	}

	a.mu.Lock()
	u = a.users[id]
	if u == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusUnauthorized, "Wrong username or password")
		return
	}
	if u.Locked {
		name := u.Username
		a.mu.Unlock()
		a.event(r, "login.failure", name, "account locked")
		respond.Error(w, r, http.StatusForbidden, "This account is locked. Ask the admin to reset your password.")
		return
	}
	prevHash := u.PasswordHash
	prevFailed := u.FailedAttempts
	usersDirty := false
	if rehash != "" {
		u.PasswordHash = rehash
		usersDirty = true
	}
	needCode := u.TOTPSecret != ""
	needPw := u.MustChangePassword
	name := u.Username
	if !needCode && !needPw {
		if u.FailedAttempts != 0 {
			u.FailedAttempts = 0
			usersDirty = true
		}
		if usersDirty {
			if err := a.saveFileLocked("users.json"); err != nil {
				u.PasswordHash = prevHash
				u.FailedAttempts = prevFailed
				a.mu.Unlock()
				a.failSave(w, r, "users.json", err)
				return
			}
		}
		if err := a.startSessionLocked(w, u.ID); err != nil {
			a.mu.Unlock()
			a.failSave(w, r, "sessions.json", err)
			return
		}
		a.mu.Unlock()
		a.event(r, "login.success", name, "")
		respond.JSON(w, r, http.StatusOK, map[string]string{"next": "done"})
		return
	}

	if usersDirty {
		if err := a.saveFileLocked("users.json"); err != nil {
			u.PasswordHash = prevHash
			a.mu.Unlock()
			a.failSave(w, r, "users.json", err)
			return
		}
	}
	raw := randomSecret()
	a.logins[digest(raw)] = &pendingLogin{
		userID:   u.ID,
		expires:  time.Now().Add(loginTTL),
		code:     needCode,
		password: needPw,
	}
	a.mu.Unlock()

	a.cookie(w, "_login", raw, loginTTL)
	next := "password"
	if needCode {
		next = "code"
	}
	respond.JSON(w, r, http.StatusOK, map[string]string{"next": next})
}

func (a *Auth) HandleLoginCode(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Code string `json:"code"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Code = strings.TrimSpace(in.Code)

	c, err := r.Cookie(a.cfg.App + "_login")
	if err != nil || c.Value == "" {
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	hash := digest(c.Value)

	a.mu.Lock()
	p := a.logins[hash]
	if p == nil || time.Now().After(p.expires) || !p.code {
		delete(a.logins, hash)
		a.mu.Unlock()
		a.cookie(w, "_login", "", -time.Second)
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	u := a.users[p.userID]
	if u == nil || u.Locked {
		delete(a.logins, hash)
		a.mu.Unlock()
		a.cookie(w, "_login", "", -time.Second)
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	prevStep := u.TOTPLastStep
	if !a.acceptCode(u, in.Code, time.Now()) {
		p.tries++
		restart := p.tries >= codeTries
		if restart {
			delete(a.logins, hash)
		}
		id, name := u.ID, u.Username
		a.mu.Unlock()
		if restart {
			a.cookie(w, "_login", "", -time.Second)
		}
		a.failed(r, id, name, "wrong code")
		respond.JSON(w, r, http.StatusUnauthorized, map[string]any{"error": "That code didn't work", "restart": restart})
		return
	}

	if p.password {
		if err := a.saveFileLocked("users.json"); err != nil {
			u.TOTPLastStep = prevStep
			a.mu.Unlock()
			a.failSave(w, r, "users.json", err)
			return
		}
		p.code = false
		a.mu.Unlock()
		respond.JSON(w, r, http.StatusOK, map[string]string{"next": "password"})
		return
	}

	prevFailed := u.FailedAttempts
	u.FailedAttempts = 0
	if err := a.saveFileLocked("users.json"); err != nil {
		u.TOTPLastStep = prevStep
		u.FailedAttempts = prevFailed
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	if err := a.startSessionLocked(w, u.ID); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	delete(a.logins, hash)
	name := u.Username
	a.mu.Unlock()

	a.cookie(w, "_login", "", -time.Second)
	a.event(r, "login.success", name, "totp")
	respond.JSON(w, r, http.StatusOK, map[string]string{"next": "done"})
}

func (a *Auth) HandleLoginPassword(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Password string `json:"password"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	if msg := validatePassword(in.Password); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}

	c, err := r.Cookie(a.cfg.App + "_login")
	if err != nil || c.Value == "" {
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	hash := digest(c.Value)

	a.mu.Lock()
	p := a.logins[hash]
	valid := p != nil && !time.Now().After(p.expires) && !p.code && p.password && a.users[p.userID] != nil
	if !valid {
		delete(a.logins, hash)
		a.mu.Unlock()
		a.cookie(w, "_login", "", -time.Second)
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	a.mu.Unlock()

	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(in.Password)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	p = a.logins[hash]
	if p == nil || time.Now().After(p.expires) || p.code || !p.password {
		delete(a.logins, hash)
		a.mu.Unlock()
		a.cookie(w, "_login", "", -time.Second)
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	u := a.users[p.userID]
	if u == nil {
		delete(a.logins, hash)
		a.mu.Unlock()
		a.cookie(w, "_login", "", -time.Second)
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	prevHash, prevMust, prevFailed := u.PasswordHash, u.MustChangePassword, u.FailedAttempts
	u.PasswordHash = pwHash
	u.MustChangePassword = false
	u.FailedAttempts = 0
	if err := a.saveFileLocked("users.json"); err != nil {
		u.PasswordHash = prevHash
		u.MustChangePassword = prevMust
		u.FailedAttempts = prevFailed
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	if err := a.startSessionLocked(w, u.ID); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	delete(a.logins, hash)
	name := u.Username
	a.mu.Unlock()

	a.cookie(w, "_login", "", -time.Second)
	a.event(r, "password.changed", name, "temporary password replaced")
	a.event(r, "login.success", name, "")
	respond.JSON(w, r, http.StatusOK, map[string]string{"next": "done"})
}

func (a *Auth) HandleChangePassword(w http.ResponseWriter, r *http.Request, acc Access) {
	var in struct {
		Current  string `json:"current"`
		Password string `json:"password"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	if msg := validatePassword(in.Password); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}

	a.mu.Lock()
	u := a.users[acc.User.ID]
	if u == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	phc := u.PasswordHash
	a.mu.Unlock()

	var ok bool
	if err := a.hashed(r.Context(), func() {
		ok, _ = checkPassword(phc, in.Current)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}
	if !ok {
		a.failed(r, acc.User.ID, acc.User.Username, "wrong password")
		respond.Error(w, r, http.StatusForbidden, "Current password is incorrect")
		return
	}

	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(in.Password)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	u = a.users[acc.User.ID]
	if u == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	if err := a.revokeUserSessionsSavedLocked(u.ID, acc.Session); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	prevHash, prevMust := u.PasswordHash, u.MustChangePassword
	u.PasswordHash = pwHash
	u.MustChangePassword = false
	if err := a.saveFileLocked("users.json"); err != nil {
		u.PasswordHash = prevHash
		u.MustChangePassword = prevMust
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "password.changed", name, "")
	w.WriteHeader(http.StatusNoContent)
}
