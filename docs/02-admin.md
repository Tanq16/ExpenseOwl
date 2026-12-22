# The admin

Every install has one admin, created on first run. The admin manages people, ledgers, and access, but belongs to no ledger, so it never sees or records transactions. A new admin only comes from a new setup token.

The admin pages call a [ledger](03-ledgers.md) an "account".

| Page | What it manages |
|---|---|
| **Users** | Create, reset password, reset MFA, revoke sessions, delete |
| **Accounts** | Create, rename, and delete ledgers, and manage their members |
| **Tokens** | Revoke any user's agent tokens |
| **Activity** | The last 500 sign-in and security events since the server started |
| **Security** | The admin's own password, 2FA, and light mode |

## User actions

- **Reset password:** Shows a new temporary password, unlocks the user, and signs them out everywhere.
- **Reset MFA:** Removes the user's 2FA until they set it up again.
- **Revoke sessions:** Signs the user out on every device. Their agent tokens keep working.
- **Delete user:** Removes the user, their tokens, and their personal ledger with its transactions and attachments. A shared ledger left with no members is deleted too.

## Ledger actions

- **New shared account:** Needs a name and at least one member. Members start with **Can edit**.
- **Rename:** Works on personal and shared ledgers.
- **Add member:** Adds a user to a shared ledger with **Can edit** or **View only** access.
- **Access:** Each member of a shared ledger can be switched between the two.
- **Remove member:** Their past entries stay. Removing the last member deletes the ledger and its data.
- **Delete:** Permanently deletes a shared ledger with its transactions and attachments. A personal ledger is deleted only with its user.

## The admin's sign-in

- **No lockout:** Failed attempts never lock the admin, so turn on 2FA under **Security**.
- **No reset:** A forgotten admin password needs [manual recovery](01-first-run.md#locked-out-of-the-admin).
