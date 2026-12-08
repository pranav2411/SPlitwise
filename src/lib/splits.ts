import type { BalanceEdge, Expense, GroupMember, Settlement } from '../types';

/**
 * Computes net balance per member in cents.
 * Positive = others owe this member; Negative = this member owes others.
 */
export function computeMemberBalances(
  members: GroupMember[],
  expenses: Expense[],
  settlements: Settlement[]
): Record<string, number> {
  const net: Record<string, number> = {};
  for (const m of members) {
    net[m.id] = 0;
  }

  for (const exp of expenses) {
    if (exp.entryType === 'income') continue;
    if (exp.payers && exp.payers.length > 0) {
      for (const p of exp.payers) {
        if (net[p.memberId] === undefined) net[p.memberId] = 0;
        net[p.memberId] += p.amountCents;
      }
    } else {
      if (net[exp.paidByMemberId] === undefined) net[exp.paidByMemberId] = 0;
      net[exp.paidByMemberId] += exp.amountCents;
    }

    for (const split of exp.splits) {
      if (net[split.memberId] === undefined) net[split.memberId] = 0;
      net[split.memberId] -= split.amountCents;
    }
  }

  for (const s of settlements) {
    if (net[s.fromMemberId] === undefined) net[s.fromMemberId] = 0;
    if (net[s.toMemberId] === undefined) net[s.toMemberId] = 0;
    // Paying back increases payer's net balance and decreases receiver's net balance
    net[s.fromMemberId] += s.amountCents;
    net[s.toMemberId] -= s.amountCents;
  }

  return net;
}

/**
 * Greedy debt simplification (Splitwise-style) producing minimal transfers.
 */
export function simplifyDebts(balances: Record<string, number>): BalanceEdge[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const [id, net] of Object.entries(balances)) {
    if (net < -1) debtors.push({ id, amount: -net });
    else if (net > 1) creditors.push({ id, amount: net });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const edges: BalanceEdge[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transfer = Math.min(d.amount, c.amount);

    if (transfer > 0) {
      edges.push({
        fromMemberId: d.id,
        toMemberId: c.id,
        amountCents: transfer,
      });
    }

    d.amount -= transfer;
    c.amount -= transfer;

    if (d.amount <= 1) i++;
    if (c.amount <= 1) j++;
  }

  return edges;
}

export function computeEqualSplits(
  totalCents: number,
  memberIds: string[]
): Array<{ memberId: string; amountCents: number }> {
  if (memberIds.length === 0) return [];
  const base = Math.floor(totalCents / memberIds.length);
  let remainder = totalCents - base * memberIds.length;

  return memberIds.map((memberId) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder--;
    return { memberId, amountCents: base + extra };
  });
}

export function computePercentageSplits(
  totalCents: number,
  entries: Array<{ memberId: string; percentage: number }>
): Array<{ memberId: string; amountCents: number; percentage: number }> {
  if (entries.length === 0) return [];
  const raw = entries.map((e) => ({
    memberId: e.memberId,
    percentage: e.percentage,
    amountCents: Math.floor((totalCents * e.percentage) / 100),
  }));
  const allocated = raw.reduce((acc, r) => acc + r.amountCents, 0);
  const diff = totalCents - allocated;
  if (diff !== 0 && raw.length > 0) {
    raw[0].amountCents += diff;
  }
  return raw;
}
