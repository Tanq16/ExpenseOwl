<div align="center">
  <img src="internal/server/static/icons/logo.svg" alt="ExpenseOwl Logo" width="160">
  <h1>ExpenseOwl</h1>

  <a href="https://github.com/tanq16/expenseowl/actions/workflows/release.yml"><img alt="Build Workflow" src="https://github.com/tanq16/expenseowl/actions/workflows/release.yml/badge.svg"></a>&nbsp;<a href="https://github.com/tanq16/expenseowl/releases"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/tanq16/expenseowl"></a>&nbsp;<a href="https://hub.docker.com/r/tanq16/expenseowl"><img alt="Docker Pulls" src="https://img.shields.io/docker/pulls/tanq16/expenseowl"></a><br><br>
  <a href="#features">Features</a> &bull; <a href="#screenshots">Screenshots</a> &bull; <a href="#install">Install</a> &bull; <a href="#usage">Usage</a> &bull; <a href="#notes">Notes</a>
</div>

---

ExpenseOwl is a self-hosted expense and income tracker for one person or a household. Entries are added by hand or imported from CSV, with no bank sync and no external requests. It is not double-entry accounting or envelope budgeting.

## Features

- **Tracking**: Record expenses and income with a category, tags, notes, and image or PDF receipts.
- **Overview**: See income, expenses, net, and the carried-forward balance for a billing cycle, `6M`, `YTD`, `1Y`, or all time.
- **Insights**: Spot unusually large expenses, and list spending that shows up in most cycles with its monthly cost.
- **Transactions**: Search by text or amount, filter, sort, and edit or delete in bulk.
- **Recurring**: Rent, salary, and subscriptions add themselves when they fall due.
- **Shared ledgers**: A household shares a ledger, and each member can edit or only view.
- **Currencies**: Each entry keeps its own currency, and totals are never converted or mixed.
- **Import and export**: Import CSV from ExpenseOwl v4, Actual Budget, Firefly III, YNAB, Mint, or your own columns, and export CSV or a full ZIP backup.
- **Accounts**: An admin creates each user, with optional 2FA and API tokens for scripts.
- **Interface**: Dark and light themes, installable as an app.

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

Sign-in works only over HTTPS or `localhost`. Opening `http://<lan-ip>:8080` from another device returns you to the sign-in page, so put a [reverse proxy](docs/05-exposing.md) in front. The same setup as a compose file:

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

### Binary

[Releases](https://github.com/tanq16/expenseowl/releases) carry binaries for Linux and macOS (`amd64` and `arm64`). Replace `linux-amd64` to match the machine.

```bash
curl -LO https://github.com/tanq16/expenseowl/releases/latest/download/expenseowl-linux-amd64
chmod +x expenseowl-linux-amd64
./expenseowl-linux-amd64
```

### Kubernetes

Community-maintained manifests live under [docs/99-kubernetes/](docs/99-kubernetes/).

### Building from Source

Requires Go 1.27+ and `curl`.

```bash
make build
./expenseowl
```

### First run

1. Read the one-time setup token from the log, with `docker logs expenseowl` or from the binary's terminal.
2. Open `http://localhost:8080`, enter the token, and create the admin.
3. Create a user on the admin's **Users** page, then sign in as that user to start tracking.

## Usage

### Flags

| Flag | Default | Description |
|---|---|---|
| `-config` | `~/.config/expenseowl` | Directory holding auth state (`users.json`, `sessions.json`, `tokens.json`, `spaces.json`) |
| `-data` | `./data` | Directory holding each ledger under `spaces/` |
| `-listen` | `127.0.0.1:8080` | Address and port to listen on (container defaults to `0.0.0.0:8080`) |
| `-trusted-proxies` | `127.0.0.0/8,::1/128` | Comma-separated CIDRs of reverse proxies allowed to supply `X-Forwarded-For` |
| `-debug` | `false` | Enable debug logging |

Each ledger's default currency, billing cycle, and categories are set in **Settings**.

Guides: [First run](docs/01-first-run.md) &bull; [Admin](docs/02-admin.md) &bull; [Ledgers](docs/03-ledgers.md) &bull; [Users and sign-in](docs/04-users-and-sign-in.md) &bull; [Reverse proxy](docs/05-exposing.md) &bull; [Data and backup](docs/06-data-and-backup.md) &bull; [Migrating from v4](docs/07-migrating-from-v4.md)

## Notes

- **Upgrading from v4**: v5 does not read v4 data, so move it with a [CSV export and import](docs/07-migrating-from-v4.md).
- **Upgrading from one data directory**: Ledgers still under `-config` show up empty until [`spaces/` moves to `-data`](docs/06-data-and-backup.md#upgrading-from-one-data-directory).
- **Backups**: Stop ExpenseOwl, then copy the `-config` and `-data` directories.
- **Forgotten admin password**: [Remove the admin from `users.json`](docs/01-first-run.md#locked-out-of-the-admin) and restart to get a new setup token.
- **Offline**: The installed app does not work without the server.
- **License**: [MIT](LICENSE).
