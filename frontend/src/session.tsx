import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { logout } from './api';
import type { User } from './api';

export type Session = { accessToken: string; user: User };
type SessionContext = {
  session: Session | null;
  start: (session: Session) => void;
  end: () => void;
};

const Context = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const end = useCallback(() => {
    setSession(null);
    if (session) void logout(session.accessToken).catch(() => {});
  }, [session]);

  useEffect(() => {
    if (!session) return;
    let timeout: number;
    const { exp } = JSON.parse(atob(session.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp: number };
    function scheduleExpiry() {
      const remaining = exp * 1000 - Date.now();
      if (remaining <= 0) {
        setSession(null);
        return;
      }
      timeout = window.setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
    }
    scheduleExpiry();
    return () => window.clearTimeout(timeout);
  }, [session]);

  return <Context.Provider value={{ session, start: setSession, end }}>{children}</Context.Provider>;
}

export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error('SessionProvider is required.');
  return session;
}
