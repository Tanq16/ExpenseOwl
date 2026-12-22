<div align="center">
  <img src="internal/server/static/icons/logo.svg" alt="ExpenseOwl Logo" width="160">
  <h1>ExpenseOwl</h1>

  <a href="https://github.com/tanq16/expenseowl/actions/workflows/release.yml"><img alt="Build Workflow" src="https://github.com/tanq16/expenseowl/actions/workflows/release.yml/badge.svg"></a>&nbsp;<a href="https://github.com/tanq16/expenseowl/releases"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/tanq16/expenseowl"></a>&nbsp;<a href="https://hub.docker.com/r/tanq16/expenseowl"><img alt="Docker Pulls" src="https://img.shields.io/docker/pulls/tanq16/expenseowl"></a><br><br>
  <a href="#features">Features</a> &bull; <a href="#screenshots">Screenshots</a> &bull; <a href="#install">Install</a> &bull; <a href="#usage">Usage</a> &bull; <a href="#notes">Notes</a>
</div>

---

ExpenseOwl is a self-hosted expense and cashflow tracker shipped as a single Go binary with an embedded web interface and plain JSON file storage.

It exists to track spending, income, and recurring bills quickly on a homelab or laptop with zero external requests. It is not a double-entry accounting suite or an envelope budgeting app.

## Features

- **Authentication and shared accounts**: Always-on argon2id login with a dedicated admin account, personal and shared household ledgers with edit or view-only members, per-user transaction icons and filtering, opt-in TOTP two-factor authentication, and bearer agent tokens with an optional read-only scope.
- **Overview and analysis**: One dashboard over the current billing cycle, `6M`, `YTD`, `1Y`, or `All`, with income, expense, and net totals, a category doughnut for a cycle or an Income vs. Expense chart for longer periods, and Categories, Unusual, and Regular tabs. Unusual flags expenses far above their category's typical amount, and Regular lists spending that shows up in most of the last 6 complete cycles with its monthly cost. The billing cycle start day (`1-31`) is configurable, with start-month or end-month labeling, and every period and chart bar follows billing cycles.
- **Transactions table**: Filtering by category, tag, user (in shared ledgers), currency, and type, multi-word fuzzy search across name, category, tags, and notes plus amount matching, ranked by matched words, independent date and amount sorting, bulk edits of type, category, and tags, bulk delete, and sticky "Add more" batch entry.
- **Categories and tags**: One category list shared by income and expenses, starting from `Uncategorized`, with new categories created straight from the category picker and tag autocomplete from tags already in use. Renaming a category in Settings updates every transaction and recurring rule, and renaming it onto an existing one merges the two.
- **Native multi-currency**: Static ISO 4217 currency catalog formatted via `Intl.NumberFormat`, native currency per transaction, and exclusive single-currency filtering across tables and charts.
- **Receipts and attachments**: Attach images and PDFs (up to 10 MB) to any transaction, with automatic browser-side `<canvas>` compression for images over 400 KB and a full-screen image viewer.
- **Recurring rules**: Indefinite or end-dated rules (`daily`, `custom_days`, `weekly`, `monthly`, `quarterly`, `yearly`) with lazy materialization up to today, next due dates, per-month expense and income totals, pause/resume preserving history, and 3-scope edits (`Only this`, `This and all future`, `All`).
- **Guided import and full backup**: CSV import with column mapping, duplicate skipping, and presets for ExpenseOwl v4, Actual Budget, Firefly III, YNAB, and Mint. Imported categories join the category list or optionally replace it. Exports cover CSV and full ZIP backup/restore.
- **Self-contained UI and PWA**: Catppuccin Mocha dark theme with opt-in Light mode, self-hosted fonts and icons, and installable PWA support.

<img src="assets/how-it-works.png" alt="How ExpenseOwl organizes sources, shared and personal accounts, recurring rules, and per-currency totals" width="100%" />

## Screenshots

<details>
<summary>Click to expand</summary>

### Overview

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/overview-desktop.png" alt="Overview desktop" width="100%" /> | <img src="assets/overview-mobile.png" alt="Overview mobile" width="100%" /> |

### Overview (Light)

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/overview-light-desktop.png" alt="Overview light desktop" width="100%" /> | <img src="assets/overview-light-mobile.png" alt="Overview light mobile" width="100%" /> |

### Transactions

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/transactions-desktop.png" alt="Transactions desktop" width="100%" /> | <img src="assets/transactions-mobile.png" alt="Transactions mobile" width="100%" /> |

### Recurring

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/recurring-desktop.png" alt="Recurring desktop" width="100%" /> | <img src="assets/recurring-mobile.png" alt="Recurring mobile" width="100%" /> |

### Settings

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/settings-desktop.png" alt="Settings desktop" width="100%" /> | <img src="assets/settings-mobile.png" alt="Settings mobile" width="100%" /> |

### Admin

| Desktop | Mobile |
| :---: | :---: |
| <img src="assets/admin-desktop.png" alt="Admin desktop" width="100%" /> | <img src="assets/admin-mobile.png" alt="Admin mobile" width="100%" /> |

</details>

## Install

### Docker

```bash
mkdir -p $HOME/.expenseowl/config $HOME/.expenseowl/data
```
```bash
docker run -d --name expenseowl \
  -p 8080:8080 \
  -v $HOME/.expenseowl/config:/config \
  -v $HOME/.expenseowl/data:/data \
  tanq16/expenseowl:latest
```

On Linux, add `--user "$(id -u):$(id -g)"` so files in the mounted folder stay yours.

Run `docker logs expenseowl` to read the first-run setup token, then open `http://localhost:8080`. The same setup as a compose file:

```yaml
services:
  expenseowl:
    image: tanq16/expenseowl:latest
    container_name: expenseowl
    user: "${PUID:-0}:${PGID:-0}" # on Linux, set PUID and PGID in .env
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./config:/config # change as needed
      - ./data:/data # change as needed
```

### Binary Releases

Prebuilt static binaries are published on the [Releases](https://github.com/tanq16/expenseowl/releases) page for Linux and macOS (`amd64` and `arm64`).

```bash
./expenseowl -config ./config -data ./data -listen 127.0.0.1:8080
```

### Kubernetes

Community-maintained manifests live under [docs/99-kubernetes/](docs/99-kubernetes/).

### Building from Source

Requires Go 1.27+ and `curl`.

```bash
make build
./expenseowl
```

## Usage

### Flags

| Flag | Default | Description |
|---|---|---|
| `-config` | `~/.config/expenseowl` | Directory holding auth state (`users.json`, `sessions.json`, `tokens.json`, `spaces.json`) |
| `-data` | `./data` | Directory holding each ledger under `spaces/` |
| `-listen` | `127.0.0.1:8080` | Address and port to listen on (container defaults to `0.0.0.0:8080`) |
| `-trusted-proxies` | `127.0.0.0/8,::1/128` | Comma-separated CIDRs of reverse proxies allowed to supply `X-Forwarded-For` |
| `-debug` | `false` | Enable debug logging |

On first run, ExpenseOwl logs a one-time setup token to stderr. Open the web UI, enter that token to create the dedicated admin account, then create users and personal or shared accounts from the admin view. The [docs/](docs/) folder covers the first run, the admin, ledgers, sign-in, reverse proxies, backups, and moving from v4.

Ledger settings (default currency, billing cycle start day and label, and categories) are configured in the Settings view and persisted inside the `-data` directory. The light/dark theme is saved per browser.

## Notes

- **Upgrading from v4**: v5 does not read v4 data. [docs/07-migrating-from-v4.md](docs/07-migrating-from-v4.md) covers the CSV export and import.
- **Upgrading from one data directory**: Releases before `-data` kept ledgers under `-config`. Move the `spaces/` folder into the new `-data` directory, and in Docker move the four auth JSON files into the folder mounted at `/config`. [docs/06-data-and-backup.md](docs/06-data-and-backup.md) has the steps.
- **Storage layout**: Auth state lives in `-config` (`users.json`, `sessions.json`, `tokens.json`, `spaces.json` at mode `0600`). Each ledger lives in `-data` under `spaces/<id>/`, holding `config.json`, year-sharded `transactions/<YYYY>.json`, and `attachments/<uuid>.<ext>`. Every write is atomic via temp-file rename.
- **Authentication**: Session cookies carry `Secure` and `HttpOnly`, so sign-in works over HTTPS or `localhost`. If the admin forgets their password, remove the admin entry from `users.json` and restart to print a fresh setup token while keeping users and ledger data intact.
- **Timestamps**: Transactions are stored in UTC RFC3339 and rendered in the browser's local timezone. Entries added for today use the current local time; past, future, and recurring entries use local noon to avoid date drift across timezones.
- **No external requests**: All fonts, icons, scripts, and the ISO 4217 currency catalog are embedded in the binary. Multi-currency totals stay exact by filtering charts and tables to one currency at a time.
- **PWA**: Installable on desktop and mobile browsers over HTTPS (or `localhost`). The service worker is a no-op so deployments never serve stale cached assets.
