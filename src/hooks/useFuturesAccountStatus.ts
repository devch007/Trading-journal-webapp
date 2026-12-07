import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { pushDoc, syncDoc } from '../lib/cloudDocs';

export type ClosedStatus = 'passed' | 'failed';
export interface Closed { status: ClosedStatus; at: string }
export type ClosedMap = Record<string, Closed>;

const KEY = 'tradex_futures_account_status_';
const DOC = 'futures_account_status';

/** Only well-formed entries are kept, whatever was saved */
export function cleanClosed(raw: unknown): ClosedMap {
  const out: ClosedMap = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, any>)) {
    if (v && (v.status === 'passed' || v.status === 'failed')) out[id] = { status: v.status, at: typeof v.at === 'string' ? v.at : '' };
  }
  return out;
}

const read = (uid: string): ClosedMap => { try { return cleanClosed(JSON.parse(localStorage.getItem(KEY + uid) || '{}')); } catch { return {}; } };

/**
 * Which futures accounts have been closed as passed or failed.
 * Kept on this device and on the account, so it follows the trader between devices.
 */
export function useFuturesAccountStatus() {
  const { user } = useAuth();
  const uid = user?.id || '';
  const [closed, setClosed] = useState<ClosedMap>(() => (uid ? read(uid) : {}));
  const ref = useRef(closed); ref.current = closed;
  const touched = useRef(false);

  useEffect(() => {
    if (!uid) { setClosed({}); return; }
    setClosed(read(uid));
    touched.current = false;
    return syncDoc(uid, DOC, {
      local: () => (Object.keys(ref.current).length ? ref.current : null),
      touched: () => touched.current,
      onAccount: data => {
        const next = cleanClosed(data);
        setClosed(next);
        try { localStorage.setItem(KEY + uid, JSON.stringify(next)); } catch { /* shown from the account */ }
      },
    });
  }, [uid]);

  /** Close an account as passed or failed, or pass null to make it active again */
  const mark = useCallback((id: string, status: ClosedStatus | null) => {
    const next = { ...ref.current };
    if (status) next[id] = { status, at: new Date().toISOString() }; else delete next[id];
    touched.current = true;
    setClosed(next);
    if (uid) {
      try { localStorage.setItem(KEY + uid, JSON.stringify(next)); } catch { /* still saved to the account */ }
      pushDoc(uid, DOC, next);
    }
  }, [uid]);

  return { closed, mark };
}
