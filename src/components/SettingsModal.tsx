import { useState } from 'react';
import { Cloud, HardDrive, LogOut, RotateCcw, X } from 'lucide-react';
import { getSavedGeminiKey, saveGeminiKey } from '../lib/receiptAi';
import { useLedger } from '../lib/store';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { mode, user, signOut, resetDemoData } = useLedger();
  const [geminiKey, setGeminiKey] = useState(() => getSavedGeminiKey());
  const [savedToast, setSavedToast] = useState(false);

  if (!open) return null;

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(geminiKey);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-stone-200 p-5 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-stone-900">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Connection status */}
        <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80 flex items-start gap-3">
          {mode === 'cloud' ? (
            <Cloud className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
          ) : (
            <HardDrive className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          )}
          <div className="text-xs">
            <p className="font-medium text-stone-900">
              {mode === 'cloud' ? 'Supabase Cloud Sync Active' : 'Local Demo Mode'}
            </p>
            <p className="text-stone-500 mt-0.5">
              {mode === 'cloud'
                ? `Signed in as ${user?.email}`
                : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable cloud sync.'}
            </p>
          </div>
        </div>

        {/* Optional Gemini API key for direct AI receipt parsing */}
        <form onSubmit={handleSaveKey} className="space-y-2">
          <label className="block text-xs font-medium text-stone-700">
            Gemini API Key (AI Receipt Scan)
          </label>
          <p className="text-[11px] text-stone-500">
            Used if the Supabase <code className="bg-stone-100 px-1 rounded">parse-receipt</code>{' '}
            Edge Function isn&apos;t deployed yet. Stored only in your browser.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza..."
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 cursor-pointer"
            >
              {savedToast ? 'Saved' : 'Save'}
            </button>
          </div>
        </form>

        <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
          {mode === 'demo' ? (
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset sample data
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await signOut();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          )}
          <span className="text-[11px] text-stone-400">Ledger PWA</span>
        </div>
      </div>
    </div>
  );
}
