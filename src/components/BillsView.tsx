import { useMemo, useState } from 'react';
import { FileText, Image, Pencil, Search, Sparkles, Trash2 } from 'lucide-react';
import { CATEGORIES, INCOME_CATEGORIES, type Expense } from '../types';
import { formatCents } from '../lib/currency';
import { getErrorMessage, useLedger } from '../lib/store';
import { supabase } from '../lib/supabase';
import { ReceiptViewerModal } from './ReceiptViewerModal';
import { SelectSheet } from './SelectSheet';

interface BillsViewProps {
  onEditBill: (expense: Expense) => void;
}

export function BillsView({ onEditBill }: BillsViewProps) {
  const { expenses, members, activeGroupId, deleteExpense, showToast } = useLedger();
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [receiptsOnly, setReceiptsOnly] = useState(false);
  const [viewing, setViewing] = useState<Expense | null>(null);

  const memberMap = useMemo(
    () => Object.fromEntries(members.map((m) => [m.id, m.name])),
    [members]
  );

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (activeGroupId && e.groupId !== activeGroupId) return false;
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (receiptsOnly && !e.receiptUrl && !e.receiptPath) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${e.title} ${e.merchant ?? ''} ${e.category} ${e.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, activeGroupId, categoryFilter, receiptsOnly, query]);

  const handleViewReceipt = async (exp: Expense) => {
    if (exp.receiptUrl) {
      setViewing(exp);
      return;
    }
    if (exp.receiptPath && supabase) {
      const { data, error } = await supabase.storage
        .from('receipts')
        .createSignedUrl(exp.receiptPath, 60 * 60 * 24);
      if (error || !data?.signedUrl) {
        showToast(getErrorMessage(error, 'Could not load receipt file'), 'error');
        return;
      }
      setViewing({ ...exp, receiptUrl: data.signedUrl });
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bills, merchants, notes..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
          />
        </div>
        <div className="flex items-center gap-2">
          <SelectSheet
            value={categoryFilter}
            onChange={setCategoryFilter}
            title="Filter by category"
            options={[
              { value: 'All', label: 'All categories' },
              ...Array.from(new Set([...CATEGORIES, ...INCOME_CATEGORIES])).map((c) => ({
                value: c,
                label: c,
              })),
            ]}
            triggerClassName="px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
          />
          <button
            type="button"
            onClick={() => setReceiptsOnly((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-xl border transition cursor-pointer whitespace-nowrap ${
              receiptsOnly
                ? 'bg-stone-900 text-stone-50 border-stone-900'
                : 'bg-white text-stone-600 border-stone-200 hover:border-stone-300'
            }`}
          >
            Has receipt
          </button>
        </div>
      </div>

      {/* Bills List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-stone-200/80 rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-stone-700">No bills yet</p>
          <p className="text-xs text-stone-500 mt-1">
            Tap &ldquo;+ Add bill&rdquo; to upload a receipt or log an expense.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-stone-200/80 rounded-2xl divide-y divide-stone-100 overflow-hidden">
          {filtered.map((exp) => {
            const isIncome = exp.entryType === 'income';
            const payerName = memberMap[exp.paidByMemberId] ?? 'Someone';
            const isPdf = exp.receiptMime?.includes('pdf');
            const splitCount = exp.splits.length;
            const splitLabel =
              !isIncome && splitCount > 1
                ? `Split ${splitCount} ways (${exp.splits
                    .map((s) => `${memberMap[s.memberId] ?? '?'}: ${formatCents(s.amountCents, exp.currency)}`)
                    .join(', ')})`
                : null;

            return (
              <div
                key={exp.id}
                className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-stone-50/70 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-stone-900 truncate">{exp.title}</p>
                    {isIncome && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-50 text-[10px] font-medium text-emerald-700">
                        Received
                      </span>
                    )}
                    {exp.aiParsed && (
                      <span
                        title="Extracted with AI"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-stone-100 text-[10px] font-medium text-stone-600"
                      >
                        <Sparkles className="w-2.5 h-2.5" /> AI
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5 truncate">
                    {exp.expenseDate} · {exp.category}
                    {exp.merchant ? ` · ${exp.merchant}` : ''}
                    {!isIncome ? ` · Paid by ${payerName}` : ''}
                  </p>
                  {splitLabel && (
                    <p className="text-[11px] text-stone-400 mt-0.5 truncate">{splitLabel}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(exp.receiptUrl || exp.receiptPath) && (
                    <button
                      type="button"
                      onClick={() => handleViewReceipt(exp)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-200 bg-stone-50 text-[11px] font-medium text-stone-700 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer"
                      title="View stored receipt"
                    >
                      {isPdf ? (
                        <>
                          <FileText className="w-3 h-3" /> PDF
                        </>
                      ) : (
                        <>
                          <Image className="w-3 h-3" /> Bill
                        </>
                      )}
                    </button>
                  )}
                  <span
                    className={`text-sm font-semibold tabular-nums min-w-[68px] text-right ${
                      isIncome ? 'text-emerald-600' : 'text-stone-900'
                    }`}
                  >
                    {isIncome ? '+' : ''}
                    {formatCents(exp.amountCents, exp.currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditBill(exp)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer"
                    title="Edit bill & splits"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteExpense(exp.id)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    title="Delete bill"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ReceiptViewerModal expense={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
