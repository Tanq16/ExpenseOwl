# Ledgers

A ledger is one set of books: its transactions, attachments, recurring rules, and settings. Every transaction belongs to exactly one ledger, and every Overview, chart, and export reads one ledger at a time. A ledger is either personal, for one person, or shared, for a group such as a household.

The admin pages call a ledger an "account". Ledgers have nothing to do with bank accounts, and ExpenseOwl never connects to a bank.

## Personal and shared

| | Personal ledger | Shared ledger |
|---|---|---|
| Members | Exactly one, its owner | One or more users |
| Created | Only with its user, by choosing **Personal account** in **New User** | With a new user, or from the admin's **Accounts** page |
| Per user | At most one | A user can be in any number |
| Default name | `Personal` | Chosen at creation |
| Add or remove members | Never | Admin, at any time |
| Deleted | When its user is deleted | By the admin, or when its last member is removed |

Both kinds work the same inside: same pages, same settings, same features. The only in-app difference is that a shared ledger shows who added each entry and can filter by user.

## What a ledger holds

Each ledger keeps its own:

- **Transactions** and their attachments.
- **Recurring rules** and the entries they generate.
- **Settings**: default currency, billing cycle start day and label, and categories. These live under the **Ledger** tab in Settings.

Settings belong to the ledger, not the person. In a shared ledger, a change one editing member makes to the currency, cycle, or categories applies to every member. The light or dark theme is the exception, saved per browser.

## Shared ledgers

Each member of a shared ledger has one of two access levels, set by the admin. ExpenseOwl has no owner role inside a ledger.

| Access | The member can |
|---|---|
| **Can edit** | Add, edit, and delete any entry, manage recurring rules, change the ledger's settings, import, export, and restore a backup |
| **View only** | See every page and entry, and export CSV or a ZIP backup. The app hides every control that changes the ledger |

- **Changing access:** The admin changes a member's access on **Accounts** at any time. It applies on the member's next request, and the app shows it after a reload.
- **Personal ledgers:** The owner always has **Can edit**.
- **Who added what:** Each entry records the member who created it, shown as their icon. Editing an entry does not change who it belongs to. The Transactions filter can narrow to one member's entries.
- **Joining:** A user joins when the admin creates them with **Join shared account**, or adds them from **Accounts**. Both ask for the access level. They see the ledger's full history straight away.
- **Leaving:** Removing a member takes away their access. Their entries stay in the ledger.
- **Ending:** Removing the last member, or deleting the ledger from **Accounts**, permanently deletes its transactions and attachments.

## Using more than one ledger

A user in more than one ledger gets a switcher at the top of the app, listing each ledger with a personal or shared icon. The selected ledger drives every page, and nothing mixes entries across ledgers. A user with a personal ledger and a household ledger records each expense in the ledger it belongs to.

A user in no ledger sees **No ledger assigned** and can only reach their account settings. This happens to a user without a personal ledger who is removed from their only shared ledger, or whose only shared ledger is deleted. The admin fixes it by adding them to a shared ledger. A personal ledger cannot be added later, so a user who needs one is deleted and created again with **Personal account**.

## Creating a ledger

| To get | The admin does |
|---|---|
| A personal ledger for a new person | **Users**, **New User**, **Personal account** |
| A shared ledger with a new person in it | **Users**, **New User**, **New shared account**, then names it |
| A new person in an existing shared ledger | **Users**, **New User**, **Join shared account**, then picks the ledger |
| A shared ledger for people who already exist | **Accounts**, **New shared account**, then names it and ticks its members, who start with **Can edit** |

A new ledger starts empty, in `USD`, with a billing cycle starting on day 1 and the single category `Uncategorized`. Its members set it up from Settings.
