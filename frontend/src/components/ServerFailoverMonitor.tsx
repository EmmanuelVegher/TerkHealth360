import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Snackbar } from '@mui/material';
import { isElectron } from '../services/api';

const KNOWN_SERVERS_KEY = 'hmis_known_servers';
const FAILOVER_BANNER_KEY = 'hmis_failover_switched_from';
export const FAILOVER_STANDBY_FLAG_KEY = 'hmis_active_failover_standby';
const HANDOFF_HASH_PREFIX = '#__hmis_failover=';
const CHECK_INTERVAL_MS = 10000;
const PROBE_TIMEOUT_MS = 5000;
const FAILURE_THRESHOLD = 3;

function normalizeOrigin(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function getKnownServers(): string[] {
  try {
    const raw = localStorage.getItem(KNOWN_SERVERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((u): u is string => typeof u === 'string') : [];
  } catch {
    return [];
  }
}

function rememberServers(urls: Array<string | null | undefined>) {
  const existing = getKnownServers();
  const merged = Array.from(
    new Set(
      [...urls.map(normalizeOrigin), ...existing].filter((u): u is string => Boolean(u))
    )
  ).slice(0, 6);
  try {
    localStorage.setItem(KNOWN_SERVERS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Call once synchronously before React mounts (in main.tsx) so that if the browser
 * just failed over from the Primary server to the Standby server, the session token
 * and cached user are seamlessly restored and the URL hash is cleaned immediately.
 */
export function applyIncomingFailoverHandoff(): void {
  if (typeof window === 'undefined' || isElectron) return;
  try {
    const hash = window.location.hash || '';
    if (!hash.startsWith(HANDOFF_HASH_PREFIX)) return;

    const encoded = hash.slice(HANDOFF_HASH_PREFIX.length);
    const jsonStr = decodeURIComponent(escape(window.atob(encoded)));
    const payload = JSON.parse(jsonStr);

    if (payload?.token && typeof payload.token === 'string') {
      localStorage.setItem('token', payload.token);
    }
    if (payload?.cachedUser && typeof payload.cachedUser === 'string') {
      localStorage.setItem('cached_user', payload.cachedUser);
    }
    if (Array.isArray(payload?.knownServers)) {
      rememberServers(payload.knownServers);
    }
    if (payload?.from && typeof payload.from === 'string') {
      rememberServers([payload.from, window.location.origin]);
      sessionStorage.setItem(FAILOVER_BANNER_KEY, payload.from);
      sessionStorage.setItem(FAILOVER_STANDBY_FLAG_KEY, 'true');
    } else if (payload?.isStandby) {
      sessionStorage.setItem(FAILOVER_STANDBY_FLAG_KEY, 'true');
    }

    // Clean the hash from the address bar immediately
    const cleanUrl = window.location.pathname + window.location.search;
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    // Ignore malformed handoff hashes
  }
}

async function probeUrl(url: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<Response | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function buildFailoverRedirectUrl(targetOrigin: string): string {
  const currentPath = window.location.pathname + window.location.search;
  const knownServers = Array.from(
    new Set([targetOrigin, window.location.origin, ...getKnownServers()])
  );

  const payload: Record<string, unknown> = {
    from: window.location.origin,
    knownServers,
  };

  try {
    const token = localStorage.getItem('token');
    const cachedUser = localStorage.getItem('cached_user');
    if (token) payload.token = token;
    if (cachedUser) payload.cachedUser = cachedUser;
  } catch {
    // ignore storage access issues
  }

  try {
    const encoded = window.btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    return `${targetOrigin}${currentPath}${HANDOFF_HASH_PREFIX}${encoded}`;
  } catch {
    return `${targetOrigin}${currentPath}`;
  }
}

/**
 * Monitors the active LAN hospital server from any web browser client (Windows, macOS,
 * Linux, tablet). If the primary server shuts down or becomes unreachable, automatically
 * probes the standby server and redirects the browser seamlessly.
 */
export const ServerFailoverMonitor: React.FC = () => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [severity, setSeverity] = useState<'info' | 'warning' | 'success'>('info');
  const [dismissed, setDismissed] = useState(false);
  const showingWarningRef = useRef(false);
  const [switchedFrom, setSwitchedFrom] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(FAILOVER_BANNER_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || isElectron) return;
    if (!window.location.protocol.startsWith('http')) return;
    // Skip local dev Vite server and Firebase Cloud Hosting (Render handles its own uptime)
    if (window.location.port === '5173') return;
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) return;

    const currentOrigin = window.location.origin;
    rememberServers([currentOrigin]);

    let consecutiveFailures = 0;
    let isRedirecting = false;
    let stopped = false;

    const runCheck = async () => {
      if (stopped || isRedirecting) return;

      // Probe lightweight /health first (always instant & unauthenticated), fallback to /api/system/status
      const healthRes =
        (await probeUrl(`${currentOrigin}/health`, PROBE_TIMEOUT_MS)) ||
        (await probeUrl(`${currentOrigin}/api/system/status`, PROBE_TIMEOUT_MS));

      if (healthRes) {
        consecutiveFailures = 0;
        if (showingWarningRef.current) {
          showingWarningRef.current = false;
          setStatusMessage(null);
          setDismissed(false);
        }
        // Best-effort standby server discovery (non-blocking)
        probeUrl(`${currentOrigin}/api/system/status`, PROBE_TIMEOUT_MS)
          .then((statusRes) => statusRes?.json())
          .then((data) => {
            const failover = data?.failover;
            if (failover) {
              rememberServers([
                failover.standbyServerUrl,
                failover.primaryServerUrl,
                currentOrigin,
              ]);
            }
          })
          .catch(() => {});
        return;
      }

      consecutiveFailures += 1;
      if (consecutiveFailures < FAILURE_THRESHOLD) return;

      const peerServers = getKnownServers().filter((origin) => origin !== currentOrigin);
      if (peerServers.length === 0) {
        showingWarningRef.current = true;
        setSeverity('warning');
        setStatusMessage('Server connection lost — waiting for hospital server to reconnect...');
        return;
      }

      showingWarningRef.current = true;
      setSeverity('warning');
      setStatusMessage('Primary server unreachable — checking standby hospital server...');

      for (const peer of peerServers) {
        const peerOk = await probeUrl(`${peer}/health`, PROBE_TIMEOUT_MS);
        if (peerOk && !stopped) {
          isRedirecting = true;
          showingWarningRef.current = false;
          setDismissed(false);
          setSeverity('info');
          setStatusMessage(`Switching automatically to standby server (${peer})...`);
          const targetUrl = buildFailoverRedirectUrl(peer);
          window.setTimeout(() => {
            window.location.replace(targetUrl);
          }, 600);
          return;
        }
      }

      showingWarningRef.current = true;
      setSeverity('warning');
      setStatusMessage('Primary & standby servers unreachable — retrying automatically...');
    };

    // Delay first check slightly so initial page bundle finishes loading cleanly
    const bootTimer = window.setTimeout(runCheck, 3000);
    const intervalId = window.setInterval(runCheck, CHECK_INTERVAL_MS);

    return () => {
      stopped = true;
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
    };
  }, []);

  const handleDismissSwitched = () => {
    setSwitchedFrom(null);
    try {
      sessionStorage.removeItem(FAILOVER_BANNER_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <Snackbar
        open={Boolean(statusMessage) && !dismissed}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={severity}
          variant="filled"
          onClose={() => setDismissed(true)}
          sx={{ width: '100%', fontWeight: 600 }}
        >
          {statusMessage}
        </Alert>
      </Snackbar>

      <Snackbar
        open={Boolean(switchedFrom) && !statusMessage}
        autoHideDuration={12000}
        onClose={handleDismissSwitched}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={handleDismissSwitched}
          action={
            <Button color="inherit" size="small" onClick={handleDismissSwitched}>
              OK
            </Button>
          }
          sx={{ width: '100%', fontWeight: 600 }}
        >
          Primary server ({switchedFrom}) went offline — automatically switched to Standby Server.
        </Alert>
      </Snackbar>
    </>
  );
};
