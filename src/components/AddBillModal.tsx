import { useEffect, useRef, useState } from 'react';
import { Sparkles, Upload, X, FileText, Check } from 'lucide-react';
import { CATEGORIES, type Category, type SplitMode } from '../types';
import { CURRENCIES, toCents } from '../lib/currency';
import { fileToBase64, parseReceiptWithAI } from '../lib/receiptAi';
import { computeEqualSplits, computePercentageSplits } from '../lib/splits';
import { useLedger } from '../lib/store';

interface AddBillModalProps {
  open: boolean;
  onClose: () => void;
}

export function AddBillModal({ open, onClose }: AddBillModalProps) {
  const { groups, members, activeGroupId, addExpense } = useLedger();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [groupId, setGroupId] = useState(activeGroupId || groups[0]?.id || '');
  const groupMembers = members.filter((m) => m.groupId === groupId);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [aiParsed, setAiParsed] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<string>('INR');
  const [category, setCategory] = useState<Category>('Food & Dining');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [notes, setNotes] = useState('');

  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const targetGroup = activeGroupId || groups[0]?.id || '';
      setGroupId(targetGroup);
    }
  }, [open, activeGroupId, groups]);

  useEffect(() => {
    const gms = members.filter((m) => m.groupId === groupId);
    if (gms.length > 0) {
      setPaidByMemberId((prev) => (gms.some((m) => m.id === prev) ? prev : gms[0].id));
      setSelectedMemberIds(gms.map((m) => m.id));
    }
  }, [groupId, members]);

  if (!open) return null;

  const resetForm = () => {
    setReceiptFile(null);
    setReceiptPreview(null);
    setParsing(false);
    setAiParsed(false);
    setAiNote(null);
    setTitle('');
    setMerchant('');
    setAmount('');
    setCurrency('INR');
    setCategory('Food & Dining');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setSplitMode('equal');
    setExactAmounts({});
    setPercentages({});
    setError(null);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setReceiptFile(file);
    setAiNote(null);
    setError(null);

    try {
      const { base64, dataUrl } = await fileToBase64(file);
      setReceiptPreview(dataUrl);
      setParsing(true);
      try {
        const parsed = await parseReceiptWithAI(base64, file.type || 'image/jpeg');
        if (parsed.title) setTitle(parsed.title);
        if (parsed.merchant) setMerchant(parsed.merchant);
        if (parsed.amount !== null) setAmount(String(parsed.amount));
        if (parsed.currency && CURRENCIES.includes(parsed.currency as (typeof CURRENCIES)[number])) {
          setCurrency(parsed.currency);
        }
        if (parsed.date) setExpenseDate(parsed.date);
        if (parsed.category) setCategory(parsed.category);
        if (parsed.notes) setNotes(parsed.notes);
        setAiParsed(true);
        setAiNote('Receipt details extracted with AI. Review & adjust if needed.');
      } catch (aiErr) {
        setAiNote(
          aiErr instanceof Error
            ? `Receipt attached. Auto-parse skipped: ${aiErr.message}`
            : 'Receipt attached. Enter details manually.'
        );
      } finally {
        setParsing(false);
      }
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const toggleMember = (id: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const amountCents = toCents(amount);
    if (!title.trim()) return setError('Please enter a bill title.');
    if (amountCents <= 0) return setError('Please enter an amount greater than 0.');
    if (!paidByMemberId) return setError('Please select who paid.');

    let splits: Array<{ memberId: string; amountCents: number; percentage?: number }> = [];

    if (splitMode === 'equal') {
      if (selectedMemberIds.length === 0) return setError('Select at least one person to split with.');
      splits = computeEqualSplits(amountCents, selectedMemberIds);
    } else if (splitMode === 'exact') {
      splits = groupMembers
        .map((m) => ({ memberId: m.id, amountCents: toCents(exactAmounts[m.id] || '0') }))
        .filter((s) => s.amountCents > 0);
      const sum = splits.reduce((acc, s) => acc + s.amountCents, 0);
      if (Math.abs(sum - amountCents) > 1) {
        return setError('Exact split amounts must add up to the total bill.');
      }
    } else {
      const entries = groupMembers
        .map((m) => ({
          memberId: m.id,
          percentage: parseFloat(percentages[m.id] || '0') || 0,
        }))
        .filter((s) => s.percentage > 0);
      const totalPct = entries.reduce((acc, s) => acc + s.percentage, 0);
      if (Math.abs(totalPct - 100) > 0.1) {
        return setError('Percentages must add up to 100%.');
      }
      splits = computePercentageSplits(amountCents, entries);
    }

    setSaving(true);
    try {
      await addExpense({
        groupId,
        title: title.trim(),
        merchant: merchant.trim() || undefined,
        amountCents,
        currency,
        category,
        expenseDate,
        paidByMemberId,
        splits,
        receiptFile,
        aiParsed,
        notes: notes.trim() || undefined,
      });
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bill');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-stone-200 max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Add bill</h2>
            <p className="text-xs text-stone-500">Upload a receipt for AI scan or enter manually</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Receipt Upload Zone */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
            {!receiptFile ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full border border-dashed border-stone-300 hover:border-stone-400 rounded-xl p-4 flex items-center justify-center gap-3 text-left transition bg-stone-50/60 hover:bg-stone-50 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-white border border-stone-200 flex items-center justify-center text-stone-700 shrink-0">
                  <Upload className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-stone-800">
                    Upload receipt photo or PDF
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Optional — AI extracts merchant, total &amp; date automatically
                  </p>
                </div>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-stone-200 bg-stone-50">
                <div className="flex items-center gap-3 min-w-0">
                  {receiptPreview && !receiptFile.type.includes('pdf') ? (
                    <img
                      src={receiptPreview}
                      alt="Receipt preview"
                      className="w-10 h-10 rounded-lg object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-stone-600" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-stone-800 truncate">{receiptFile.name}</p>
                    <p className="text-[11px] text-stone-500 flex items-center gap-1">
                      {parsing ? (
                        <>
                          <Sparkles className="w-3 h-3 animate-pulse text-amber-600" /> Scanning with AI...
                        </>
                      ) : aiParsed ? (
                        <>
                          <Sparkles className="w-3 h-3 text-emerald-600" /> AI extracted
                        </>
                      ) : (
                        'Attached'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptFile(null);
                    setReceiptPreview(null);
                    setAiParsed(false);
                    setAiNote(null);
                  }}
                  className="text-xs text-stone-500 hover:text-stone-900 px-2 py-1 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
            {aiNote && <p className="mt-1.5 text-[11px] text-stone-500">{aiNote}</p>}
          </div>

          {/* Group & Paid by */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Group</label>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Paid by</label>
              <select
                value={paidByMemberId}
                onChange={(e) => setPaidByMemberId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              >
                {groupMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Title & Merchant */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Dinner, Groceries, Rent..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Merchant</label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              />
            </div>
          </div>

          {/* Amount, Currency, Date */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-1">
              <label className="block text-xs font-medium text-stone-600 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-2.5 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1">
              <label className="block text-xs font-medium text-stone-600 mb-1">Amount *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              />
            </div>
            <div className="col-span-1">
              <label className="block text-xs font-medium text-stone-600 mb-1">Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-2.5 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Split Section */}
          {groupMembers.length > 1 && (
            <div className="pt-2 border-t border-stone-100">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-stone-700">Split</label>
                <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs">
                  {(['equal', 'exact', 'percentage'] as SplitMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSplitMode(m)}
                      className={`px-2.5 py-1 rounded-md capitalize transition cursor-pointer ${
                        splitMode === m
                          ? 'bg-white text-stone-900 shadow-2xs font-medium'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                {groupMembers.map((m) => {
                  const checked = selectedMemberIds.includes(m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-stone-50/70"
                    >
                      {splitMode === 'equal' ? (
                        <button
                          type="button"
                          onClick={() => toggleMember(m.id)}
                          className="flex items-center gap-2.5 text-sm text-stone-800 w-full text-left cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center transition ${
                              checked
                                ? 'bg-stone-900 border-stone-900 text-white'
                                : 'border-stone-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span>{m.name}</span>
                        </button>
                      ) : (
                        <>
                          <span className="text-sm text-stone-800">{m.name}</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={splitMode === 'percentage' ? '%' : '0.00'}
                            value={
                              splitMode === 'exact'
                                ? exactAmounts[m.id] ?? ''
                                : percentages[m.id] ?? ''
                            }
                            onChange={(e) =>
                              splitMode === 'exact'
                                ? setExactAmounts((p) => ({ ...p, [m.id]: e.target.value }))
                                : setPercentages((p) => ({ ...p, [m.id]: e.target.value }))
                            }
                            className="w-24 px-2.5 py-1 text-right text-sm rounded-lg border border-stone-200 bg-white focus:outline-none"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Line items or memo (optional)"
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || parsing}
              className="px-5 py-2 rounded-xl bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
