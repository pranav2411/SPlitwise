import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Camera, Check, FileText, Image, Sparkles, UserPlus, X } from 'lucide-react';
import {
  CATEGORIES,
  INCOME_CATEGORIES,
  type Category,
  type EntryType,
  type Expense,
  type SplitMode,
} from '../types';
import { CURRENCIES, formatCents, toCents } from '../lib/currency';
import { fileToBase64, parseReceiptWithAI } from '../lib/receiptAi';
import { computeEqualSplits, computePercentageSplits } from '../lib/splits';
import { getErrorMessage, isPersonalGroup, useLedger } from '../lib/store';
import { supabase } from '../lib/supabase';
import { SelectSheet } from './SelectSheet';

interface AddBillModalProps {
  open: boolean;
  onClose: () => void;
  expenseToEdit?: Expense | null;
}

export function AddBillModal({ open, onClose, expenseToEdit = null }: AddBillModalProps) {
  const { groups, members, activeGroupId, addExpense, updateExpense, addMember, showToast } =
    useLedger();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [groupId, setGroupId] = useState(activeGroupId || groups[0]?.id || '');
  const selectedGroupIsPersonal = useMemo(
    () => isPersonalGroup(groups.find((g) => g.id === groupId)),
    [groups, groupId]
  );
  const groupMembers = useMemo(
    () => members.filter((m) => m.groupId === groupId),
    [members, groupId]
  );

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [aiParsed, setAiParsed] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [title, setTitle] = useState('');
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<string>('INR');
  const [category, setCategory] = useState<Category>('Food & Dining');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [multiPayer, setMultiPayer] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');

  const [isEmi, setIsEmi] = useState(false);
  const [emiMonthlyAmount, setEmiMonthlyAmount] = useState('');
  const [emiTotalMonths, setEmiTotalMonths] = useState('');
  const [emiPaidCount, setEmiPaidCount] = useState('0');
  const [emiDueDay, setEmiDueDay] = useState('');

  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});

  // Inline friend add (for friends not using the app)
  const [inlineFriendName, setInlineFriendName] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);

  const [saving, setSaving] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const reportError = (msg: string) => {
    showToast(msg, 'error');
  };

  useEffect(() => {
    if (!open) return;
    setAiNote(null);

    if (expenseToEdit) {
      setEntryType(expenseToEdit.entryType ?? 'expense');
      setGroupId(expenseToEdit.groupId);
      setTitle(expenseToEdit.title);
      setMerchant(expenseToEdit.merchant ?? '');
      setAmount(String(expenseToEdit.amountCents / 100));
      setCurrency(expenseToEdit.currency);
      setCategory(expenseToEdit.category);
      setExpenseDate(expenseToEdit.expenseDate);
      setPaidByMemberId(expenseToEdit.paidByMemberId);
      if (expenseToEdit.payers && expenseToEdit.payers.length > 1) {
        setMultiPayer(true);
        const pMap: Record<string, string> = {};
        for (const p of expenseToEdit.payers) {
          pMap[p.memberId] = String(p.amountCents / 100);
        }
        setPayerAmounts(pMap);
      } else {
        setMultiPayer(false);
        setPayerAmounts({});
      }
      setNotes(expenseToEdit.notes ?? '');
      setIsEmi(Boolean(expenseToEdit.isEmi));
      setEmiMonthlyAmount(
        expenseToEdit.emiMonthlyAmountCents != null
          ? String(expenseToEdit.emiMonthlyAmountCents / 100)
          : ''
      );
      setEmiTotalMonths(
        expenseToEdit.emiTotalMonths != null ? String(expenseToEdit.emiTotalMonths) : ''
      );
      setEmiPaidCount(
        expenseToEdit.emiPaidCount != null ? String(expenseToEdit.emiPaidCount) : '0'
      );
      setEmiDueDay(
        expenseToEdit.emiDueDay != null ? String(expenseToEdit.emiDueDay) : ''
      );
      setReceiptFile(null);
      setReceiptPreview(expenseToEdit.receiptUrl ?? null);
      if (!expenseToEdit.receiptUrl && expenseToEdit.receiptPath && supabase) {
        supabase.storage
          .from('receipts')
          .createSignedUrl(expenseToEdit.receiptPath, 60 * 60 * 24)
          .then(({ data }) => {
            if (data?.signedUrl) setReceiptPreview(data.signedUrl);
          });
      }
      setAiParsed(expenseToEdit.aiParsed);

      const hasPct = expenseToEdit.splits.some((s) => s.percentage != null);
      const allEqual =
        expenseToEdit.splits.length > 0 &&
        expenseToEdit.splits.every(
          (s) => Math.abs(s.amountCents - expenseToEdit.splits[0].amountCents) <= 1
        );

      if (hasPct) {
        setSplitMode('percentage');
        const pctMap: Record<string, string> = {};
        for (const s of expenseToEdit.splits) {
          pctMap[s.memberId] = String(s.percentage ?? 0);
        }
        setPercentages(pctMap);
        setSelectedMemberIds(expenseToEdit.splits.map((s) => s.memberId));
      } else if (allEqual) {
        setSplitMode('equal');
        setSelectedMemberIds(expenseToEdit.splits.map((s) => s.memberId));
      } else {
        setSplitMode('exact');
        const exMap: Record<string, string> = {};
        for (const s of expenseToEdit.splits) {
          exMap[s.memberId] = String(s.amountCents / 100);
        }
        setExactAmounts(exMap);
        setSelectedMemberIds(expenseToEdit.splits.map((s) => s.memberId));
      }
    } else {
      const targetGroup = activeGroupId || groups[0]?.id || '';
      setEntryType('expense');
      setGroupId(targetGroup);
      setTitle('');
      setMerchant('');
      setAmount('');
      setCurrency('INR');
      setCategory('Food & Dining');
      setExpenseDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      setIsEmi(false);
      setEmiMonthlyAmount('');
      setEmiTotalMonths('');
      setEmiPaidCount('0');
      setEmiDueDay('');
      setReceiptFile(null);
      setReceiptPreview(null);
      setAiParsed(false);
      setMultiPayer(false);
      setPayerAmounts({});
      setSplitMode('equal');
      setExactAmounts({});
      setPercentages({});
    }
  }, [open, expenseToEdit]);

  useEffect(() => {
    if (!open) return;
    if (groupMembers.length > 0) {
      setPaidByMemberId((prev) =>
        groupMembers.some((m) => m.id === prev) ? prev : groupMembers[0].id
      );
      if (!expenseToEdit) {
        setSelectedMemberIds((prev) => {
          const valid = prev.filter((id) => groupMembers.some((m) => m.id === id));
          return valid.length > 0 ? valid : groupMembers.map((m) => m.id);
        });
      }
    }
  }, [open, groupId, groupMembers, expenseToEdit]);

  if (!open) return null;

  const totalCents = toCents(amount);

  const liveSplitSummary = (() => {
    if (totalCents <= 0) return null;
    if (splitMode === 'equal') {
      if (selectedMemberIds.length === 0) return 'Select at least 1 person';
      const perPerson = Math.round(totalCents / selectedMemberIds.length);
      return `${formatCents(perPerson, currency)} / person (${selectedMemberIds.length} ${
        selectedMemberIds.length === 1 ? 'person' : 'people'
      })`;
    }
    if (splitMode === 'exact') {
      const sum = groupMembers.reduce(
        (acc, m) => acc + toCents(exactAmounts[m.id] || '0'),
        0
      );
      const diff = totalCents - sum;
      return diff === 0
        ? 'Exact total matched'
        : diff > 0
          ? `${formatCents(diff, currency)} remaining to allocate`
          : `Over by ${formatCents(-diff, currency)}`;
    }
    const pctSum = groupMembers.reduce(
      (acc, m) => acc + (parseFloat(percentages[m.id] || '0') || 0),
      0
    );
    const diff = Math.round((100 - pctSum) * 10) / 10;
    return Math.abs(diff) < 0.1
      ? '100% allocated'
      : diff > 0
        ? `${diff}% remaining`
        : `Over by ${-diff}%`;
  })();

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setReceiptFile(file);
    setAiNote(null);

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
      reportError('Could not read the selected file.');
    }
  };

  const handleInlineAddFriend = async () => {
    const trimmed = inlineFriendName.trim();
    if (!trimmed || !groupId) return;
    setAddingFriend(true);
    try {
      const created = await addMember(groupId, trimmed);
      setSelectedMemberIds((prev) => [...prev, created.id]);
      setInlineFriendName('');
    } catch (err) {
      reportError(getErrorMessage(err, 'Could not add friend'));
    } finally {
      setAddingFriend(false);
    }
  };

  const toggleMember = (id: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const amountCents = toCents(amount);
    if (!title.trim()) return reportError('Please enter a bill title.');
    if (amountCents <= 0) return reportError('Please enter an amount greater than 0.');

    let emiMonthlyCents: number | null = null;
    let emiMonthsNum: number | null = null;
    let emiPaidNum = 0;
    let emiDueDayNum: number | null = null;
    if (entryType === 'expense' && isEmi) {
      emiMonthlyCents = toCents(emiMonthlyAmount);
      emiMonthsNum = parseInt(emiTotalMonths, 10);
      emiPaidNum = parseInt(emiPaidCount || '0', 10);
      if (emiMonthlyCents <= 0) {
        return reportError('Please enter a valid monthly EMI amount.');
      }
      if (!Number.isFinite(emiMonthsNum) || emiMonthsNum < 1) {
        return reportError('Total EMI months must be at least 1.');
      }
      if (!Number.isFinite(emiPaidNum) || emiPaidNum < 0 || emiPaidNum > emiMonthsNum) {
        return reportError(`Paid count must be between 0 and ${emiMonthsNum}.`);
      }
      if (emiDueDay.trim()) {
        const parsedDay = parseInt(emiDueDay, 10);
        if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) {
          return reportError('EMI due day must be between 1 and 31.');
        }
        emiDueDayNum = parsedDay;
      }
    }

    let primaryPayerId = paidByMemberId;
    let payersPayload: Array<{ memberId: string; amountCents: number }> | undefined;

    if (entryType === 'expense' && multiPayer) {
      const entries = groupMembers
        .map((m) => ({ memberId: m.id, amountCents: toCents(payerAmounts[m.id] || '0') }))
        .filter((p) => p.amountCents > 0);
      const paidSum = entries.reduce((acc, p) => acc + p.amountCents, 0);
      if (entries.length === 0) return reportError('Enter how much each person paid.');
      if (Math.abs(paidSum - amountCents) > 1) {
        return reportError('Paid amounts must add up to the total bill.');
      }
      primaryPayerId = entries[0].memberId;
      payersPayload = entries;
    } else if (!primaryPayerId) {
      return reportError('Please select who paid.');
    }

    let splits: Array<{ memberId: string; amountCents: number; percentage?: number }> = [];

    if (entryType === 'income') {
      splits = [{ memberId: primaryPayerId, amountCents }];
    } else if (splitMode === 'equal') {
      if (selectedMemberIds.length === 0) return reportError('Select at least one person to split with.');
      splits = computeEqualSplits(amountCents, selectedMemberIds);
    } else if (splitMode === 'exact') {
      splits = groupMembers
        .map((m) => ({ memberId: m.id, amountCents: toCents(exactAmounts[m.id] || '0') }))
        .filter((s) => s.amountCents > 0);
      const sum = splits.reduce((acc, s) => acc + s.amountCents, 0);
      if (Math.abs(sum - amountCents) > 1) {
        return reportError('Exact split amounts must add up to the total bill.');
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
        return reportError('Percentages must add up to 100%.');
      }
      splits = computePercentageSplits(amountCents, entries);
    }

    setSaving(true);
    try {
      const payload = {
        groupId,
        entryType,
        title: title.trim(),
        merchant: merchant.trim() || undefined,
        amountCents,
        currency,
        category,
        expenseDate,
        paidByMemberId: primaryPayerId,
        payers: payersPayload,
        splits,
        receiptFile,
        aiParsed,
        notes: notes.trim() || undefined,
        isEmi: entryType === 'expense' && isEmi,
        emiMonthlyAmountCents: entryType === 'expense' && isEmi ? emiMonthlyCents : null,
        emiTotalMonths: entryType === 'expense' && isEmi ? emiMonthsNum : null,
        emiPaidCount: entryType === 'expense' && isEmi ? emiPaidNum : 0,
        emiDueDay: entryType === 'expense' && isEmi ? emiDueDayNum : null,
      };
      if (expenseToEdit) {
        await updateExpense(expenseToEdit.id, payload);
      } else {
        await addExpense(payload);
      }
      onClose();
    } catch (err) {
      reportError(getErrorMessage(err, 'Failed to save bill'));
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
            <h2 className="text-base font-semibold text-stone-900">
              {expenseToEdit ? 'Edit bill' : 'Add bill'}
            </h2>
            <p className="text-xs text-stone-500">
              Upload a receipt or enter manually &amp; split with anyone
            </p>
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
          {/* Expense vs Received toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100">
            <button
              type="button"
              onClick={() => {
                setEntryType('expense');
                if ((INCOME_CATEGORIES as readonly string[]).includes(category) && category !== 'Other') {
                  setCategory('Food & Dining');
                }
              }}
              className={`py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                entryType === 'expense'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Bill / Expense
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryType('income');
                if (!(INCOME_CATEGORIES as readonly string[]).includes(category)) {
                  setCategory('Gift');
                }
              }}
              className={`py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                entryType === 'income'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Received (Gift / In)
            </button>
          </div>

          {/* Receipt Upload Zone */}
          <div>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
            {!receiptFile && !receiptPreview ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="border border-dashed border-stone-300 hover:border-stone-400 rounded-xl p-3.5 flex flex-col items-center justify-center gap-1.5 transition bg-stone-50/60 hover:bg-stone-50 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 flex items-center justify-center text-stone-700">
                      <Camera className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-medium text-stone-800">Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="border border-dashed border-stone-300 hover:border-stone-400 rounded-xl p-3.5 flex flex-col items-center justify-center gap-1.5 transition bg-stone-50/60 hover:bg-stone-50 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 flex items-center justify-center text-stone-700">
                      <Image className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-medium text-stone-800">Gallery / PDF</span>
                  </button>
                </div>
                <p className="text-[11px] text-center text-stone-500">
                  Optional — AI extracts merchant, total &amp; date automatically
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-stone-200 bg-stone-50 overflow-hidden">
                {receiptPreview &&
                !(receiptFile?.type ?? expenseToEdit?.receiptMime ?? '').includes('pdf') ? (
                  <button
                    type="button"
                    onClick={() => setPreviewExpanded(true)}
                    className="w-full bg-stone-100 hover:bg-stone-200/60 transition flex items-center justify-center p-2 cursor-pointer border-b border-stone-200/70"
                    title="Tap to view full receipt"
                  >
                    <img
                      src={receiptPreview}
                      alt="Attached receipt"
                      className="max-h-40 w-auto rounded-lg object-contain"
                    />
                  </button>
                ) : null}
                <div className="flex items-center justify-between gap-3 p-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {(receiptFile?.type ?? expenseToEdit?.receiptMime ?? '').includes('pdf') && (
                      <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-stone-600" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-stone-800 truncate">
                        {receiptFile?.name ?? 'Attached receipt'}
                      </p>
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
                  <div className="flex items-center gap-2 shrink-0">
                    {receiptPreview && (
                      <button
                        type="button"
                        onClick={() => setPreviewExpanded(true)}
                        className="text-xs font-medium text-stone-700 hover:text-stone-900 px-2 py-1 rounded-lg bg-white border border-stone-200 cursor-pointer"
                      >
                        View
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs text-stone-600 hover:text-stone-900 px-2 py-1 cursor-pointer"
                    >
                      Replace
                    </button>
                  </div>
                </div>
              </div>
            )}
            {aiNote && <p className="mt-1.5 text-[11px] text-stone-500">{aiNote}</p>}
          </div>

          {/* Group & Paid by */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Group</label>
              <SelectSheet
                value={groupId}
                onChange={setGroupId}
                disabled={Boolean(expenseToEdit)}
                title="Select group"
                options={groups.map((g) => ({ value: g.id, label: g.name }))}
                triggerClassName="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Paid by</label>
              <SelectSheet
                value={multiPayer ? '__multiple__' : paidByMemberId}
                onChange={(val) => {
                  if (val === '__multiple__') {
                    setMultiPayer(true);
                  } else {
                    setMultiPayer(false);
                    setPaidByMemberId(val);
                  }
                }}
                title="Who paid?"
                options={[
                  ...groupMembers.map((m) => ({
                    value: m.id,
                    label: m.name,
                    hint: !m.userId ? 'Guest' : undefined,
                  })),
                  ...(entryType === 'expense' && groupMembers.length > 1
                    ? [{ value: '__multiple__', label: 'Multiple people', hint: 'Split who paid' }]
                    : []),
                ]}
                triggerClassName="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
              />
            </div>
          </div>

          {entryType === 'expense' && multiPayer && (
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-stone-700">Paid by multiple people</span>
                {totalCents > 0 && (
                  <span className="text-stone-500 tabular-nums">
                    {(() => {
                      const sum = groupMembers.reduce(
                        (acc, m) => acc + toCents(payerAmounts[m.id] || '0'),
                        0
                      );
                      const diff = totalCents - sum;
                      return diff === 0
                        ? 'Matched'
                        : diff > 0
                          ? `${formatCents(diff, currency)} left`
                          : `Over by ${formatCents(-diff, currency)}`;
                    })()}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {groupMembers.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-stone-800 truncate">{m.name}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={payerAmounts[m.id] ?? ''}
                      onChange={(e) =>
                        setPayerAmounts((p) => ({ ...p, [m.id]: e.target.value }))
                      }
                      className="w-24 px-2.5 py-1 text-right text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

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
            <div>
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
            <SelectSheet
              value={category}
              onChange={(val) => setCategory(val as Category)}
              title="Select category"
              options={(entryType === 'income' ? INCOME_CATEGORIES : CATEGORIES).map((c) => ({
                value: c,
                label: c,
              }))}
              triggerClassName="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white hover:border-stone-300"
            />
          </div>

          {/* Track as EMI */}
          {entryType === 'expense' && (
            <div className="pt-3 border-t border-stone-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEmi}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsEmi(next);
                      if (next && !emiTotalMonths) setEmiTotalMonths('12');
                    }}
                    className="w-4 h-4 rounded border-stone-300 accent-stone-900 cursor-pointer"
                  />
                  <CalendarClock className="w-3.5 h-3.5 text-stone-500" />
                  Track as EMI
                </label>
                {isEmi && toCents(emiMonthlyAmount) > 0 && parseInt(emiTotalMonths, 10) > 0 && (
                  <span className="text-[11px] text-stone-500 tabular-nums">
                    EMI total:{' '}
                    {formatCents(
                      toCents(emiMonthlyAmount) * parseInt(emiTotalMonths, 10),
                      currency
                    )}
                  </span>
                )}
              </div>

              {isEmi && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-stone-50/80 border border-stone-200/70">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Monthly EMI *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={emiMonthlyAmount}
                      onChange={(e) => setEmiMonthlyAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Total Months *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={emiTotalMonths}
                      onChange={(e) => setEmiTotalMonths(e.target.value)}
                      placeholder="12"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Paid Count
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={emiPaidCount}
                      onChange={(e) => setEmiPaidCount(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Due Day (1–31)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      step="1"
                      value={emiDueDay}
                      onChange={(e) => setEmiDueDay(e.target.value)}
                      placeholder="e.g. 5"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Split Section — Always visible for expenses, hidden for received income */}
          {entryType === 'expense' && (
          <div className="pt-3 border-t border-stone-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-medium text-stone-700">Split bill</label>
                {liveSplitSummary && (
                  <p className="text-[11px] text-stone-500">{liveSplitSummary}</p>
                )}
              </div>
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
                const equalShareCents =
                  splitMode === 'equal' && checked && selectedMemberIds.length > 0 && totalCents > 0
                    ? Math.round(totalCents / selectedMemberIds.length)
                    : 0;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-stone-50/70"
                  >
                    {splitMode === 'equal' ? (
                      <button
                        type="button"
                        onClick={() => toggleMember(m.id)}
                        className="flex items-center justify-between w-full text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 text-sm text-stone-800">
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
                          {!m.userId && (
                            <span className="text-[10px] text-stone-400">guest</span>
                          )}
                        </span>
                        {equalShareCents > 0 && (
                          <span className="text-xs tabular-nums text-stone-500">
                            {formatCents(equalShareCents, currency)}
                          </span>
                        )}
                      </button>
                    ) : (
                      <>
                        <span className="text-sm text-stone-800">
                          {m.name}
                          {!m.userId && (
                            <span className="ml-1.5 text-[10px] text-stone-400">guest</span>
                          )}
                        </span>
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

            {/* Inline Add Friend (works for friends not using the app, hidden for Personal group) */}
            {!selectedGroupIsPersonal && (
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={inlineFriendName}
                  onChange={(e) => setInlineFriendName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleInlineAddFriend();
                    }
                  }}
                  placeholder="Add friend by name (no app needed)..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={addingFriend || !inlineFriendName.trim()}
                  onClick={handleInlineAddFriend}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            )}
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
              {saving ? 'Saving...' : expenseToEdit ? 'Update bill' : 'Save bill'}
            </button>
          </div>
        </form>
      </div>

      {previewExpanded && receiptPreview && (
        <div
          className="fixed inset-0 z-[90] bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewExpanded(false);
          }}
        >
          <div
            className="relative max-w-2xl w-full max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl p-3 flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewExpanded(false)}
              className="self-end p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 mb-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {(receiptFile?.type ?? expenseToEdit?.receiptMime ?? '').includes('pdf') ? (
              <iframe
                src={receiptPreview}
                title="Receipt PDF"
                className="w-full h-[75vh] rounded-xl border border-stone-200"
              />
            ) : (
              <img
                src={receiptPreview}
                alt="Full receipt"
                className="max-h-[78vh] w-auto rounded-xl object-contain"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
