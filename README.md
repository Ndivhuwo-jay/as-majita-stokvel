# As Majita Stokvel

A savings ledger and audit app for As Majita Stokvel. Members contribute monthly from January to November and on 15 December each member gets back what they paid in, less R50 for every missed month. Interest stays with the Stokvel. The app applies the Stokvel's constitution automatically and shows:

- Total collected per month (on time vs late) and the running account balance, as charts
- A monthly totals table: collected, late, missed months, penalties, withdrawals
- A member ledger with each member's 11 months (January to November) and status: good standing, late, in arrears, withdrawn or expelled
- What each member owes to get back in good standing
- A 15 December payout projection for every member, expelled members included, with a payout CSV
- A form to record payments and add members, plus CSV import and export

It is plain HTML and JavaScript. There is no build step and no server.

## Run it

Open `index.html` in a browser. To serve it locally instead:

```bash
npm start        # serves the folder at http://localhost:3000
```


## Where the data is kept

By default the records are saved in the browser's local storage, so the data stays on one device. Use **Export payments CSV** as a backup.

When `js/firebase-config.js` has a Firebase config, the records are kept in Firestore instead. Every member then sees the same ledger after signing in with Google, and only admins can add or change records.

On the first run the app loads the 2026 register and payments up to September from `js/seed-data.js`. The spreadsheet had no payment dates, so each payment is dated the 1st of its month (on time). With Firebase, this data is written the first time an admin signs in, and only if the database is empty.

## Deploy to Firebase

1. In the [Firebase console](https://console.firebase.google.com), create a project. Add a **Web app** and copy its config.
2. Under **Build → Authentication → Sign-in method**, turn on **Google**.
3. Under **Build → Firestore Database**, create a database in production mode.
4. In `js/firebase-config.js`, paste the config into `FIREBASE_CONFIG` and list the admin emails in `STOKVEL_ADMINS`.
5. In `firestore.rules`, put the same admin emails in `isAdmin()` and the other members' emails in `isMember()`.
6. Deploy:

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # choose your project
firebase deploy               # hosting + Firestore rules
```

The Firebase web config is not a secret. Access is controlled by `firestore.rules`, so deploy the rules each time you change who can see or edit.

## How the constitution is applied

| Clause | Rule in the app |
|---|---|
| 4.1–4.4 | R300 a month from January to November (no December contribution), each due by the 7th of the next month (October by 7 November). Each payment is recorded for the month it pays for. A month whose first payment arrives after its due date is marked late. Paying more than R300 adds to savings. |
| 5.1–5.2 | A month with no payment at all by the 7th of the next month is missed and costs a R50 penalty. The next payment settles the penalty first. Catching up after one missed month is R300 + R50 + R300 = R650. |
| 6 | Payout on 15 December: what the member paid in, less R50 for every missed month. |
| 7.1, 7.4 | A withdrawing member receives their savings less any unpaid penalties. Nothing is due after the withdrawal month. |
| 7.2 | Penalties still unpaid on 15 December are deducted from that member's savings. |
| 8 | All interest stays in the Stokvel account. Interest is the account balance the treasurer enters (from the bank app) minus the money recorded in the app, less early withdrawals paid out. |
| 9.1–9.2 | Three missed months in a row means automatic expulsion. No more contributions are due, but every month missed up to November, before and after expulsion, still costs R50. On 15 December the member gets back what they paid in less those penalties. A member who paid in less than their penalties gets nothing back. |

The constitution does not cover some cases, so the app makes these choices:

- A partial payment (under R300) is not a skipped month. The shortfall shows as arrears, with no penalty.
- Penalties are Stokvel income, not member savings.
- Penalties and interest are listed separately for members to decide on by majority vote (12.3).

## CSV format

Imports and payment exports use these columns:

```csv
member,date,month,amount,note
Ndivhuwo Mathoma,2026-02-05,2026-01,300,
Ndivhuwo Mathoma,2026-03-09,2026-02,300,late
```

Dates can be `2026-01-05` or `05/01/2026`. `month` is the month the payment is for, as `2026-01` or `01/2026`. Without a month column, each payment counts for the month it was received in. A name that isn't in the register yet is added as a new member from the month of their first payment.

## Project layout

```
index.html            Page layout and styles
js/engine.js          The constitution rules (pure function, no UI)
js/app.js             Screens, forms, charts, CSV import/export
js/store.js           Saves records to Firestore, or the browser if Firebase is not set up
js/firebase-config.js Firebase project config and admin emails
firestore.rules       Who can read and write the Firestore records
firebase.json         Firebase Hosting and rules settings
js/seed-data.js       2026 members and payments loaded on first run
test/engine.test.js   Checks the rules against the 2026 data (npm test)
```

## Office bearers

Chairperson: Zwivhuya Rammela · Treasurer: Vhanga Mudzunga · Secretary: Ovhonala Makhera
