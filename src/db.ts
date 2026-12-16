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
  SYSTEM_KEY_DEBT,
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
    hasCompletedWelcome: false
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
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
  }
  return {
    ...createInitialState(),
    ...state,
    categories,
    settings: { ...DEFAULT_SETTINGS, ...(state.settings ?? {}) },
    nextId
  };
}

export async function loadPersistedState(): Promise<PersistedState> {
  // Request persistent storage so iOS Safari / browsers won't evict offline data
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch { /* ignore */ }

  try {
    const db = await openDb();
    const saved = await new Promise<PersistedState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
      req.onsuccess = () => resolve(req.result as PersistedState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (saved && Array.isArray(saved.categories) && saved.categories.length > 0) {
      return ensureDebtCategories(saved);
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.categories) && parsed.categories.length > 0) {
        return ensureDebtCategories(parsed);
      }
    }
  } catch { /* ignore */ }

  return createInitialState();
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch { /* ignore quota */ }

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
