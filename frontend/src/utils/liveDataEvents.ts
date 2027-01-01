import { useEffect, useRef } from 'react';
import { API_BASE_URL } from '../services/api';

export const LIVE_DATA_EVENT = 'hms:data-updated';

export interface LiveDataEventDetail {
  domain: string;
  method?: string;
  path?: string;
  ts: number;
}

/**
 * Dispatch a global live-data-updated event locally and across browser tabs.
 */
export function emitLiveDataUpdate(domain: string, path = '', method = 'POST') {
  const detail: LiveDataEventDetail = { domain, method, path, ts: Date.now() };
  window.dispatchEvent(new CustomEvent(LIVE_DATA_EVENT, { detail }));
  try {
    const bc = new BroadcastChannel('hms_live_data');
    bc.postMessage(detail);
    bc.close();
  } catch {}
}

/**
 * Subscribe to the backend SSE `/api/system/live-events` stream + cross-tab BroadcastChannel.
 * Call once inside `Layout.tsx`. Returns a cleanup function.
 */
export function startLiveDataBridge(onEvent?: (detail: LiveDataEventDetail) => void): () => void {
  let es: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const dispatchLocal = (detail: LiveDataEventDetail) => {
    window.dispatchEvent(new CustomEvent(LIVE_DATA_EVENT, { detail }));
    if (onEvent) onEvent(detail);
  };

  const connect = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      const base = (API_BASE_URL || '/api').replace(/\/$/, '');
      es = new EventSource(`${base}/system/live-events`);
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed?.type === 'data-updated') {
            dispatchLocal({
              domain: parsed.domain || 'general',
              method: parsed.method,
              path: parsed.path,
              ts: parsed.ts || Date.now(),
            });
          }
        } catch {}
      };
      es.onerror = () => {
        try { es?.close(); } catch {}
        es = null;
        if (!closed) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
    } catch {}
  };

  connect();

  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel('hms_live_data');
    bc.onmessage = (ev) => {
      if (ev.data?.domain) {
        window.dispatchEvent(new CustomEvent(LIVE_DATA_EVENT, { detail: ev.data }));
        if (onEvent) onEvent(ev.data);
      }
    };
  } catch {}

  return () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try { es?.close(); } catch {}
    try { bc?.close(); } catch {}
  };
}

/**
 * React hook: automatically invokes `onRefresh()` (debounced) whenever any matching
 * domain updates on the backend (or any domain if `domains` is omitted).
 */
export function useLiveDataRefresh(
  onRefresh: () => void,
  domains?: string[],
  debounceMs = 400
) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;
  const domainsKey = domains ? domains.join(',') : '*';

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const allowed = domainsKey === '*' ? null : new Set(domainsKey.split(',').map(d => d.toLowerCase()));

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<LiveDataEventDetail>).detail;
      const dom = String(detail?.domain || 'general').toLowerCase();
      if (allowed && !allowed.has(dom)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        callbackRef.current();
      }, debounceMs);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          callbackRef.current();
        }, debounceMs);
      }
    };

    window.addEventListener(LIVE_DATA_EVENT, handler);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener(LIVE_DATA_EVENT, handler);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timer) clearTimeout(timer);
    };
  }, [domainsKey, debounceMs]);
}
