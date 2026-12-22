# Users and sign-in

Users are the people who record transactions. Only the admin creates them, and nobody can sign up from the sign-in page. Each user manages their own password, 2FA, and agent tokens in **Settings**, under the **Account** tab.

## Passwords

- **Temporary password:** The admin gets one when creating a user or resetting a password. Signing in with it asks for a new password before the app opens.
- **Length:** Every password needs at least 12 characters, with no other rules.
- **Changing it:** **Settings**, **Account** asks for the current password and a new one. Changing it signs out every other device.
- **Forgotten:** The user asks the admin for a password reset.

## Lockout

After 10 failed sign-in attempts in a row, a user is locked. A locked user sees **Account locked**, and their sessions and agent tokens stop working. Only the admin can unlock them, with **Reset password**. A successful sign-in resets the count.

Wrong 2FA codes and a wrong current password in Settings count toward the same 10. The admin is never locked.

## Sessions

A sign-in lasts until either limit is hit:

- **Idle:** 24 hours without a request.
- **Absolute:** 7 days after sign-in, however active.

Signing out ends the session on that device only. The admin's **Revoke sessions** ends it on every device.

Sign-in needs HTTPS or `localhost`. [05-exposing.md](05-exposing.md) covers why.

## Two-factor authentication

2FA is optional and per user. It uses a time-based 6-digit code from any authenticator app.

- **Turning it on:** **Settings**, **Account** shows a QR code and a setup key. Entering a code from the app confirms it.
- **Signing in:** After the password, ExpenseOwl asks for the current code. Three wrong codes restart the sign-in, and the password and code steps together must finish within 5 minutes.
- **Turning it off:** The user confirms with their password.
- **Lost device:** The admin uses **Reset MFA**, and the user signs in with their password alone.

## Agent tokens

An agent token lets a script or tool use the ExpenseOwl API as the user who created it, without a browser session. A user creates one under **Settings**, **Account**, with a name, an expiry of **Never**, **30 days**, or **90 days**, and access of **Read and write** or **Read only**.

- **Shown once:** The full token is shown at creation and never again. It looks like `expenseowl_<id>_<secret>`.
- **Use:** Send it as `Authorization: Bearer <token>`.
- **Access:** A token reaches every ledger its user is a member of, with the user's access in each. A token from a **View only** member can read that ledger but not change it. It cannot change the user's password, 2FA, or tokens.
- **Read only:** A **Read only** token can list and fetch but never change anything, even in a ledger where its user can edit. A change it attempts answers `403`.
- **Revoking:** The user revokes their own tokens in Settings, and the admin can revoke any token from **Tokens**.
- **Stops working:** When it expires, is revoked, or its user is locked or deleted.
