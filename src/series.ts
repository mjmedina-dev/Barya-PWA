import { repeatEdit } from './analytics';
import { RepeatCycle, Transaction } from './types';

/** What a change to one entry or debt of a repeating series applies to. */
export type SeriesScope = 'THIS' | 'LATER';

/**
 * A repeating entry and the charges logged from it. The series repeats from one of its entries, the root: that one
 * carries the rhythm, later charges copy it, and each points to it ([Transaction.templateId]). Changing or deleting one
 * entry must leave the rest of the series right, so the root can pass that on to another entry.
 */

/** The entry the series of [tx] repeats from, maybe itself. Null when it's in no series, or in one that stopped. */
export function rootOf(tx: Transaction, all: Transaction[]): Transaction | null {
  if (tx.templateId == null) return tx.repeatCycle !== 'NONE' ? tx : null;
  return all.find((t) => t.id === tx.templateId && t.templateId == null && t.repeatCycle !== 'NONE') ?? null;
}

const sameAmount = (a: Transaction, b: Transaction) => Math.abs(a.amount - b.amount) <= 0.005;

/** Whether two entries have the same of everything a later charge copies. */
function sameValues(a: Transaction, b: Transaction): boolean {
  return (
    sameAmount(a, b) &&
    a.note.trim() === b.note.trim() &&
    a.categoryId === b.categoryId &&
    a.type === b.type &&
    (a.accountId ?? null) === (b.accountId ?? null)
  );
}

const byDay = (a: Transaction, b: Transaction) => a.dateEpochDay - b.dateEpochDay || a.id - b.id;

/** The newest charge that can take over from [root]: later ones will copy it, so it has to have the same values. */
function heir(root: Transaction, all: Transaction[]): Transaction | null {
  let best: Transaction | null = null;
  for (const t of all) {
    if (t.templateId === root.id && sameValues(t, root)) {
      if (!best || byDay(t, best) > 0) best = t;
    }
  }
  return best;
}

/** The series with [nextRoot] as the entry it repeats from, in place of [root], on the same days as before. */
function handOver(all: Transaction[], root: Transaction, nextRoot: Transaction, cycle: RepeatCycle): Transaction[] {
  const charges = all.filter((t) => t.templateId === root.id);
  const maxChargeDay = charges.reduce((m, t) => Math.max(m, t.dateEpochDay), -Infinity);
  const logged = Math.max(root.lastGeneratedEpochDay ?? root.dateEpochDay, maxChargeDay, nextRoot.dateEpochDay);
  const promoted: Transaction = {
    ...nextRoot,
    templateId: null,
    repeatCycle: cycle,
    lastGeneratedEpochDay: logged,
    repeatFromEpochDay: root.repeatFromEpochDay ?? root.dateEpochDay
  };
  const demoted = [...charges, root]
    .filter((t) => t.id !== nextRoot.id)
    .map<Transaction>((t) => ({
      ...t,
      templateId: nextRoot.id,
      repeatCycle: 'NONE',
      lastGeneratedEpochDay: null,
      repeatFromEpochDay: null
    }));
  return [promoted, ...demoted];
}

/** The charges after [old] with what [edited] changed, where they still had the old value. */
function carriedOn(others: Transaction[], old: Transaction, edited: Transaction): Transaction[] {
  const out: Transaction[] = [];
  for (const tx of others) {
    if (byDay(tx, old) <= 0) continue;
    const next: Transaction = {
      ...tx,
      amount: sameAmount(tx, old) ? edited.amount : tx.amount,
      note: tx.note.trim() === old.note.trim() ? edited.note : tx.note,
      categoryId: tx.categoryId === old.categoryId ? edited.categoryId : tx.categoryId,
      type: tx.categoryId === old.categoryId ? edited.type : tx.type,
      accountId: (tx.accountId ?? null) === (old.accountId ?? null) ? edited.accountId ?? null : tx.accountId ?? null
    };
    if (
      next.amount !== tx.amount ||
      next.note !== tx.note ||
      next.categoryId !== tx.categoryId ||
      next.type !== tx.type ||
      (next.accountId ?? null) !== (tx.accountId ?? null)
    ) {
      out.push(next);
    }
  }
  return out;
}

/**
 * Whether to ask if later charges change too. Not when only the day changed, which says nothing about the others; when
 * the rhythm did, which is about them; or when no other entry could carry the old values on.
 */
export function asksScope(old: Transaction, edited: Transaction, all: Transaction[]): boolean {
  const root = rootOf(old, all);
  if (!root) return false;
  if (edited.repeatCycle !== root.repeatCycle || sameValues(old, edited)) return false;
  return old.id !== root.id || heir(root, all) != null;
}

/** What saving [edited] writes: the entry first, then the others of its series that change with it. */
export function edit(all: Transaction[], edited: Transaction, scope: SeriesScope, today: number): Transaction[] {
  const old = edited.id ? all.find((t) => t.id === edited.id) : undefined;
  if (!old) return [edited];
  const root = rootOf(old, all);
  if (!root || edited.repeatCycle === 'NONE') {
    const [entry, changed] = repeatEdit(edited, edited.templateId != null ? all.find((t) => t.id === edited.templateId) ?? null : null, today);
    // A series that was stopped goes on from today when it's started again.
    const again = !root && entry.templateId == null && entry.repeatCycle !== 'NONE' && all.some((t) => t.templateId === entry.id);
    const first = again ? { ...entry, lastGeneratedEpochDay: Math.max(entry.lastGeneratedEpochDay ?? entry.dateEpochDay, today) } : entry;
    return changed ? [first, changed] : [first];
  }
  const changed = !sameValues(old, edited);
  const sameRhythm = edited.repeatCycle === root.repeatCycle;
  if (old.id === root.id) {
    const nextRoot = heir(root, all);
    if (scope === 'THIS' && changed && sameRhythm && nextRoot) {
      return [
        { ...edited, templateId: nextRoot.id, repeatCycle: 'NONE', lastGeneratedEpochDay: null, repeatFromEpochDay: null },
        ...handOver(all, root, nextRoot, root.repeatCycle).filter((t) => t.id !== edited.id)
      ];
    }
    const others = all.filter((t) => t.templateId === root.id);
    const kept: Transaction = {
      ...edited,
      // With charges logged already, moving this one doesn't move the days of the next ones.
      repeatFromEpochDay: !others.length
        ? edited.repeatFromEpochDay ?? null
        : root.repeatFromEpochDay ?? (root.dateEpochDay !== edited.dateEpochDay ? root.dateEpochDay : null),
      // Nor does a new rhythm fill in the days gone by.
      lastGeneratedEpochDay: sameRhythm || !others.length
        ? edited.lastGeneratedEpochDay ?? null
        : Math.max(edited.lastGeneratedEpochDay ?? edited.dateEpochDay, today)
    };
    return [kept, ...(scope === 'LATER' ? carriedOn(others, old, edited) : [])];
  }
  // A new rhythm is for the charges to come, and so is what was changed together with it.
  if (!changed || (scope === 'THIS' && sameRhythm)) {
    const [entry, next] = repeatEdit(edited, root, today);
    return next ? [entry, next] : [entry];
  }
  const written = handOver(all, root, edited, edited.repeatCycle);
  const rawFirst = written.find((t) => t.id === edited.id)!;
  const first = sameRhythm
    ? rawFirst
    : { ...rawFirst, lastGeneratedEpochDay: Math.max(rawFirst.lastGeneratedEpochDay ?? rawFirst.dateEpochDay, today) };
  const others = written.filter((t) => t.id !== edited.id);
  const later = new Map(carriedOn(others, old, edited).map((t) => [t.id, t]));
  return [first, ...others.map((t) => later.get(t.id) ?? t)];
}

/**
 * The other entries as they are once [gone] is deleted: when the series repeated from it, its newest charge takes over.
 * With none that can, the series ends. See [endsWith].
 */
export function without(all: Transaction[], gone: Transaction): Transaction[] {
  if (gone.templateId != null || gone.repeatCycle === 'NONE') return [];
  const nextRoot = heir(gone, all);
  if (!nextRoot) return [];
  return handOver(all, gone, nextRoot, gone.repeatCycle).filter((t) => t.id !== gone.id);
}

/** Whether the series ends when [tx] is deleted. */
export function endsWith(tx: Transaction, all: Transaction[]): boolean {
  return tx.templateId == null && tx.repeatCycle !== 'NONE' && heir(tx, all) == null;
}
