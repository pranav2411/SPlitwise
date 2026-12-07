import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CURRENCIES, formatCents, toCents } from '../lib/currency';
import { getErrorMessage, useLedger } from '../lib/store';
import { SelectSheet } from './SelectSheet';

export function SavingsView() {
  const {
    savingsAccounts,
    savingsTransactions,
    createSavingsAccount,
    deleteSavingsAccount,
    addSavingsTransaction,
    deleteSavingsTransaction,
    showToast,
  } = useLedger();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<string>('INR');
  const [targetAmount, setTargetAmount] = useState('');

  const [activeTxModal, setActiveTxModal] = useState<{
    accountId: string;
    accountName: string;
    currency: string;
    balanceCents: number;
    type: 'deposit' | 'withdraw';
  } | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txReason, setTxReason] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accountStats = useMemo(() => {
    const map: Record<string, { balanceCents: number; txs: typeof savingsTransactions }> = {};
    for (const acc of savingsAccounts) {
      map[acc.id] = { balanceCents: 0, txs: [] };
    }
    for (const tx of savingsTransactions) {
      if (!map[tx.accountId]) continue;
      map[tx.accountId].txs.push(tx);
      map[tx.accountId].balanceCents +=
        tx.type === 'deposit' ? tx.amountCents : -tx.amountCents;
    }
    return map;
  }, [savingsAccounts, savingsTransactions]);

  const totalSavedCents = useMemo(
    () => Object.values(accountStats).reduce((acc, s) => acc + s.balanceCents, 0),
    [accountStats]
  );

  const primaryCurrency = savingsAccounts[0]?.currency ?? 'INR';

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const targetCents = targetAmount ? toCents(targetAmount) : null;
      await createSavingsAccount(name, currency, targetCents && targetCents > 0 ? targetCents : null);
      setName('');
      setTargetAmount('');
      setShowCreate(false);
      showToast('Savings account created', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create savings account'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTxModal) return;
    const cents = toCents(txAmount);
    if (cents <= 0) {
      showToast('Enter an amount greater than 0', 'error');
      return;
    }
    if (activeTxModal.type === 'withdraw' && !txReason.trim()) {
      showToast('Please enter a reason for withdrawal', 'error');
      return;
    }
    if (activeTxModal.type === 'withdraw' && cents > activeTxModal.balanceCents) {
      showToast('Withdrawal exceeds current account balance', 'error');
      return;
    }

    setBusy(true);
    try {
      await addSavingsTransaction(
        activeTxModal.accountId,
        activeTxModal.type,
        cents,
        txReason,
        txDate
      );
      showToast(
        activeTxModal.type === 'deposit' ? 'Money added to savings' : 'Withdrawal recorded',
        'success'
      );
      setActiveTxModal(null);
      setTxAmount('');
      setTxReason('');
      setTxDate(new Date().toISOString().slice(0, 10));
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save transaction'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Total Saved Summary */}
      <div className="bg-white border border-stone-200/80 rounded-2xl p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs text-stone-500">Personal Savings</p>
          <p className="text-2xl font-semibold tabular-nums text-stone-900 mt-0.5">
            {formatCents(totalSavedCents, primaryCurrency)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> New account
        </button>
      </div>

      {/* Create Savings Account Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateAccount}
          className="bg-white border border-stone-200/80 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900">New savings account</h3>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="p-1 text-stone-400 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. Emergency, Goa)"
              className="sm:col-span-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
            />
            <SelectSheet
              value={currency}
              onChange={setCurrency}
              title="Currency"
              options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              triggerClassName="px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="Goal amount (optional)"
              className="px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
            >
              Create account
            </button>
          </div>
        </form>
      )}

      {/* Accounts List */}
      {savingsAccounts.length === 0 ? (
        <div className="bg-white border border-stone-200/80 rounded-2xl p-10 text-center">
          <PiggyBank className="w-7 h-7 text-stone-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-stone-700">No savings accounts yet</p>
          <p className="text-xs text-stone-500 mt-1">
            Create a personal savings jar to deposit money and track withdrawals with reasons.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {savingsAccounts.map((acc) => {
            const stat = accountStats[acc.id] ?? { balanceCents: 0, txs: [] };
            const isExpanded = expandedId === acc.id;
            const pct =
              acc.targetCents && acc.targetCents > 0
                ? Math.min(100, Math.round((stat.balanceCents / acc.targetCents) * 100))
                : null;

            return (
              <div
                key={acc.id}
                className="bg-white border border-stone-200/80 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-stone-900 truncate">{acc.name}</h3>
                    <p className="text-lg font-semibold tabular-nums text-stone-900 mt-0.5">
                      {formatCents(stat.balanceCents, acc.currency)}
                    </p>
                    {acc.targetCents && acc.targetCents > 0 && (
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Goal {formatCents(acc.targetCents, acc.currency)} · {pct}%
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTxModal({
                          accountId: acc.id,
                          accountName: acc.name,
                          currency: acc.currency,
                          balanceCents: stat.balanceCents,
                          type: 'deposit',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 cursor-pointer"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" /> Add
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTxModal({
                          accountId: acc.id,
                          accountName: acc.name,
                          currency: acc.currency,
                          balanceCents: stat.balanceCents,
                          type: 'withdraw',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" /> Withdraw
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavingsAccount(acc.id)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete account"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {pct !== null && (
                  <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full bg-stone-900 rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}

                {/* History toggle */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : acc.id)}
                  className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" /> Hide history ({stat.txs.length})
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" /> History ({stat.txs.length})
                    </>
                  )}
                </button>

                {isExpanded && (
                  <div className="pt-2 border-t border-stone-100 divide-y divide-stone-100">
                    {stat.txs.length === 0 ? (
                      <p className="py-2 text-xs text-stone-400">No deposits or withdrawals yet.</p>
                    ) : (
                      stat.txs.map((tx) => (
                        <div
                          key={tx.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-stone-800 truncate">
                              {tx.reason || (tx.type === 'deposit' ? 'Added to savings' : 'Withdrawal')}
                            </p>
                            <p className="text-[11px] text-stone-400">{tx.txDate}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-semibold tabular-nums ${
                                tx.type === 'deposit' ? 'text-emerald-600' : 'text-amber-700'
                              }`}
                            >
                              {tx.type === 'deposit' ? '+' : '-'}
                              {formatCents(tx.amountCents, acc.currency)}
                            </span>
                            <button
                              type="button"
                              onClick={() => deleteSavingsTransaction(tx.id)}
                              className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                              title="Revert transaction"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Deposit / Withdraw Modal */}
      {activeTxModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setActiveTxModal(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-stone-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  {activeTxModal.type === 'deposit' ? 'Add money' : 'Withdraw money'}
                </h3>
                <p className="text-xs text-stone-500">
                  {activeTxModal.accountName} · Balance{' '}
                  {formatCents(activeTxModal.balanceCents, activeTxModal.currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTxModal(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTxSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  autoFocus
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  {activeTxModal.type === 'withdraw' ? 'Reason *' : 'Note (optional)'}
                </label>
                <input
                  type="text"
                  required={activeTxModal.type === 'withdraw'}
                  value={txReason}
                  onChange={(e) => setTxReason(e.target.value)}
                  placeholder={
                    activeTxModal.type === 'withdraw'
                      ? 'e.g. Flight booking, Medical...'
                      : 'e.g. Monthly savings, Gift...'
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Date</label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTxModal(null)}
                  className="px-4 py-2 text-xs text-stone-500 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
                >
                  {busy
                    ? 'Saving...'
                    : activeTxModal.type === 'deposit'
                      ? 'Add money'
                      : 'Withdraw'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
