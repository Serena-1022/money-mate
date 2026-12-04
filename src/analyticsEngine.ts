import { DAY, offsetDate, today } from './mockData.js';
import type { AccountProfile, Card, Quote, Transaction, PredictedItem } from './types.js';

export const money = (amount: number) => `NT$ ${new Intl.NumberFormat('en-TW').format(amount)}`;
export const quoteTotal = (quote: Quote) => quote.price + quote.shipping;
export const savings = (reference: number, paid: number) => Math.max(reference - paid, 0);
export const cardUsed = (card: Card, transactions: Transaction[]) =>
  card.openingUsed + transactions.filter(tx => tx.cardId === card.id && tx.kind === 'expense').reduce((sum, tx) => sum + tx.amount, 0);

function groupedExpenses(expenses: Transaction[], field: 'category' | 'merchant') {
  const totals = new Map<string, number>();
  for (const tx of expenses) totals.set(tx[field], (totals.get(tx[field]) ?? 0) + tx.amount);
  return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function predict(profile: AccountProfile, expenses: Transaction[]): PredictedItem[] {
  const products = new Map<string, Transaction[]>();
  for (const tx of expenses) {
    if (!tx.product || tx.date > today()) continue;
    const key = tx.product.normalize('NFKC').trim().toLowerCase();
    const group = products.get(key) ?? [];
    group.push(tx);
    products.set(key, group);
  }
  const results = [];
  for (const [key, purchases] of products) {
    purchases.sort((a, b) => a.date.localeCompare(b.date));
    const dates = [...new Set(purchases.map(tx => tx.date))];
    if (dates.length < 3) continue;
    const latest = purchases.at(-1);
    const interval = Math.round((Date.parse(dates.at(-1)) - Date.parse(dates[0])) / DAY / (dates.length - 1));
    const quotes = Object.hasOwn(profile.quoteCatalog, key) ? profile.quoteCatalog[key] : [];
    results.push({
      key, name: latest.product, purchaseIntervalDays: interval, nextDate: offsetDate(latest.date, interval),
      referencePrice: Math.round(purchases.reduce((sum, tx) => sum + tx.amount, 0) / purchases.length),
      purchases: purchases.length, quotes: [...quotes].sort((a, b) => quoteTotal(a) - quoteTotal(b)),
    });
  }
  return results.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

export function analyze(profile: AccountProfile) {
  const { accounts, cards, transactions, completedOrders } = profile;
  const expenses = transactions.filter(tx => tx.kind === 'expense');
  const income = transactions.filter(tx => tx.kind === 'income').reduce((sum, tx) => sum + tx.amount, 0);
  const spending = expenses.reduce((sum, tx) => sum + tx.amount, 0);
  const balance = accounts.reduce((sum, account) => sum + account.balance, 0);
  const totalSavings = completedOrders.reduce((sum, order) => sum + savings(order.referencePrice, order.paid), 0);
  const limit = cards.reduce((sum, card) => sum + card.limit, 0);
  const used = cards.reduce((sum, card) => sum + cardUsed(card, transactions), 0);
  const categories = groupedExpenses(expenses, 'category');
  const merchantVisits = new Map<string, number>();
  for (const tx of expenses) merchantVisits.set(tx.merchant, (merchantVisits.get(tx.merchant) ?? 0) + 1);
  const frequentMerchant = [...merchantVisits].filter(([, visits]) => visits > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const utilization = limit ? 100 * used / limit : 0;
  const hasHealthData = new Set(transactions.filter(tx => tx.kind !== 'transfer').map(tx => tx.date)).size >= 3 && income > 0 && spending > 0;
  const monthly = Array.from({ length: 6 }, (_, index) => {
    const now = new Date(`${today()}T00:00:00Z`);
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
    const key = date.toISOString().slice(0, 7);
    return { key, label: `${date.getUTCMonth() + 1}月`, amount: expenses.filter(tx => tx.date.startsWith(key)).reduce((sum, tx) => sum + tx.amount, 0) };
  });
  return {
    balance, spending, totalSavings, utilization, used, limit, income, monthly, categories, frequentMerchant,
    count: transactions.length, predictedItems: predict(profile, expenses),
    health: hasHealthData ? (income >= spending ? '記錄期間收入覆蓋支出' : '記錄期間支出高於收入') : null,
    monthlySubscriptions: profile.subscriptions.filter(sub => sub.active).reduce((sum, sub) => sum + sub.cost, 0),
  };
}

export function answerQuestion(question: string, analysis: ReturnType<typeof analyze>) {
  if (/餘額|balance/i.test(question)) return `目前帳戶合計餘額為 ${money(analysis.balance)}。`;
  if (!analysis.count) return 'Start building your financial profile. Connect your account to unlock AI insights.';
  if (/訂閱|subscription/i.test(question)) return `目前啟用中的每月訂閱合計 ${money(analysis.monthlySubscriptions)}。`;
  if (/補貨|預測|購買|forecast/i.test(question)) return analysis.predictedItems.length
    ? analysis.predictedItems.slice(0, 3).map(item => `${item.name}約每 ${item.purchaseIntervalDays} 天購買一次，推估日期 ${item.nextDate}。`).join(' ')
    : '同一商品累積至少三個不同購買日後，就能估計下次購買日。';
  if (/省|saving/i.test(question)) return `已完成訂單與歷史參考價相比，累計節省 ${money(analysis.totalSavings)}。`;
  if (/卡|credit/i.test(question)) return `信用額度共 ${money(analysis.limit)}，已用 ${money(analysis.used)}，使用率 ${analysis.utilization.toFixed(1)}%。`;
  if (/健康|health/i.test(question)) return analysis.health ?? '需要至少三個有收支紀錄的日期，且同時有收入與支出，才會提供收支摘要。';
  const largest = analysis.categories[0];
  return `根據目前帳號的 ${analysis.count} 筆交易，累計支出 ${money(analysis.spending)}。${largest ? `金額最高的類別是${largest[0]}（${money(largest[1])}）。` : ''}${analysis.frequentMerchant ? `最常光顧${analysis.frequentMerchant[0]}（${analysis.frequentMerchant[1]} 次）。` : ''}`;
}
