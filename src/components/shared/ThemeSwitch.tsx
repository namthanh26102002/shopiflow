import React, { useSyncExternalStore } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { msg, useT, type MessageKey } from '@/i18n';
import {
  THEME_PREFERENCES,
  getThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeToTheme,
  type ThemePreference,
} from '@/lib/theme';

export const THEME_OPTIONS: Record<ThemePreference, { label: MessageKey; icon: React.ElementType }> = {
  light: { label: msg('Light'), icon: Sun },
  dark: { label: msg('Dark'), icon: Moon },
  system: { label: msg('System'), icon: Monitor },
};

export const useThemePreference = () => useSyncExternalStore(subscribeToTheme, getThemePreference);

/** Applies a theme and, when signed in, remembers it on the account. */
export const useChooseTheme = () => {
  const { user } = useAuth();
  return (preference: ThemePreference) => {
    setThemePreference(preference);
    if (user && user.user_metadata?.dashboard_theme !== preference) {
      void supabase.auth.updateUser({ data: { dashboard_theme: preference } });
    }
  };
};

/** Compact theme menu for page headers. */
export const ThemeSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const preference = useThemePreference();
  const choose = useChooseTheme();
  const Icon = resolveTheme(preference) === 'dark' ? Moon : Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={className ?? 'h-8 w-8 text-muted-foreground hover:text-foreground'}
          aria-label={t('Theme')}
          title={t('Theme: {name}', { name: t(THEME_OPTIONS[preference].label) })}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {THEME_PREFERENCES.map((option) => {
          const { label, icon: OptionIcon } = THEME_OPTIONS[option];
          return (
            <DropdownMenuItem key={option} onClick={() => choose(option)} className="gap-2">
              <Check className={`h-3.5 w-3.5 ${option === preference ? 'opacity-100' : 'opacity-0'}`} />
              <OptionIcon className="h-3.5 w-3.5 text-muted-foreground" />
              {t(label)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
