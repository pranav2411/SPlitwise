import { useMemo, useState } from 'react';
import { formatCents } from '../lib/currency';
import { useLedger } from '../lib/store';

export function AnalysisView() {
  const { expenses, members, user, activeGroupId } = useLedger();
  const [scope, setScope] = useState<'group' | 'all'>('group');

  const scopedExpenses = useMemo(() => {
    if (scope === 'all' || !activeGroupId) return expenses;
    return expenses.filter((e) => e.groupId === activeGroupId);
  }, [expenses, scope, activeGroupId]);

  const myMemberIds = useMemo(() => {
    if (!user) return new Set<string>();
    return new Set(
      members
        .filter((m) => m.userId === user.id || m.email === user.email || m.name === 'You')
        .map((m) => m.id)
    );
  }, [members, user]);

  const primaryCurrency = scopedExpenses[0]?.currency ?? 'INR';

  const stats = useMemo(() => {
    let totalGroupCents = 0;
    let myShareCents = 0;
    let myPaidCents = 0;
    let receivedCents = 0;
    const byCategory: Record<string, number> = {};
    const byMonth: Record<string, number> = {};

    for (const exp of scopedExpenses) {
      if (exp.entryType === 'income') {
        receivedCents += exp.amountCents;
        continue;
      }

      totalGroupCents += exp.amountCents;

      if (myMemberIds.has(exp.paidByMemberId)) {
        myPaidCents += exp.amountCents;
      }

      const mySplit = exp.splits.find((s) => myMemberIds.has(s.memberId));
      const share = mySplit ? mySplit.amountCents : 0;
      myShareCents += share;

      const catAmount = share > 0 ? share : exp.amountCents;
      byCategory[exp.category] = (byCategory[exp.category] ?? 0) + catAmount;

      const monthKey = exp.expenseDate.slice(0, 7); // YYYY-MM
      byMonth[monthKey] = (byMonth[monthKey] ?? 0) + catAmount;
    }

    const categories = Object.entries(byCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([name, cents]) => ({ name, cents }));

    const months = Object.entries(byMonth)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, cents]) => ({ month, cents }));

    return { totalGroupCents, myShareCents, myPaidCents, receivedCents, categories, months };
  }, [scopedExpenses, myMemberIds]);

  const maxCategoryCents = stats.categories[0]?.cents || 1;
  const maxMonthCents = Math.max(...stats.months.map((m) => m.cents), 1);
  const totalCategoryCents = stats.categories.reduce((acc, c) => acc + c.cents, 0) || 1;

  return (
    <div className="space-y-5">
      {/* Scope Toggle */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-stone-900">Spend Analysis</h2>
        <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setScope('group')}
            className={`px-3 py-1 rounded-md transition cursor-pointer ${
              scope === 'group' ? 'bg-white text-stone-900 font-medium shadow-2xs' : 'text-stone-600'
            }`}
          >
            This group
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3 py-1 rounded-md transition cursor-pointer ${
              scope === 'all' ? 'bg-white text-stone-900 font-medium shadow-2xs' : 'text-stone-600'
            }`}
          >
            All groups
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
      </div>

      {/* Monthly Spend Bar Chart */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-stone-900">Monthly spend</h3>
          <span className="text-xs text-stone-400">Your share</span>
        </div>

        {stats.months.length === 0 ? (
          <p className="text-xs text-stone-500 py-6 text-center">No expense data yet.</p>
        ) : (
          <div className="flex items-end gap-3 h-36 pt-4">
            {stats.months.map((m) => {
              const heightPct = Math.max(8, Math.round((m.cents / maxMonthCents) * 100));
              const label = m.month.slice(5); // MM
              return (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] tabular-nums text-stone-500">
                    {formatCents(m.cents, primaryCurrency)}
                  </span>
                  <div className="w-full max-w-[40px] bg-stone-100 rounded-lg flex items-end h-24 overflow-hidden">
                    <div
                      className="w-full bg-stone-900 rounded-lg transition-all duration-300"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-stone-500">{label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Category Breakdown */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-stone-900 mb-3">By category</h3>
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
  );
}
