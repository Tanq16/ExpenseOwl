package main

import (
	"flag"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/charmbracelet/x/term"
	"github.com/tanq16/expenseowl/internal/ledger"
	"github.com/tanq16/expenseowl/internal/server"
)

var Version = "dev-build"

func main() {
	home, err := os.UserHomeDir()
	if err != nil {
		home = "."
	}
	configDir := flag.String("config", filepath.Join(home, ".config", "expenseowl"), "Directory holding settings and data")
	listen := flag.String("listen", "127.0.0.1:8080", "Address to listen on")
	debug := flag.Bool("debug", false, "Log at debug level")
	flag.Parse()

	setupLogs(*debug)
	slog.Info("starting", "version", Version, "config", *configDir)

	store, err := ledger.NewStore(*configDir)
	if err != nil {
		slog.Error("failed to initialize store", "err", err)
		os.Exit(1)
	}

	srv := server.New(*listen, *configDir, store)
	if err := srv.Setup(); err != nil {
		slog.Error("failed to set up server", "err", err)
		os.Exit(1)
	}
	if err := srv.Run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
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
