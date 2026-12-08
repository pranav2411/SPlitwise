import { useMemo, useState } from 'react';
import { CalendarClock, Check, CheckCircle2, Pencil } from 'lucide-react';
import type { Expense } from '../types';
import { formatCents } from '../lib/currency';
import { getErrorMessage, isPersonalGroup, useLedger } from '../lib/store';

interface EmiViewProps {
  onEditBill: (expense: Expense) => void;
}

function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function EmiView({ onEditBill }: EmiViewProps) {
  const { groups, expenses, markEmiPaid, showToast } = useLedger();
  const [payingId, setPayingId] = useState<string | null>(null);

  const personalGroup = useMemo(() => groups.find((g) => isPersonalGroup(g)), [groups]);
  const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM

  const personalEmis = useMemo(() => {
    return expenses.filter(
      (e) =>
        e.isEmi &&
        e.entryType !== 'income' &&
        (!personalGroup || e.groupId === personalGroup.id) &&
        (e.emiMonthlyAmountCents ?? 0) > 0 &&
        (e.emiTotalMonths ?? 0) > 0
    );
  }, [expenses, personalGroup]);

  const summary = useMemo(() => {
    let remainingTotalCents = 0;
    let totalPaidCents = 0;
    let totalPaidInstallments = 0;
    let remainingInstallments = 0;
    let dueThisMonthCents = 0;
    let dueThisMonthCount = 0;

    for (const emi of personalEmis) {
      const monthly = emi.emiMonthlyAmountCents ?? 0;
      const total = emi.emiTotalMonths ?? 0;
      const paid = Math.min(emi.emiPaidCount ?? 0, total);
      const left = Math.max(0, total - paid);

      remainingTotalCents += left * monthly;
      totalPaidCents += paid * monthly;
      totalPaidInstallments += paid;
      remainingInstallments += left;

      const isDueThisMonth = left > 0 && emi.emiLastPaidMonth !== currentMonth;
      if (isDueThisMonth) {
        dueThisMonthCents += monthly;
        dueThisMonthCount += 1;
      }
    }

    return {
      remainingTotalCents,
      totalPaidCents,
      totalPaidInstallments,
      remainingInstallments,
      dueThisMonthCents,
      dueThisMonthCount,
    };
  }, [personalEmis, currentMonth]);

  const primaryCurrency = personalEmis[0]?.currency ?? 'INR';

  const handleMarkPaid = async (emi: Expense) => {
    setPayingId(emi.id);
    try {
      await markEmiPaid(emi.id);
      showToast(`Marked "${emi.title}" paid & added to Personal Bills`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to mark EMI as paid'), 'error');
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary Header */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-xs font-medium text-stone-500">Personal EMI Tracker</p>
            <p className="text-2xl font-semibold tracking-tight text-stone-900 mt-0.5 tabular-nums">
              {formatCents(summary.remainingTotalCents, primaryCurrency)}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Remaining total amount left to pay across all EMIs
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 text-[11px] font-medium text-stone-700">
            <CalendarClock className="w-3.5 h-3.5" />
            Personal
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-stone-100">
          <div className="p-3 rounded-xl bg-stone-50/80 border border-stone-100">
            <p className="text-[11px] text-stone-500">Total EMI Paid</p>
            <p className="text-base font-semibold text-stone-900 tabular-nums mt-0.5">
              {formatCents(summary.totalPaidCents, primaryCurrency)}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {summary.totalPaidInstallments}{' '}
              {summary.totalPaidInstallments === 1 ? 'installment' : 'installments'} paid
            </p>
          </div>

          <div className="p-3 rounded-xl bg-stone-50/80 border border-stone-100">
            <p className="text-[11px] text-stone-500">EMIs Left to Pay</p>
            <p className="text-base font-semibold text-stone-900 tabular-nums mt-0.5">
              {summary.remainingInstallments}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Remaining {summary.remainingInstallments === 1 ? 'installment' : 'installments'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/60">
            <p className="text-[11px] text-amber-800 font-medium">Paying Amount This Month</p>
            <p className="text-base font-semibold text-stone-900 tabular-nums mt-0.5">
              {formatCents(summary.dueThisMonthCents, primaryCurrency)}
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              {summary.dueThisMonthCount === 0
                ? 'All caught up for this month'
                : `${summary.dueThisMonthCount} ${
                    summary.dueThisMonthCount === 1 ? 'EMI' : 'EMIs'
                  } due (${currentMonth})`}
            </p>
          </div>
        </div>
      </section>

      {/* EMI List */}
      {personalEmis.length === 0 ? (
        <div className="bg-white border border-stone-200/80 rounded-2xl p-10 text-center">
          <CalendarClock className="w-7 h-7 text-stone-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-stone-700">No EMIs tracked yet</p>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Tap &ldquo;+ Add bill&rdquo; in your Personal group and enable &ldquo;Track as EMI&rdquo;
            to track monthly installments here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {personalEmis.map((emi) => {
            const monthly = emi.emiMonthlyAmountCents ?? 0;
            const totalMonths = emi.emiTotalMonths ?? 0;
            const paidCount = Math.min(emi.emiPaidCount ?? 0, totalMonths);
            const leftCount = Math.max(0, totalMonths - paidCount);
            const remainingCents = leftCount * monthly;
            const paidCents = paidCount * monthly;
            const isCompleted = leftCount === 0;
            const paidThisMonth = !isCompleted && emi.emiLastPaidMonth === currentMonth;
            const pct = totalMonths > 0 ? Math.min(100, Math.round((paidCount / totalMonths) * 100)) : 0;

            return (
              <div
                key={emi.id}
                className="bg-white border border-stone-200/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-stone-900 truncate">
                          {emi.title}
                        </h3>
                        {isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-medium text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Completed
                          </span>
                        ) : paidThisMonth ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-medium text-emerald-700">
                            <Check className="w-3 h-3" /> Paid this month
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-[10px] font-medium text-amber-700">
                            Due this month
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-500 mt-0.5 truncate">
                        {emi.category}
                        {emi.merchant ? ` · ${emi.merchant}` : ''} ·{' '}
                        {formatCents(monthly, emi.currency)}/mo
                        {emi.emiDueDay ? ` · Due ${formatOrdinalDay(emi.emiDueDay)}` : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditBill(emi)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition cursor-pointer shrink-0"
                      title="Edit EMI"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                  </div>

                  {/* Progress bar */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-stone-500 mb-1">
                      <span>
                        {paidCount} of {totalMonths} paid ({leftCount} left)
                      </span>
                      <span className="tabular-nums font-medium text-stone-700">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isCompleted ? 'bg-emerald-500' : 'bg-stone-900'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="p-2.5 rounded-xl bg-stone-50">
                      <p className="text-[11px] text-stone-500">Paid so far</p>
                      <p className="font-semibold text-stone-900 tabular-nums mt-0.5">
                        {formatCents(paidCents, emi.currency)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-stone-50">
                      <p className="text-[11px] text-stone-500">Remaining</p>
                      <p className="font-semibold text-stone-900 tabular-nums mt-0.5">
                        {formatCents(remainingCents, emi.currency)}
                      </p>
                    </div>
                  </div>
                </div>

                {!isCompleted && (
                  <button
                    type="button"
                    disabled={payingId === emi.id || paidThisMonth}
                    onClick={() => handleMarkPaid(emi)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      paidThisMonth
                        ? 'bg-stone-100 text-stone-500 cursor-default'
                        : 'bg-stone-900 text-stone-50 hover:bg-stone-800 disabled:opacity-50'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    {payingId === emi.id
                      ? 'Recording payment...'
                      : paidThisMonth
                        ? `Paid for ${currentMonth}`
                        : `Mark Paid (${formatCents(monthly, emi.currency)})`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
