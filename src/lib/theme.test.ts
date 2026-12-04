import { describe, expect, it, beforeEach } from 'vitest';
import { applySavedTheme, getThemePreference, isDashboardPath, isThemePreference, resolveTheme, setThemePreference } from './theme';

describe('theme', () => {
  beforeEach(() => setThemePreference('system'));

  it('treats only seller screens as dashboard pages', () => {
    for (const p of ['/', '/home', '/builder/abc', '/ad-studio', '/ad-studio/x', '/orders', '/admin', '/auth']) expect(isDashboardPath(p)).toBe(true);
    for (const p of ['/info', '/info/manage', '/my-quiz', '/builders', '/ad-studio-x', '/a/b']) expect(isDashboardPath(p)).toBe(false);
  });

  it('validates preferences', () => {
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('blue')).toBe(false);
    expect(isThemePreference(undefined)).toBe(false);
  });

  it('persists the choice and resolves explicit themes', () => {
    setThemePreference('dark');
    expect(getThemePreference()).toBe('dark');
    expect(localStorage.getItem('shopiflow:theme')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
  });

  it('takes the theme saved on the account, ignoring junk', () => {
    applySavedTheme({ user_metadata: { dashboard_theme: 'light' } });
    expect(getThemePreference()).toBe('light');
    applySavedTheme({ user_metadata: { dashboard_theme: 'neon' } });
    expect(getThemePreference()).toBe('light');
  });
});
