import { useMemo, useState } from 'react';
import { CalendarClock, Check, CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { CATEGORIES, type Category, type Expense } from '../types';
import { CURRENCIES, formatCents, toCents } from '../lib/currency';
import { getErrorMessage, isPersonalGroup, useLedger } from '../lib/store';
import { SelectSheet } from './SelectSheet';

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

export function EmiView() {
  const {
    groups,
    members,
    expenses,
    user,
    addExpense,
    updateExpense,
    deleteExpense,
    markEmiPaid,
    showToast,
  } = useLedger();

  const [payingId, setPayingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmi, setEditingEmi] = useState<Expense | null>(null);

  const [title, setTitle] = useState('');
  const [merchant, setMerchant] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [totalMonths, setTotalMonths] = useState('12');
  const [paidCount, setPaidCount] = useState('0');
  const [dueDay, setDueDay] = useState('');
  const [category, setCategory] = useState<Category>('Shopping');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const personalGroup = useMemo(() => groups.find((g) => isPersonalGroup(g)), [groups]);
  const personalMember = useMemo(() => {
    if (!personalGroup) return null;
    return (
      members.find((m) => m.groupId === personalGroup.id && m.userId === user?.id) ??
      members.find((m) => m.groupId === personalGroup.id) ??
      null
    );
  }, [members, personalGroup, user]);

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

  const openCreateModal = () => {
    setEditingEmi(null);
    setTitle('');
    setMerchant('');
    setCurrency('INR');
    setMonthlyAmount('');
    setTotalMonths('12');
    setPaidCount('0');
    setDueDay('');
    setCategory('Shopping');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (emi: Expense) => {
    setEditingEmi(emi);
    setTitle(emi.title);
    setMerchant(emi.merchant ?? '');
    setCurrency(emi.currency);
    setMonthlyAmount(
      emi.emiMonthlyAmountCents != null ? String(emi.emiMonthlyAmountCents / 100) : ''
    );
    setTotalMonths(emi.emiTotalMonths != null ? String(emi.emiTotalMonths) : '12');
    setPaidCount(emi.emiPaidCount != null ? String(emi.emiPaidCount) : '0');
    setDueDay(emi.emiDueDay != null ? String(emi.emiDueDay) : '');
    setCategory(emi.category);
    setNotes(emi.notes ?? '');
    setModalOpen(true);
  };

  const handleSaveEmi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personalGroup || !personalMember) {
      showToast('Personal group is not ready yet.', 'error');
      return;
    }

    const monthlyCents = toCents(monthlyAmount);
    const monthsNum = parseInt(totalMonths, 10);
    const paidNum = parseInt(paidCount || '0', 10);

    if (!title.trim()) {
      showToast('Please enter an EMI title.', 'error');
      return;
    }
    if (monthlyCents <= 0) {
      showToast('Please enter a valid monthly EMI amount.', 'error');
      return;
    }
    if (!Number.isFinite(monthsNum) || monthsNum < 1) {
      showToast('Total months must be at least 1.', 'error');
      return;
    }
    if (!Number.isFinite(paidNum) || paidNum < 0 || paidNum > monthsNum) {
      showToast(`Paid count must be between 0 and ${monthsNum}.`, 'error');
      return;
    }

    let dueDayNum: number | null = null;
    if (dueDay.trim()) {
      const parsed = parseInt(dueDay, 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 31) {
        showToast('Due day must be between 1 and 31.', 'error');
        return;
      }
      dueDayNum = parsed;
    }

    const totalAmountCents = monthlyCents * monthsNum;
    const payload = {
      groupId: personalGroup.id,
      entryType: 'expense' as const,
      title: title.trim(),
      merchant: merchant.trim() || undefined,
      amountCents: totalAmountCents,
      currency,
      category,
      expenseDate: editingEmi?.expenseDate ?? new Date().toISOString().slice(0, 10),
      paidByMemberId: personalMember.id,
      splits: [{ memberId: personalMember.id, amountCents: totalAmountCents }],
      notes: notes.trim() || undefined,
      isEmi: true,
      emiMonthlyAmountCents: monthlyCents,
      emiTotalMonths: monthsNum,
      emiPaidCount: paidNum,
      emiLastPaidMonth: editingEmi?.emiLastPaidMonth ?? null,
      emiDueDay: dueDayNum,
    };

    setSaving(true);
    try {
      if (editingEmi) {
        await updateExpense(editingEmi.id, payload);
        showToast('EMI updated', 'success');
      } else {
        await addExpense(payload);
        showToast('EMI created', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save EMI'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmi = async () => {
    if (!editingEmi) return;
    setSaving(true);
    try {
      await deleteExpense(editingEmi.id);
      showToast('EMI deleted', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete EMI'), 'error');
    } finally {
      setSaving(false);
    }
  };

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
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 text-[11px] font-medium text-stone-700">
              <CalendarClock className="w-3.5 h-3.5" />
              Personal
            </span>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Create EMI
            </button>
          </div>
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
            Create an EMI here to track monthly installments, due dates, and remaining balance.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Create EMI
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {personalEmis.map((emi) => {
            const monthly = emi.emiMonthlyAmountCents ?? 0;
            const totalMonthsNum = emi.emiTotalMonths ?? 0;
            const paidCountNum = Math.min(emi.emiPaidCount ?? 0, totalMonthsNum);
            const leftCount = Math.max(0, totalMonthsNum - paidCountNum);
            const remainingCents = leftCount * monthly;
            const paidCents = paidCountNum * monthly;
            const isCompleted = leftCount === 0;
            const paidThisMonth = !isCompleted && emi.emiLastPaidMonth === currentMonth;
            const pct =
              totalMonthsNum > 0
                ? Math.min(100, Math.round((paidCountNum / totalMonthsNum) * 100))
                : 0;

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
                      onClick={() => openEditModal(emi)}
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
                        {paidCountNum} of {totalMonthsNum} paid ({leftCount} left)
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

      {/* Create / Edit EMI Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-stone-200 max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
              <h2 className="text-base font-semibold text-stone-900">
                {editingEmi ? 'Edit EMI' : 'Create EMI'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEmi} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    EMI Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Phone EMI, Laptop, Bike..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Lender / Merchant
                  </label>
                  <input
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="HDFC, Apple, Bajaj..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Currency</label>
                  <SelectSheet
                    value={currency}
                    onChange={setCurrency}
                    title="Select currency"
                    options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                    triggerClassName="w-full px-2.5 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Monthly EMI *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={monthlyAmount}
                    onChange={(e) => setMonthlyAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Total Months *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={totalMonths}
                    onChange={(e) => setTotalMonths(e.target.value)}
                    placeholder="12"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Paid Count
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paidCount}
                    onChange={(e) => setPaidCount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Due Day (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Category</label>
                  <SelectSheet
                    value={category}
                    onChange={(val) => setCategory(val as Category)}
                    title="Select category"
                    options={CATEGORIES.map((c) => ({ value: c, label: c }))}
                    triggerClassName="w-full px-2.5 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
                  />
                </div>
              </div>

              {toCents(monthlyAmount) > 0 && parseInt(totalMonths, 10) > 0 && (
                <p className="text-xs text-stone-500 tabular-nums">
                  Total EMI value:{' '}
                  <span className="font-medium text-stone-800">
                    {formatCents(toCents(monthlyAmount) * parseInt(totalMonths, 10), currency)}
                  </span>
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional memo"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                {editingEmi ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeleteEmi}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 hover:text-rose-700 rounded-xl hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete EMI
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving...' : editingEmi ? 'Save changes' : 'Create EMI'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
