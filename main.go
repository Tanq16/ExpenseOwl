package main

import (
	"flag"
	"fmt"
	"log/slog"
	"net/netip"
	"os"
	"path/filepath"
	"strings"

	"github.com/charmbracelet/x/term"
	"github.com/tanq16/expenseowl/internal/auth"
	"github.com/tanq16/expenseowl/internal/ledger"
	"github.com/tanq16/expenseowl/internal/server"
)

var Version = "dev-build"

func main() {
	home, err := os.UserHomeDir()
	if err != nil {
		home = "."
	}
	configDir := flag.String("config", filepath.Join(home, ".config", "expenseowl"), "Directory holding accounts and sessions")
	dataDir := flag.String("data", "./data", "Directory holding ledgers and attachments")
	listen := flag.String("listen", "127.0.0.1:8080", "Address to listen on")
	trustedProxies := flag.String("trusted-proxies", "127.0.0.0/8,::1/128", "Comma-separated CIDRs of trusted reverse proxies")
	debug := flag.Bool("debug", false, "Log at debug level")
	flag.Parse()

	setupLogs(*debug)
	slog.Info("starting", "version", Version, "config", *configDir, "data", *dataDir)

	proxies, err := parsePrefixes(*trustedProxies)
	if err != nil {
		slog.Error("invalid trusted-proxies flag", "err", err)
		os.Exit(1)
	}

	store, err := ledger.NewStore(*dataDir)
	if err != nil {
		slog.Error("failed to initialize store", "err", err)
		os.Exit(1)
	}

	authSvc, err := auth.New(auth.Config{
		App:            "expenseowl",
		Name:           "ExpenseOwl",
		Dir:            *configDir,
		Multi:          true,
		TrustedProxies: proxies,
		OnSpaceDeleted: func(spaceID string) {
			if err := store.DeleteSpace(spaceID); err != nil {
				slog.Error("failed to delete space data", "space", spaceID, "err", err)
			}
		},
	})
	if err != nil {
		slog.Error("failed to initialize auth", "err", err)
		os.Exit(1)
	}
	store.SetSpaceValidator(authSvc.HasSpace)

	srv := server.New(*listen, authSvc, store)
	if err := srv.Setup(); err != nil {
		slog.Error("failed to set up server", "err", err)
		os.Exit(1)
	}
	if err := srv.Run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func parsePrefixes(raw string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for part := range strings.SplitSeq(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		p, err := netip.ParsePrefix(part)
		if err != nil {
			return nil, fmt.Errorf("parse %q: %w", part, err)
		}
		out = append(out, p)
	}
	return out, nil
}

func setupLogs(debug bool) {
	opts := &slog.HandlerOptions{Level: slog.LevelInfo}
	if debug {
		opts.Level = slog.LevelDebug
	}
	var handler slog.Handler = slog.NewJSONHandler(os.Stderr, opts)
	if term.IsTerminal(os.Stderr.Fd()) {
		handler = slog.NewTextHandler(os.Stderr, opts)
	}
	slog.SetDefault(slog.New(handler))
}
