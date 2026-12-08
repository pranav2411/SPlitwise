import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { formatCents, toCents } from '../lib/currency';
import { computeMemberBalances, simplifyDebts } from '../lib/splits';
import { getErrorMessage, isPersonalGroup, useLedger } from '../lib/store';

export function SplitsView() {
  const {
    groups,
    members,
    expenses,
    settlements,
    activeGroupId,
    addMember,
    updateMember,
    deleteMember,
    createGroup,
    renameGroup,
    deleteGroup,
    recordSettlement,
    deleteSettlement,
    showToast,
  } = useLedger();

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [renamingGroup, setRenamingGroup] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customSettleKey, setCustomSettleKey] = useState<string | null>(null);
  const [customSettleAmount, setCustomSettleAmount] = useState('');
  const [editingMemberMap, setEditingMemberMap] = useState<
    Record<string, { name: string; email: string }>
  >({});
  const [busy, setBusy] = useState(false);

  const currentGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];
  const currentIsPersonal = isPersonalGroup(currentGroup);
  const groupMembers = useMemo(
    () => members.filter((m) => m.groupId === currentGroup?.id),
    [members, currentGroup]
  );
  const groupExpenses = useMemo(
    () => expenses.filter((e) => !e.isEmi && e.groupId === currentGroup?.id),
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

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const buildFriendSummaryText = (memberId: string) => {
    const name = memberMap[memberId] ?? 'Friend';
    const net = balances[memberId] ?? 0;
    const memberBills = groupExpenses.filter(
      (e) => e.paidByMemberId === memberId || e.splits.some((s) => s.memberId === memberId)
    );

    const lines = memberBills.map((e) => {
      const share = e.splits.find((s) => s.memberId === memberId)?.amountCents ?? 0;
      const paid = e.paidByMemberId === memberId ? ` (paid ${formatCents(e.amountCents, e.currency)})` : '';
      return `• ${e.title} (${e.expenseDate}): share ${formatCents(share, e.currency)}${paid}`;
    });

    const netLine =
      net < -1
        ? `Total to pay: ${formatCents(-net, primaryCurrency)}`
        : net > 1
          ? `Total owed to ${name}: ${formatCents(net, primaryCurrency)}`
          : 'All settled up!';

    const transfers = simplified
      .filter((t) => t.fromMemberId === memberId || t.toMemberId === memberId)
      .map(
        (t) =>
          `${memberMap[t.fromMemberId]} → ${memberMap[t.toMemberId]}: ${formatCents(
            t.amountCents,
            primaryCurrency
          )}`
      );

    return [
      `${currentGroup?.name ?? 'Ledger'} — Split summary for ${name}`,
      netLine,
      transfers.length > 0 ? `Settlement: ${transfers.join(', ')}` : '',
      lines.length > 0 ? `\nBills:\n${lines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const buildGroupSummaryText = () => {
    if (simplified.length === 0) {
      return `${currentGroup?.name ?? 'Ledger'}: All settled up!`;
    }
    const lines = simplified.map(
      (t) =>
        `• ${memberMap[t.fromMemberId]} pays ${memberMap[t.toMemberId]} ${formatCents(
          t.amountCents,
          primaryCurrency
        )}`
    );
    return `${currentGroup?.name ?? 'Ledger'} — Settlements:\n${lines.join('\n')}`;
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentGroup || !newMemberName.trim()) return;
    setBusy(true);
    try {
      await addMember(currentGroup.id, newMemberName, newMemberEmail || undefined);
      setNewMemberName('');
      setNewMemberEmail('');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to add person'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusy(true);
    try {
      await deleteMember(memberId);
    } catch (err) {
      showToast(getErrorMessage(err, 'Cannot remove person'), 'error');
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
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create group'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async (fromId: string, toId: string, amountCents: number) => {
    if (!currentGroup || amountCents <= 0) return;
    setBusy(true);
    try {
      await recordSettlement({
        groupId: currentGroup.id,
        fromMemberId: fromId,
        toMemberId: toId,
        amountCents,
        note: 'Settled in Ledger',
      });
      setCustomSettleKey(null);
      setCustomSettleAmount('');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to record settlement'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRevertSettlement = async (settlementId: string) => {
    setBusy(true);
    try {
      await deleteSettlement(settlementId);
      showToast('Settlement reverted', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to revert settlement'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!currentGroup) {
    return (
      <div className="bg-white border border-stone-200/80 rounded-2xl p-6 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900">Create a group</h2>
        <p className="text-xs text-stone-500">
          Create a group (e.g. &ldquo;Apartment&rdquo;, &ldquo;Goa Trip&rdquo;, or &ldquo;Personal&rdquo;) to start adding people and splitting bills.
        </p>
        <form onSubmit={handleCreateGroup} className="flex gap-2">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Group name (e.g. Goa Trip)"
            className="flex-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !newGroupName.trim()}
            className="px-4 py-2 rounded-xl bg-stone-900 text-stone-50 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            Create group
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
      <div className="space-y-5">
      {/* Suggested Settlements (Who owes whom) */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Balances &amp; Settlements</h2>
            {!renamingGroup ? (
              <div className="flex items-center gap-1.5 mt-0.5">
                <p className="text-xs text-stone-500">{currentGroup.name}</p>
                {!currentIsPersonal && (
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(currentGroup.name);
                      setRenamingGroup(true);
                    }}
                    className="p-0.5 rounded text-stone-400 hover:text-stone-900 cursor-pointer"
                    title="Rename group"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!renameDraft.trim()) return;
                  setBusy(true);
                  try {
                    await renameGroup(currentGroup.id, renameDraft);
                    setRenamingGroup(false);
                    showToast('Group renamed', 'success');
                  } catch (err) {
                    showToast(getErrorMessage(err, 'Failed to rename group'), 'error');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1.5 mt-1"
              >
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  autoFocus
                  className="px-2 py-0.5 text-xs rounded-lg border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !renameDraft.trim()}
                  className="px-2 py-0.5 rounded-lg bg-stone-900 text-stone-50 text-[11px] font-medium cursor-pointer disabled:opacity-40"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingGroup(false)}
                  className="px-1.5 py-0.5 text-[11px] text-stone-500 cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            )}
          </div>
          {simplified.length > 0 && (
            <button
              type="button"
              onClick={() => copyText('group', buildGroupSummaryText())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition cursor-pointer"
            >
              {copiedId === 'group' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy summary
                </>
              )}
            </button>
          )}
        </div>

        {simplified.length === 0 ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
            <p className="text-sm font-medium text-stone-800">All settled up</p>
            <p className="text-xs text-stone-500 mt-0.5">No pending balances in this group.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {simplified.map((edge) => {
              const key = `${edge.fromMemberId}-${edge.toMemberId}`;
              const isCustom = customSettleKey === key;
              return (
                <div
                  key={key}
                  className="p-3 rounded-xl bg-stone-50 border border-stone-100 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm min-w-0">
                      <span className="font-medium text-stone-900 truncate">
                        {memberMap[edge.fromMemberId] ?? 'Member'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span className="font-medium text-stone-900 truncate">
                        {memberMap[edge.toMemberId] ?? 'Member'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold tabular-nums text-stone-900">
                        {formatCents(edge.amountCents, primaryCurrency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isCustom) {
                            setCustomSettleKey(null);
                          } else {
                            setCustomSettleKey(key);
                            setCustomSettleAmount(String(edge.amountCents / 100));
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-stone-600 text-xs hover:text-stone-900 cursor-pointer"
                      >
                        Partial
                      </button>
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

                  {isCustom && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={customSettleAmount}
                        onChange={(e) => setCustomSettleAmount(e.target.value)}
                        placeholder="Amount paid"
                        className="w-32 px-2.5 py-1 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || toCents(customSettleAmount) <= 0}
                        onClick={() =>
                          handleSettle(
                            edge.fromMemberId,
                            edge.toMemberId,
                            toCents(customSettleAmount)
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-stone-900 text-stone-50 text-xs font-medium cursor-pointer disabled:opacity-40"
                      >
                        Record payment
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settlement History */}
      {groupSettlements.length > 0 && (
        <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-stone-900 mb-3">Settlement history</h3>
          <div className="divide-y divide-stone-100">
            {groupSettlements.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-stone-600 min-w-0 truncate">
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
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-semibold tabular-nums text-stone-900">
                    {formatCents(s.amountCents, primaryCurrency)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRevertSettlement(s.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-200 text-stone-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition disabled:opacity-40 cursor-pointer"
                    title="Revert settlement"
                  >
                    <RotateCcw className="w-3 h-3" /> Revert
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      </div>

      {/* Friend Pay Calculator & Members */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-stone-900">
            People &amp; Pay Calculator
          </h3>
          <p className="text-xs text-stone-500">
            Tap any person to see their exact bill breakdown &amp; copy a summary for friends not on the app
          </p>
        </div>

        <div className="divide-y divide-stone-100">
          {groupMembers.map((m) => {
            const net = balances[m.id] ?? 0;
            const isExpanded = expandedMemberId === m.id;
            const memberBills = groupExpenses.filter(
              (e) =>
                e.paidByMemberId === m.id ||
                e.payers?.some((p) => p.memberId === m.id) ||
                e.splits.some((s) => s.memberId === m.id)
            );
            const totalPaidCents = groupExpenses.reduce((acc, e) => {
              if (e.entryType === 'income') return acc;
              if (e.payers && e.payers.length > 0) {
                return acc + (e.payers.find((p) => p.memberId === m.id)?.amountCents ?? 0);
              }
              return acc + (e.paidByMemberId === m.id ? e.amountCents : 0);
            }, 0);
            const totalShareCents = groupExpenses.reduce(
              (acc, e) =>
                acc + (e.splits.find((s) => s.memberId === m.id)?.amountCents ?? 0),
              0
            );

            return (
              <div key={m.id} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedMemberId(isExpanded ? null : m.id)}
                    className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-stone-800 flex items-center gap-1.5">
                        <span className="truncate">{m.name}</span>
                        {!m.userId && (
                          <span className="px-1.5 py-0.2 rounded bg-stone-100 text-[10px] font-normal text-stone-500">
                            guest
                          </span>
                        )}
                      </p>
                      {m.email && <p className="text-xs text-stone-400 truncate">{m.email}</p>}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        net > 1
                          ? 'text-emerald-600'
                          : net < -1
                            ? 'text-amber-700'
                            : 'text-stone-400'
                      }`}
                    >
                      {net > 1
                        ? `Gets ${formatCents(net, primaryCurrency)}`
                        : net < -1
                          ? `Pays ${formatCents(-net, primaryCurrency)}`
                          : 'Settled'}
                    </span>
                    {!m.userId && memberBills.length === 0 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id)}
                        className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                        title="Remove person"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 ml-5 p-3 rounded-xl bg-stone-50 border border-stone-100 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex gap-4 text-stone-600">
                        <span>
                          Paid:{' '}
                          <strong className="text-stone-900">
                            {formatCents(totalPaidCents, primaryCurrency)}
                          </strong>
                        </span>
                        <span>
                          Share:{' '}
                          <strong className="text-stone-900">
                            {formatCents(totalShareCents, primaryCurrency)}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(m.id, buildFriendSummaryText(m.id))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-xs text-stone-700 hover:text-stone-900 cursor-pointer"
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" /> Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copy for {m.name}
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-1.5 pt-1">
                      <input
                        type="text"
                        value={editingMemberMap[m.id]?.name ?? m.name}
                        onChange={(e) =>
                          setEditingMemberMap((prev) => ({
                            ...prev,
                            [m.id]: {
                              name: e.target.value,
                              email: prev[m.id]?.email ?? m.email ?? '',
                            },
                          }))
                        }
                        placeholder="Name"
                        className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                      />
                      <input
                        type="email"
                        value={editingMemberMap[m.id]?.email ?? m.email ?? ''}
                        onChange={(e) =>
                          setEditingMemberMap((prev) => ({
                            ...prev,
                            [m.id]: {
                              name: prev[m.id]?.name ?? m.name,
                              email: e.target.value,
                            },
                          }))
                        }
                        placeholder="Email (optional, for app sync)"
                        className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const draft = editingMemberMap[m.id] ?? {
                            name: m.name,
                            email: m.email ?? '',
                          };
                          setBusy(true);
                          try {
                            await updateMember(m.id, draft.name, draft.email);
                            showToast('Details updated', 'success');
                          } catch (err) {
                            showToast(getErrorMessage(err, 'Failed to update details'), 'error');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-stone-900 text-stone-50 text-xs font-medium cursor-pointer disabled:opacity-40"
                      >
                        Save
                      </button>
                    </div>

                    {memberBills.length === 0 ? (
                      <p className="text-xs text-stone-400">No bills shared yet.</p>
                    ) : (
                      <div className="space-y-1">
                        {memberBills.map((e) => {
                          const share =
                            e.splits.find((s) => s.memberId === m.id)?.amountCents ?? 0;
                          return (
                            <div
                              key={e.id}
                              className="flex items-center justify-between text-xs text-stone-600"
                            >
                              <span className="truncate">
                                {e.title}{' '}
                                <span className="text-stone-400">({e.expenseDate})</span>
                              </span>
                              <span className="tabular-nums shrink-0 ml-2">
                                Share {formatCents(share, e.currency)}
                                {e.paidByMemberId === m.id
                                  ? ` · Paid ${formatCents(e.amountCents, e.currency)}`
                                  : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add Friend to Group (hidden for Personal solo group) */}
        {currentIsPersonal ? (
          <p className="mt-4 pt-4 border-t border-stone-100 text-xs text-stone-500">
            Personal group is for solo tracking only — no extra people can be added. Create a shared group below to split bills with friends.
          </p>
        ) : (
          <form
            onSubmit={handleAddMember}
            className="mt-4 pt-4 border-t border-stone-100 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="Friend's name (no app account needed)"
              className="flex-1 px-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:outline-none"
            />
            <input
              type="email"
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              placeholder="Email (optional, for app sync)"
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
        )}
      </section>
      </div>

      {/* Group Actions */}
      <div className="flex items-center justify-between gap-3">
        {!currentIsPersonal && groups.length > 1 && groupExpenses.length === 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await deleteGroup(currentGroup.id);
                showToast(`Deleted "${currentGroup.name}"`, 'success');
              } catch (err) {
                showToast(getErrorMessage(err, 'Failed to delete group'), 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete empty group
          </button>
        ) : (
          <span />
        )}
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
