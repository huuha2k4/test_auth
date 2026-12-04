import { useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Brand } from './components';
import { readSession, restoreSession, signIn, signOut, subscribeSession } from './session-store';

export type { Session } from './session-store';

export function SessionProvider({ children }: { children: ReactNode }) {
  const { restoring, restoreError } = useSession();

  useEffect(() => {
    if (readSession().restoring) void restoreSession();
  }, []);

  if (restoring || restoreError) {
    return <main className="session-check">
      <Brand />
      {restoring ? <p role="status">Đang khôi phục phiên đăng nhập…</p> : <>
        <p role="alert">{restoreError}</p>
        <button type="button" className="secondary-button" onClick={() => void restoreSession()}>Thử lại</button>
      </>}
    </main>;
  }
  return children;
}

export function useSession() {
  const snapshot = useSyncExternalStore(subscribeSession, readSession);
  return { ...snapshot, signIn, end: signOut };
}
