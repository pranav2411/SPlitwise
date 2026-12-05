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

export type Category = (typeof CATEGORIES)[number];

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

export interface Expense {
  id: string;
  groupId: string;
  createdBy: string;
  title: string;
  merchant?: string | null;
  amountCents: number;
  currency: string;
  category: Category;
  expenseDate: string; // YYYY-MM-DD
  paidByMemberId: string;
  receiptPath?: string | null;
  receiptMime?: string | null;
  receiptUrl?: string | null; // resolved signed url or data url
  aiParsed: boolean;
  notes?: string | null;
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
