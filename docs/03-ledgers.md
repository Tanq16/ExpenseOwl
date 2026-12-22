# Ledgers

A ledger is one set of books with its own transactions, attachments, recurring rules, and settings. The admin pages call it an "account", and it is not connected to any bank.

| | Personal ledger | Shared ledger |
|---|---|---|
| Members | Its owner only | One or more users |
| Created | With every new user | By the admin |
| Per user | One | Any number |
| Default name | `Personal` | Chosen at creation |
| Deleted | With its user | By the admin, or with its last member |

A new ledger starts in `USD`, with a billing cycle starting on day 1 and the single category `Uncategorized`.

## Access

The admin sets each shared ledger member's access. A change applies on the member's next request, and the app shows it after a reload.

| Access | The member can |
|---|---|
| **Can edit** | Add, edit, and delete any entry, manage recurring rules, change settings, import, export, and restore a backup |
| **View only** | See every page and entry, and export CSV or a ZIP backup |

A personal ledger's owner always has **Can edit**.

## Shared ledger behavior

- **Settings are shared:** Currency, cycle, and categories apply to every member. The light or dark theme stays per browser.
- **Authors:** Each entry shows who created it, even after someone else edits it, and Transactions can filter by member.
- **History:** A new member sees the whole ledger.

## Several ledgers

A switcher at the top of the app picks the ledger every page shows. Entries from different ledgers never mix.

A user created by an earlier release can have no personal ledger, and sees **No ledger assigned** until added to a shared one. Getting a personal ledger means deleting and recreating the user.
