import { useEffect, useState, type ReactNode } from 'react';
import { checkAdmin, readAdminKey, writeAdminKey } from '../api/client';
import { AdminContext, type AdminState } from './admin';

export function AdminProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminState>(() => (readAdminKey() ? 'checking' : 'public'));

  useEffect(() => {
    if (!readAdminKey()) return;
    let cancelled = false;
    checkAdmin().then((ok) => {
      if (cancelled) return;
      if (ok === true) {
        setState('owner');
        return;
      }
      // A rejected key is dropped. If the server could not be reached at all
      // the key is kept for the next visit, but the public UI is shown now.
      if (ok === false) writeAdminKey(null);
      setState('public');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <AdminContext.Provider value={state}>{children}</AdminContext.Provider>;
}
