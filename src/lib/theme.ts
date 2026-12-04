// Dashboard colour theme: light, dark, or following the device.
//
// Only the seller's own screens change. Pages visitors see (quizzes,
// advertorials, order tracking, custom domains) keep the design the seller
// gave them, and the Info module has its own theme switch. Previews of those
// pages inside the builders sit in a `.light-scope` box (index.css), which
// puts the light palette back for everything inside it.

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'system'];

// Also read by the script in index.html, which applies the theme before React loads.
const STORAGE_KEY = 'shopiflow:theme';

export const isThemePreference = (value: unknown): value is ThemePreference =>
  value === 'light' || value === 'dark' || value === 'system';

const initialPreference = (): ThemePreference => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isThemePreference(stored)) return stored;
  } catch {
    // Storage blocked: follow the device.
  }
  return 'system';
};

let current: ThemePreference = initialPreference();
const listeners = new Set<() => void>();

export const getThemePreference = () => current;

export const setThemePreference = (preference: ThemePreference) => {
  if (preference === current) return;
  current = preference;
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Not persisted, but still applied for this visit.
  }
  listeners.forEach((listener) => listener());
};

/** Takes the theme saved on the account (user_metadata), if there is one. */
export const applySavedTheme = (user: { user_metadata?: Record<string, unknown> } | null | undefined) => {
  const saved = user?.user_metadata?.dashboard_theme;
  if (isThemePreference(saved)) setThemePreference(saved);
};

const darkQuery = () =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

/** Notifies on a preference change and on the device switching light/dark. */
export const subscribeToTheme = (listener: () => void) => {
  listeners.add(listener);
  const query = darkQuery();
  query?.addEventListener('change', listener);
  return () => {
    listeners.delete(listener);
    query?.removeEventListener('change', listener);
  };
};

export const resolveTheme = (preference: ThemePreference = current): ResolvedTheme =>
  preference === 'system' ? (darkQuery()?.matches ? 'dark' : 'light') : preference;

// Seller screens. Everything else (public pages, /info, /:slug) stays light.
const DASHBOARD_PATHS = ['/home', '/builder', '/advertorial-builder', '/ad-studio', '/orders', '/admin', '/auth'];

export const isDashboardPath = (pathname: string) =>
  pathname === '/' || DASHBOARD_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** Puts the dark class on <html> when this page should be dark. */
export const applyThemeToDocument = (dark: boolean) => {
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
};
