import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  Category,
  EntryType,
  Expense,
  Group,
  GroupMember,
  SavingsAccount,
  SavingsTransaction,
  Settlement,
  UserProfile,
} from '../types';
import { createSeedData, type LocalLedgerState } from './demoData';
import { fileToBase64 } from './receiptAi';
import { isSupabaseConfigured, supabase } from './supabase';

const LOCAL_STORAGE_KEY = 'ledger_local_state_v1';
const ACTIVE_GROUP_KEY = 'ledger_active_group_v1';

export function isPersonalGroup(group?: Pick<Group, 'name'> | null): boolean {
  return (group?.name ?? '').trim().toLowerCase() === 'personal';
}

export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

export interface AddExpenseInput {
  groupId: string;
  entryType?: EntryType;
  title: string;
  merchant?: string;
  amountCents: number;
  currency: string;
  category: Category;
  expenseDate: string;
  paidByMemberId: string;
  payers?: Array<{ memberId: string; amountCents: number }>;
  splits: Array<{ memberId: string; amountCents: number; percentage?: number }>;
  receiptFile?: File | null;
  aiParsed?: boolean;
  notes?: string;
  isEmi?: boolean;
  emiMonthlyAmountCents?: number | null;
  emiTotalMonths?: number | null;
  emiPaidCount?: number | null;
  emiLastPaidMonth?: string | null;
  emiDueDay?: number | null;
  linkedEmiId?: string | null;
}

export interface AddSettlementInput {
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
  note?: string;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: 'error' | 'success';
}

interface LedgerContextValue {
  mode: 'cloud' | 'demo';
  loading: boolean;
  error: string | null;
  clearError: () => void;
  toast: ToastMessage | null;
  showToast: (message: string, type?: 'error' | 'success') => void;
  dismissToast: () => void;
  user: UserProfile | null;
  groups: Group[];
  members: GroupMember[];
  expenses: Expense[];
  settlements: Settlement[];
  savingsAccounts: SavingsAccount[];
  savingsTransactions: SavingsTransaction[];
  activeGroupId: string | null;
  setActiveGroupId: (id: string | null) => void;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  createGroup: (name: string) => Promise<Group>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  addMember: (groupId: string, name: string, email?: string) => Promise<GroupMember>;
  updateMember: (memberId: string, name: string, email?: string) => Promise<void>;
  deleteMember: (memberId: string) => Promise<void>;
  addExpense: (input: AddExpenseInput) => Promise<void>;
  updateExpense: (expenseId: string, input: AddExpenseInput) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  markEmiPaid: (expenseId: string) => Promise<void>;
  recordSettlement: (input: AddSettlementInput) => Promise<void>;
  deleteSettlement: (settlementId: string) => Promise<void>;
  createSavingsAccount: (name: string, currency: string, targetCents?: number | null) => Promise<void>;
  deleteSavingsAccount: (accountId: string) => Promise<void>;
  addSavingsTransaction: (
    accountId: string,
    type: 'deposit' | 'withdraw',
    amountCents: number,
    reason?: string,
    txDate?: string
  ) => Promise<void>;
  deleteSavingsTransaction: (txId: string) => Promise<void>;
  resetDemoData: () => void;
  refresh: () => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

function loadLocalState(): LocalLedgerState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as LocalLedgerState;
  } catch {
    // ignore corrupted storage
  }
  const seed = createSeedData();
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function saveLocalState(state: LocalLedgerState): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
}

export function LedgerProvider({ children }: { children: React.ReactNode }) {
  const mode: 'cloud' | 'demo' = isSupabaseConfigured ? 'cloud' : 'demo';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const clearError = useCallback(() => setError(null), []);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((message: string, type: 'error' | 'success' = 'error') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [savingsAccounts, setSavingsAccounts] = useState<SavingsAccount[]>([]);
  const [savingsTransactions, setSavingsTransactions] = useState<SavingsTransaction[]>([]);
  const [activeGroupId, setActiveGroupIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_GROUP_KEY);
    } catch {
      return null;
    }
  });
  const setActiveGroupId = useCallback((id: string | null) => {
    setActiveGroupIdState(id);
    try {
      if (id) {
        localStorage.setItem(ACTIVE_GROUP_KEY, id);
      } else {
        localStorage.removeItem(ACTIVE_GROUP_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const cloudLoadPromiseRef = useRef<Promise<void> | null>(null);

  const loadDemo = useCallback(() => {
    const state = loadLocalState();
    let changed = false;
    let nextGroups = state.groups;
    let nextMembers = state.members;

    // Ensure exactly one Personal group exists with only you in it
    const personalGroups = nextGroups.filter((g) => isPersonalGroup(g));
    let personalGroup = personalGroups[0];
    if (!personalGroup) {
      personalGroup = {
        id: 'grp-personal',
        name: 'Personal',
        createdBy: state.profile.id,
        createdAt: new Date().toISOString(),
      };
      nextGroups = [personalGroup, ...nextGroups];
      changed = true;
    } else if (personalGroups.length > 1) {
      const keepId = personalGroup.id;
      nextGroups = nextGroups.filter((g) => !isPersonalGroup(g) || g.id === keepId);
      changed = true;
    }

    const personalMembers = nextMembers.filter((m) => m.groupId === personalGroup.id);
    if (personalMembers.length === 0) {
      nextMembers = [
        ...nextMembers,
        {
          id: `mem-${crypto.randomUUID()}`,
          groupId: personalGroup.id,
          userId: state.profile.id,
          name: state.profile.displayName,
          email: state.profile.email,
        },
      ];
      changed = true;
    } else if (personalMembers.length > 1) {
      const keepMember =
        personalMembers.find((m) => m.userId === state.profile.id) ?? personalMembers[0];
      nextMembers = nextMembers.filter(
        (m) => m.groupId !== personalGroup.id || m.id === keepMember.id
      );
      changed = true;
    }

    if (changed) {
      saveLocalState({ ...state, groups: nextGroups, members: nextMembers });
    }

    setUser(state.profile);
    setGroups(nextGroups);
    setMembers(nextMembers);
    setExpenses(
      state.expenses.map((e) => ({ ...e, entryType: e.entryType ?? 'expense' }))
    );
    setSettlements(state.settlements);
    setSavingsAccounts(state.savingsAccounts ?? []);
    setSavingsTransactions(state.savingsTransactions ?? []);
    setActiveGroupIdState((prev) => {
      const resolved =
        prev && nextGroups.some((g) => g.id === prev)
          ? prev
          : (nextGroups.find((g) => isPersonalGroup(g))?.id ?? nextGroups[0]?.id ?? null);
      try {
        if (resolved) localStorage.setItem(ACTIVE_GROUP_KEY, resolved);
      } catch {
        // ignore
      }
      return resolved;
    });
    setLoading(false);
  }, []);

  const loadCloudData = useCallback(async (uid: string, email: string, displayName: string) => {
    if (!supabase) return;
    if (cloudLoadPromiseRef.current) {
      return cloudLoadPromiseRef.current;
    }

    const run = async () => {
    if (!supabase) return;
    setUser({ id: uid, email, displayName });

    // Ensure profile exists
    await supabase.from('profiles').upsert({
      id: uid,
      email: email.trim().toLowerCase(),
      display_name: displayName,
    });

    // Claim any invited group_members rows matching this email
    if (email) {
      await supabase
        .from('group_members')
        .update({ user_id: uid })
        .ilike('email', email.trim())
        .is('user_id', null);
    }

    const [grpRes, memRes, expRes, setRes, savAccRes, savTxRes, payersRes] = await Promise.all([
      supabase.from('groups').select('*').order('created_at', { ascending: true }),
      supabase.from('group_members').select('*').order('created_at', { ascending: true }),
      supabase
        .from('expenses')
        .select('*, expense_splits(*)')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').order('settled_at', { ascending: false }),
      supabase.from('savings_accounts').select('*').order('created_at', { ascending: true }),
      supabase
        .from('savings_transactions')
        .select('*')
        .order('tx_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('expense_payers').select('*'),
    ]);

    const firstErr = grpRes.error || memRes.error || expRes.error || setRes.error;
    if (firstErr) {
      const msg = `Database error: ${firstErr.message}. Make sure supabase/schema.sql has been run.`;
      setError(msg);
      showToast(msg, 'error');
      setLoading(false);
      return;
    }
    setError(null);

    let loadedGroups: Group[] = (grpRes.data ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      createdBy: g.created_by,
      createdAt: g.created_at,
    }));

    // Always ensure a single "Personal" group exists with only the current user
    const existingPersonalGroups = loadedGroups.filter((g) => isPersonalGroup(g));
    if (existingPersonalGroups.length === 0) {
      const { data: newGroup } = await supabase
        .from('groups')
        .insert({ name: 'Personal', created_by: uid })
        .select()
        .single();
      if (newGroup) {
        await supabase.from('group_members').insert({
          group_id: newGroup.id,
          user_id: uid,
          name: displayName,
          email,
        });
        loadedGroups = [
          {
            id: newGroup.id,
            name: newGroup.name,
            createdBy: newGroup.created_by,
            createdAt: newGroup.created_at,
          },
          ...loadedGroups,
        ];
        const { data: refreshedMembers } = await supabase
          .from('group_members')
          .select('*')
          .order('created_at', { ascending: true });
        if (refreshedMembers) {
          setMembers(
            refreshedMembers.map((m) => ({
              id: m.id,
              groupId: m.group_id,
              userId: m.user_id,
              name: m.name,
              email: m.email,
            }))
          );
        }
      }
    } else {
      if (existingPersonalGroups.length > 1) {
        const keepId = existingPersonalGroups[0].id;
        loadedGroups = loadedGroups.filter((g) => !isPersonalGroup(g) || g.id === keepId);
      }
      const personalId = existingPersonalGroups[0].id;
      const loadedMembers = (memRes.data ?? []).map((m) => ({
        id: m.id,
        groupId: m.group_id,
        userId: m.user_id,
        name: m.name,
        email: m.email,
      }));
      const personalMembers = loadedMembers.filter((m) => m.groupId === personalId);
      if (personalMembers.length === 0) {
        await supabase.from('group_members').insert({
          group_id: personalId,
          user_id: uid,
          name: displayName,
          email,
        });
        const { data: refreshedMembers } = await supabase
          .from('group_members')
          .select('*')
          .order('created_at', { ascending: true });
        setMembers(
          (refreshedMembers ?? []).map((m) => ({
            id: m.id,
            groupId: m.group_id,
            userId: m.user_id,
            name: m.name,
            email: m.email,
          }))
        );
      } else {
        setMembers(loadedMembers);
      }
    }

    // Resolve signed URLs for receipts
    const rawExpenses = expRes.data ?? [];
    const receiptPaths = rawExpenses
      .map((e) => e.receipt_path as string | null)
      .filter((p): p is string => Boolean(p));

    const signedUrlMap: Record<string, string> = {};
    if (receiptPaths.length > 0) {
      const { data: signed } = await supabase.storage
        .from('receipts')
        .createSignedUrls(receiptPaths, 60 * 60 * 24);
      for (const item of signed ?? []) {
        if (item.path && item.signedUrl) {
          signedUrlMap[item.path] = item.signedUrl;
        }
      }
    }

    const payersMap: Record<string, Array<{ id: string; expenseId: string; memberId: string; amountCents: number }>> = {};
    if (!payersRes.error) {
      for (const p of payersRes.data ?? []) {
        const eid = p.expense_id as string;
        if (!payersMap[eid]) payersMap[eid] = [];
        payersMap[eid].push({
          id: p.id as string,
          expenseId: eid,
          memberId: p.member_id as string,
          amountCents: Number(p.amount_cents),
        });
      }
    }

    setGroups(loadedGroups);
    setExpenses(
      rawExpenses.map((e) => ({
        id: e.id,
        groupId: e.group_id,
        createdBy: e.created_by,
        entryType: (e.entry_type as EntryType) || 'expense',
        title: e.title,
        merchant: e.merchant,
        amountCents: Number(e.amount_cents),
        currency: e.currency,
        category: e.category,
        expenseDate: e.expense_date,
        paidByMemberId: e.paid_by_member_id,
        payers: payersMap[e.id] ?? undefined,
        receiptPath: e.receipt_path,
        receiptMime: e.receipt_mime,
        receiptUrl: e.receipt_path ? signedUrlMap[e.receipt_path] ?? null : null,
        aiParsed: Boolean(e.ai_parsed),
        notes: e.notes,
        isEmi: Boolean(e.is_emi),
        emiMonthlyAmountCents:
          e.emi_monthly_amount_cents != null ? Number(e.emi_monthly_amount_cents) : null,
        emiTotalMonths: e.emi_total_months != null ? Number(e.emi_total_months) : null,
        emiPaidCount: e.emi_paid_count != null ? Number(e.emi_paid_count) : 0,
        emiLastPaidMonth: e.emi_last_paid_month ?? null,
        emiDueDay: e.emi_due_day != null ? Number(e.emi_due_day) : null,
        createdAt: e.created_at,
        splits: (e.expense_splits ?? []).map((s: Record<string, unknown>) => ({
          id: s.id as string,
          expenseId: s.expense_id as string,
          memberId: s.member_id as string,
          amountCents: Number(s.amount_cents),
          percentage: s.percentage ? Number(s.percentage) : null,
        })),
      }))
    );
    setSettlements(
      (setRes.data ?? []).map((s) => ({
        id: s.id,
        groupId: s.group_id,
        fromMemberId: s.from_member_id,
        toMemberId: s.to_member_id,
        amountCents: Number(s.amount_cents),
        note: s.note,
        settledAt: s.settled_at,
      }))
    );
    if (!savAccRes.error) {
      setSavingsAccounts(
        (savAccRes.data ?? []).map((a) => ({
          id: a.id,
          userId: a.user_id,
          name: a.name,
          currency: a.currency,
          targetCents: a.target_cents ? Number(a.target_cents) : null,
          createdAt: a.created_at,
        }))
      );
    }
    if (!savTxRes.error) {
      setSavingsTransactions(
        (savTxRes.data ?? []).map((t) => ({
          id: t.id,
          accountId: t.account_id,
          userId: t.user_id,
          type: t.type as 'deposit' | 'withdraw',
          amountCents: Number(t.amount_cents),
          reason: t.reason,
          txDate: t.tx_date,
          createdAt: t.created_at,
        }))
      );
    }
    setActiveGroupIdState((prev) => {
      const resolved =
        prev && loadedGroups.some((g) => g.id === prev)
          ? prev
          : (loadedGroups.find((g) => isPersonalGroup(g))?.id ?? loadedGroups[0]?.id ?? null);
      try {
        if (resolved) localStorage.setItem(ACTIVE_GROUP_KEY, resolved);
      } catch {
        // ignore
      }
      return resolved;
    });
    setLoading(false);
    };

    const p = run().finally(() => {
      cloudLoadPromiseRef.current = null;
    });
    cloudLoadPromiseRef.current = p;
    return p;
  }, []);

  const refresh = useCallback(async () => {
    if (mode === 'demo') {
      loadDemo();
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session?.user) {
      setUser(null);
      setLoading(false);
      return;
    }
    const metaName =
      (session.user.user_metadata?.display_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'User';
    await loadCloudData(session.user.id, session.user.email ?? '', metaName);
  }, [mode, loadDemo, loadCloudData]);

  useEffect(() => {
    if (mode === 'demo') {
      loadDemo();
      return;
    }
    if (mode === 'cloud' && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session?.user) {
          setUser(null);
          setGroups([]);
          setMembers([]);
          setExpenses([]);
          setSettlements([]);
          setSavingsAccounts([]);
          setSavingsTransactions([]);
          setLoading(false);
        } else {
          const metaName =
            (session.user.user_metadata?.display_name as string | undefined) ||
            session.user.email?.split('@')[0] ||
            'User';
          loadCloudData(session.user.id, session.user.email ?? '', metaName);
        }
      });
      return () => sub.subscription.unsubscribe();
    }
  }, [mode, loadDemo, loadCloudData]);

  const signInWithPassword = async (email: string, password: string) => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signUpWithPassword = async (email: string, password: string, displayName: string) => {
    if (!supabase) return;
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    if (mode === 'cloud' && supabase) {
      await supabase.auth.signOut();
    }
  };

  const createGroup = async (name: string): Promise<Group> => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Group name is required');
    if (trimmed.toLowerCase() === 'personal' && groups.some((g) => isPersonalGroup(g))) {
      throw new Error('You already have a Personal group.');
    }

    if (mode === 'demo') {
      const state = loadLocalState();
      const newGroup: Group = {
        id: `grp-${crypto.randomUUID()}`,
        name: trimmed,
        createdBy: state.profile.id,
        createdAt: new Date().toISOString(),
      };
      const selfMember: GroupMember = {
        id: `mem-${crypto.randomUUID()}`,
        groupId: newGroup.id,
        userId: state.profile.id,
        name: state.profile.displayName,
        email: state.profile.email,
      };
      const next = {
        ...state,
        groups: [...state.groups, newGroup],
        members: [...state.members, selfMember],
      };
      saveLocalState(next);
      loadDemo();
      setActiveGroupId(newGroup.id);
      return newGroup;
    }

    if (!supabase || !user) throw new Error('Not signed in');
    const { data: grp, error } = await supabase
      .from('groups')
      .insert({ name: trimmed, created_by: user.id })
      .select()
      .single();
    if (error || !grp) throw error ?? new Error('Failed to create group');

    await supabase.from('group_members').insert({
      group_id: grp.id,
      user_id: user.id,
      name: user.displayName,
      email: user.email,
    });

    await refresh();
    setActiveGroupId(grp.id);
    return {
      id: grp.id,
      name: grp.name,
      createdBy: grp.created_by,
      createdAt: grp.created_at,
    };
  };

  const renameGroup = async (groupId: string, name: string): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Group name is required');
    const target = groups.find((g) => g.id === groupId);
    if (isPersonalGroup(target)) {
      throw new Error('The Personal group cannot be renamed.');
    }
    if (trimmed.toLowerCase() === 'personal' && groups.some((g) => isPersonalGroup(g))) {
      throw new Error('You already have a Personal group.');
    }

    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        groups: state.groups.map((g) => (g.id === groupId ? { ...g, name: trimmed } : g)),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: updErr } = await supabase
      .from('groups')
      .update({ name: trimmed })
      .eq('id', groupId);
    if (updErr) throw updErr;
    await refresh();
  };

  const deleteGroup = async (groupId: string): Promise<void> => {
    const target = groups.find((g) => g.id === groupId);
    if (isPersonalGroup(target)) {
      throw new Error('The Personal group cannot be deleted.');
    }
    const hasExpenses = expenses.some((e) => e.groupId === groupId);
    if (hasExpenses) {
      throw new Error('Delete or move bills in this group before deleting it.');
    }

    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        groups: state.groups.filter((g) => g.id !== groupId),
        members: state.members.filter((m) => m.groupId !== groupId),
        settlements: state.settlements.filter((s) => s.groupId !== groupId),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: delErr } = await supabase.from('groups').delete().eq('id', groupId);
    if (delErr) throw delErr;
    await refresh();
  };

  const addMember = async (
    groupId: string,
    name: string,
    email?: string
  ): Promise<GroupMember> => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Member name is required');
    const targetGroup = groups.find((g) => g.id === groupId);
    if (isPersonalGroup(targetGroup)) {
      throw new Error('Personal group only includes you — create a shared group to add others.');
    }

    if (mode === 'demo') {
      const state = loadLocalState();
      const member: GroupMember = {
        id: `mem-${crypto.randomUUID()}`,
        groupId,
        name: trimmed,
        email: email?.trim().toLowerCase() || null,
      };
      saveLocalState({ ...state, members: [...state.members, member] });
      loadDemo();
      return member;
    }

    if (!supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('group_members')
      .insert({
        group_id: groupId,
        name: trimmed,
        email: email?.trim().toLowerCase() || null,
      })
      .select()
      .single();
    if (error || !data) throw error ?? new Error('Failed to add member');
    await refresh();
    return {
      id: data.id,
      groupId: data.group_id,
      userId: data.user_id,
      name: data.name,
      email: data.email,
    };
  };

  const updateMember = async (
    memberId: string,
    name: string,
    email?: string
  ): Promise<void> => {
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error('Name is required');
    const normalizedEmail = email?.trim().toLowerCase() || null;

    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        members: state.members.map((m) =>
          m.id === memberId ? { ...m, name: trimmedName, email: normalizedEmail } : m
        ),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: updErr } = await supabase
      .from('group_members')
      .update({ name: trimmedName, email: normalizedEmail })
      .eq('id', memberId);
    if (updErr) throw updErr;
    await refresh();
  };

  const addExpense = async (input: AddExpenseInput): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      const expenseId = `exp-${crypto.randomUUID()}`;
      let receiptUrl: string | null = null;
      let receiptMime: string | null = null;

      if (input.receiptFile) {
        const { dataUrl } = await fileToBase64(input.receiptFile);
        receiptUrl = dataUrl;
        receiptMime = input.receiptFile.type;
      }

      const newExpense: Expense = {
        id: expenseId,
        groupId: input.groupId,
        createdBy: state.profile.id,
        entryType: input.entryType ?? 'expense',
        title: input.title,
        merchant: input.merchant || null,
        amountCents: input.amountCents,
        currency: input.currency,
        category: input.category,
        expenseDate: input.expenseDate,
        paidByMemberId: input.paidByMemberId,
        payers: input.payers?.map((p) => ({
          id: `pay-${crypto.randomUUID()}`,
          expenseId,
          memberId: p.memberId,
          amountCents: p.amountCents,
        })),
        receiptUrl,
        receiptMime,
        aiParsed: Boolean(input.aiParsed),
        notes: input.notes || null,
        isEmi: Boolean(input.isEmi),
        emiMonthlyAmountCents: input.isEmi ? (input.emiMonthlyAmountCents ?? null) : null,
        emiTotalMonths: input.isEmi ? (input.emiTotalMonths ?? null) : null,
        emiPaidCount: input.isEmi ? (input.emiPaidCount ?? 0) : 0,
        emiLastPaidMonth: input.isEmi ? (input.emiLastPaidMonth ?? null) : null,
        emiDueDay: input.isEmi ? (input.emiDueDay ?? null) : null,
        createdAt: new Date().toISOString(),
        splits: input.splits.map((s) => ({
          id: `sp-${crypto.randomUUID()}`,
          expenseId,
          memberId: s.memberId,
          amountCents: s.amountCents,
          percentage: s.percentage ?? null,
        })),
      };

      const linkedMonth = input.expenseDate.slice(0, 7);
      const nextExpenses = state.expenses.map((e) => {
        if (input.linkedEmiId && e.id === input.linkedEmiId && e.isEmi) {
          const total = e.emiTotalMonths ?? 0;
          const nextPaid = Math.min(total, (e.emiPaidCount ?? 0) + 1);
          return { ...e, emiPaidCount: nextPaid, emiLastPaidMonth: linkedMonth };
        }
        return e;
      });

      saveLocalState({
        ...state,
        expenses: [newExpense, ...nextExpenses],
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');

    let receiptPath: string | null = null;
    let receiptMime: string | null = null;

    if (input.receiptFile) {
      const ext = input.receiptFile.name.split('.').pop() || 'bin';
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(path, input.receiptFile, { contentType: input.receiptFile.type });
      if (uploadErr) throw uploadErr;
      receiptPath = path;
      receiptMime = input.receiptFile.type;
    }

    const { data: exp, error: expErr } = await supabase
      .from('expenses')
      .insert({
        group_id: input.groupId,
        created_by: user.id,
        entry_type: input.entryType ?? 'expense',
        title: input.title,
        merchant: input.merchant || null,
        amount_cents: input.amountCents,
        currency: input.currency,
        category: input.category,
        expense_date: input.expenseDate,
        paid_by_member_id: input.paidByMemberId,
        receipt_path: receiptPath,
        receipt_mime: receiptMime,
        ai_parsed: Boolean(input.aiParsed),
        notes: input.notes || null,
        is_emi: Boolean(input.isEmi),
        emi_monthly_amount_cents: input.isEmi ? (input.emiMonthlyAmountCents ?? null) : null,
        emi_total_months: input.isEmi ? (input.emiTotalMonths ?? null) : null,
        emi_paid_count: input.isEmi ? (input.emiPaidCount ?? 0) : 0,
        emi_last_paid_month: input.isEmi ? (input.emiLastPaidMonth ?? null) : null,
        emi_due_day: input.isEmi ? (input.emiDueDay ?? null) : null,
      })
      .select()
      .single();

    if (expErr || !exp) throw expErr ?? new Error('Failed to save expense');

    const splitRows = input.splits.map((s) => ({
      expense_id: exp.id,
      member_id: s.memberId,
      amount_cents: s.amountCents,
      percentage: s.percentage ?? null,
    }));

    const { error: splitErr } = await supabase.from('expense_splits').insert(splitRows);
    if (splitErr) throw splitErr;

    if (input.payers && input.payers.length > 0) {
      const payerRows = input.payers.map((p) => ({
        expense_id: exp.id,
        member_id: p.memberId,
        amount_cents: p.amountCents,
      }));
      const { error: payerErr } = await supabase.from('expense_payers').insert(payerRows);
      if (payerErr) throw payerErr;
    }

    if (input.linkedEmiId) {
      const linkedEmi = expenses.find((e) => e.id === input.linkedEmiId && e.isEmi);
      if (linkedEmi) {
        const total = linkedEmi.emiTotalMonths ?? 0;
        const nextPaid = Math.min(total, (linkedEmi.emiPaidCount ?? 0) + 1);
        const linkedMonth = input.expenseDate.slice(0, 7);
        const { error: emiUpdErr } = await supabase
          .from('expenses')
          .update({
            emi_paid_count: nextPaid,
            emi_last_paid_month: linkedMonth,
          })
          .eq('id', linkedEmi.id);
        if (emiUpdErr) throw emiUpdErr;
      }
    }

    await refresh();
  };

  const updateExpense = async (expenseId: string, input: AddExpenseInput): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      const existing = state.expenses.find((e) => e.id === expenseId);
      if (!existing) throw new Error('Expense not found');

      let receiptUrl = existing.receiptUrl ?? null;
      let receiptMime = existing.receiptMime ?? null;
      if (input.receiptFile) {
        const { dataUrl } = await fileToBase64(input.receiptFile);
        receiptUrl = dataUrl;
        receiptMime = input.receiptFile.type;
      }

      const updated: Expense = {
        ...existing,
        groupId: input.groupId,
        entryType: input.entryType ?? existing.entryType,
        title: input.title,
        merchant: input.merchant || null,
        amountCents: input.amountCents,
        currency: input.currency,
        category: input.category,
        expenseDate: input.expenseDate,
        paidByMemberId: input.paidByMemberId,
        payers: input.payers?.map((p) => ({
          id: `pay-${crypto.randomUUID()}`,
          expenseId,
          memberId: p.memberId,
          amountCents: p.amountCents,
        })),
        receiptUrl,
        receiptMime,
        aiParsed: Boolean(input.aiParsed ?? existing.aiParsed),
        notes: input.notes || null,
        isEmi: input.isEmi !== undefined ? Boolean(input.isEmi) : Boolean(existing.isEmi),
        emiMonthlyAmountCents:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiMonthlyAmountCents ?? null)
              : null
            : (existing.emiMonthlyAmountCents ?? null),
        emiTotalMonths:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiTotalMonths ?? null)
              : null
            : (existing.emiTotalMonths ?? null),
        emiPaidCount:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiPaidCount ?? 0)
              : 0
            : (existing.emiPaidCount ?? 0),
        emiLastPaidMonth:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiLastPaidMonth ?? existing.emiLastPaidMonth ?? null)
              : null
            : (existing.emiLastPaidMonth ?? null),
        emiDueDay:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiDueDay ?? null)
              : null
            : (existing.emiDueDay ?? null),
        splits: input.splits.map((s) => ({
          id: `sp-${crypto.randomUUID()}`,
          expenseId,
          memberId: s.memberId,
          amountCents: s.amountCents,
          percentage: s.percentage ?? null,
        })),
      };

      saveLocalState({
        ...state,
        expenses: state.expenses.map((e) => (e.id === expenseId ? updated : e)),
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');
    const existing = expenses.find((e) => e.id === expenseId);
    let receiptPath = existing?.receiptPath ?? null;
    let receiptMime = existing?.receiptMime ?? null;

    if (input.receiptFile) {
      const ext = input.receiptFile.name.split('.').pop() || 'bin';
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(path, input.receiptFile, { contentType: input.receiptFile.type });
      if (uploadErr) throw uploadErr;
      receiptPath = path;
      receiptMime = input.receiptFile.type;
    }

    const { error: expErr } = await supabase
      .from('expenses')
      .update({
        group_id: input.groupId,
        entry_type: input.entryType ?? existing?.entryType ?? 'expense',
        title: input.title,
        merchant: input.merchant || null,
        amount_cents: input.amountCents,
        currency: input.currency,
        category: input.category,
        expense_date: input.expenseDate,
        paid_by_member_id: input.paidByMemberId,
        receipt_path: receiptPath,
        receipt_mime: receiptMime,
        notes: input.notes || null,
        is_emi: input.isEmi !== undefined ? Boolean(input.isEmi) : Boolean(existing?.isEmi),
        emi_monthly_amount_cents:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiMonthlyAmountCents ?? null)
              : null
            : (existing?.emiMonthlyAmountCents ?? null),
        emi_total_months:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiTotalMonths ?? null)
              : null
            : (existing?.emiTotalMonths ?? null),
        emi_paid_count:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiPaidCount ?? 0)
              : 0
            : (existing?.emiPaidCount ?? 0),
        emi_last_paid_month:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiLastPaidMonth ?? existing?.emiLastPaidMonth ?? null)
              : null
            : (existing?.emiLastPaidMonth ?? null),
        emi_due_day:
          input.isEmi !== undefined
            ? input.isEmi
              ? (input.emiDueDay ?? null)
              : null
            : (existing?.emiDueDay ?? null),
      })
      .eq('id', expenseId);

    if (expErr) throw expErr;

    await supabase.from('expense_splits').delete().eq('expense_id', expenseId);
    const splitRows = input.splits.map((s) => ({
      expense_id: expenseId,
      member_id: s.memberId,
      amount_cents: s.amountCents,
      percentage: s.percentage ?? null,
    }));
    const { error: splitErr } = await supabase.from('expense_splits').insert(splitRows);
    if (splitErr) throw splitErr;

    await supabase.from('expense_payers').delete().eq('expense_id', expenseId);
    if (input.payers && input.payers.length > 0) {
      const payerRows = input.payers.map((p) => ({
        expense_id: expenseId,
        member_id: p.memberId,
        amount_cents: p.amountCents,
      }));
      const { error: payerErr } = await supabase.from('expense_payers').insert(payerRows);
      if (payerErr) throw payerErr;
    }

    await refresh();
  };

  const deleteMember = async (memberId: string): Promise<void> => {
    const usedInExpenses = expenses.some(
      (e) => e.paidByMemberId === memberId || e.splits.some((s) => s.memberId === memberId)
    );
    const usedInSettlements = settlements.some(
      (s) => s.fromMemberId === memberId || s.toMemberId === memberId
    );
    if (usedInExpenses || usedInSettlements) {
      throw new Error('Cannot remove a person who is part of existing bills or settlements.');
    }

    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        members: state.members.filter((m) => m.id !== memberId),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: delErr } = await supabase.from('group_members').delete().eq('id', memberId);
    if (delErr) throw delErr;
    await refresh();
  };

  const deleteExpense = async (expenseId: string): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        expenses: state.expenses.filter((e) => e.id !== expenseId),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const target = expenses.find((e) => e.id === expenseId);
    if (target?.receiptPath) {
      await supabase.storage.from('receipts').remove([target.receiptPath]);
    }
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) throw error;
    await refresh();
  };

  const markEmiPaid = async (expenseId: string): Promise<void> => {
    const target = expenses.find((e) => e.id === expenseId);
    if (!target || !target.isEmi) throw new Error('EMI record not found');
    const monthlyCents = target.emiMonthlyAmountCents ?? 0;
    const totalMonths = target.emiTotalMonths ?? 0;
    const currentPaid = target.emiPaidCount ?? 0;
    if (monthlyCents <= 0 || totalMonths <= 0) {
      throw new Error('Invalid EMI configuration');
    }
    if (currentPaid >= totalMonths) {
      throw new Error('All EMI installments are already paid');
    }

    const today = new Date().toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);
    const nextPaid = currentPaid + 1;

    const personalGroup = groups.find((g) => isPersonalGroup(g));
    const personalGroupId = personalGroup?.id ?? target.groupId;
    const personalMember =
      members.find((m) => m.groupId === personalGroupId && m.userId === user?.id) ??
      members.find((m) => m.groupId === personalGroupId);
    const payerId = personalMember?.id ?? target.paidByMemberId;

    const billTitle = `${target.title} (EMI ${nextPaid}/${totalMonths})`;
    const billNotes = `Auto-logged from EMI tracker (${nextPaid} of ${totalMonths} paid)`;

    if (mode === 'demo') {
      const state = loadLocalState();
      const billId = `exp-${crypto.randomUUID()}`;
      const newBill: Expense = {
        id: billId,
        groupId: personalGroupId,
        createdBy: state.profile.id,
        entryType: 'expense',
        title: billTitle,
        merchant: target.merchant ?? null,
        amountCents: monthlyCents,
        currency: target.currency,
        category: target.category,
        expenseDate: today,
        paidByMemberId: payerId,
        aiParsed: false,
        notes: billNotes,
        isEmi: false,
        createdAt: new Date().toISOString(),
        splits: [{ id: `sp-${crypto.randomUUID()}`, expenseId: billId, memberId: payerId, amountCents: monthlyCents }],
      };

      saveLocalState({
        ...state,
        expenses: [
          newBill,
          ...state.expenses.map((e) =>
            e.id === expenseId
              ? { ...e, emiPaidCount: nextPaid, emiLastPaidMonth: currentMonth }
              : e
          ),
        ],
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');

    const { error: updErr } = await supabase
      .from('expenses')
      .update({
        emi_paid_count: nextPaid,
        emi_last_paid_month: currentMonth,
      })
      .eq('id', expenseId);
    if (updErr) throw updErr;

    const { data: billExp, error: billErr } = await supabase
      .from('expenses')
      .insert({
        group_id: personalGroupId,
        created_by: user.id,
        entry_type: 'expense',
        title: billTitle,
        merchant: target.merchant || null,
        amount_cents: monthlyCents,
        currency: target.currency,
        category: target.category,
        expense_date: today,
        paid_by_member_id: payerId,
        ai_parsed: false,
        notes: billNotes,
        is_emi: false,
      })
      .select()
      .single();
    if (billErr || !billExp) throw billErr ?? new Error('Failed to log Personal bill');

    const { error: splitErr } = await supabase.from('expense_splits').insert({
      expense_id: billExp.id,
      member_id: payerId,
      amount_cents: monthlyCents,
    });
    if (splitErr) throw splitErr;

    await refresh();
  };

  const recordSettlement = async (input: AddSettlementInput): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      const s: Settlement = {
        id: `set-${crypto.randomUUID()}`,
        groupId: input.groupId,
        fromMemberId: input.fromMemberId,
        toMemberId: input.toMemberId,
        amountCents: input.amountCents,
        note: input.note || null,
        settledAt: new Date().toISOString(),
      };
      saveLocalState({
        ...state,
        settlements: [s, ...state.settlements],
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');
    const { error } = await supabase.from('settlements').insert({
      group_id: input.groupId,
      from_member_id: input.fromMemberId,
      to_member_id: input.toMemberId,
      amount_cents: input.amountCents,
      note: input.note || null,
      created_by: user.id,
    });
    if (error) throw error;
    await refresh();
  };

  const deleteSettlement = async (settlementId: string): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        settlements: state.settlements.filter((s) => s.id !== settlementId),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: delErr } = await supabase
      .from('settlements')
      .delete()
      .eq('id', settlementId);
    if (delErr) throw delErr;
    await refresh();
  };

  const createSavingsAccount = async (
    name: string,
    currency: string,
    targetCents?: number | null
  ): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Account name is required');

    if (mode === 'demo') {
      const state = loadLocalState();
      const acc: SavingsAccount = {
        id: `sav-${crypto.randomUUID()}`,
        userId: state.profile.id,
        name: trimmed,
        currency,
        targetCents: targetCents ?? null,
        createdAt: new Date().toISOString(),
      };
      saveLocalState({
        ...state,
        savingsAccounts: [...(state.savingsAccounts ?? []), acc],
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');
    const { error: accErr } = await supabase.from('savings_accounts').insert({
      user_id: user.id,
      name: trimmed,
      currency,
      target_cents: targetCents ?? null,
    });
    if (accErr) throw accErr;
    await refresh();
  };

  const deleteSavingsAccount = async (accountId: string): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        savingsAccounts: (state.savingsAccounts ?? []).filter((a) => a.id !== accountId),
        savingsTransactions: (state.savingsTransactions ?? []).filter(
          (t) => t.accountId !== accountId
        ),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: delErr } = await supabase
      .from('savings_accounts')
      .delete()
      .eq('id', accountId);
    if (delErr) throw delErr;
    await refresh();
  };

  const addSavingsTransaction = async (
    accountId: string,
    type: 'deposit' | 'withdraw',
    amountCents: number,
    reason?: string,
    txDate?: string
  ): Promise<void> => {
    if (amountCents <= 0) throw new Error('Amount must be greater than 0');
    const dateStr = txDate || new Date().toISOString().slice(0, 10);

    if (mode === 'demo') {
      const state = loadLocalState();
      const tx: SavingsTransaction = {
        id: `stx-${crypto.randomUUID()}`,
        accountId,
        userId: state.profile.id,
        type,
        amountCents,
        reason: reason?.trim() || null,
        txDate: dateStr,
        createdAt: new Date().toISOString(),
      };
      saveLocalState({
        ...state,
        savingsTransactions: [tx, ...(state.savingsTransactions ?? [])],
      });
      loadDemo();
      return;
    }

    if (!supabase || !user) throw new Error('Not signed in');
    const { error: txErr } = await supabase.from('savings_transactions').insert({
      account_id: accountId,
      user_id: user.id,
      type,
      amount_cents: amountCents,
      reason: reason?.trim() || null,
      tx_date: dateStr,
    });
    if (txErr) throw txErr;
    await refresh();
  };

  const deleteSavingsTransaction = async (txId: string): Promise<void> => {
    if (mode === 'demo') {
      const state = loadLocalState();
      saveLocalState({
        ...state,
        savingsTransactions: (state.savingsTransactions ?? []).filter((t) => t.id !== txId),
      });
      loadDemo();
      return;
    }

    if (!supabase) return;
    const { error: delErr } = await supabase
      .from('savings_transactions')
      .delete()
      .eq('id', txId);
    if (delErr) throw delErr;
    await refresh();
  };

  const resetDemoData = () => {
    const seed = createSeedData();
    saveLocalState(seed);
    loadDemo();
  };

  return (
    <LedgerContext.Provider
      value={{
        mode,
        loading,
        error,
        clearError,
        toast,
        showToast,
        dismissToast,
        user,
        groups,
        members,
        expenses,
        settlements,
        savingsAccounts,
        savingsTransactions,
        activeGroupId,
        setActiveGroupId,
        signInWithPassword,
        signUpWithPassword,
        signOut,
        createGroup,
        renameGroup,
        deleteGroup,
        addMember,
        updateMember,
        deleteMember,
        addExpense,
        updateExpense,
        deleteExpense,
        markEmiPaid,
        recordSettlement,
        deleteSettlement,
        createSavingsAccount,
        deleteSavingsAccount,
        addSavingsTransaction,
        deleteSavingsTransaction,
        resetDemoData,
        refresh,
      }}
    >
      {children}
    </LedgerContext.Provider>
  );
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error('useLedger must be used within LedgerProvider');
  return ctx;
}
