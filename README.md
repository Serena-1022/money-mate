# MONEY Mate

MONEY Mate is a local-first TWD finance dashboard. New User starts with empty data. Demo Account contains 3 bank accounts, 3 credit cards, 40 transactions, 4 subscriptions, 5 contacts and 3 linked completed orders. Five recurring products each start with three channel quotes. Both accounts persist in the browser and can be reset independently under Settings.

## Run locally

On Node.js 22.15 or later:

```sh
npm run build
npm run dev
```

Open **http://localhost:4173**. The build has no third-party runtime dependencies. The ZIP includes the built `dist/` directory for static hosting.

## Data and operations

- The control bar switches account and device independently. Desktop uses a sidebar and two data columns. Mobile uses a responsive single-column layout and bottom navigation, presented in a 390 × 844 px frame on a wide viewport.
- Connect Bank Account records an account and its settled balance. You can optionally attach historical transactions. Import Financial Data adds historical transactions without changing settled balances. The import dialog includes a JSON template.
- Add Transaction can post to a bank account or a credit card, or record an expense or income on its own. Only the last four card digits are stored.
- Procurement compares the product price plus shipping. A confirmed purchase debits the selected local bank balance, adds a transaction, and calculates savings against the average historical purchase price recorded at checkout. Procurements and transfers update the local ledger.
- The assistant runs in the browser using data from the selected account. It supports questions about spending, balances, savings, credit use, subscriptions, and recurring purchases. Predictions require three distinct purchase dates for a product. The cash-flow summary requires income and spending over at least three transaction dates.
- Bank linking uses manual entries and statement imports. Live bank synchronization, merchant payments and external language model calls require integrations outside this build.

## Verify

```sh
npm test
```

This builds the project and runs the model tests. The browser regression suite is in `tests/browser.test.mjs`. To run it with local Playwright and Chromium:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:e2e
```

You can also point `MONEY_MATE_PLAYWRIGHT` to an installed Playwright package and `MONEY_MATE_CHROMIUM` to its Chromium executable.
