# First run

A fresh ExpenseOwl has no accounts. You claim it with a one-time setup token from the server log, which creates the admin. The admin then creates the people who track money, and each of them signs in with a temporary password.

```
server log -> setup token -> admin account -> user + ledger -> user signs in -> first transaction
```

## 1. Read the setup token

On start, ExpenseOwl checks for an admin. When there is none, it prints a setup token to stderr.

For Docker:

```bash
docker logs expenseowl 2>&1 | grep setup_token
```

Under Docker the log is JSON, and the token is the `setup_token` field:

```json
{"time":"2026-12-17T14:06:38.400266-05:00","level":"INFO","msg":"no account exists yet; open the app and enter this setup token","setup_token":"ZMQY5E3UWY3TARYTSJJKSHIS5C"}
```

Run from a terminal, the binary prints the same line as plain text:

```
time=2026-12-17T14:06:38.400-05:00 level=INFO msg="no account exists yet; open the app and enter this setup token" setup_token=ZMQY5E3UWY3TARYTSJJKSHIS5C
```

The token is 26 characters of `A-Z` and `2-7`. It lives only in memory:

- **Restarting before setup** prints a new token, and the old one stops working.
- **Finishing setup** retires the token, and no restart prints one again while an admin exists.

## 2. Create the admin

Open the app. With a token pending, it shows **Create the admin account**. Enter:

- **Setup token:** the value from the log.
- **Username:** 1 to 32 characters of lowercase letters, digits, `.`, `_`, or `-`. The names `root`, `admin`, `administrator`, `user`, `guest`, `test`, and `expenseowl` are reserved.
- **Password:** at least 12 characters.

**Create admin** signs you in as the admin. The admin manages people and ledgers and has no ledger of its own, so it cannot record transactions. [02-admin.md](02-admin.md) covers what it can do.

Sign-in needs HTTPS or `localhost`. Over plain `http://` on a LAN address, the browser drops the session cookie and every sign-in bounces back to the form. [05-exposing.md](05-exposing.md) covers the fix.

## 3. Create a user and their ledger

In the admin's **Users** page, choose **New User**, enter a username, and pick where the user's transactions go:

| Choice | What it creates |
|---|---|
| **Personal account** | A private ledger only this user can see |
| **Join shared account** | No new ledger. The user joins an existing shared ledger with **Can edit** or **View only** access |
| **New shared account** | A new shared ledger, named here, with this user as its first member |

A user gets a personal ledger only through the first choice, at creation. [03-ledgers.md](03-ledgers.md) covers how personal and shared ledgers differ.

**Create** shows the user's temporary password once. Copy it and send it to the user.

## 4. The user signs in

The user signs in with their username and the temporary password. ExpenseOwl then asks for a new password of at least 12 characters, and the temporary one stops working.

If the admin resets the password later, the same flow repeats with a new temporary password.

## 5. First transaction

The user lands on the Overview of their ledger. Before adding entries, they can set the ledger's default currency, billing cycle start day, and categories in **Settings**, under the **Ledger** tab. Entries are then added with **Add** on the Overview or Transactions page.

## Locked out of the admin

ExpenseOwl has no password reset for the admin. To recover:

1. Stop ExpenseOwl.
2. Remove the admin's entry from `users.json` in the `-config` directory. It is the entry with `"admin": true`.
3. Start ExpenseOwl. With no admin left, it prints a new setup token.
4. Create a new admin with that token.

Users, ledgers, and transactions stay as they were.
