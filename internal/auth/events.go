package auth

import (
	"log/slog"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"time"

	"github.com/tanq16/expenseowl/internal/httpjson"
)

func (a *Auth) clientIP(r *http.Request) string {
	ap, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	peer := ap.Addr().Unmap()
	trusted := slices.ContainsFunc(a.cfg.TrustedProxies, func(p netip.Prefix) bool { return p.Contains(peer) })
	lines := r.Header.Values("X-Forwarded-For")
	if !trusted || len(lines) == 0 {
		return peer.String()
	}
	last := lines[len(lines)-1]
	if i := strings.LastIndexByte(last, ','); i >= 0 {
		last = last[i+1:]
	}
	ip, err := netip.ParseAddr(strings.TrimSpace(last))
	if err != nil {
		return peer.String()
	}
	return ip.Unmap().String()
}

func (a *Auth) event(r *http.Request, name, user, detail string) {
	ip := a.clientIP(r)
	slog.Info(name, "event", name, "user", user, "client_ip", ip, "detail", detail)
	ev := Event{
		Time:     time.Now().UTC(),
		Event:    name,
		User:     user,
		ClientIP: ip,
		Detail:   detail,
	}
	a.mu.Lock()
	a.events = append(a.events, ev)
	if len(a.events) > maxEvents {
		a.events = slices.Clone(a.events[len(a.events)-maxEvents:])
	}
	a.mu.Unlock()
}

func (a *Auth) HandleAdminLog(w http.ResponseWriter, r *http.Request, _ Access) {
	a.mu.Lock()
	out := make([]Event, len(a.events))
	copy(out, a.events)
	a.mu.Unlock()
	slices.Reverse(out)
	httpjson.Write(w, r, http.StatusOK, out)
}
