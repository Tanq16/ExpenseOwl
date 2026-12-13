package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	argonTime    = 3
	argonMemory  = 64 * 1024
	argonThreads = 4
	argonKeyLen  = 32

	minPasswordRunes = 12
	lockAt           = 10
	codeTries        = 3
	maxAuthBody      = 4096
	maxEvents        = 500
)

var (
	b64           = base64.RawStdEncoding
	usernameRegex = regexp.MustCompile(`^[a-z0-9._-]{1,32}$`)
	reservedNames = []string{"root", "admin", "administrator", "user", "guest", "test"}
	dummyHashOnce = sync.OnceValue(func() string {
		return hashPassword("dummy-timing-password-placeholder")
	})
)

type Config struct {
	App            string
	Name           string
	Dir            string
	Multi          bool
	TrustedProxies []netip.Prefix
}

type User struct {
	ID                 string `json:"id"`
	Username           string `json:"username"`
	PasswordHash       string `json:"password_hash"`
	Admin              bool   `json:"admin"`
	TOTPSecret         string `json:"totp_secret,omitempty"`
	TOTPLastStep       int64  `json:"totp_last_step,omitempty"`
	MustChangePassword bool   `json:"must_change_password"`
	FailedAttempts     int    `json:"failed_attempts"`
	Locked             bool   `json:"locked"`
}

type Session struct {
	UserID   string    `json:"user_id"`
	Created  time.Time `json:"created"`
	LastSeen time.Time `json:"last_seen"`
}

type Token struct {
	ID      string    `json:"id"`
	OwnerID string    `json:"owner_user_id"`
	Name    string    `json:"name"`
	Hash    string    `json:"hash"`
	Scope   string    `json:"scope"`
	Created time.Time `json:"created"`
	Expires time.Time `json:"expires,omitzero"`
}

type Perm string

const (
	Read  Perm = "read"
	Write Perm = "write"
)

const (
	SpacePersonal = "personal"
	SpaceShared   = "shared"
)

type Space struct {
	ID      string          `json:"id"`
	Kind    string          `json:"kind"`
	Name    string          `json:"name,omitempty"`
	Members map[string]Perm `json:"members"`
}

type Event struct {
	Time     time.Time `json:"time"`
	Event    string    `json:"event"`
	User     string    `json:"user"`
	ClientIP string    `json:"clientIp"`
	Detail   string    `json:"detail"`
}

type pendingLogin struct {
	userID   string
	expires  time.Time
	code     bool
	password bool
	tries    int
}

type Auth struct {
	cfg            Config
	mu             sync.Mutex
	hashes         chan struct{}
	users          map[string]*User
	sessions       map[string]*Session
	tokens         map[string]*Token
	spaces         map[string]*Space
	logins         map[string]*pendingLogin
	events         []Event
	setupToken     string
	dirty          bool
	onSpaceDeleted func(spaceID string)
}

func New(cfg Config) (*Auth, error) {
	if err := os.MkdirAll(cfg.Dir, 0o700); err != nil {
		return nil, err
	}
	a := &Auth{
		cfg:      cfg,
		hashes:   make(chan struct{}, 2),
		users:    map[string]*User{},
		sessions: map[string]*Session{},
		tokens:   map[string]*Token{},
		spaces:   map[string]*Space{},
		logins:   map[string]*pendingLogin{},
		events:   make([]Event, 0, 64),
	}
	if err := a.loadJSON("users.json", &a.users); err != nil {
		return nil, err
	}
	if err := a.loadJSON("sessions.json", &a.sessions); err != nil {
		return nil, err
	}
	if err := a.loadJSON("tokens.json", &a.tokens); err != nil {
		return nil, err
	}
	if err := a.loadJSON("spaces.json", &a.spaces); err != nil {
		return nil, err
	}
	for _, sp := range a.spaces {
		if sp.Members == nil {
			sp.Members = map[string]Perm{}
		}
	}
	a.openSetup()
	go a.sweepLoop()
	return a, nil
}

func (a *Auth) SetOnSpaceDeleted(fn func(spaceID string)) {
	a.mu.Lock()
	a.onSpaceDeleted = fn
	a.mu.Unlock()
}

func (a *Auth) HasSpace(spaceID string) bool {
	a.mu.Lock()
	_, ok := a.spaces[spaceID]
	a.mu.Unlock()
	return ok
}

func (a *Auth) loadJSON(name string, dst any) error {
	data, err := os.ReadFile(filepath.Join(a.cfg.Dir, name))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if len(strings.TrimSpace(string(data))) == 0 {
		return nil
	}
	return json.Unmarshal(data, dst)
}

func (a *Auth) saveFileLocked(name string) error {
	var v any
	switch name {
	case "users.json":
		v = a.users
	case "sessions.json":
		v = a.sessions
	case "tokens.json":
		v = a.tokens
	case "spaces.json":
		v = a.spaces
	default:
		return fmt.Errorf("unknown auth file %q", name)
	}
	return writeJSON(a.cfg.Dir, name, v)
}

func (a *Auth) saveLogged(name string) {
	if err := a.saveFileLocked(name); err != nil {
		slog.Error("failed to save auth state", "file", name, "err", err)
	}
}

func (a *Auth) failSave(w http.ResponseWriter, file string, err error) {
	slog.Error("failed to save auth state", "file", file, "err", err)
	replyError(w, http.StatusInternalServerError, "Failed to save changes")
}

func writeJSON(dir, name string, v any) error {
	data, err := json.Marshal(v, jsontext.WithIndent("  "))
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, name+".*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), filepath.Join(dir, name))
}

func (a *Auth) openSetup() {
	for _, u := range a.users {
		if u.Admin || !a.cfg.Multi {
			a.setupToken = ""
			return
		}
	}
	if a.setupToken == "" {
		a.setupToken = rand.Text()
		slog.Info("no account exists yet; open the app and enter this setup token", "setup_token", a.setupToken)
	}
}

func (a *Auth) hashed(ctx context.Context, fn func()) error {
	select {
	case a.hashes <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	defer func() { <-a.hashes }()
	fn()
	return nil
}

func hashPassword(pw string) string {
	salt := make([]byte, 16)
	rand.Read(salt)
	key := argon2.IDKey([]byte(pw), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, argonMemory, argonTime, argonThreads, b64.EncodeToString(salt), b64.EncodeToString(key))
}

func checkPassword(phc, pw string) (ok, stale bool) {
	parts := strings.Split(phc, "$")
	if len(parts) != 6 || parts[1] != "argon2id" || parts[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return false, false
	}
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil {
		return false, false
	}
	salt, err := b64.DecodeString(parts[4])
	if err != nil {
		return false, false
	}
	want, err := b64.DecodeString(parts[5])
	if err != nil {
		return false, false
	}
	got := argon2.IDKey([]byte(pw), salt, t, m, p, uint32(len(want)))
	ok = subtle.ConstantTimeCompare(got, want) == 1
	return ok, m != argonMemory || t != argonTime || p != argonThreads || len(want) != argonKeyLen
}

func (a *Auth) validateUsername(name string) string {
	if !usernameRegex.MatchString(name) {
		return "Username must be 1 to 32 lowercase letters, numbers, ., _, or -"
	}
	if slices.Contains(reservedNames, name) || name == strings.ToLower(a.cfg.App) {
		return "That username is reserved"
	}
	return ""
}

func validatePassword(pw string) string {
	if utf8.RuneCountInString(pw) < minPasswordRunes {
		return "Password must be at least 12 characters"
	}
	return ""
}

func digest(v string) string {
	sum := sha256.Sum256([]byte(v))
	return hex.EncodeToString(sum[:])
}

func randomSecret() string {
	buf := make([]byte, 32)
	rand.Read(buf)
	return base64.RawURLEncoding.EncodeToString(buf)
}

func readAuthJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBody)
	return json.UnmarshalRead(r.Body, dst)
}

func reply(w http.ResponseWriter, status int, v any) {
	data, err := json.Marshal(v)
	if err != nil {
		slog.Error("failed to marshal auth response", "err", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	w.Write(data)
}

func replyError(w http.ResponseWriter, status int, msg string) {
	reply(w, status, map[string]string{"error": msg})
}
