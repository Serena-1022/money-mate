export type AccountId = 'new-user' | 'demo';
export type DeviceMode = 'desktop' | 'mobile';
export type Transaction = {
  id: string;
  date: string;
  merchant: string;
  category: string;
  amount: number;
  kind: 'expense' | 'income' | 'transfer';
  product?: string;
  bankId?: string;
  cardId?: string;
};
export type BankAccount = { id: string; name: string; institution: string; balance: number };
export type Card = { id: string; name: string; network: string; lastFour: string; limit: number; openingUsed: number };
export type Quote = { id: string; merchant: string; price: number; shipping: number };
export type PredictedItem = {
  key: string;
  name: string;
  purchaseIntervalDays: number;
  nextDate: string;
  referencePrice: number;
  purchases: number;
  quotes: Quote[];
};
export type CompletedOrder = {
  id: string;
  date: string;
  product: string;
  merchant: string;
  paid: number;
  referencePrice: number;
  transactionId: string;
};
export type AccountProfile = {
  id: AccountId;
  user: { id: AccountId; name: string; accountType: 'new' | 'demo' };
  accounts: BankAccount[];
  cards: Card[];
  transactions: Transaction[];
  predictedItems: PredictedItem[];
  completedOrders: CompletedOrder[];
  subscriptions: { id: string; name: string; cost: number; renewalDate: string; active: boolean }[];
  contacts: { id: string; name: string; bank: string }[];
  authorizations: { bankId: string; source: 'statement'; date: string }[];
  questions: string[];
  quoteCatalog: Record<string, Quote[]>;
};
