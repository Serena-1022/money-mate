import { analyze, cardUsed, quoteTotal } from './analyticsEngine.js';
import { freshProfile, today } from './mockData.js';
import type { AccountId, AccountProfile, DeviceMode, Transaction } from './types.js';

export const STORAGE = { profiles: 'money-mate:accounts', active: 'money-mate:active-account', mode: 'money-mate:device-mode' };
const accountIds: AccountId[] = ['new-user', 'demo'];
const isAccountId = (value: unknown): value is AccountId => value === 'new-user' || value === 'demo';
const byDate = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date);
const newId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');

function readProfiles(storage: Storage): Record<AccountId, AccountProfile> {
  let saved;
  try { saved = JSON.parse(storage.getItem(STORAGE.profiles) ?? 'null'); } catch { saved = null; }
  return Object.fromEntries(accountIds.map(id => {
    const defaults = freshProfile(id);
    const candidate = saved?.[id];
    if (candidate?.id !== id) return [id, defaults];
    const arrays = Object.entries(defaults).filter(([, value]) => Array.isArray(value));
    const valid = arrays.every(([key]) => candidate[key] === undefined || Array.isArray(candidate[key]));
    return [id, valid ? { ...defaults, ...candidate, user: defaults.user, predictedItems: [] } : defaults];
  }));
}

type TransactionEntry = Omit<Transaction, 'id'>;
type BankEntry = { name: string; institution: string; balance: number };

export function validateTransaction(input: unknown): TransactionEntry {
  const entry = input as Partial<TransactionEntry>;
  if (!entry || typeof entry.merchant !== 'string' || !entry.merchant.trim() || typeof entry.category !== 'string' || !entry.category.trim()) {
    throw Error('每一筆交易都需要交易對象與類別。');
  }
  if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) throw Error('交易金額須為正整數。');
  if (entry.kind !== 'expense' && entry.kind !== 'income') throw Error('交易類型必須是 expense 或 income。');
  const parsed = typeof entry.date === 'string' ? new Date(entry.date) : null;
  if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== entry.date || entry.date > today()) throw Error('請輸入有效且不晚於今天的日期（YYYY-MM-DD）。');
  if (entry.product !== undefined && typeof entry.product !== 'string') throw Error('商品名稱須為文字。');
  const { date, kind, amount } = entry;
  return { date, kind, amount, merchant: entry.merchant.trim(), category: entry.category.trim(), product: entry.product?.normalize('NFKC').trim() || undefined };
}

export class AppContext {
  storage: Storage;
  currentAccountId: AccountId;
  accountProfiles: Record<AccountId, AccountProfile>;
  deviceMode: DeviceMode;

  constructor(storage: Storage) {
    this.storage = storage;
    const active = storage.getItem(STORAGE.active);
    this.currentAccountId = isAccountId(active) ? active : 'new-user';
    this.accountProfiles = readProfiles(storage);
    this.deviceMode = storage.getItem(STORAGE.mode) === 'mobile' ? 'mobile' : 'desktop';
    if (!storage.getItem(STORAGE.profiles)) storage.setItem(STORAGE.profiles, JSON.stringify(this.accountProfiles));
  }

  get profile() {
    const profile = this.accountProfiles[this.currentAccountId];
    return { ...profile, predictedItems: analyze(profile).predictedItems };
  }

  switchAccount(id: AccountId) {
    if (!isAccountId(id)) return;
    this.storage.setItem(STORAGE.active, id);
    this.reloadProfiles();
    this.currentAccountId = id;
  }

  reloadProfiles() {
    this.accountProfiles = readProfiles(this.storage);
  }

  switchDevice(mode: DeviceMode) {
    if (mode !== 'desktop' && mode !== 'mobile') return;
    this.storage.setItem(STORAGE.mode, mode);
    this.deviceMode = mode;
  }

  update(id: AccountId, apply: (profile: AccountProfile) => void) {
    if (id !== this.currentAccountId) throw Error('目前帳號已變更，請重新開啟操作。');
    const latest = readProfiles(this.storage);
    const profile = latest[id];
    apply(profile);
    profile.transactions.sort(byDate);
    this.storage.setItem(STORAGE.profiles, JSON.stringify(latest));
    this.accountProfiles = latest;
  }

  reset(id: AccountId) {
    this.update(id, profile => Object.assign(profile, freshProfile(id)));
  }

  connectBank(id: AccountId, input: BankEntry, statement: unknown[] = []) {
    if (!input.name.trim() || !input.institution.trim() || !Number.isSafeInteger(input.balance)) throw Error('請填寫銀行、帳戶名稱和有效餘額。');
    const bankId = newId();
    const rows = statement.map(validateTransaction);
    this.update(id, profile => {
      profile.accounts.push({ id: bankId, name: input.name.trim(), institution: input.institution.trim(), balance: input.balance });
      profile.authorizations.push({ bankId, source: 'statement', date: today() });
      profile.transactions.push(...rows.map(tx => ({ ...tx, id: newId(), bankId })));
    });
  }

  importTransactions(id: AccountId, input: unknown, bankId?: string) {
    if (!Array.isArray(input) || !input.length || input.length > 5000) throw Error('請選擇含 1 至 5,000 筆交易的 JSON 陣列。');
    const rows = input.map(validateTransaction);
    this.update(id, profile => {
      if (bankId && !profile.accounts.some(bank => bank.id === bankId)) throw Error('找不到指定帳戶。');
      profile.transactions.push(...rows.map(tx => ({ ...tx, id: newId(), bankId })));
    });
  }

  addCard(id: AccountId, card: Omit<AccountProfile['cards'][number], 'id'>) {
    if (!card.name.trim() || !/^\d{4}$/.test(card.lastFour) || !Number.isSafeInteger(card.limit) || card.limit <= 0 ||
        !Number.isSafeInteger(card.openingUsed) || card.openingUsed < 0) throw Error('請確認卡名、後四碼、總額度與已用額度。');
    this.update(id, profile => profile.cards.push({ ...card, name: card.name.trim(), id: newId() }));
  }

  addTransaction(id: AccountId, input: TransactionEntry) {
    const tx = validateTransaction(input);
    this.update(id, profile => {
      const bank = profile.accounts.find(account => account.id === input.bankId);
      const card = profile.cards.find(candidate => candidate.id === input.cardId);
      if ((input.bankId && !bank) || (input.cardId && !card) || (bank && card)) throw Error('請重新選擇扣款來源。');
      if (card && (tx.kind !== 'expense' || cardUsed(card, profile.transactions) + tx.amount > card.limit)) throw Error('信用卡只能記錄支出，且須有足夠可用額度。');
      if (bank) {
        const balance = bank.balance + (tx.kind === 'income' ? tx.amount : -tx.amount);
        if (balance < 0 || !Number.isSafeInteger(balance)) throw Error('餘額不足或交易金額超出可記錄範圍。');
        bank.balance = balance;
      }
      profile.transactions.push({ ...tx, id: newId(), bankId: bank?.id, cardId: card?.id });
    });
  }

  addQuote(id: AccountId, key: string, merchant: string, price: number, shipping: number) {
    if (!merchant.trim() || !Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(shipping) || shipping < 0 || !Number.isSafeInteger(price + shipping)) throw Error('請填寫通路、有效商品價格及運費。');
    this.update(id, profile => {
      if (!analyze(profile).predictedItems.some(item => item.key === key)) throw Error('找不到指定預測商品。');
      const quotes = Object.hasOwn(profile.quoteCatalog, key) ? profile.quoteCatalog[key] : [];
      Object.defineProperty(profile.quoteCatalog, key, {
        value: [...quotes, { id: newId(), merchant: merchant.trim(), price, shipping }],
        enumerable: true, configurable: true, writable: true,
      });
    });
  }

  purchase(id: AccountId, key: string, quoteId: string, bankId: string) {
    this.update(id, profile => {
      const item = analyze(profile).predictedItems.find(candidate => candidate.key === key);
      const quote = item?.quotes.find(candidate => candidate.id === quoteId);
      const account = profile.accounts.find(bank => bank.id === bankId);
      if (!item || !quote || !account) throw Error('報價或帳戶已變更，請重新選擇。');
      const paid = quoteTotal(quote);
      if (account.balance < paid) throw Error('所選帳戶餘額不足。');
      const transactionId = newId();
      const date = today();
      account.balance -= paid;
      profile.transactions.push({
        id: transactionId, date, kind: 'expense', amount: paid, bankId,
        merchant: quote.merchant, category: '商品採購', product: item.name,
      });
      profile.completedOrders.unshift({
        id: newId(), date, product: item.name, merchant: quote.merchant,
        paid, referencePrice: item.referencePrice, transactionId,
      });
    });
  }

  transfer(id: AccountId, bankId: string, contactId: string, amount: number) {
    this.update(id, profile => {
      const bank = profile.accounts.find(account => account.id === bankId);
      const contact = profile.contacts.find(candidate => candidate.id === contactId);
      if (!bank || !contact || !Number.isSafeInteger(amount) || amount <= 0 || amount > bank.balance) throw Error('請確認聯絡人、付款帳戶及可用餘額。');
      bank.balance -= amount;
      profile.transactions.push({
        id: newId(), kind: 'transfer', date: today(), amount, bankId, merchant: contact.name, category: '轉帳',
      });
    });
  }

  sendQuestion(id: AccountId, question: string) {
    if (!question.trim()) return;
    this.update(id, profile => profile.questions.push(question.trim().slice(0, 500)));
  }

  toggleSubscription(id: AccountId, subscriptionId: string) {
    this.update(id, profile => {
      const sub = profile.subscriptions.find(candidate => candidate.id === subscriptionId);
      if (!sub) throw Error('找不到指定訂閱。');
      sub.active = !sub.active;
    });
  }
}
