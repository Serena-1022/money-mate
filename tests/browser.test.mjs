import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';
import { preview } from '../scripts/serve.mjs';
import { today } from '../dist/mockData.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.MONEY_MATE_PLAYWRIGHT ?? 'playwright');
const key = 'money-mate:accounts';

test('MONEY Mate Chromium acceptance', async t => {
  const server = preview();
  await once(server, 'listening');
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.MONEY_MATE_CHROMIUM || undefined,
    headless: true,
  });
  t.after(() => browser.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1440, height: 1030 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  const account = page.getByRole('combobox', { name: 'Account Switcher' });
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const nav = label => page.locator('.sidebar:visible, .bottom-nav:visible').getByRole('button', { name: label, exact: true }).click();
  const openShop = () => nav('智慧採購');
  const field = (name, value) => page.locator(`#dialog [name="${name}"]`).fill(value);
  const button = name => page.getByRole('button', { name, exact: true });
  const value = name => page.getByTestId(name).textContent();
  const number = text => Number(text.replace(/[^0-9]/g, ''));
  const initial = await read();
  const baseCount = initial.demo.transactions.length;
  const baseBalance = initial.demo.accounts.reduce((sum, bank) => sum + bank.balance, 0);
  let desktopPayment;
  let newBeforeReset;
  let analysisBefore;

  async function buy(quoteIndex = 0) {
    await page.getByRole('button', { name: '選擇報價', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: '確認採購' });
    assert.ok(await dialog.isVisible());
    await dialog.getByLabel('通路報價').selectOption({ index: quoteIndex });
    const total = number(await value('purchase-total'));
    await dialog.getByRole('button', { name: '確認付款' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.match(await page.getByRole('status').textContent(), /採購完成/);
    return total;
  }

  await t.test('1. New User shows zeros, empty collections and empty AI', async () => {
    assert.equal(await account.inputValue(), 'new-user');
    for (const name of ['balance', 'spending', 'savings']) assert.equal(await value(name), 'NT$ 0');
    assert.equal(await value('utilization'), '0%');
    assert.equal(await value('count'), '0');
    assert.ok(await page.getByText('Start building your financial profile.', { exact: true }).isVisible());
    for (const name of ['accounts', 'cards', 'transactions', 'predictedItems', 'completedOrders', 'subscriptions', 'contacts']) assert.deepEqual(initial['new-user'][name], []);
  });

  await t.test('2. Demo switches every page to the populated profile', async () => {
    await account.selectOption('demo');
    assert.equal(number(await value('balance')), baseBalance);
    assert.equal(number(await value('count')), baseCount);
    analysisBefore = await page.getByTestId('profile-analysis').textContent();
    await nav('信用卡');
    assert.equal(await page.locator('.card-face').count(), 3);
    await nav('交易紀錄');
    assert.equal(await page.locator('.transaction').count(), baseCount);
    await nav('訂閱管理');
    assert.equal(await page.locator('main .row').count(), 4);
    await nav('轉帳聯絡人');
    assert.equal(await page.locator('main .row').count(), 5);
    await openShop();
    assert.equal(await page.locator('.product').count(), 5);
    assert.equal(await page.locator('.quotes li').count(), 15);
  });

  await t.test('3. Desktop purchase updates payment, transactions, order and savings', async () => {
    desktopPayment = await buy();
    const saved = (await read()).demo;
    assert.equal(saved.transactions.length, baseCount + 1);
    assert.equal(saved.accounts[0].balance, initial.demo.accounts[0].balance - desktopPayment);
    assert.equal(saved.completedOrders.length, initial.demo.completedOrders.length + 1);
    assert.equal(saved.completedOrders[0].paid, desktopPayment);
    assert.equal(saved.transactions.find(tx => tx.id === saved.completedOrders[0].transactionId).amount, desktopPayment);
    await nav('總覽');
    assert.equal(number(await value('balance')), baseBalance - desktopPayment);
    assert.equal(number(await value('savings')), saved.completedOrders.reduce((sum, order) => sum + Math.max(0, order.referencePrice - order.paid), 0));
  });

  await t.test('4. New User is untouched and does not display Demo records', async () => {
    await account.selectOption('new-user');
    assert.equal(await value('count'), '0');
    assert.deepEqual((await read())['new-user'], initial['new-user']);
    await nav('信用卡');
    assert.equal(await page.locator('.card-face').count(), 0);
    await nav('總覽');
  });

  await t.test('5. Adding a New User transaction refreshes Dashboard and AI', async () => {
    await button('Add Transaction').click();
    await field('merchant', '新帳號咖啡');
    await field('category', '咖啡');
    await field('amount', '177');
    await button('儲存交易').click();
    assert.equal(await value('count'), '1');
    assert.equal(await value('spending'), 'NT$ 177');
    assert.match(await page.getByTestId('profile-analysis').textContent(), /咖啡.*177/);
    assert.match(await page.getByTestId('profile-analysis').textContent(), /收支資料量不足/);
  });

  await t.test('6. Browser refresh preserves selection and operations for both profiles', async () => {
    const before = await read();
    await page.reload();
    assert.equal(await account.inputValue(), 'new-user');
    assert.deepEqual(await read(), before);
    assert.equal(await value('spending'), 'NT$ 177');
    await account.selectOption('demo');
    assert.equal(number(await value('count')), baseCount + 1);
  });

  await t.test('7. Switching devices uses a real mobile layout and preserves all data', async () => {
    const before = await read();
    await button('Mobile App').click();
    const frame = await page.locator('.app-shell').boundingBox();
    assert.deepEqual([frame.width, frame.height], [390, 844]);
    assert.equal(Math.round(frame.x * 2 + frame.width), 1440);
    assert.ok(await page.locator('.bottom-nav').isVisible());
    assert.equal(await page.locator('.sidebar').isVisible(), false);
    assert.equal(await page.locator('.dashboard-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1);
    assert.deepEqual(await read(), before);
    await button('Desktop').click();
    assert.ok(await page.locator('.sidebar').isVisible());
    assert.equal(await page.locator('.dashboard-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 2);
    assert.deepEqual(await read(), before);
  });

  await t.test('8. A second purchase works within the mobile UI and survives refresh', async () => {
    await button('Mobile App').click();
    await openShop();
    const mobilePaid = await buy(1);
    const saved = (await read()).demo;
    assert.equal(saved.transactions.length, baseCount + 2);
    assert.equal(saved.accounts[0].balance, initial.demo.accounts[0].balance - desktopPayment - mobilePaid);
    await page.reload();
    assert.equal(await account.inputValue(), 'demo');
    assert.ok(await page.locator('.bottom-nav').isVisible());
    assert.equal(number(await value('balance')), baseBalance - desktopPayment - mobilePaid);
  });

  await t.test('9. Reset Demo restores only Demo data', async () => {
    newBeforeReset = (await read())['new-user'];
    await page.locator('.phone-header').getByRole('button', { name: '設定' }).click();
    await button('Reset Demo').click();
    await button('確認重置').click();
    assert.deepEqual((await read()).demo, initial.demo);
    assert.deepEqual((await read())['new-user'], newBeforeReset);
    await account.selectOption('new-user');
    assert.equal(await value('spending'), 'NT$ 177');
  });

  await t.test('10. AI uses the selected account and recalculates when records change', async () => {
    await nav('AI 助理');
    await button('我花最多的是什麼？').click();
    assert.match(await page.locator('.answer').last().textContent(), /1 筆交易.*177/);
    await account.selectOption('demo');
    assert.equal(await page.locator('.answer').count(), 0);
    await button('我花最多的是什麼？').click();
    assert.match(await page.locator('.answer').last().textContent(), new RegExp(`根據目前帳號的 ${baseCount} 筆交易`));
    assert.equal(await page.getByTestId('profile-analysis').textContent(), analysisBefore);
    await openShop();
    await buy();
    await nav('AI 助理');
    assert.match(await page.locator('.answer').last().textContent(), new RegExp(`根據目前帳號的 ${baseCount + 1} 筆交易`));
    await button('下次什麼時候補貨？').click();
    assert.match(await page.locator('.answer').last().textContent(), /天購買一次/);
    await account.selectOption('new-user');
    assert.equal(await page.locator('.answer').count(), 1);
    assert.match(await page.locator('.answer').last().textContent(), /1 筆交易.*177/);
  });

  await t.test('Mobile bank connect, JSON import, Add Card and both reset actions work', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await nav('總覽');
    await button('Connect Bank Account').click();
    await field('institution', '台灣測試銀行');
    await field('name', '生活帳本');
    await field('balance', '6150');
    await button('連結帳戶').click();
    await page.getByRole('dialog', { name: 'Connect Bank Account' }).waitFor({ state: 'hidden' });
    assert.equal(await value('balance'), 'NT$ 6,150');
    await button('Import Financial Data').click();
    const date = today();
    await page.locator('#dialog input[type="file"]').setInputFiles({
      name: 'test.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{ merchant: '小食堂', amount: 82, category: '餐飲', kind: 'expense', date }])),
    });
    await button('匯入交易').click();
    await page.getByRole('dialog', { name: 'Import Financial Data' }).waitFor({ state: 'hidden' });
    assert.equal(await value('spending'), 'NT$ 259');
    await nav('信用卡');
    await button('Add Card').click();
    await field('name', '自用卡');
    await field('lastFour', '1122');
    await field('limit', '10000');
    await field('used', '2200');
    await button('儲存卡片').click();
    assert.equal(await page.locator('.card-face').count(), 1);
    await nav('總覽');
    assert.equal(await value('utilization'), '22.0%');
    const demoBefore = (await read()).demo;
    await page.locator('.phone-header').getByRole('button', { name: '設定' }).click();
    await button('Reset New User').click();
    await button('確認重置').click();
    assert.deepEqual((await read())['new-user'], initial['new-user']);
    assert.deepEqual((await read()).demo, demoBefore);
  });

  assert.deepEqual(errors, []);
});
