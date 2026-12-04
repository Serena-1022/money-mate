import assert from 'node:assert/strict';
import test from 'node:test';
import { AppContext, STORAGE } from '../dist/AppContext.js';
import { analyze, answerQuestion, quoteTotal } from '../dist/analyticsEngine.js';
import { DAY, freshProfile, offsetDate, today } from '../dist/mockData.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
}

test('empty profiles are independent and analytics require evidence', () => {
  const app = new AppContext(new MemoryStorage());
  const empty = app.profile;
  const result = analyze(empty);
  assert.deepEqual([result.balance, result.spending, result.totalSavings, result.utilization, result.count], [0, 0, 0, 0, 0]);
  assert.equal(result.health, null);
  for (const key of ['accounts', 'cards', 'transactions', 'predictedItems', 'completedOrders', 'subscriptions', 'contacts', 'authorizations']) {
    assert.deepEqual(empty[key], []);
    assert.notEqual(empty[key], app.accountProfiles.demo[key]);
  }
  assert.match(answerQuestion('支出', result), /Start building your financial profile/);
});

test('demo data reconciles orders and computes forecasts from distinct shopping dates', () => {
  const profile = freshProfile('demo');
  const summary = analyze(profile);
  assert.equal(profile.accounts.length, 3);
  assert.equal(profile.cards.length, 3);
  assert.ok(profile.transactions.length >= 30);
  assert.ok(summary.categories.length >= 5);
  assert.ok(new Set(profile.transactions.map(tx => tx.merchant)).size >= 8);
  assert.ok(profile.transactions.every((tx, index) => index === 0 || tx.date <= profile.transactions[index - 1].date));
  assert.ok(profile.subscriptions.length >= 4);
  assert.ok(profile.contacts.length >= 5);
  assert.ok(profile.completedOrders.length > 1);
  for (const order of profile.completedOrders) {
    const matching = profile.transactions.find(tx => tx.id === order.transactionId);
    assert.equal(matching.amount, order.paid);
    assert.equal(matching.merchant, order.merchant);
    assert.equal(matching.date, order.date);
    assert.equal(matching.product, order.product);
  }
  assert.ok(summary.predictedItems.length >= 5);
  for (const item of summary.predictedItems) {
    const dates = [...new Set(profile.transactions.filter(tx => tx.product === item.name).map(tx => tx.date))].sort();
    assert.equal(item.purchaseIntervalDays, Math.round((Date.parse(dates.at(-1)) - Date.parse(dates[0])) / DAY / (dates.length - 1)));
    assert.equal(item.nextDate, offsetDate(dates.at(-1), item.purchaseIntervalDays));
    assert.ok(item.quotes.length > 1);
  }
  assert.equal(summary.totalSavings, profile.completedOrders.reduce((sum, order) => sum + Math.max(0, order.referencePrice - order.paid), 0));
});

test('purchase updates only the active profile and rejects stale or insufficient inputs atomically', () => {
  const storage = new MemoryStorage();
  const app = new AppContext(storage);
  assert.throws(() => app.purchase('demo', 'invalid', 'invalid', 'main'), /帳號已變更/);
  app.switchAccount('demo');
  const before = analyze(app.profile);
  const initialState = storage.getItem(STORAGE.profiles);
  const item = app.profile.predictedItems[0];
  const quote = item.quotes[0];
  assert.throws(() => app.purchase('demo', item.key, 'invalid', 'main'), /已變更/);
  assert.equal(storage.getItem(STORAGE.profiles), initialState);
  app.update('demo', profile => { profile.accounts[0].balance = 1; });
  const insufficient = storage.getItem(STORAGE.profiles);
  assert.throws(() => app.purchase('demo', item.key, quote.id, 'main'), /餘額不足/);
  assert.equal(storage.getItem(STORAGE.profiles), insufficient);
  app.reset('demo');
  app.purchase('demo', item.key, quote.id, 'main');
  const after = analyze(app.profile);
  assert.equal(after.balance, before.balance - quoteTotal(quote));
  assert.equal(after.spending, before.spending + quoteTotal(quote));
  assert.equal(after.count, before.count + 1);
  assert.ok(after.totalSavings > before.totalSavings);
  assert.deepEqual(app.accountProfiles['new-user'], freshProfile('new-user'));
});

test('import validates the whole batch, groups products and uses player-supplied quotes', () => {
  const storage = new MemoryStorage();
  const app = new AppContext(storage);
  const entry = { merchant: '自選商店', category: '日常', amount: 125, kind: 'expense', product: '衛生紙' };
  const valid = [35, 19, 3].map(days => ({ ...entry, date: offsetDate(today(), -days) }));
  const untouched = storage.getItem(STORAGE.profiles);
  assert.throws(() => app.importTransactions('new-user', [...valid, { ...entry, date: '2026-02-31' }]), /有效/);
  assert.equal(storage.getItem(STORAGE.profiles), untouched);
  app.connectBank('new-user', { institution: '測試銀行', name: '測試帳戶', balance: 1000 }, valid);
  const profile = app.profile;
  assert.equal(profile.authorizations.length, 1);
  assert.equal(profile.accounts[0].balance, 1000);
  assert.equal(profile.predictedItems[0].purchaseIntervalDays, 16);
  assert.equal(profile.predictedItems[0].nextDate, offsetDate(today(), 13));
  assert.equal(profile.predictedItems[0].quotes.length, 0);
  app.addQuote(profile.id, profile.predictedItems[0].key, '手動通路', 100, 10);
  app.purchase(profile.id, profile.predictedItems[0].key, app.profile.predictedItems[0].quotes[0].id, profile.accounts[0].id);
  assert.equal(analyze(app.profile).balance, 890);
  assert.equal(analyze(app.profile).totalSavings, 15);
  assert.equal(analyze(app.profile).frequentMerchant[0], '自選商店');
});

test('resetting New User preserves the updated demo profile and device selection', () => {
  const storage = new MemoryStorage();
  const app = new AppContext(storage);
  app.addCard('new-user', { name: '我的卡片', lastFour: '1234', network: 'Visa', limit: 10000, openingUsed: 1500 });
  app.switchDevice('mobile');
  app.switchAccount('demo');
  app.sendQuestion('demo', '預測');
  app.switchAccount('new-user');
  app.reset('new-user');
  const reloaded = new AppContext(storage);
  assert.equal(reloaded.deviceMode, 'mobile');
  assert.equal(reloaded.currentAccountId, 'new-user');
  assert.deepEqual(reloaded.profile, freshProfile('new-user'));
  assert.deepEqual(reloaded.accountProfiles.demo.questions, ['預測']);
});
