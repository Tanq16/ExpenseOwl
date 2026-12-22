package auth

import (
	"cmp"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base32"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/tanq16/expenseowl/internal/respond"
)

var idEncoding = base32.NewEncoding("abcdefghijklmnopqrstuvwxyz234567").WithPadding(base32.NoPadding)

func newTokenID() string {
	buf := make([]byte, 5)
	rand.Read(buf)
	return idEncoding.EncodeToString(buf)
}

func (a *Auth) bearer(value string) (Access, bool) {
	rest, ok := strings.CutPrefix(value, a.cfg.App+"_")
	if !ok {
		return Access{}, false
	}
	id, _, ok := strings.Cut(rest, "_")
	if !ok {
		return Access{}, false
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.tokens[id]
	if t == nil || subtle.ConstantTimeCompare([]byte(digest(value)), []byte(t.Hash)) != 1 {
		return Access{}, false
	}
	if !t.Expires.IsZero() && time.Now().After(t.Expires) {
		return Access{}, false
	}
	u := a.users[t.OwnerID]
	if u == nil || u.Admin || u.Locked {
		return Access{}, false
	}
	tok := *t
	return Access{User: *u, Token: &tok}, true
}

type TokenView struct {
	ID            string     `json:"id"`
	Prefix        string     `json:"prefix"`
	Name          string     `json:"name"`
	Scope         string     `json:"scope"`
	OwnerID       string     `json:"ownerId,omitempty"`
	OwnerUsername string     `json:"ownerUsername,omitempty"`
	Created       time.Time  `json:"created"`
	Expires       *time.Time `json:"expires,omitempty"`
}

func (a *Auth) tokenViewLocked(t *Token, includeOwner bool) TokenView {
	v := TokenView{
		ID:      t.ID,
		Prefix:  a.cfg.App + "_" + t.ID,
		Name:    t.Name,
		Scope:   t.Scope,
		Created: t.Created,
	}
	if !t.Expires.IsZero() {
		exp := t.Expires
		v.Expires = &exp
	}
	if includeOwner {
		v.OwnerID = t.OwnerID
		if u := a.users[t.OwnerID]; u != nil {
			v.OwnerUsername = u.Username
		}
	}
	return v
}

func (a *Auth) HandleTokensList(w http.ResponseWriter, r *http.Request, acc Access) {
	a.mu.Lock()
	out := make([]TokenView, 0)
	for _, t := range a.tokens {
		if t.OwnerID == acc.User.ID {
			out = append(out, a.tokenViewLocked(t, false))
		}
	}
	a.mu.Unlock()
	slices.SortFunc(out, func(x, y TokenView) int {
		if c := y.Created.Compare(x.Created); c != 0 {
			return c
		}
		return cmp.Compare(x.ID, y.ID)
	})
	respond.JSON(w, r, http.StatusOK, out)
}

func (a *Auth) HandleTokenCreate(w http.ResponseWriter, r *http.Request, acc Access) {
	if acc.User.Admin {
		respond.Error(w, r, http.StatusForbidden, "Admin accounts cannot create agent tokens")
		return
	}
	var in struct {
		Name  string `json:"name"`
		Days  int    `json:"days"`
		Scope string `json:"scope"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Scope = cmp.Or(in.Scope, TokenScopeAll)
	if in.Scope != TokenScopeAll && in.Scope != TokenScopeRead {
		respond.Error(w, r, http.StatusBadRequest, "Token scope must be all or read")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 64 {
		respond.Error(w, r, http.StatusBadRequest, "Token name must be 1 to 64 characters")
		return
	}
	if in.Days < 0 || in.Days > 3650 {
		respond.Error(w, r, http.StatusBadRequest, "Invalid expiry duration")
		return
	}

	now := time.Now().UTC()
	var exp time.Time
	if in.Days > 0 {
		exp = now.Add(time.Duration(in.Days) * 24 * time.Hour)
	}

	a.mu.Lock()
	id := newTokenID()
	for a.tokens[id] != nil {
		id = newTokenID()
	}
	value := a.cfg.App + "_" + id + "_" + randomSecret()
	t := &Token{
		ID:      id,
		OwnerID: acc.User.ID,
		Name:    in.Name,
		Hash:    digest(value),
		Scope:   in.Scope,
		Created: now,
		Expires: exp,
	}
	a.tokens[id] = t
	if err := a.saveFileLocked("tokens.json"); err != nil {
		delete(a.tokens, id)
		a.mu.Unlock()
		a.failSave(w, r, "tokens.json", err)
		return
	}
	view := a.tokenViewLocked(t, false)
	a.mu.Unlock()

	a.event(r, "token.created", acc.User.Username, t.Name)
	respond.JSON(w, r, http.StatusCreated, map[string]any{
		"id":      view.ID,
		"prefix":  view.Prefix,
		"name":    view.Name,
		"scope":   view.Scope,
		"created": view.Created,
		"expires": view.Expires,
		"token":   value,
	})
}

func (a *Auth) HandleTokenDelete(w http.ResponseWriter, r *http.Request, acc Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	t := a.tokens[id]
	if t == nil || t.OwnerID != acc.User.ID {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Token not found")
		return
	}
	name := t.Name
	delete(a.tokens, id)
	if err := a.saveFileLocked("tokens.json"); err != nil {
		a.tokens[id] = t
		a.mu.Unlock()
		a.failSave(w, r, "tokens.json", err)
		return
	}
	a.mu.Unlock()

	a.event(r, "token.revoked", acc.User.Username, name)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleAdminTokensList(w http.ResponseWriter, r *http.Request, _ Access) {
	a.mu.Lock()
	out := make([]TokenView, 0, len(a.tokens))
	for _, t := range a.tokens {
		out = append(out, a.tokenViewLocked(t, true))
	}
	a.mu.Unlock()
	slices.SortFunc(out, func(x, y TokenView) int {
		if c := y.Created.Compare(x.Created); c != 0 {
			return c
		}
		return cmp.Compare(x.ID, y.ID)
	})
	respond.JSON(w, r, http.StatusOK, out)
}

func (a *Auth) HandleAdminTokenDelete(w http.ResponseWriter, r *http.Request, _ Access) {
	id := r.PathValue("id")
	a.mu.Lock()
	t := a.tokens[id]
	if t == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusNotFound, "Token not found")
		return
	}
	owner := ""
	if u := a.users[t.OwnerID]; u != nil {
		owner = u.Username
	}
	name := t.Name
	delete(a.tokens, id)
	if err := a.saveFileLocked("tokens.json"); err != nil {
		a.tokens[id] = t
		a.mu.Unlock()
		a.failSave(w, r, "tokens.json", err)
		return
	}
	a.mu.Unlock()

	a.event(r, "token.revoked", owner, name)
	w.WriteHeader(http.StatusNoContent)
}
