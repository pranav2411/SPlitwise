import type {
  Expense,
  Group,
  GroupMember,
  SavingsAccount,
  SavingsTransaction,
  Settlement,
  UserProfile,
} from '../types';

export interface LocalLedgerState {
  profile: UserProfile;
  groups: Group[];
  members: GroupMember[];
  expenses: Expense[];
  settlements: Settlement[];
  savingsAccounts?: SavingsAccount[];
  savingsTransactions?: SavingsTransaction[];
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function createSeedData(): LocalLedgerState {
  const userId = 'demo-user';
  const group1Id = 'grp-apartment';
  const group2Id = 'grp-personal';

  const mYouApt = 'mem-you-apt';
  const mAarav = 'mem-aarav';
  const mMaya = 'mem-maya';
  const mYouPersonal = 'mem-you-personal';

  return {
    profile: {
      id: userId,
      email: 'you@ledger.app',
      displayName: 'You',
    },
    groups: [
      {
        id: group2Id,
        name: 'Personal',
        createdBy: userId,
        createdAt: new Date().toISOString(),
      },
      {
        id: group1Id,
        name: 'Apartment 4B',
        createdBy: userId,
        createdAt: new Date().toISOString(),
      },
    ],
    members: [
      { id: mYouApt, groupId: group1Id, userId, name: 'You', email: 'you@ledger.app' },
      { id: mAarav, groupId: group1Id, name: 'Aarav', email: 'aarav@example.com' },
      { id: mMaya, groupId: group1Id, name: 'Maya', email: 'maya@example.com' },
      { id: mYouPersonal, groupId: group2Id, userId, name: 'You', email: 'you@ledger.app' },
    ],
    expenses: [
      {
        id: 'exp-1',
        groupId: group1Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'Weekly Groceries',
        merchant: 'Nature’s Basket',
        amountCents: 246000,
        currency: 'INR',
        category: 'Groceries',
        expenseDate: isoDateDaysAgo(2),
        paidByMemberId: mYouApt,
        aiParsed: true,
        notes: 'Fruits, oat milk, coffee beans, bread',
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-1', expenseId: 'exp-1', memberId: mYouApt, amountCents: 82000 },
          { id: 'sp-2', expenseId: 'exp-1', memberId: mAarav, amountCents: 82000 },
          { id: 'sp-3', expenseId: 'exp-1', memberId: mMaya, amountCents: 82000 },
        ],
      },
      {
        id: 'exp-2',
        groupId: group1Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'Electricity Bill',
        merchant: 'BESCOM',
        amountCents: 189000,
        currency: 'INR',
        category: 'Utilities',
        expenseDate: isoDateDaysAgo(5),
        paidByMemberId: mAarav,
        aiParsed: false,
        notes: 'November cycle',
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-4', expenseId: 'exp-2', memberId: mYouApt, amountCents: 63000 },
          { id: 'sp-5', expenseId: 'exp-2', memberId: mAarav, amountCents: 63000 },
          { id: 'sp-6', expenseId: 'exp-2', memberId: mMaya, amountCents: 63000 },
        ],
      },
      {
        id: 'exp-3',
        groupId: group1Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'Friday Thai Dinner',
        merchant: 'Nara Thai',
        amountCents: 315000,
        currency: 'INR',
        category: 'Food & Dining',
        expenseDate: isoDateDaysAgo(9),
        paidByMemberId: mYouApt,
        aiParsed: true,
        notes: 'Pad Thai, green curry, iced tea',
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-7', expenseId: 'exp-3', memberId: mYouApt, amountCents: 105000 },
          { id: 'sp-8', expenseId: 'exp-3', memberId: mAarav, amountCents: 105000 },
          { id: 'sp-9', expenseId: 'exp-3', memberId: mMaya, amountCents: 105000 },
        ],
      },
      {
        id: 'exp-4',
        groupId: group2Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'Airport Cab',
        merchant: 'Uber',
        amountCents: 94000,
        currency: 'INR',
        category: 'Transport',
        expenseDate: isoDateDaysAgo(14),
        paidByMemberId: mYouPersonal,
        aiParsed: false,
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-10', expenseId: 'exp-4', memberId: mYouPersonal, amountCents: 94000 },
        ],
      },
      {
        id: 'exp-5',
        groupId: group2Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'Pharmacy & Vitamins',
        merchant: 'Apollo Pharmacy',
        amountCents: 68000,
        currency: 'INR',
        category: 'Health',
        expenseDate: isoDateDaysAgo(21),
        paidByMemberId: mYouPersonal,
        aiParsed: false,
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-11', expenseId: 'exp-5', memberId: mYouPersonal, amountCents: 68000 },
        ],
      },
      {
        id: 'exp-6',
        groupId: group2Id,
        createdBy: userId,
        entryType: 'expense',
        title: 'MacBook Pro EMI',
        merchant: 'Apple India',
        amountCents: 14400000,
        currency: 'INR',
        category: 'Shopping',
        expenseDate: isoDateDaysAgo(35),
        paidByMemberId: mYouPersonal,
        aiParsed: false,
        notes: '12-month no-cost EMI',
        isEmi: true,
        emiMonthlyAmountCents: 1200000,
        emiTotalMonths: 12,
        emiPaidCount: 2,
        emiLastPaidMonth: null,
        emiDueDay: 5,
        createdAt: new Date().toISOString(),
        splits: [
          { id: 'sp-12', expenseId: 'exp-6', memberId: mYouPersonal, amountCents: 14400000 },
        ],
      },
    ],
    settlements: [],
    savingsAccounts: [
      {
        id: 'sav-1',
        userId,
        name: 'Emergency Fund',
        currency: 'INR',
        targetCents: 5000000,
        createdAt: new Date().toISOString(),
      },
    ],
    savingsTransactions: [
      {
        id: 'stx-1',
        accountId: 'sav-1',
        userId,
        type: 'deposit',
        amountCents: 1500000,
        reason: 'Initial savings',
        txDate: isoDateDaysAgo(10),
        createdAt: new Date().toISOString(),
      },
    ],
  };
}
