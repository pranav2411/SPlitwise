import { useState } from 'react';
import { BarChart3, CalendarClock, PiggyBank, Plus, Receipt, Settings, Users, X } from 'lucide-react';
import type { Expense } from './types';
import { AddBillModal } from './components/AddBillModal';
import { AnalysisView } from './components/AnalysisView';
import { AuthScreen } from './components/AuthScreen';
import { BillsView } from './components/BillsView';
import { EmiView } from './components/EmiView';
import { SavingsView } from './components/SavingsView';
import { SettingsModal } from './components/SettingsModal';
import { SelectSheet } from './components/SelectSheet';
import { SplitsView } from './components/SplitsView';
import { LedgerProvider, useLedger } from './lib/store';

type Tab = 'bills' | 'splits' | 'emi' | 'savings' | 'analysis';

const ACTIVE_TAB_KEY = 'ledger_active_tab_v1';
const VALID_TABS: Tab[] = ['bills', 'splits', 'emi', 'savings', 'analysis'];

function readSavedTab(): Tab {
  try {
    const saved = localStorage.getItem(ACTIVE_TAB_KEY) as Tab | null;
    if (saved && VALID_TABS.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'bills';
}

function LedgerShell() {
  const { mode, loading, toast, dismissToast, user, groups, activeGroupId, setActiveGroupId } =
    useLedger();
  const [tab, setTabState] = useState<Tab>(readSavedTab);
  const setTab = (next: Tab) => {
    setTabState(next);
    try {
      localStorage.setItem(ACTIVE_TAB_KEY, next);
    } catch {
      // ignore storage errors
    }
  };
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 text-xs text-stone-500">
        Loading Ledger...
      </div>
    );
  }

  if (mode === 'cloud' && !user) {
    return <AuthScreen />;
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof Receipt }> = [
    { id: 'bills', label: 'Bills', icon: Receipt },
    { id: 'splits', label: 'Splits', icon: Users },
    { id: 'emi', label: 'EMI', icon: CalendarClock },
    { id: 'savings', label: 'Savings', icon: PiggyBank },
    { id: 'analysis', label: 'Analysis', icon: BarChart3 },
  ];

  const openNewBill = () => {
    setEditingExpense(null);
    setBillModalOpen(true);
  };

  const openEditBill = (exp: Expense) => {
    setEditingExpense(exp);
    setBillModalOpen(true);
  };

  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900 pb-28 sm:pb-12 overflow-x-clip">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-stone-50/95 backdrop-blur-md border-b border-stone-200/70 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-stone-900 text-stone-50 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <SelectSheet
              value={activeGroupId ?? ''}
              onChange={(val) => setActiveGroupId(val)}
              options={groups.map((g) => ({ value: g.id, label: g.name }))}
              title="Switch group"
              placeholder="Select group"
              ariaLabel="Active group"
              triggerClassName="text-sm font-semibold text-stone-900 bg-transparent px-1.5 py-1 rounded-lg hover:bg-stone-200/60 max-w-[160px] sm:max-w-xs"
            />
            {mode === 'demo' && (
              <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-medium rounded-full bg-stone-200/80 text-stone-600">
                Demo mode
              </span>
            )}
          </div>

          {/* Desktop Inline Tab Pills */}
          <nav className="hidden md:inline-flex gap-1 bg-stone-200/60 p-1 rounded-xl">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openNewBill}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add bill
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition cursor-pointer"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tablet Tab Pills (sm only; md+ is inline in header) */}
        <div className="hidden sm:block md:hidden max-w-6xl mx-auto px-4 sm:px-6 pb-2.5">
          <nav className="inline-flex gap-1 bg-stone-200/60 p-1 rounded-xl">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 space-y-4">
        {tab === 'bills' && <BillsView onEditBill={openEditBill} />}
        {tab === 'splits' && <SplitsView />}
        {tab === 'emi' && <EmiView />}
        {tab === 'savings' && <SavingsView />}
        {tab === 'analysis' && <AnalysisView />}
      </main>

      {/* Floating Mobile Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-5 right-5 max-w-sm mx-auto z-30 bg-white/95 backdrop-blur-md border border-stone-200/80 rounded-full shadow-lg shadow-stone-900/10 px-2 py-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                active ? 'text-stone-900 bg-stone-100' : 'text-stone-400 hover:text-stone-600'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Small Bottom Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-[80] max-w-[calc(100vw-2rem)] px-3.5 py-2 rounded-full shadow-lg border text-xs font-medium flex items-center gap-2 transition-all ${
            toast.type === 'error'
              ? 'bg-stone-900 text-rose-200 border-stone-800'
              : 'bg-stone-900 text-stone-50 border-stone-800'
          }`}
        >
          <span className="truncate">{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="p-0.5 rounded-full hover:bg-stone-800 text-stone-400 hover:text-stone-100 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <AddBillModal
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        expenseToEdit={editingExpense}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <LedgerProvider>
      <LedgerShell />
    </LedgerProvider>
  );
}
