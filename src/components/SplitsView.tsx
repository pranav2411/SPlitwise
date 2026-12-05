import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, UserPlus } from 'lucide-react';
import { formatCents } from '../lib/currency';
import { computeMemberBalances, simplifyDebts } from '../lib/splits';
import { useLedger } from '../lib/store';

export function SplitsView() {
  const {
    groups,
    members,
    expenses,
    settlements,
    activeGroupId,
    addMember,
    createGroup,
    recordSettlement,
  } = useLedger();

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [busy, setBusy] = useState(false);

  const currentGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];
  const groupMembers = useMemo(
    () => members.filter((m) => m.groupId === currentGroup?.id),
    [members, currentGroup]
  );
  const groupExpenses = useMemo(
    () => expenses.filter((e) => e.groupId === currentGroup?.id),
    [expenses, currentGroup]
  );
  const groupSettlements = useMemo(
    () => settlements.filter((s) => s.groupId === currentGroup?.id),
    [settlements, currentGroup]
  );

  const memberMap = useMemo(
    () => Object.fromEntries(groupMembers.map((m) => [m.id, m.name])),
    [groupMembers]
  );

  const primaryCurrency = groupExpenses[0]?.currency ?? 'INR';

  const balances = useMemo(
    () => computeMemberBalances(groupMembers, groupExpenses, groupSettlements),
    [groupMembers, groupExpenses, groupSettlements]
  );

  const simplified = useMemo(() => simplifyDebts(balances), [balances]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentGroup || !newMemberName.trim()) return;
    setBusy(true);
    try {
      await addMember(currentGroup.id, newMemberName, newMemberEmail || undefined);
      setNewMemberName('');
      setNewMemberEmail('');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setBusy(true);
    try {
      await createGroup(newGroupName);
      setNewGroupName('');
      setShowNewGroup(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async (fromId: string, toId: string, amountCents: number) => {
    if (!currentGroup) return;
    setBusy(true);
    try {
      await recordSettlement({
        groupId: currentGroup.id,
        fromMemberId: fromId,
        toMemberId: toId,
        amountCents,
        note: 'Settled in Ledger',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!currentGroup) return null;

  return (
    <div className="space-y-5">
      {/* Suggested Settlements (Who owes whom) */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-stone-900">Balances &amp; Settlements</h2>
          <span className="text-xs text-stone-500">{currentGroup.name}</span>
        </div>

        {simplified.length === 0 ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
            <p className="text-sm font-medium text-stone-800">All settled up</p>
            <p className="text-xs text-stone-500 mt-0.5">No pending balances in this group.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {simplified.map((edge) => (
              <div
                key={`${edge.fromMemberId}-${edge.toMemberId}`}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-50 border border-stone-100"
              >
                <div className="flex items-center gap-2 text-sm min-w-0">
                  <span className="font-medium text-stone-900 truncate">
                    {memberMap[edge.fromMemberId] ?? 'Member'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span className="font-medium text-stone-900 truncate">
                    {memberMap[edge.toMemberId] ?? 'Member'}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-semibold tabular-nums text-stone-900">
                    {formatCents(edge.amountCents, primaryCurrency)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleSettle(edge.fromMemberId, edge.toMemberId, edge.amountCents)
                    }
                    className="px-3 py-1.5 rounded-lg bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition disabled:opacity-50 cursor-pointer"
                  >
                    Settle
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Net Balance per Member */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-stone-900 mb-3">Members</h3>
        <div className="divide-y divide-stone-100">
          {groupMembers.map((m) => {
            const net = balances[m.id] ?? 0;
            return (
              <div key={m.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <p className="font-medium text-stone-800">{m.name}</p>
                  {m.email && <p className="text-xs text-stone-400">{m.email}</p>}
                </div>
                <span
                  className={`font-semibold tabular-nums ${
                    net > 1
                      ? 'text-emerald-600'
                      : net < -1
                        ? 'text-amber-700'
                        : 'text-stone-400'
                  }`}
                >
                  {net > 1
                    ? `+${formatCents(net, primaryCurrency)}`
                    : net < -1
                      ? formatCents(net, primaryCurrency)
                      : 'Settled'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Add Friend to Group */}
        <form onSubmit={handleAddMember} className="mt-4 pt-4 border-t border-stone-100 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            placeholder="Friend's name"
            className="flex-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
          />
          <input
            type="email"
            value={newMemberEmail}
            onChange={(e) => setNewMemberEmail(e.target.value)}
            placeholder="Email (optional, for sync)"
            className="flex-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !newMemberName.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition disabled:opacity-40 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" /> Add person
          </button>
        </form>
      </section>

      {/* Settlement History */}
      {groupSettlements.length > 0 && (
        <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-stone-900 mb-3">Settlement history</h3>
          <div className="divide-y divide-stone-100">
            {groupSettlements.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                <span className="text-stone-600">
                  <strong className="font-medium text-stone-900">
                    {memberMap[s.fromMemberId] ?? 'Member'}
                  </strong>{' '}
                  paid{' '}
                  <strong className="font-medium text-stone-900">
                    {memberMap[s.toMemberId] ?? 'Member'}
                  </strong>
                  {' · '}
                  {s.settledAt.slice(0, 10)}
                </span>
                <span className="font-semibold tabular-nums text-stone-900">
                  {formatCents(s.amountCents, primaryCurrency)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create New Group */}
      <div className="flex justify-end">
        {!showNewGroup ? (
          <button
            type="button"
            onClick={() => setShowNewGroup(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Create new group
          </button>
        ) : (
          <form onSubmit={handleCreateGroup} className="w-full flex gap-2">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="New group name (e.g. Goa Trip)"
              autoFocus
              className="flex-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !newGroupName.trim()}
              className="px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setShowNewGroup(false)}
              className="px-3 py-2 text-xs text-stone-500 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
