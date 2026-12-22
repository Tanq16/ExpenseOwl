# Data and backup

ExpenseOwl keeps accounts in the `-config` directory and ledgers in the `-data` directory, as JSON files and attachments.

## Where the data lives

| Install | `-config` | `-data` |
|---|---|---|
| Container | `/config`, the host folder mounted there | `/data`, the host folder mounted there |
| Binary | `~/.config/expenseowl` unless `-config` names another | `./data` unless `-data` names another |

```
<config>/
  users.json            users and the admin, with password hashes
  sessions.json         signed-in sessions
  tokens.json           agent token hashes
  spaces.json           ledgers and their members
<data>/
  spaces/<ledger-id>/
    config.json         currency, billing cycle, categories, recurring rules
    transactions/
      2025.json         one file per year
      2026.json
    attachments/
      <uuid>.<ext>      receipts and PDFs
```

The admin's **Accounts** page shows the first 8 characters of each ledger ID.

## Backing up everything

Stop ExpenseOwl, copy both directories, and start it again. A copy taken while it runs can catch a ledger mid-change.

## Upgrading from one data directory

Releases before `-data` kept the ledgers in `-config` under `spaces/`. Without a move, an upgraded install starts with every ledger empty.

1. Stop ExpenseOwl.
2. Binary: move `<config>/spaces/` into the `-data` directory, so it becomes `<data>/spaces/`.
3. Docker: the old folder mounted at `/data` already holds `spaces/` and stays mounted at `/data`. Create a new folder for `/config` and move `users.json`, `sessions.json`, `tokens.json`, and `spaces.json` into it.
4. Start ExpenseOwl with both directories.

On Kubernetes, the old StatefulSet mounts the whole claim at `/data`. Move the files while that pod runs and nobody is using the app, then apply the new StatefulSet right away. Run both from the repository root:

```bash
kubectl exec -n expenseowl expenseowl-0 -- sh -c 'cd /data && mkdir -p config data && for f in users.json sessions.json tokens.json spaces.json; do [ ! -f "$f" ] || mv "$f" config/; done && mv spaces data/'
kubectl apply -f docs/99-kubernetes/Expenseowl-StatefulSet.yml
```

## Backing up one ledger

Any member can back up the ledger they are in from **Settings**, under the **Ledger** tab:

- **Export CSV:** Transactions as a spreadsheet. It carries no attachments or recurring rules.
- **Full ZIP Backup:** The ledger's `config.json`, every year file, and every attachment, as `expenseowl-backup.zip`.
- **Restore ZIP:** Loads a ZIP backup into the current ledger. A **View only** member does not have it.

A restore replaces rather than merges:

- **Transactions:** All of the ledger's transactions are replaced by the archive's, when the archive has any.
- **Settings:** Currency, cycle, categories, and recurring rules are replaced by the archive's `config.json`, when it has one.
- **Attachments:** Files the restored transactions do not reference are deleted.
- **Authors:** Entries keep the author recorded in the backup while that user is a member of this ledger. Entries by anyone else are credited to the member doing the restore. The confirmation warns when the backup names other members as authors.

Restoring one ledger's backup into an empty ledger copies it there.

**Limits:** A backup holds at most 2000 files and 100 MB, with each file at most 10 MB. A larger export fails.
