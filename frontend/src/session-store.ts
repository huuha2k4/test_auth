import axios from 'axios';
import type { InternalAxiosRequestConfig } from 'axios';
import { api, authenticatedApi, errorMessage } from './api';
import type { Login, ResponseBody, User } from './api';

type Access = { accessToken: string; user: User; sessionId: string; expiresIn: number };
export type Session = Omit<Access, 'expiresIn'> & { expiresAt: number };
type Snapshot = {
  session: Session | null;
  restoring: boolean;
  restoreError: string;
  signingOut: boolean;
  logoutError: string;
};
type AuthRequest = InternalAxiosRequestConfig & { sessionId?: string; sentToken?: string; retried?: boolean };

let snapshot: Snapshot = { session: null, restoring: true, restoreError: '', signingOut: false, logoutError: '' };
let revision = 0;
let userRevision = 0;
let operationQueue: Promise<unknown> = Promise.resolve();
let refreshFlight: { revision: number; promise: Promise<Session | null> } | undefined;
const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('hahome-session-v1') : undefined;

function update(values: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...values };
  listeners.forEach((callback) => callback());
}

function setAccess(data: Access, requestedUserRevision = userRevision) {
  const { expiresIn, ...credentials } = data;
  const session = { ...credentials, expiresAt: Date.now() + expiresIn * 1000 };
  if (snapshot.session?.sessionId === session.sessionId && requestedUserRevision !== userRevision) {
    session.user = snapshot.session.user;
  }
  update({ session });
  return session;
}

export function updateSessionUser(sessionId: string, user: User) {
  if (snapshot.signingOut || snapshot.session?.sessionId !== sessionId || snapshot.session.user.id !== user.id) return;
  userRevision++;
  update({ session: { ...snapshot.session, user } });
}

channel?.addEventListener('message', ({ data }) => {
  if (typeof data?.signedOut === 'string' && snapshot.session?.sessionId === data.signedOut) {
    revision++;
    update({ session: null, signingOut: false, logoutError: '' });
  }
});

export function readSession() {
  return snapshot;
}

export function subscribeSession(callback: () => void) {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const task = operationQueue.then(async () => (navigator.locks ? await navigator.locks.request('hahome-auth-cookie', work) : await work()));
  operationQueue = task.catch(() => {});
  return task;
}

function refresh() {
  const currentRevision = revision;
  if (refreshFlight?.revision === currentRevision) return refreshFlight.promise;

  const promise = serialized(async () => {
    const delays = [150, 350, 700, 1200];
    for (let attempt = 0; ; attempt++) {
      if (revision !== currentRevision || snapshot.signingOut) return null;
      try {
        const requestedUserRevision = userRevision;
        const { data } = await api.post<ResponseBody<Access>>('/auth/refresh');
        return revision === currentRevision ? setAccess(data.data, requestedUserRevision) : null;
      } catch (error) {
        if (revision !== currentRevision) return null;
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (status === 401) {
          update({ session: null });
          return null;
        }
        if (status !== 409 || attempt >= delays.length) throw error;
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
    }
  });
  refreshFlight = { revision: currentRevision, promise };
  const clear = () => {
    if (refreshFlight?.promise === promise) refreshFlight = undefined;
  };
  void promise.then(clear, clear);
  return promise;
}

export async function restoreSession() {
  update({ restoring: true, restoreError: '' });
  try {
    await refresh();
    update({ restoring: false });
  } catch (error) {
    update({ restoring: false, restoreError: errorMessage(error) });
  }
}

export async function signIn(values: Login) {
  revision++;
  await serialized(async () => {
    const { data } = await api.post<ResponseBody<Access>>('/auth/login', values);
    setAccess(data.data);
  });
}

export async function signOut() {
  if (snapshot.signingOut) return;
  const sessionId = snapshot.session?.sessionId;
  revision++;
  update({ signingOut: true, logoutError: '' });
  try {
    await serialized(async () => {
      await api.post('/auth/logout');
      update({ session: null });
      if (sessionId) channel?.postMessage({ signedOut: sessionId });
    });
  } catch (error) {
    update({ logoutError: errorMessage(error) });
  } finally {
    update({ signingOut: false });
  }
}

authenticatedApi.interceptors.request.use(async (request: AuthRequest) => {
  const initial = snapshot.session;
  if (!initial || snapshot.signingOut || (request.sessionId && request.sessionId !== initial.sessionId)) {
    throw new axios.CanceledError('Phiên đăng nhập đã thay đổi.');
  }
  const active = initial.expiresAt <= Date.now() + 5000 ? await refresh() : initial;
  if (!active || active.sessionId !== initial.sessionId || snapshot.signingOut) {
    throw new axios.CanceledError('Phiên đăng nhập đã thay đổi.');
  }
  request.sessionId = active.sessionId;
  request.sentToken = active.accessToken;
  request.headers.set('Authorization', `Bearer ${active.accessToken}`);
  return request;
});

authenticatedApi.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || error.response?.status !== 401 || !error.config) throw error;
  const request: AuthRequest = error.config;
  const current = snapshot.session;
  if (request.retried || request.signal?.aborted || !current || snapshot.signingOut || request.sessionId !== current.sessionId) throw error;

  const active = request.sentToken === current.accessToken ? await refresh() : current;
  if (!active || active.sessionId !== request.sessionId || request.signal?.aborted) throw error;
  request.retried = true;
  return authenticatedApi.request(request);
});
