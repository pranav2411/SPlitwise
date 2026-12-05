import { X, FileText, Download } from 'lucide-react';
import type { Expense } from '../types';
import { formatCents } from '../lib/currency';

interface ReceiptViewerModalProps {
  expense: Expense | null;
  onClose: () => void;
}

export function ReceiptViewerModal({ expense, onClose }: ReceiptViewerModalProps) {
  if (!expense || !expense.receiptUrl) return null;

  const isPdf = expense.receiptMime?.includes('pdf') || expense.receiptUrl.startsWith('data:application/pdf');

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl overflow-hidden shadow-xl border border-stone-200 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900 truncate">{expense.title}</h3>
            <p className="text-xs text-stone-500">
              {expense.merchant ? `${expense.merchant} · ` : ''}
              {formatCents(expense.amountCents, expense.currency)} · {expense.expenseDate}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <a
              href={expense.receiptUrl}
              download={`receipt-${expense.expenseDate}-${expense.title.replace(/\s+/g, '-').toLowerCase()}`}
              className="p-2 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition"
              title="Download receipt"
            >
              <Download className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-stone-100 flex items-center justify-center p-4">
          {isPdf ? (
            <div className="w-full h-[65vh] flex flex-col items-center justify-center gap-3">
              <iframe
                src={expense.receiptUrl}
                title={expense.title}
                className="w-full h-full rounded-xl border border-stone-200 bg-white"
              />
              <a
                href={expense.receiptUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-stone-600 hover:text-stone-900"
              >
                <FileText className="w-3.5 h-3.5" /> Open PDF in new tab
              </a>
            </div>
          ) : (
            <img
              src={expense.receiptUrl}
              alt={expense.title}
              className="max-h-[72vh] w-auto rounded-xl object-contain shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
}
