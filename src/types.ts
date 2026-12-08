export const CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Utilities',
  'Shopping',
  'Entertainment',
  'Travel',
  'Health',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Gift',
  'Salary / Stipend',
  'Refund',
  'Cashback',
  'Freelance',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number] | (typeof INCOME_CATEGORIES)[number];

export type EntryType = 'expense' | 'income';

export type SplitMode = 'equal' | 'exact' | 'percentage';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
}

export interface Group {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
}

export interface GroupMember {
  id: string;
  groupId: string;
  userId?: string | null;
  name: string;
  email?: string | null;
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  memberId: string;
  amountCents: number;
  percentage?: number | null;
}

export interface ExpensePayer {
  id: string;
  expenseId: string;
  memberId: string;
  amountCents: number;
}

export interface Expense {
  id: string;
  groupId: string;
  createdBy: string;
  entryType: EntryType;
  title: string;
  merchant?: string | null;
  amountCents: number;
  currency: string;
  category: Category;
  expenseDate: string; // YYYY-MM-DD
  paidByMemberId: string;
  payers?: ExpensePayer[];
  receiptPath?: string | null;
  receiptMime?: string | null;
  receiptUrl?: string | null; // resolved signed url or data url
  aiParsed: boolean;
  notes?: string | null;
  isEmi?: boolean;
  emiMonthlyAmountCents?: number | null;
  emiTotalMonths?: number | null;
  emiPaidCount?: number | null;
  emiLastPaidMonth?: string | null; // YYYY-MM
  emiDueDay?: number | null; // 1-31 day of month
  createdAt: string;
  splits: ExpenseSplit[];
}

export interface Settlement {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
  note?: string | null;
  settledAt: string;
}

export interface SavingsAccount {
  id: string;
  userId: string;
  name: string;
  currency: string;
  targetCents?: number | null;
  createdAt: string;
}

export interface SavingsTransaction {
  id: string;
  accountId: string;
  userId: string;
  type: 'deposit' | 'withdraw';
  amountCents: number;
  reason?: string | null;
  txDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface ParsedReceipt {
  title: string | null;
  merchant: string | null;
  amount: number | null;
  currency: string | null;
  date: string | null;
  category: Category | null;
  notes: string | null;
}

export interface BalanceEdge {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
}
