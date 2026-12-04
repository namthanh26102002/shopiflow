// Keeps <html class="dark"> in step with the seller's theme and the page:
// dark only on dashboard screens, never on pages visitors see.
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { isCustomDomain } from '@/lib/appHost';
import { applyThemeToDocument, isDashboardPath, resolveTheme, subscribeToTheme } from '@/lib/theme';

export const useResolvedTheme = () => useSyncExternalStore(subscribeToTheme, () => resolveTheme());

export const ThemeSync = () => {
  const { pathname } = useLocation();
  const resolved = useResolvedTheme();
  const dashboard = !isCustomDomain() && isDashboardPath(pathname);

  useEffect(() => {
    applyThemeToDocument(dashboard && resolved === 'dark');
  }, [dashboard, resolved]);

  return null;
};
