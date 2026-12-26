/**
 * When Barya may ask for a tip (CoffeeReminder.kt): never at first, only of someone who uses it, and rarely after.
 * Kept in its own place on this device, never in a backup.
 */
export const FIRST_AFTER_DAYS = 14;
export const MIN_DAYS_USED = 7;
export const ASK_EVERY_DAYS = 90;
/** After opening the QR code, whether or not they tipped. */
export const AFTER_QR_DAYS = 180;

export interface CoffeeState {
  firstOpened?: number;
  lastOpened?: number;
  daysOpened: number;
  lastAsked?: number;
  qrOpened?: number;
  off?: boolean;
}

export function opened(state: CoffeeState, today: number): CoffeeState {
  if (state.lastOpened === today) return state;
  return { ...state, firstOpened: state.firstOpened ?? today, lastOpened: today, daysOpened: state.daysOpened + 1 };
}

export function shouldAsk(state: CoffeeState, today: number): boolean {
  if (state.firstOpened == null || state.off || state.daysOpened < MIN_DAYS_USED) return false;
  if (today - state.firstOpened < FIRST_AFTER_DAYS) return false;
  if (state.lastAsked != null && today - state.lastAsked < ASK_EVERY_DAYS) return false;
  return state.qrOpened == null || today - state.qrOpened >= AFTER_QR_DAYS;
}

const KEY = 'barya_coffee';
export function loadCoffee(): CoffeeState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CoffeeState> | null;
    return { ...saved, daysOpened: Number(saved?.daysOpened) || 0 };
  } catch {
    return { daysOpened: 0 };
  }
}
export function saveCoffee(change: (state: CoffeeState) => CoffeeState): CoffeeState {
  const next = change(loadCoffee());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* asked again another time */ }
  return next;
}
