import type { AccountProfile, AccountId, Transaction } from './types.js';

export const EMPTY_USER_STATE: AccountProfile = {
  id: 'new-user',
  user: { id: 'new-user', name: 'New User', accountType: 'new' },
  accounts: [],
  cards: [],
  transactions: [],
  predictedItems: [],
  completedOrders: [],
  subscriptions: [],
  contacts: [],
  authorizations: [],
  questions: [],
  quoteCatalog: {},
};

export const DAY = 86400000;
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
export const offsetDate = (date: string, offset: number) =>
  new Date(Date.parse(date) + offset * DAY).toISOString().slice(0, 10);

const demoDate = today();
const products = [
  { name: '精品咖啡豆', category: '餐飲', days: [87, 60, 32, 5], prices: [590, 560, 580, 550], merchants: ['微光咖啡', '微光咖啡', '晨光選物', '微光咖啡'], offers: [449, 480, 539] },
  { name: '燕麥奶', category: '日常採買', days: [66, 46, 27, 8], prices: [318, 330, 320, 330], merchants: ['全聯', '全聯', '家樂福', '全聯'], offers: [249, 269, 299] },
  { name: '洗衣膠囊', category: '居家用品', days: [120, 82, 45, 10], prices: [465, 469, 455, 460], merchants: ['家樂福', '全聯', '家樂福', '家樂福'], offers: [369, 395, 420] },
  { name: '保濕防曬乳', category: '保養', days: [130, 90, 50, 11], prices: [640, 630, 620, 650], merchants: ['康是美', '屈臣氏', '康是美', '康是美'], offers: [499, 519, 560] },
  { name: '低敏貓飼料', category: '寵物', days: [101, 70, 39, 9], prices: [1190, 1160, 1090, 1150], merchants: ['寵物公園', '寵物公園', '毛孩日常', '寵物公園'], offers: [949, 999, 1030] },
];

const orderHistory = [
  { id: 'order-1', date: offsetDate(demoDate, -39), merchant: '毛孩日常', product: '低敏貓飼料', paid: 1090, referencePrice: 1180, transactionId: 'product-4-2' },
  { id: 'order-2', date: offsetDate(demoDate, -32), merchant: '晨光選物', product: '精品咖啡豆', paid: 580, referencePrice: 620, transactionId: 'product-0-2' },
  { id: 'order-3', date: offsetDate(demoDate, -27), merchant: '家樂福', product: '燕麥奶', paid: 320, referencePrice: 350, transactionId: 'product-1-2' },
];

const recurringPurchases: Transaction[] = products.flatMap((product, index) =>
  product.days.map((day, visit) => ({
    id: `product-${index}-${visit}`,
    date: offsetDate(demoDate, -day),
    merchant: product.merchants[visit],
    category: product.category,
    product: product.name,
    kind: 'expense',
    amount: product.prices[visit],
    ...(orderHistory.some(order => order.transactionId === `product-${index}-${visit}`)
      ? { bankId: 'main' }
      : { cardId: ['daily', 'online', 'travel'][index % 3] }),
  })),
);

const subscriptions = [
  { id: 'spotify', name: 'Spotify Premium', cost: 149, days: 12 },
  { id: 'netflix', name: 'Netflix', cost: 390, days: 17 },
  { id: 'icloud', name: 'iCloud+', cost: 90, days: 21 },
  { id: 'notion', name: 'Notion Plus', cost: 320, days: 26 },
];
const subscriptionCharges: Transaction[] = subscriptions.flatMap(sub => [1, 2, 3].map(month => ({
  id: `${sub.id}-${month}`,
  merchant: sub.name,
  amount: sub.cost,
  date: offsetDate(demoDate, sub.days - 30 * month),
  category: '訂閱',
  kind: 'expense',
  cardId: 'online',
})));

const otherTransactions: Transaction[] = [
  { id: 'mrt', date: offsetDate(demoDate, -1), merchant: '台北捷運', category: '交通', amount: 480, kind: 'expense', cardId: 'travel' },
  { id: 'lunch', date: offsetDate(demoDate, -2), merchant: '小巷食堂', category: '餐飲', amount: 760, kind: 'expense', cardId: 'daily' },
  { id: 'books', date: offsetDate(demoDate, -3), merchant: '誠品書店', category: '生活娛樂', amount: 980, kind: 'expense', cardId: 'online' },
  { id: 'rent', date: offsetDate(demoDate, -6), merchant: '公寓租金', category: '居家用品', amount: 16800, kind: 'expense', bankId: 'main' },
  ...[4, 34, 65, 95].map((days): Transaction => ({
    id: `salary-${days}`, date: offsetDate(demoDate, -days), merchant: '薪資入帳', category: '收入', amount: 54600, kind: 'income', bankId: 'main',
  })),
];

const transactions = [...recurringPurchases, ...subscriptionCharges, ...otherTransactions].sort((a, b) => b.date.localeCompare(a.date));
const accounts = [
  { id: 'main', name: '日常活存', institution: '國泰世華', opening: 32700 },
  { id: 'saving', name: '緊急預備金', institution: '台新銀行', opening: 80000 },
  { id: 'digital', name: '數位存款', institution: '玉山銀行', opening: 24800 },
].map(({ opening, ...bank }) => ({
  ...bank,
  balance: transactions.filter(tx => tx.bankId === bank.id).reduce((sum, tx) => sum + tx.amount * (tx.kind === 'income' ? 1 : -1), opening),
}));

export const DEMO_USER_STATE: AccountProfile = {
  ...structuredClone(EMPTY_USER_STATE),
  id: 'demo',
  user: { id: 'demo', name: 'Demo Account', accountType: 'demo' },
  accounts,
  cards: [
    { id: 'daily', name: 'CUBE 卡', network: 'Visa', lastFour: '4826', limit: 65000, openingUsed: 4800 },
    { id: 'online', name: '@GoGo 卡', network: 'Mastercard', lastFour: '1198', limit: 48000, openingUsed: 2800 },
    { id: 'travel', name: '雙幣卡', network: 'Visa', lastFour: '6053', limit: 52000, openingUsed: 3900 },
  ],
  transactions,
  completedOrders: orderHistory,
  subscriptions: subscriptions.map(({ days, ...sub }) => ({ ...sub, renewalDate: offsetDate(demoDate, days), active: true })),
  contacts: [
    { id: 'yi', name: '林怡君', bank: '國泰世華' },
    { id: 'wei', name: '陳柏瑋', bank: '玉山銀行' },
    { id: 'ling', name: '許語玲', bank: '台新銀行' },
    { id: 'jie', name: '王俊傑', bank: '第一銀行' },
    { id: 'yu', name: '江佳妤', bank: '永豐銀行' },
  ],
  authorizations: accounts.map(bank => ({ bankId: bank.id, source: 'statement', date: offsetDate(demoDate, -135) })),
  quoteCatalog: Object.fromEntries(products.map(product => [
    product.name,
    product.offers.map((price, index) => ({
      id: `quote-${index + 1}`, merchant: ['木禾生活', '日常補給站', '島嶼購物'][index], price, shipping: index === 1 ? 35 : 0,
    })),
  ])),
};

export const freshProfile = (id: AccountId) => structuredClone(id === 'demo' ? DEMO_USER_STATE : EMPTY_USER_STATE);
