package auth

import (
	"cmp"
	"net/http"
	"slices"
	"strings"

	"github.com/tanq16/expenseowl/internal/respond"
)

type Access struct {
	User    User
	Token   *Token
	Session string
	Space   string
	Perm    Perm
}

type Handler func(w http.ResponseWriter, r *http.Request, a Access)

type SpaceResolver func(r *http.Request, acc Access) string

type Level struct {
	name  string
	perm  Perm
	space SpaceResolver
}

var (
	Public  = Level{name: "public"}
	Account = Level{name: "account"}
	Admin   = Level{name: "admin"}
)

func Authed(perm Perm) Level {
	return Level{name: "authed", perm: perm}
}

func Need(perm Perm, resolver SpaceResolver) Level {
	return Level{name: "need", perm: perm, space: resolver}
}

func PathSpace(name string) SpaceResolver {
	return func(r *http.Request, _ Access) string {
		return r.PathValue(name)
	}
}

func (a *Auth) principal(r *http.Request) (Access, bool) {
	if hdr := r.Header.Get("Authorization"); hdr != "" {
		token, ok := strings.CutPrefix(hdr, "Bearer ")
		if !ok || token == "" {
			return Access{}, false
		}
		return a.bearer(token)
	}
	c, err := r.Cookie(a.cfg.App + "_session")
	if err != nil || c.Value == "" {
		return Access{}, false
	}
	return a.session(c.Value)
}

func (a *Auth) Check(r *http.Request, lvl Level) (Access, int) {
	if lvl.name == "public" {
		return Access{}, 0
	}
	acc, ok := a.principal(r)
	if !ok {
		return Access{}, http.StatusUnauthorized
	}
	if lvl.perm == Write && acc.Token != nil && acc.Token.Scope == TokenScopeRead {
		return acc, http.StatusForbidden
	}
	switch lvl.name {
	case "account":
		if acc.Token != nil {
			return acc, http.StatusForbidden
		}
	case "admin":
		if acc.Token != nil || !acc.User.Admin {
			return acc, http.StatusForbidden
		}
	case "need":
		id := lvl.space(r, acc)
		a.mu.Lock()
		var p Perm
		if sp := a.spaces[id]; sp != nil {
			p = sp.Members[acc.User.ID]
		}
		a.mu.Unlock()
		if p == "" || (lvl.perm == Write && p != Write) {
			return acc, http.StatusNotFound
		}
		acc.Space, acc.Perm = id, p
	}
	return acc, 0
}

type MemberView struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Perm     Perm   `json:"perm"`
}

type SpaceView struct {
	ID      string       `json:"id"`
	Kind    string       `json:"kind"`
	Name    string       `json:"name"`
	Perm    Perm         `json:"perm,omitempty"`
	Members []MemberView `json:"members"`
}

func parsePerm(s string) (Perm, bool) {
	switch p := Perm(s); p {
	case Read, Write:
		return p, true
	}
	return "", false
}

func (a *Auth) spaceViewLocked(sp *Space) SpaceView {
	members := make([]MemberView, 0, len(sp.Members))
	for uid, perm := range sp.Members {
		if u := a.users[uid]; u != nil {
			members = append(members, MemberView{ID: u.ID, Username: u.Username, Perm: perm})
		}
	}
	slices.SortFunc(members, func(x, y MemberView) int { return cmp.Compare(x.Username, y.Username) })
	name := sp.Name
	if name == "" {
		if sp.Kind == SpacePersonal {
			name = "Personal"
		} else {
			name = "Shared Account"
		}
	}
	return SpaceView{
		ID:      sp.ID,
		Kind:    sp.Kind,
		Name:    name,
		Members: members,
	}
}

func (a *Auth) userSpacesLocked(userID string) []SpaceView {
	out := make([]SpaceView, 0)
	for _, sp := range a.spaces {
		if perm, ok := sp.Members[userID]; ok {
			view := a.spaceViewLocked(sp)
			view.Perm = perm
			out = append(out, view)
		}
	}
	slices.SortFunc(out, func(x, y SpaceView) int {
		if x.Kind != y.Kind {
			if x.Kind == SpacePersonal {
				return -1
			}
			return 1
		}
		if c := cmp.Compare(strings.ToLower(x.Name), strings.ToLower(y.Name)); c != 0 {
			return c
		}
		return cmp.Compare(x.ID, y.ID)
	})
	return out
}

func (a *Auth) HandleListMySpaces(w http.ResponseWriter, r *http.Request, acc Access) {
	a.mu.Lock()
	spaces := a.userSpacesLocked(acc.User.ID)
	a.mu.Unlock()
	respond.JSON(w, r, http.StatusOK, spaces)
}
