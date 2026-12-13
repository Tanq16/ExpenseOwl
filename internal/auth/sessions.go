package auth

import (
	"maps"
	"net/http"
	"time"

	"github.com/tanq16/expenseowl/internal/httpjson"
)

const (
	sessionIdle     = 24 * time.Hour
	sessionAbsolute = 7 * 24 * time.Hour
	loginTTL        = 5 * time.Minute
)

func (a *Auth) cookie(w http.ResponseWriter, suffix, value string, maxAge time.Duration) {
	age := int(maxAge / time.Second)
	if maxAge < 0 {
		age = -1
	}
	http.SetCookie(w, &http.Cookie{
		Name:     a.cfg.App + suffix,
		Value:    value,
		Path:     "/",
		MaxAge:   age,
		Secure:   true,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
}

func (a *Auth) startSessionLocked(w http.ResponseWriter, userID string) error {
	raw := randomSecret()
	hash := digest(raw)
	now := time.Now()
	a.sessions[hash] = &Session{
		UserID:   userID,
		Created:  now,
		LastSeen: now,
	}
	if err := a.saveFileLocked("sessions.json"); err != nil {
		delete(a.sessions, hash)
		return err
	}
	a.dirty = false
	a.cookie(w, "_session", raw, sessionAbsolute)
	return nil
}

func (a *Auth) session(value string) (Access, bool) {
	hash := digest(value)
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	s := a.sessions[hash]
	if s == nil {
		return Access{}, false
	}
	u := a.users[s.UserID]
	if u == nil || u.Locked || now.Sub(s.LastSeen) > sessionIdle || now.Sub(s.Created) > sessionAbsolute {
		a.endSessionLocked(hash)
		return Access{}, false
	}
	s.LastSeen = now
	a.dirty = true
	return Access{User: *u, Session: hash}, true
}

func (a *Auth) endSessionLocked(hash string) {
	delete(a.sessions, hash)
	a.dirty = true
}

func (a *Auth) revokeUserSessionsLocked(userID, exceptHash string) int {
	n := 0
	for hash, s := range a.sessions {
		if s.UserID == userID && hash != exceptHash {
			a.endSessionLocked(hash)
			n++
		}
	}
	return n
}

func (a *Auth) revokeUserSessionsSavedLocked(userID, exceptHash string) error {
	prev := maps.Clone(a.sessions)
	if a.revokeUserSessionsLocked(userID, exceptHash) == 0 {
		return nil
	}
	if err := a.saveFileLocked("sessions.json"); err != nil {
		a.sessions = prev
		return err
	}
	a.dirty = false
	return nil
}

func (a *Auth) sweepLoop() {
	for range time.Tick(time.Minute) {
		a.sweep()
	}
}

func (a *Auth) sweep() {
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	for hash, s := range a.sessions {
		if a.users[s.UserID] == nil || now.Sub(s.LastSeen) > sessionIdle || now.Sub(s.Created) > sessionAbsolute {
			a.endSessionLocked(hash)
		}
	}
	for hash, p := range a.logins {
		if now.After(p.expires) {
			delete(a.logins, hash)
		}
	}
	if a.dirty {
		a.dirty = false
		a.saveLogged("sessions.json")
	}
}

func (a *Auth) HandleMe(w http.ResponseWriter, r *http.Request, acc Access) {
	a.mu.Lock()
	var spaces []SpaceView
	if !acc.User.Admin {
		spaces = a.userSpacesLocked(acc.User.ID)
	} else {
		spaces = []SpaceView{}
	}
	a.mu.Unlock()
	httpjson.Write(w, r, http.StatusOK, map[string]any{
		"id":         acc.User.ID,
		"username":   acc.User.Username,
		"admin":      acc.User.Admin,
		"mfaEnabled": acc.User.TOTPSecret != "",
		"spaces":     spaces,
	})
}

func (a *Auth) HandleLogout(w http.ResponseWriter, r *http.Request, acc Access) {
	a.mu.Lock()
	prev := a.sessions[acc.Session]
	a.endSessionLocked(acc.Session)
	if err := a.saveFileLocked("sessions.json"); err != nil {
		if prev != nil {
			a.sessions[acc.Session] = prev
		}
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	a.dirty = false
	a.mu.Unlock()
	a.cookie(w, "_session", "", -time.Second)
	w.WriteHeader(http.StatusNoContent)
}
