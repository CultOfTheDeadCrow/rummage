import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { AppText } from '../components/AppText';
import { withChangeNotifier } from '../sync/changeNotifier';
import { useTheme } from '../theme/ThemeProvider';
import { createRepositories } from './createRepositories';
import type { Repositories } from './repositories';

const RepositoriesContext = createContext<Repositories | null>(null);

export interface RepositoriesProviderProps {
  /** Tests pass their own; the app lets the provider call createRepositories() once. */
  repositories?: Repositories;
  children: ReactNode;
}

export function RepositoriesProvider({ repositories, children }: RepositoriesProviderProps) {
  const theme = useTheme();
  const [opened, setOpened] = useState<Repositories | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (repositories) return;
    let cancelled = false;
    createRepositories().then(
      (r) => {
        if (!cancelled) setOpened(r);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [repositories]);

  // Screens get the decorated repositories, so a local progress write schedules a sync (SYNC-08).
  // The decoration is memoised: the provided object keeps its identity while the source does.
  const source = repositories ?? opened;
  const value = useMemo(() => (source ? withChangeNotifier(source) : null), [source]);

  if (value) {
    return <RepositoriesContext.Provider value={value}>{children}</RepositoriesContext.Provider>;
  }

  if (error) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.color.bg }}
        contentContainerStyle={{ padding: theme.space.screenX, paddingTop: theme.space.screenTop }}
      >
        <AppText variant="body" color="danger">
          Couldn&apos;t open local storage.
        </AppText>
        <AppText
          variant="bodySmall"
          color="textMuted"
          style={{ marginTop: theme.space.s, lineHeight: 20 }}
        >
          {error.message}
        </AppText>
      </ScrollView>
    );
  }

  // Until storage opens, only the background, so nothing flashes.
  return <View style={{ flex: 1, backgroundColor: theme.color.bg }} />;
}

export function useRepositories(): Repositories {
  const repositories = useContext(RepositoriesContext);
  if (!repositories) {
    throw new Error('useRepositories() must be used inside a RepositoriesProvider');
  }
  return repositories;
}
