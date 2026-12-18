# The admin

Every ExpenseOwl install has exactly one admin, created from the setup token on first run. The admin manages people, ledgers, and access. It is not a member of any ledger, so it never sees or records transactions.

## What the admin does

The admin's sidebar has five pages:

| Page | What it manages |
|---|---|
| **Users** | Create users, reset a password, reset 2FA, revoke sessions, delete a user |
| **Accounts** | Every ledger: create a shared ledger, rename a ledger, add or remove members, delete a shared ledger |
| **Tokens** | Every user's agent tokens, each of which the admin can revoke |
| **Activity** | The last 500 sign-in and security events since the server started, with user and client address |
| **Security** | The admin's own password, 2FA, and light mode |

The admin pages call a ledger an "account". A personal account and a shared account are the personal and shared ledgers described in [03-ledgers.md](03-ledgers.md).

## What the admin cannot do

- **Record transactions:** The admin has no ledger and cannot be added to one.
- **Read ledger data:** Ledger API routes check membership, and the admin is never a member.
- **Create agent tokens:** Only users create tokens, and an admin session cannot.
- **Become a second admin:** No page or route promotes a user. A new admin only comes from a new setup token.

## User actions

- **Reset password:** Generates a new temporary password, shown once. It also unlocks a locked user and signs them out everywhere. The user sets a new password at next sign-in.
- **Reset MFA:** Removes the user's 2FA, so they sign in with a password alone until they set it up again.
- **Revoke sessions:** Signs the user out on every device. Their agent tokens keep working.
- **Delete user:** Removes the user, their sessions, and their agent tokens. Their personal ledger is deleted with all its transactions and attachments. They are removed from every shared ledger, and a shared ledger left with no members is deleted too.

## Ledger actions

- **New shared account:** Creates a shared ledger with a name and at least one member.
- **Rename:** Changes the name members see in the ledger switcher. Both kinds of ledger can be renamed.
- **Add member:** Adds an existing user to a shared ledger with **Can edit** or **View only** access. Personal ledgers never take a second member.
- **Access:** Each member row on a shared ledger has a picker that switches the member between **Can edit** and **View only**.
- **Remove member:** Takes a user's access away. Their past entries stay in the ledger. Removing the last member deletes the ledger and its data.
- **Delete:** Permanently deletes a shared ledger, its transactions, and its attachments. A personal ledger is only deleted by deleting its user.

## The admin's own sign-in

The admin signs in on the same form as everyone else. Two things differ:

- **No lockout:** Failed attempts never lock the admin, while a user locks after 10.
- **No reset:** Nobody can reset the admin's password from the app. The recovery is in [01-first-run.md](01-first-run.md).

The admin can turn on 2FA under **Security**, which is worth doing because the admin controls every account.
