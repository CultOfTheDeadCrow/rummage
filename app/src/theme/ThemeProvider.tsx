import { createContext, useContext, type ReactNode } from 'react';

import { themes, type Theme } from './tokens';

// Dark only for now (CONTEXT D-09, D-10): no system-appearance listener. A light palette later
// is one more entry in `themes` and a choice here.
const ThemeContext = createContext<Theme>(themes.dark);

export function ThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeContext.Provider value={themes.dark}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
