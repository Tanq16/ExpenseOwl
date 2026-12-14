package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/tanq16/expenseowl/internal/respond"
)

var totpEncoding = base32.StdEncoding.WithPadding(base32.NoPadding)

func hotp(key []byte, counter int64) string {
	mac := hmac.New(sha1.New, key)
	binary.Write(mac, binary.BigEndian, counter)
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	code := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%06d", code%1_000_000)
}

func matchStep(secret, code string, now time.Time) int64 {
	key, err := totpEncoding.DecodeString(secret)
	if err != nil || len(code) != 6 {
		return 0
	}
	step := now.Unix() / 30
	for s := step - 1; s <= step+1; s++ {
		if subtle.ConstantTimeCompare([]byte(hotp(key, s)), []byte(code)) == 1 {
			return s
		}
	}
	return 0
}

func (a *Auth) acceptCode(u *User, code string, now time.Time) bool {
	step := matchStep(u.TOTPSecret, code, now)
	if step <= u.TOTPLastStep {
		return false
	}
	u.TOTPLastStep = step
	return true
}

func (a *Auth) HandleMFAStart(w http.ResponseWriter, r *http.Request, acc Access) {
	a.mu.Lock()
	u := a.users[acc.User.ID]
	already := u != nil && u.TOTPSecret != ""
	a.mu.Unlock()
	if already {
		respond.Error(w, r, http.StatusConflict, "Two-factor authentication is already enabled")
		return
	}
	raw := make([]byte, 20)
	rand.Read(raw)
	secret := totpEncoding.EncodeToString(raw)
	uri := fmt.Sprintf("otpauth://totp/%s:%s?secret=%s&issuer=%s",
		url.PathEscape(a.cfg.Name), url.PathEscape(acc.User.Username), secret, url.PathEscape(a.cfg.Name))
	respond.JSON(w, r, http.StatusOK, map[string]string{
		"secret": secret,
		"uri":    uri,
	})
}

func (a *Auth) HandleMFAConfirm(w http.ResponseWriter, r *http.Request, acc Access) {
	var in struct {
		Secret string `json:"secret"`
		Code   string `json:"code"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
		return
	}
	in.Secret = strings.ToUpper(strings.TrimSpace(in.Secret))
	in.Code = strings.TrimSpace(in.Code)

	key, err := totpEncoding.DecodeString(in.Secret)
	if err != nil || len(key) != 20 {
		respond.Error(w, r, http.StatusBadRequest, "Invalid secret")
		return
	}

	a.mu.Lock()
	u := a.users[acc.User.ID]
	if u == nil {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusUnauthorized, "Sign in again")
		return
	}
	if u.TOTPSecret != "" {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusConflict, "Two-factor authentication is already enabled")
		return
	}
	step := matchStep(in.Secret, in.Code, time.Now())
	if step == 0 {
		a.mu.Unlock()
		respond.Error(w, r, http.StatusBadRequest, "That code didn't work")
		return
	}
	u.TOTPSecret = in.Secret
	u.TOTPLastStep = step
	if err := a.saveFileLocked("users.json"); err != nil {
		u.TOTPSecret = ""
		u.TOTPLastStep = 0
		a.mu.Unlock()
		a.failSave(w, r, "users.json", err)
		return
	}
	name := u.Username
	a.mu.Unlock()

	a.event(r, "mfa.enrolled", name, "")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) HandleMFARemove(w http.ResponseWriter, r *http.Request, acc Access) {
	var in struct {
		Password string `json:"password"`
	}
	if err := readAuthJSON(w, r, &in); err != nil {
		respond.Error(w, r, http.StatusBadRequest, "Invalid request body")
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
		ok, _ = checkPassword(phc, in.Password)
	}); err != nil {
		respond.Error(w, r, http.StatusServiceUnavailable, "Request canceled")
		return
	}
	if !ok {
		a.failed(r, acc.User.ID, acc.User.Username, "wrong password")
		respond.Error(w, r, http.StatusForbidden, "Current password is incorrect")
		return
	}

	a.mu.Lock()
	u = a.users[acc.User.ID]
	if u != nil {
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
	}
	a.mu.Unlock()

	a.event(r, "mfa.reset", acc.User.Username, "")
	w.WriteHeader(http.StatusNoContent)
}
