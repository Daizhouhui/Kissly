import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { ThemeAccent } from '../../core/types';
import type { ThemeMode } from '../../themePalette';
import { DEFAULT_PLAYER_THEME, createPlayerTheme, type PlayerTheme } from './theme';

const PlayerThemeContext = createContext<PlayerTheme>(DEFAULT_PLAYER_THEME);

export function PlayerThemeProvider(props: {
  mode: ThemeMode;
  accent: ThemeAccent;
  children: ReactNode;
}) {
  const { mode, accent, children } = props;
  const theme = useMemo(() => createPlayerTheme(mode, accent), [mode, accent]);
  return <PlayerThemeContext.Provider value={theme}>{children}</PlayerThemeContext.Provider>;
}

export function PlayerThemeScope(props: { theme: PlayerTheme; children: ReactNode }) {
  return (
    <PlayerThemeContext.Provider value={props.theme}>{props.children}</PlayerThemeContext.Provider>
  );
}

export function usePlayerTheme(): PlayerTheme {
  return useContext(PlayerThemeContext);
}

export function usePlayerStyles<T>(factory: (theme: PlayerTheme) => T): {
  theme: PlayerTheme;
  styles: T;
} {
  const theme = usePlayerTheme();
  const styles = useMemo(() => factory(theme), [factory, theme]);
  return { theme, styles };
}
