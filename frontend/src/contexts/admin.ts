import { createContext, useContext } from 'react';
import { writeAdminKey } from '../api/client';

/** checking = a stored key is being verified; owner = key accepted; public = everyone else */
export type AdminState = 'checking' | 'owner' | 'public';

export const AdminContext = createContext<AdminState>('public');

export function useAdmin(): AdminState {
  return useContext(AdminContext);
}

/**
 * Visiting /history?key=VALUE stores the key and removes it from the address bar.
 * Called once, before the app renders.
 */
export function captureAdminKeyFromUrl(): void {
  const { pathname, search, hash } = window.location;
  if (pathname.replace(/\/+$/, '') !== '/history') return;
  const params = new URLSearchParams(search);
  const key = params.get('key');
  if (key === null) return;
  if (key) writeAdminKey(key);
  params.delete('key');
  const rest = params.toString();
  window.history.replaceState(window.history.state, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`);
}
