import { createContext, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/use-auth';
import { defaultGeneral, defaultUserPreferences } from '@/lib/global-preferences';
import { getGlobalPreferences, saveUserPreferences } from '@/lib/global-settings.functions';
import { configureOffline } from '@/lib/offline-support';
import { readBoot, writeBoot } from '@/lib/boot-cache';

const PreferencesContext = createContext({ general: defaultGeneral, user: defaultUserPreferences, loading: false, error: false, updateUser: async (_value: typeof defaultUserPreferences) => {} });

export function GlobalPreferencesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const get = useServerFn(getGlobalPreferences);
  const save = useServerFn(saveUserPreferences);
  const key = ['global-preferences', user?.id];
  const query = useQuery({ queryKey: key, enabled: !!user, queryFn: async () => { const r = await get(); writeBoot('prefs', user?.id, r); return r; }, staleTime: 60_000, initialData: () => readBoot<Awaited<ReturnType<typeof get>>>('prefs', user?.id), initialDataUpdatedAt: 0 });
  const general = query.data?.general ?? defaultGeneral;
  const own = query.data?.user ?? defaultUserPreferences;
  useEffect(() => { void configureOffline(!!user && own.offline).catch(() => {}); }, [user?.id, own.offline]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tableDensity = own.appearance.tableDensity;
    root.dataset.fontSize = own.appearance.fontSize;
    return () => { delete root.dataset.tableDensity; delete root.dataset.fontSize; };
  }, [own.appearance.tableDensity, own.appearance.fontSize]);
  return <PreferencesContext.Provider value={{ general, user: own, loading: !!user && query.isLoading, error: query.isError,
    updateUser: async value => {
      const saved = await save({ data: value });
      queryClient.setQueryData(key, { general, user: saved }); writeBoot('prefs', user?.id, { general, user: saved });
    },
  }}>{children}</PreferencesContext.Provider>;
}
export const useGlobalPreferences = () => useContext(PreferencesContext);