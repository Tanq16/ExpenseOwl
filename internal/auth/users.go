package auth

import (
	"cmp"
	"crypto/rand"
	"net/http"
	"slices"
	"strings"
	"uuid"
)

type UserSpaceSummary struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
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
		spaces = append(spaces, UserSpaceSummary{ID: sv.ID, Kind: sv.Kind, Name: sv.Name})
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

func (a *Auth) HandleAdminUsersList(w http.ResponseWriter, _ *http.Request, _ Access) {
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
	reply(w, http.StatusOK, out)
}

func (a *Auth) HandleAdminUserCreate(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Username  string `json:"username"`
		SpaceMode string `json:"spaceMode"`
		SpaceID   string `json:"spaceId"`
		SpaceName string `json:"spaceName"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		replyError(w, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Username = strings.TrimSpace(in.Username)
	in.SpaceName = strings.TrimSpace(in.SpaceName)
	in.SpaceMode = cmp.Or(strings.TrimSpace(in.SpaceMode), "personal")

	if msg := a.validateUsername(in.Username); msg != "" {
		replyError(w, http.StatusBadRequest, msg)
		return
	}
	if in.SpaceMode != "personal" && in.SpaceMode != "existing" && in.SpaceMode != "new_shared" {
		replyError(w, http.StatusBadRequest, "Invalid account assignment mode")
		return
	}
	if in.SpaceMode == "new_shared" && in.SpaceName == "" {
		replyError(w, http.StatusBadRequest, "Shared account name is required")
		return
	}

	tempPw := rand.Text()
	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(tempPw)
	}); err != nil {
		replyError(w, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	if a.findUserByUsernameLocked(in.Username) != nil {
		a.mu.Unlock()
		replyError(w, http.StatusConflict, "That username already exists")
		return
	}
	var targetSpace *Space
	if in.SpaceMode == "existing" {
		targetSpace = a.spaces[in.SpaceID]
		if targetSpace == nil || targetSpace.Kind != SpaceShared {
			a.mu.Unlock()
			replyError(w, http.StatusBadRequest, "Selected shared account was not found")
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

	switch in.SpaceMode {
	case "personal":
		a.spaces[u.ID] = &Space{
			ID:      u.ID,
			Kind:    SpacePersonal,
			Name:    cmp.Or(in.SpaceName, "Personal"),
			Members: map[string]Perm{u.ID: Write},
		}
	case "existing":
		targetSpace.Members[u.ID] = Write
	case "new_shared":
		sid := uuid.New().String()
		a.spaces[sid] = &Space{
			ID:      sid,
			Kind:    SpaceShared,
			Name:    in.SpaceName,
			Members: map[string]Perm{u.ID: Write},
		}
	}

	a.saveLogged("users.json")
	a.saveLogged("spaces.json")
	view := a.userViewLocked(u)
	a.mu.Unlock()

	a.event(r, "user.created", u.Username, in.SpaceMode)
	reply(w, http.StatusCreated, map[string]any{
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
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	a.mu.Unlock()

	tempPw := rand.Text()
	var pwHash string
	if err := a.hashed(r.Context(), func() {
		pwHash = hashPassword(tempPw)
	}); err != nil {
		replyError(w, http.StatusServiceUnavailable, "Request canceled")
		return
	}

	a.mu.Lock()
	u = a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	u.PasswordHash = pwHash
	u.Locked = false
	u.FailedAttempts = 0
	u.MustChangePassword = true
	a.saveLogged("users.json")
	if a.revokeUserSessionsLocked(u.ID, "") > 0 {
		a.dirty = false
		a.saveLogged("sessions.json")
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "password.reset", name, "")
	reply(w, http.StatusOK, map[string]string{"temporaryPassword": tempPw})
}

func (a *Auth) HandleAdminUserResetMFA(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	u := a.users[id]
	if u == nil || u.Admin {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	u.TOTPSecret = ""
	u.TOTPLastStep = 0
	a.saveLogged("users.json")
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
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	a.revokeUserSessionsLocked(u.ID, "")
	a.dirty = false
	a.saveLogged("sessions.json")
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
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	name := u.Username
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
	a.dirty = false
	a.saveLogged("users.json")
	a.saveLogged("sessions.json")
	if tokensChanged {
		a.saveLogged("tokens.json")
	}
	if spacesChanged {
		a.saveLogged("spaces.json")
	}
	cb := a.onSpaceDeleted
	a.mu.Unlock()

	if cb != nil {
		for _, sid := range deletedSpaces {
			cb(sid)
		}
	}
	a.event(r, "user.deleted", name, "")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleAdminSpacesList(w http.ResponseWriter, _ *http.Request, _ Access) {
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
	reply(w, http.StatusOK, out)
}

func (a *Auth) HandleAdminSpaceCreate(w http.ResponseWriter, r *http.Request, _ Access) {
	var in struct {
		Name      string   `json:"name"`
		MemberIDs []string `json:"memberIds"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		replyError(w, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 64 {
		replyError(w, http.StatusBadRequest, "Account name must be 1 to 64 characters")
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
		replyError(w, http.StatusBadRequest, "Select at least one member")
		return
	}
	sp := &Space{
		ID:      uuid.New().String(),
		Kind:    SpaceShared,
		Name:    in.Name,
		Members: members,
	}
	a.spaces[sp.ID] = sp
	a.saveLogged("spaces.json")
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	reply(w, http.StatusCreated, view)
}

func (a *Auth) HandleAdminSpaceUpdate(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	var in struct {
		Name string `json:"name"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		replyError(w, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 64 {
		replyError(w, http.StatusBadRequest, "Account name must be 1 to 64 characters")
		return
	}

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "Account not found")
		return
	}
	sp.Name = in.Name
	a.saveLogged("spaces.json")
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	reply(w, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceAddMember(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	var in struct {
		UserID string `json:"userId"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		replyError(w, http.StatusBadRequest, "Invalid request body")
		return
	}

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		replyError(w, http.StatusBadRequest, "Only shared accounts accept additional members")
		return
	}
	u := a.users[in.UserID]
	if u == nil || u.Admin {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "User not found")
		return
	}
	sp.Members[u.ID] = Write
	a.saveLogged("spaces.json")
	view := a.spaceViewLocked(sp)
	a.mu.Unlock()

	reply(w, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceRemoveMember(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	uid := r.PathValue("userId")

	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		replyError(w, http.StatusBadRequest, "Cannot remove owner from a personal account")
		return
	}
	if _, ok := sp.Members[uid]; !ok {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "Member not found")
		return
	}
	delete(sp.Members, uid)
	deleted := false
	if len(sp.Members) == 0 {
		delete(a.spaces, id)
		deleted = true
	}
	a.saveLogged("spaces.json")
	var view SpaceView
	if !deleted {
		view = a.spaceViewLocked(sp)
	}
	cb := a.onSpaceDeleted
	a.mu.Unlock()

	if deleted {
		if cb != nil {
			cb(id)
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	reply(w, http.StatusOK, view)
}

func (a *Auth) HandleAdminSpaceDelete(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	sp := a.spaces[id]
	if sp == nil {
		a.mu.Unlock()
		replyError(w, http.StatusNotFound, "Account not found")
		return
	}
	if sp.Kind != SpaceShared {
		a.mu.Unlock()
		replyError(w, http.StatusBadRequest, "Delete the user to remove their personal account")
		return
	}
	delete(a.spaces, id)
	a.saveLogged("spaces.json")
	cb := a.onSpaceDeleted
	a.mu.Unlock()

	if cb != nil {
		cb(id)
	}
	w.WriteHeader(http.StatusNoContent)
}
