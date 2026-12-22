package auth

import (
	"cmp"
	"crypto/rand"
	"maps"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/tanq16/expenseowl/internal/respond"
)

func validateSpaceName(name string) string {
	if name == "" || len(name) > 64 {
		return "Account name must be 1 to 64 characters"
	}
	return ""
}

type UserSpaceSummary struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
	Perm Perm   `json:"perm"`
}

type UserView struct {
	ID                 string             `json:"id"`
	Username           string             `json:"username"`
	MFAEnabled         bool               `json:"mfaEnabled"`
	MustChangePassword bool               `json:"mustChangePassword"`
	Locked             bool               `json:"locked"`
	FailedAttempts     int                `json:"failedAttempts"`
	Spaces             []UserSpaceSummary `json:"spaces"`
	SessionCount       int                `json:"sessionCount"`
	TokenCount         int                `json:"tokenCount"`
}

func (a *Auth) userViewLocked(u *User) UserView {
	spaces := make([]UserSpaceSummary, 0)
	for _, sv := range a.userSpacesLocked(u.ID) {
		spaces = append(spaces, UserSpaceSummary{ID: sv.ID, Kind: sv.Kind, Name: sv.Name, Perm: sv.Perm})
	}
	sessions := 0
	for _, s := range a.sessions {
		if s.UserID == u.ID {
			sessions++
		}
	}
	tokens := 0
	for _, t := range a.tokens {
		if t.OwnerID == u.ID {
			tokens++
		}
	}
	return UserView{
		ID:                 u.ID,
		Username:           u.Username,
		MFAEnabled:         u.TOTPSecret != "",
		MustChangePassword: u.MustChangePassword,
		Locked:             u.Locked,
		FailedAttempts:     u.FailedAttempts,
		Spaces:             spaces,
		SessionCount:       sessions,
		TokenCount:         tokens,
	}
}

func (a *Auth) HandleAdminUsersList(w http.ResponseWriter, r *http.Request, _ Access) {
	a.mu.Lock()
	out := make([]UserView, 0, len(a.users))
	for _, u := range a.users {
		if u.Admin {
			continue
		}
		out = append(out, a.userViewLocked(u))
	}
	a.mu.Unlock()
	slices.SortFunc(out, func(x, y UserView) int { return cmp.Compare(x.Username, y.Username) })
	respond.JSON(w, r, http.StatusOK, out)
}

func (a *Auth) HandleAdminUserCreate(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Username  string `json:"username"`
		SpaceMode string `json:"spaceMode"`
		SpaceID   string `json:"spaceId"`
		SpaceName string `json:"spaceName"`
		SpacePerm string `json:"spacePerm"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Username = strings.TrimSpace(in.Username)
	in.SpaceName = strings.TrimSpace(in.SpaceName)
	in.SpaceMode = cmp.Or(strings.TrimSpace(in.SpaceMode), "personal")

	if msg := a.validateUsername(in.Username); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}
	if in.SpaceMode != "personal" && in.SpaceMode != "existing" && in.SpaceMode != "new_shared" {
		respond.Error(w, r, http.StatusBadRequest, "Invalid account assignment mode")
		return
	}
	joinPerm := Write
	if in.SpaceMode == "existing" {
		p, ok := parsePerm(in.SpacePerm)
		if !ok {
			respond.Error(w, r, http.StatusBadRequest, "Access must be read or write")
			return
		}
		joinPerm = p
	}
	if in.SpaceMode == "new_shared" {
		if msg := validateSpaceName(in.SpaceName); msg != "" {
			respond.Error(w, r, http.StatusBadRequest, msg)
			return
		}
	} else if in.SpaceMode == "personal" && in.SpaceName != "" {
		if msg := validateSpaceName(in.SpaceName); msg != "" {
			respond.Error(w, r, http.StatusBadRequest, msg)
			return
		}
	}

	tempPw := rand.Text()
	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(tempPw)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	if a.findUserByUsernameLocked(in.Username) != nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusConflict, "That username already exists")
		return
	}
	var targetSpace *Space
	if in.SpaceMode == "existing" {
		targetSpace = a.spaces[in.SpaceID]
		if targetSpace == nil || targetSpace.Kind != SpaceShared {
			a.mu.Unlock()
			respond.Error(w, r, http.StatusBadRequest, "Selected shared account was not found")
			return
		}
	}

	u := &User{
		ID:                 uuid.New().String(),
		Username:           in.Username,
		PasswordHash:       pwHash,
		MustChangePassword: true,
	}
	a.users[u.ID] = u

	personalName := "Personal"
	if in.SpaceMode == "personal" {
		personalName = cmp.Or(in.SpaceName, personalName)
	}
	a.spaces[u.ID] = &Space{
		ID:      u.ID,
		Kind:    SpacePersonal,
		Name:    personalName,
		Members: map[string]Perm{u.ID: Write},
	}
	var sharedID string
	switch in.SpaceMode {
	case "existing":
		targetSpace.Members[u.ID] = joinPerm
	case "new_shared":
		sharedID = uuid.New().String()
		a.spaces[sharedID] = &Space{
			ID:      sharedID,
			Kind:    SpaceShared,
			Name:    in.SpaceName,
			Members: map[string]Perm{u.ID: Write},
		}
	}

	rollbackCreate := func() {
		delete(a.users, u.ID)
		delete(a.spaces, u.ID)
		if sharedID != "" {
			delete(a.spaces, sharedID)
		}
		if targetSpace != nil {
			delete(targetSpace.Members, u.ID)
		}
	}
	if err := a.saveFileLocked("spaces.json"); err != nil {
		rollbackCreate()
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	if err := a.saveFileLocked("users.json"); err != nil {
		rollbackCreate()
		a.saveLogged("spaces.json")
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	view := a.userViewLocked(u)
	a.mu.Unlock()

	a.event(r, "user.created", u.Username, in.SpaceMode)
	respond.JSON(w, r, http.StatusCreated, map[string]any{
		"user":              view,
		"temporaryPassword": tempPw,
	})
}

func (a *Auth) HandleAdminUserResetPassword(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	u := a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	a.mu.Unlock()

	tempPw := rand.Text()
	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(tempPw)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	u = a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	if err := a.revokeUserSessionsSavedLocked(u.ID, ""); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	prevHash, prevLocked, prevFailed, prevMust := u.PasswordHash, u.Locked, u.FailedAttempts, u.MustChangePassword
	u.PasswordHash = pwHash
	u.Locked = false
	u.FailedAttempts = 0
	u.MustChangePassword = true
	if err := a.saveFileLocked("users.json"); err != nil {
		u.PasswordHash = prevHash
		u.Locked = prevLocked
		u.FailedAttempts = prevFailed
		u.MustChangePassword = prevMust
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "password.reset", name, "")
	respond.JSON(w, r, http.StatusOK, map[string]string{"temporaryPassword": tempPw})
}

func (a *Auth) HandleAdminUserResetMFA(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	u := a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	prevSecret, prevStep := u.TOTPSecret, u.TOTPLastStep
	u.TOTPSecret = ""
	u.TOTPLastStep = 0
	if err := a.saveFileLocked("users.json"); err != nil {
		u.TOTPSecret = prevSecret
		u.TOTPLastStep = prevStep
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "mfa.reset", name, "admin reset")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleAdminUserRevokeSessions(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	u := a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	if err := a.revokeUserSessionsSavedLocked(u.ID, ""); err != nil {
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "session.revoked", name, "")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleAdminUserDelete(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	u := a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	name := u.Username
	prevUsers := maps.Clone(a.users)
	prevSessions := maps.Clone(a.sessions)
	prevTokens := maps.Clone(a.tokens)
	prevSpaces := make(map[string]*Space, len(a.spaces))
	for sid, sp := range a.spaces {
		cp := *sp
		cp.Members = maps.Clone(sp.Members)
		prevSpaces[sid] = &cp
	}

	delete(a.users, id)
	a.revokeUserSessionsLocked(id, "")
	tokensChanged := false
	for tid, t := range a.tokens {
		if t.OwnerID == id {
			delete(a.tokens, tid)
			tokensChanged = true
		}
	}
	var deletedSpaces []string
	spacesChanged := false
	for sid, sp := range a.spaces {
		if _, ok := sp.Members[id]; ok {
			delete(sp.Members, id)
			spacesChanged = true
		}
		if (sp.Kind == SpacePersonal && sid == id) || len(sp.Members) == 0 {
			delete(a.spaces, sid)
			deletedSpaces = append(deletedSpaces, sid)
			spacesChanged = true
		}
	}
	rollbackDelete := func() {
		a.users = prevUsers
		a.sessions = prevSessions
		a.tokens = prevTokens
		a.spaces = prevSpaces
	}
	if err := a.saveFileLocked("users.json"); err != nil {
		rollbackDelete()
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	if err := a.saveFileLocked("sessions.json"); err != nil {
		rollbackDelete()
		a.saveLogged("users.json")
		a.mu.Unlock()
		a.failSave(w, r, "sessions.json", err)
		return
	}
	if tokensChanged {
		if err := a.saveFileLocked("tokens.json"); err != nil {
			rollbackDelete()
			a.saveLogged("users.json")
			a.saveLogged("sessions.json")
			a.mu.Unlock()
			a.failSave(w, r, "tokens.json", err)
			return
		}
	}
	if spacesChanged {
		if err := a.saveFileLocked("spaces.json"); err != nil {
			rollbackDelete()
			a.saveLogged("users.json")
			a.saveLogged("sessions.json")
			if tokensChanged {
				a.saveLogged("tokens.json")
			}
			a.mu.Unlock()
			a.failSave(w, r, "spaces.json", err)
			return
		}
	}
	a.dirty = false
	cb := a.cfg.OnSpaceDeleted
	a.mu.Unlock()

	if cb != nil {
		for _, sid := range deletedSpaces {
			cb(sid)
		}
	}
	a.event(r, "user.deleted", name, "")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleAdminSpacesList(w http.ResponseWriter, r *http.Request, _ Access) {
	a.mu.Lock()
	out := make([]SpaceView, 0, len(a.spaces))
	for _, sp := range a.spaces {
		out = append(out, a.spaceViewLocked(sp))
	}
	a.mu.Unlock()
	slices.SortFunc(out, func(x, y SpaceView) int {
		if x.Kind != y.Kind {
			if x.Kind == SpaceShared {
				return -1
			}
			return 1
		}
		if c := cmp.Compare(strings.ToLower(x.Name), strings.ToLower(y.Name)); c != 0 {
			return c
		}
		return cmp.Compare(x.ID, y.ID)
	})
	respond.JSON(w, r, http.StatusOK, out)
}

func (a *Auth) HandleAdminSpaceCreate(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Name      string   `json:"name"`
		MemberIDs []string `json:"memberIds"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if msg := validateSpaceName(in.Name); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}

	a.mu.Lock()
	members := map[string]Perm{}
	for _, uid := range in.MemberIDs {
		if u := a.users[uid]; u != nil && !u.Admin {
			members[uid] = Write
		}
	}
	if len(members) == 0 {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusBadRequest, "Select at least one member")
		return
	}
	sp := &Space{
		ID:      uuid.New().String(),
		Kind:    SpaceShared,
		Name:    in.Name,
		Members: members,
	}
	a.spaces[sp.ID] = sp
	if err := a.saveFileLocked("spaces.json"); err != nil {
		delete(a.spaces, sp.ID)
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	respond.JSON(w, r, http.StatusCreated, view)
}

func (a *Auth) HandleAdminSpaceUpdate(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	var in struct {
		Name string `json:"name"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if msg := validateSpaceName(in.Name); msg != "" {
		respond.Error(w, r, http.StatusBadRequest, msg)
		return
	}

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Account not found")
		return
	}
	prevName := sp.Name
	sp.Name = in.Name
	if err := a.saveFileLocked("spaces.json"); err != nil {
		sp.Name = prevName
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	respond.JSON(w, r, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceAddMember(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	var in struct {
		UserID string `json:"userId"`
		Perm   string `json:"perm"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	perm, ok := parsePerm(in.Perm)
	if !ok {
		respond.Error(w, r, http.StatusBadRequest, "Access must be read or write")
		return
	}

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusBadRequest, "Only shared accounts accept additional members")
		return
	}
	u := a.users[in.UserID]
	if u == nil || u.Admin {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "User not found")
		return
	}
	prevPerm, existed := sp.Members[u.ID]
	sp.Members[u.ID] = perm
	if err := a.saveFileLocked("spaces.json"); err != nil {
		if existed {
			sp.Members[u.ID] = prevPerm
		} else {
			delete(sp.Members, u.ID)
		}
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	respond.JSON(w, r, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceRemoveMember(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	uid := r.PathValue("userId")

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusBadRequest, "Cannot remove owner from a personal account")
		return
	}
	prevPerm, ok := sp.Members[uid]
	if !ok {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Member not found")
		return
	}
	delete(sp.Members, uid)
	deleted := false
	if len(sp.Members) == 0 {
		delete(a.spaces, id)
		deleted = true
	}
	if err := a.saveFileLocked("spaces.json"); err != nil {
		sp.Members[uid] = prevPerm
		if deleted {
			a.spaces[id] = sp
		}
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	var view SpaceView
	if !deleted {
		view = a.spaceViewLocked(sp)
	}
	cb := a.cfg.OnSpaceDeleted
	a.mu.Unlock()

	if deleted {
		if cb != nil {
			cb(id)
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	respond.JSON(w, r, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceDelete(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusBadRequest, "Delete the user to remove their personal account")
		return
	}
	delete(a.spaces, id)
	if err := a.saveFileLocked("spaces.json"); err != nil {
		a.spaces[id] = sp
		a.mu.Unlock()
		a.failSave(w, r, "spaces.json", err)
		return
	}
	cb := a.cfg.OnSpaceDeleted
	a.mu.Unlock()

	if cb != nil {
		cb(id)
	}
	w.WriteHeader(http.StatusNoContent)
}
