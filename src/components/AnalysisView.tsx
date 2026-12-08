import { useMemo, useState } from 'react';
import { Download, PiggyBank, X } from 'lucide-react';
import { formatCents } from '../lib/currency';
import { useLedger } from '../lib/store';
import { SelectSheet } from './SelectSheet';

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function AnalysisView() {
  const {
    expenses,
    settlements,
    members,
    groups,
    savingsAccounts,
    savingsTransactions,
    user,
    activeGroupId,
    showToast,
  } = useLedger();
  const [scope, setScope] = useState<'group' | 'personal' | 'all'>('group');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedDay, setSelectedDay] = useState<string>('');

  const personalGroupIds = useMemo(
    () => new Set(groups.filter((g) => g.name.toLowerCase() === 'personal').map((g) => g.id)),
    [groups]
  );

  const groupMap = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g.name])),
    [groups]
  );

  const memberMap = useMemo(
    () => Object.fromEntries(members.map((m) => [m.id, m.name])),
    [members]
  );

  const scopedExpenses = useMemo(() => {
    const nonEmiPlan = expenses.filter((e) => !e.isEmi);
    if (scope === 'all') return nonEmiPlan;
    if (scope === 'personal') {
      return nonEmiPlan.filter((e) => personalGroupIds.has(e.groupId));
    }
    if (!activeGroupId) return nonEmiPlan;
    return nonEmiPlan.filter((e) => e.groupId === activeGroupId);
  }, [expenses, scope, activeGroupId, personalGroupIds]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const e of scopedExpenses) {
      if (e.expenseDate?.length >= 7) set.add(e.expenseDate.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [scopedExpenses]);

  const monthFilteredExpenses = useMemo(() => {
    return scopedExpenses.filter((e) => {
      if (selectedDay) return e.expenseDate === selectedDay;
      if (selectedMonth !== 'all') return e.expenseDate.startsWith(selectedMonth);
      return true;
    });
  }, [scopedExpenses, selectedMonth, selectedDay]);

  const filteredSettlements = useMemo(() => {
    return settlements.filter((s) => {
      if (scope === 'personal' && !personalGroupIds.has(s.groupId)) return false;
      if (scope === 'group' && activeGroupId && s.groupId !== activeGroupId) return false;
      const dateStr = s.settledAt.slice(0, 10);
      if (selectedDay) return dateStr === selectedDay;
      if (selectedMonth !== 'all') return dateStr.startsWith(selectedMonth);
      return true;
    });
  }, [settlements, scope, activeGroupId, personalGroupIds, selectedMonth, selectedDay]);

  const myMemberIds = useMemo(() => {
    if (!user) return new Set<string>();
    return new Set(
      members
        .filter((m) => m.userId === user.id || m.email === user.email || m.name === 'You')
        .map((m) => m.id)
    );
  }, [members, user]);

  const primaryCurrency = monthFilteredExpenses[0]?.currency ?? scopedExpenses[0]?.currency ?? 'INR';

  const stats = useMemo(() => {
    let totalGroupCents = 0;
    let myShareCents = 0;
    let myPaidCents = 0;
    let receivedCents = 0;
    let settledCents = 0;
    const byCategory: Record<string, number> = {};

    for (const exp of monthFilteredExpenses) {
      if (exp.entryType === 'income') {
        receivedCents += exp.amountCents;
        continue;
      }

      totalGroupCents += exp.amountCents;

      if (exp.payers && exp.payers.length > 0) {
        for (const p of exp.payers) {
          if (myMemberIds.has(p.memberId)) {
            myPaidCents += p.amountCents;
          }
        }
      } else if (myMemberIds.has(exp.paidByMemberId)) {
        myPaidCents += exp.amountCents;
      }

      const mySplit = exp.splits.find((s) => myMemberIds.has(s.memberId));
      const share = mySplit ? mySplit.amountCents : 0;
      myShareCents += share;

      const catAmount = share > 0 ? share : exp.amountCents;
      byCategory[exp.category] = (byCategory[exp.category] ?? 0) + catAmount;
    }

    for (const s of filteredSettlements) {
      settledCents += s.amountCents;
    }

    const categories = Object.entries(byCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([name, cents]) => ({ name, cents }));

    return {
      totalGroupCents,
      myShareCents,
      myPaidCents,
      receivedCents,
      settledCents,
      categories,
    };
  }, [monthFilteredExpenses, filteredSettlements, myMemberIds]);

  const monthlyTrend = useMemo(() => {
    const byMonth: Record<string, number> = {};
    for (const exp of scopedExpenses) {
      if (exp.entryType === 'income') continue;
      const mySplit = exp.splits.find((s) => myMemberIds.has(s.memberId));
      const share = mySplit ? mySplit.amountCents : exp.amountCents;
      const monthKey = exp.expenseDate.slice(0, 7);
      byMonth[monthKey] = (byMonth[monthKey] ?? 0) + share;
    }
    return Object.entries(byMonth)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, cents]) => ({ month, cents }));
  }, [scopedExpenses, myMemberIds]);

  const savingsStats = useMemo(() => {
    const balanceByAcc: Record<string, number> = {};
    for (const acc of savingsAccounts) {
      balanceByAcc[acc.id] = 0;
    }

    let totalBalanceCents = 0;
    let periodDepositsCents = 0;
    let periodWithdrawalsCents = 0;

    for (const tx of savingsTransactions) {
      const delta = tx.type === 'deposit' ? tx.amountCents : -tx.amountCents;
      totalBalanceCents += delta;
      if (tx.accountId in balanceByAcc) {
        balanceByAcc[tx.accountId] += delta;
      }

      const inPeriod = selectedDay
        ? tx.txDate === selectedDay
        : selectedMonth !== 'all'
          ? tx.txDate.startsWith(selectedMonth)
          : true;

      if (inPeriod) {
        if (tx.type === 'deposit') periodDepositsCents += tx.amountCents;
        else periodWithdrawalsCents += tx.amountCents;
      }
    }

    const accounts = savingsAccounts.map((acc) => ({
      ...acc,
      balanceCents: balanceByAcc[acc.id] ?? 0,
    }));

    return {
      totalBalanceCents,
      periodDepositsCents,
      periodWithdrawalsCents,
      accounts,
      currency: savingsAccounts[0]?.currency ?? primaryCurrency,
    };
  }, [savingsAccounts, savingsTransactions, selectedDay, selectedMonth, primaryCurrency]);

  const maxCategoryCents = stats.categories[0]?.cents || 1;
  const maxMonthCents = Math.max(...monthlyTrend.map((m) => m.cents), 1);
  const totalCategoryCents = stats.categories.reduce((acc, c) => acc + c.cents, 0) || 1;

  const csvEscape = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const handleDownloadCsv = () => {
    if (monthFilteredExpenses.length === 0) {
      showToast('No transactions to export for this filter', 'error');
      return;
    }

    const headers = [
      'Date',
      'Group',
      'Type',
      'Title',
      'Merchant',
      'Category',
      'Paid By',
      'Currency',
      'Total Amount',
      'Your Share',
      'Split Details',
      'Notes',
    ];

    const rows = monthFilteredExpenses.map((exp) => {
      const isIncome = exp.entryType === 'income';
      const groupName = groupMap[exp.groupId] ?? '';
      const payerName = memberMap[exp.paidByMemberId] ?? '';
      const mySplit = exp.splits.find((s) => myMemberIds.has(s.memberId));
      const yourShare = isIncome ? 0 : (mySplit?.amountCents ?? 0) / 100;
      const splitDetails = isIncome
        ? 'Received'
        : exp.splits
            .map((s) => `${memberMap[s.memberId] ?? '?'}: ${(s.amountCents / 100).toFixed(2)}`)
            .join(' | ');

      return [
        exp.expenseDate,
        groupName,
        isIncome ? 'Received' : 'Bill',
        exp.title,
        exp.merchant ?? '',
        exp.category,
        payerName,
        exp.currency,
        (exp.amountCents / 100).toFixed(2),
        yourShare.toFixed(2),
        splitDetails,
        exp.notes ?? '',
      ]
        .map((c) => csvEscape(String(c)))
        .join(',');
    });

    const summaryRows = [
      '',
      [
        'SUMMARY',
        scope === 'group' ? (groupMap[activeGroupId ?? ''] ?? 'Group') : scope.toUpperCase(),
        selectedDay || (selectedMonth === 'all' ? 'All months' : selectedMonth),
        `Total Bills: ${(stats.totalGroupCents / 100).toFixed(2)}`,
        `Your Share: ${(stats.myShareCents / 100).toFixed(2)}`,
        `You Paid: ${(stats.myPaidCents / 100).toFixed(2)}`,
        `Received: ${(stats.receivedCents / 100).toFixed(2)}`,
      ]
        .map((c) => csvEscape(String(c)))
        .join(','),
    ];

    const csv = [headers.map(csvEscape).join(','), ...rows, ...summaryRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const scopeSlug =
      scope === 'group'
        ? (groupMap[activeGroupId ?? ''] ?? 'group').toLowerCase().replace(/[^a-z0-9]+/g, '-')
        : scope;
    const periodSlug = selectedDay || (selectedMonth === 'all' ? 'all-time' : selectedMonth);
    a.href = url;
    a.download = `ledger-${scopeSlug}-${periodSlug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Summary downloaded', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Scope & Month Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setScope('group');
              setSelectedMonth('all');
            }}
            className={`px-3 py-1 rounded-md transition cursor-pointer ${
              scope === 'group' ? 'bg-white text-stone-900 font-medium shadow-2xs' : 'text-stone-600'
            }`}
          >
            This group
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('personal');
              setSelectedMonth('all');
            }}
            className={`px-3 py-1 rounded-md transition cursor-pointer ${
              scope === 'personal' ? 'bg-white text-stone-900 font-medium shadow-2xs' : 'text-stone-600'
            }`}
          >
            Personal
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('all');
              setSelectedMonth('all');
            }}
            className={`px-3 py-1 rounded-md transition cursor-pointer ${
              scope === 'all' ? 'bg-white text-stone-900 font-medium shadow-2xs' : 'text-stone-600'
            }`}
          >
            All
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SelectSheet
            value={selectedMonth}
            onChange={(val) => {
              setSelectedMonth(val);
              setSelectedDay('');
            }}
            title="Filter by month"
            options={[
              { value: 'all', label: 'All months' },
              ...availableMonths.map((ym) => ({ value: ym, label: formatMonthLabel(ym) })),
            ]}
            triggerClassName="px-3 py-1.5 text-xs font-medium rounded-xl border border-stone-200 bg-white hover:border-stone-300"
          />

          <div className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2 py-1">
            <input
              type="date"
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              aria-label="Filter by day"
              className="text-xs text-stone-700 bg-transparent focus:outline-none cursor-pointer"
            />
            {selectedDay && (
              <button
                type="button"
                onClick={() => setSelectedDay('')}
                className="p-0.5 text-stone-400 hover:text-stone-900 cursor-pointer"
                title="Clear day filter"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition cursor-pointer"
            title="Download detailed CSV summary"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">Your share</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-stone-900 mt-1">
            {formatCents(stats.myShareCents, primaryCurrency)}
          </p>
        </div>
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">You paid</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-stone-900 mt-1">
            {formatCents(stats.myPaidCents, primaryCurrency)}
          </p>
        </div>
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">Settled</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-stone-900 mt-1">
            {formatCents(stats.settledCents, primaryCurrency)}
          </p>
        </div>
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">Received</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-emerald-600 mt-1">
            +{formatCents(stats.receivedCents, primaryCurrency)}
          </p>
        </div>
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">Total bills</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-stone-900 mt-1">
            {formatCents(stats.totalGroupCents, primaryCurrency)}
          </p>
        </div>
        <div className="bg-white border border-stone-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] text-stone-500">Savings</p>
          <p className="text-base sm:text-lg font-semibold tabular-nums text-stone-900 mt-1">
            {formatCents(savingsStats.totalBalanceCents, savingsStats.currency)}
          </p>
        </div>
      </div>

      {/* Monthly Spend & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-stone-900">Monthly spend</h3>
          <span className="text-xs text-stone-400">Tap bar to filter</span>
        </div>

        {monthlyTrend.length === 0 ? (
          <p className="text-xs text-stone-500 py-6 text-center">No expense data yet.</p>
        ) : (
          <div className="flex items-end gap-3 h-36 pt-4">
            {monthlyTrend.map((m) => {
              const heightPct = Math.max(8, Math.round((m.cents / maxMonthCents) * 100));
              const isSelected = selectedMonth === m.month;
              const label = formatMonthLabel(m.month).split(' ')[0];
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelectedMonth(isSelected ? 'all' : m.month)}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                >
                  <span className="text-[10px] tabular-nums text-stone-500">
                    {formatCents(m.cents, primaryCurrency)}
                  </span>
                  <div className="w-full max-w-[40px] bg-stone-100 rounded-lg flex items-end h-24 overflow-hidden">
                    <div
                      className={`w-full rounded-lg transition-all duration-300 ${
                        isSelected || selectedMonth === 'all'
                          ? 'bg-stone-900'
                          : 'bg-stone-300 group-hover:bg-stone-500'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`text-[11px] ${
                      isSelected ? 'font-semibold text-stone-900' : 'text-stone-500'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Category Breakdown */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-stone-900 mb-3">
          By category{' '}
          {selectedMonth !== 'all' && (
            <span className="font-normal text-stone-400">· {formatMonthLabel(selectedMonth)}</span>
          )}
        </h3>
        {stats.categories.length === 0 ? (
          <p className="text-xs text-stone-500 py-4 text-center">No categories to show yet.</p>
        ) : (
          <div className="space-y-3">
            {stats.categories.map((c) => {
              const widthPct = Math.max(4, Math.round((c.cents / maxCategoryCents) * 100));
              const sharePct = Math.round((c.cents / totalCategoryCents) * 100);
              return (
                <div key={c.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-stone-800">{c.name}</span>
                    <span className="tabular-nums text-stone-600">
                      {formatCents(c.cents, primaryCurrency)} · {sharePct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full bg-stone-900 rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      </div>

      {/* Savings Overview */}
      {savingsStats.accounts.length > 0 && (
        <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <PiggyBank className="w-4 h-4 text-stone-500" />
              <h3 className="text-sm font-semibold text-stone-900">Savings</h3>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-emerald-600 font-medium">
                +{formatCents(savingsStats.periodDepositsCents, savingsStats.currency)} added
              </span>
              <span className="text-stone-500">
                -{formatCents(savingsStats.periodWithdrawalsCents, savingsStats.currency)} withdrawn
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {savingsStats.accounts.map((acc) => {
              const pct =
                acc.targetCents && acc.targetCents > 0
                  ? Math.min(100, Math.round((acc.balanceCents / acc.targetCents) * 100))
                  : null;
              return (
                <div key={acc.id} className="p-3 rounded-xl bg-stone-50/80 border border-stone-100">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-800 truncate">{acc.name}</span>
                    <span className="font-semibold text-stone-900 tabular-nums shrink-0">
                      {formatCents(acc.balanceCents, acc.currency)}
                    </span>
                  </div>
                  {pct !== null && acc.targetCents && (
                    <div className="mt-2">
                      <div className="h-1.5 rounded-full bg-stone-200/70 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-stone-900 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-stone-500 mt-1 tabular-nums">
                        {pct}% of {formatCents(acc.targetCents, acc.currency)}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Detailed Monthly Transactions */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-stone-900">
            Transactions{' '}
            {(selectedDay || selectedMonth !== 'all') && (
              <span className="font-normal text-stone-400">
                · {selectedDay || formatMonthLabel(selectedMonth)}
              </span>
            )}
          </h3>
          <span className="text-xs text-stone-400">{monthFilteredExpenses.length} entries</span>
        </div>

        {monthFilteredExpenses.length === 0 ? (
          <p className="text-xs text-stone-500 py-4 text-center">No transactions for this period.</p>
        ) : (
          <div className="divide-y divide-stone-100">
            {monthFilteredExpenses.map((exp) => {
              const isIncome = exp.entryType === 'income';
              const payerName =
                exp.payers && exp.payers.length > 1
                  ? exp.payers.map((p) => memberMap[p.memberId] ?? '?').join(', ')
                  : (memberMap[exp.paidByMemberId] ?? 'Someone');
              const mySplit = exp.splits.find((s) => myMemberIds.has(s.memberId));
              return (
                <div key={exp.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 truncate">{exp.title}</p>
                    <p className="text-[11px] text-stone-500 truncate">
                      {exp.expenseDate} · {exp.category}
                      {!isIncome ? ` · Paid by ${payerName}` : ' · Received'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-semibold tabular-nums ${
                        isIncome ? 'text-emerald-600' : 'text-stone-900'
                      }`}
                    >
                      {isIncome ? '+' : ''}
                      {formatCents(exp.amountCents, exp.currency)}
                    </p>
                    {!isIncome && mySplit && mySplit.amountCents !== exp.amountCents && (
                      <p className="text-[11px] text-stone-400 tabular-nums">
                        Your share {formatCents(mySplit.amountCents, exp.currency)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
