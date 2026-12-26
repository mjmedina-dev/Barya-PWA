import {
  Account,
  AppSettings,
  Budget,
  Category,
  Debt,
  DEFAULT_SETTINGS,
  defaultCategories,
  Goal,
  GoalMove,
  MANAGED_EMOJI,
  SYSTEM_KEY_DEBT,
  SYSTEM_KEY_HELD,
  Transaction,
  Transfer
} from './types';

export interface PersistedState {
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  debts: Debt[];
  accounts: Account[];
  goals: Goal[];
  transfers: Transfer[];
  goalMoves: GoalMove[];
  settings: AppSettings;
  nextId: number;
  lastBackupAt: number;
  hasCompletedWelcome: boolean;
  /** Debts recorded before entries were linked to them have been linked. */
  debtsLinked?: boolean;
  savedAt?: number;
}

const DB_NAME = 'barya_pwa_db';
const STORE_NAME = 'kv';
const STATE_KEY = 'state_v1';
const LS_FALLBACK_KEY = 'barya_pwa_state_v1';

export function createInitialState(): PersistedState {
  let id = 1;
  const categories: Category[] = defaultCategories().map((c) => ({ ...c, id: id++ }));
  return {
    categories,
    transactions: [],
    budgets: [],
    debts: [],
    accounts: [],
    goals: [],
    transfers: [],
    goalMoves: [],
    settings: { ...DEFAULT_SETTINGS },
    nextId: id + 10,
    lastBackupAt: 0,
    hasCompletedWelcome: false,
    debtsLinked: true
  };
}

let cachedDb: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cachedDb) return cachedDb;
  cachedDb = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { cachedDb = null; };
      db.onversionchange = () => { db.close(); cachedDb = null; };
      resolve(db);
    };
    req.onerror = () => {
      cachedDb = null;
      reject(req.error);
    };
  });
  return cachedDb;
}

function ensureDebtCategories(state: PersistedState): PersistedState {
  const categories = [...state.categories];
  let nextId = state.nextId;
  for (const type of ['EXPENSE', 'INCOME'] as const) {
    if (!categories.some((c) => c.systemKey === SYSTEM_KEY_DEBT && c.type === type)) {
      categories.push({
        id: nextId++,
        name: 'Debts & Loans',
        emoji: '🤝',
        colorHex: 0xFF859977,
        type,
        isDefault: true,
        systemKey: SYSTEM_KEY_DEBT
      });
    }
    // The category managed money is logged under, so it never lands in Food or Paycheck.
    if (!categories.some((c) => c.systemKey === SYSTEM_KEY_HELD && c.type === type)) {
      categories.push({
        id: nextId++,
        name: 'Managed Funds',
        emoji: MANAGED_EMOJI,
        colorHex: 0xFF158AB1,
        type,
        isDefault: true,
        systemKey: SYSTEM_KEY_HELD
      });
    }
  }
  // New installs start on Light; one from before that with no theme saved stays on System, as it was.
  const settings: AppSettings = Object.assign({}, DEFAULT_SETTINGS, { themeMode: 'SYSTEM' }, state.settings);
  return {
    ...createInitialState(),
    ...state,
    categories,
    transactions: (state.transactions ?? []).map((t) => ({
      ...t,
      repeatFromEpochDay: t.repeatFromEpochDay ?? null
    })),
    budgets: state.budgets ?? [],
    debts: (state.debts ?? []).map((d) => ({
      ...d,
      repeat: d.repeat ?? null,
      inSeries: Boolean(d.inSeries)
    })),
    accounts: state.accounts ?? [],
    goals: state.goals ?? [],
    transfers: state.transfers ?? [],
    goalMoves: state.goalMoves ?? [],
    settings,
    nextId
  };
}

export async function loadPersistedState(): Promise<PersistedState> {
  // Request persistent storage so iOS Safari / browsers won't evict offline data
  navigator.storage?.persist?.().catch(() => undefined);

  const usable = (s: PersistedState | null | undefined) => (s && Array.isArray(s.categories) && s.categories.length > 0 ? s : null);
  let main: PersistedState | null = null;
  let copy: PersistedState | null = null;
  try {
    const db = await openDb();
    main = usable(await new Promise<PersistedState | undefined>((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(STATE_KEY);
      req.onsuccess = () => resolve(req.result as PersistedState | undefined);
      req.onerror = () => reject(req.error);
    }));
  } catch { /* the localStorage copy is still there */ }
  try {
    copy = usable(JSON.parse(localStorage.getItem(LS_FALLBACK_KEY) ?? 'null'));
  } catch { /* ignore */ }

  // Closing the app right after a change can cut off the database write, but not the copy.
  const newest = main && copy ? ((copy.savedAt ?? 0) > (main.savedAt ?? 0) ? copy : main) : main ?? copy;
  if (newest) return ensureDebtCategories(newest);

  return createInitialState();
}

let pendingState: PersistedState | null = null;
let persistTimer: number | null = null;

/** Writes [current] after active animations settle, coalescing rapid edits without losing data on app exit. */
export function schedulePersistedState(current: PersistedState): void {
  pendingState = current;
  if (persistTimer != null) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    const toSave = pendingState;
    pendingState = null;
    if (toSave) void savePersistedState(toSave);
  }, 150);
}

/** Immediately writes any queued state (e.g. when the page hides or unloads). */
export function flushPersistedState(): void {
  if (persistTimer != null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  const toSave = pendingState;
  pendingState = null;
  if (toSave) void savePersistedState(toSave);
}

export async function savePersistedState(current: PersistedState): Promise<void> {
  const state = { ...current, savedAt: Date.now() };
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Out of room: an old copy must not be mistaken for the latest one.
    try { localStorage.removeItem(LS_FALLBACK_KEY); } catch { /* ignore */ }
  }

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}
