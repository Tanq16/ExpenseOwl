# Migrating from v4

ExpenseOwl 5 is a rewrite and does not read v4 data. Moving over means exporting a CSV from v4 and importing it into a v5 ledger. Recurring rules, the default currency, and the billing cycle start day do not carry over and are set again in v5.

## Steps

1. **Back up v4.** Stop the v4 container and copy its data folder, the one mounted at `/app/data`.
2. **Pin v4.** If the v4 container runs `latest`, pulling again now fetches v5, which cannot open v4 data. Change the image to `tanq16/expenseowl:v4.2`, the last v4 release, and start it. The `main` tag v4 documented is no longer updated.
3. **Export.** In v4 Settings, use **Export to CSV**.
4. **Start v5.** Run v5 with two new, empty folders, one mounted at `/config` for accounts and one at `/data` for ledgers, as in the [Docker install](../README.md#docker). v5 does not read `/app/data`, so the v4 folder is never touched.
5. **First run.** Claim the setup token, create the admin, and create a user with a ledger, as in [01-first-run.md](01-first-run.md).
6. **Import.** Signed in as that user, open **Settings**, **Ledger**, **Guided Import**. Drop the CSV, choose the **ExpenseOwl v4** preset, and import.
7. **Finish the ledger.** Set the default currency and billing cycle start day, then recreate recurring rules on the **Recurring** page.

Keep the v4 backup until the v5 ledger has been checked against it.

## What the import does

- **Amounts:** v4 stored expenses as negative and income as positive amounts. The preset reads the sign as the type.
- **Categories:** v4 categories join the ledger's category list. Guided Import can instead replace the list with the imported ones.
- **Duplicates:** **Skip duplicates**, on by default, skips a row with the same date, type, amount, currency, and name as an entry already imported. That includes an earlier row of the same file, so two identical coffees on one day import as one. Turn it off for the first import into an empty ledger.

## Several v4 users

v4 was single-user, with one set of data per install. To split it between people, import the CSV into each person's ledger and delete the entries that are not theirs. To keep it shared, import it once into a shared ledger.
