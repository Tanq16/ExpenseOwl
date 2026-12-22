# First run

A fresh ExpenseOwl has no accounts. You create the admin with a one-time setup token from the server log, and the admin creates the people who track money.

## 1. Read the setup token

With no admin, ExpenseOwl prints a setup token on start, in the `setup_token` field of the log.

```bash
docker logs expenseowl 2>&1 | grep setup_token
```

The binary prints it in the terminal it runs in. A restart before setup replaces the token.

## 2. Create the admin

Open the app and enter:

- **Setup token:** the value from the log.
- **Username:** 1 to 32 lowercase letters, digits, `.`, `_`, or `-`. Names such as `admin` and `root` are reserved.
- **Password:** at least 12 characters.

The admin [manages users and ledgers](02-admin.md) and cannot record transactions.

Sign-in needs [HTTPS or `localhost`](05-exposing.md).

## 3. Create a user

On the **Users** page, choose **New User** and enter a username. Every user gets a personal ledger that only they can see. The **Account** choice can add a shared one:

| Choice | What it adds |
|---|---|
| **Personal account** | Nothing else |
| **Join shared account** | Membership in an existing shared ledger, with **Can edit** or **View only** access |
| **New shared account** | A new shared ledger with this user as its first member |

**Create** shows a temporary password once. Send it to the user.

## 4. Sign in as the user

The user signs in with the temporary password and sets a new one of at least 12 characters.

Set the default currency, billing cycle start day, and categories in **Settings**, **Ledger**. Then use **Add** on the Overview or Transactions page.

## Locked out of the admin

ExpenseOwl has no password reset for the admin. To recover without losing data:

1. Stop ExpenseOwl.
2. Remove the entry with `"admin": true` from `users.json` in the `-config` directory.
3. Start ExpenseOwl and read the new setup token.
4. Create a new admin with it.
