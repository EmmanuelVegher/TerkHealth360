import axios from 'axios';

// Detect Electron environment reliably across preload, file:// protocol, and user-agent
export const isElectron = typeof window !== 'undefined' && (
  !!(window as any).electronAPI?.isElectron ||
  window.location.protocol === 'file:' ||
  /electron/i.test(navigator.userAgent)
);

// Single source of truth for the API base URL:
// - Electron desktop app: connects to local backend on port 3000
// - Firebase Hosting online portal (ffhospital.web.app): connects to Render cloud backend (Neon DB)
// - Web browser on any laptop/tablet on hospital LAN: connects directly to the host server serving the app
const CLOUD_API_URL = import.meta.env.VITE_CLOUD_API_URL || 'https://smart-hospital-backend-rm0h.onrender.com/api';

export const getApiBaseUrl = (): string => {
  if (isElectron) {
    return 'http://localhost:3000/api';
  }
  if (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
      return CLOUD_API_URL;
    }
    if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.startsWith('http')) {
      return import.meta.env.VITE_API_URL;
    }
    return `${window.location.origin}/api`;
  }
  return '/api';
};

export const API_BASE_URL = getApiBaseUrl();

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // NOTE: In local hospital intranet/LAN setups, the server is on localhost or LAN IP.
    // We NEVER reject requests prematurely based on navigator.onLine, because local network
    // communication to the local server succeeds even when there is no public Internet connection.

    return config;
  },
  (error) => Promise.reject(error)
);

const inferLiveDomainFromUrl = (rawUrl?: string): string => {
  const u = String(rawUrl || '').toLowerCase();
  if (u.includes('/lims') || u.includes('/lab')) return 'lims';
  if (u.includes('/pharmacy') || u.includes('/inventory')) return 'pharmacy';
  if (u.includes('/billing') || u.includes('/invoice') || u.includes('/payment') || u.includes('/cashier')) return 'billing';
  if (u.includes('/ipd') || u.includes('/ward') || u.includes('/bed')) return 'ipd';
  if (u.includes('/emergency')) return 'emergency';
  if (u.includes('/nursing') || u.includes('/emar') || u.includes('/triage')) return 'nursing';
  if (u.includes('/radiology')) return 'radiology';
  if (u.includes('/maternity') || u.includes('/labour') || u.includes('/anc')) return 'maternity';
  if (u.includes('/mortuary')) return 'mortuary';
  if (u.includes('/appointment')) return 'appointments';
  if (u.includes('/visit')) return 'visits';
  if (u.includes('/patient')) return 'patients';
  if (u.includes('/emr') || u.includes('/encounter')) return 'opd';
  if (u.includes('/theatre')) return 'theatre';
  if (u.includes('/hr') || u.includes('/attendance')) return 'hr';
  return 'general';
};

const broadcastMutationSuccess = (response: any) => {
  try {
    const method = String(response?.config?.method || '').toLowerCase();
    if (['post', 'put', 'patch', 'delete'].includes(method)) {
      const url = String(response?.config?.url || '');
      if (!url.toLowerCase().includes('/auth/') && !url.toLowerCase().includes('/openmed/')) {
        const domain = inferLiveDomainFromUrl(url);
        const detail = { domain, method: method.toUpperCase(), path: url, ts: Date.now() };
        window.dispatchEvent(new CustomEvent('hms:data-updated', { detail }));
        try {
          const bc = new BroadcastChannel('hms_live_data');
          bc.postMessage(detail);
          bc.close();
        } catch {}
      }
    }
  } catch {}
  return response;
};

// Also attach to global axios so pages using axios directly (e.g. LIMS, Emergency) broadcast live updates too
axios.interceptors.response.use(broadcastMutationSuccess, (err) => Promise.reject(err));

api.interceptors.response.use(
  broadcastMutationSuccess,
  (error) => {
    const config = error.config;
    
    // Check if this endpoint should NEVER be intercepted into the offline queue:
    // 1. Authentication endpoints (login must always validate against database/server)
    // 2. Direct synchronization triggers (must report real connection/laptop status)
    // 3. AI folder extraction / computer vision analysis (analytical query, not a syncable write)
    // 4. Requests with explicit skipOfflineQueue flag
    // 5. Request timeouts (ECONNABORTED)
    const url = (config?.url || '').toLowerCase();
    const isExcludedFromOfflineQueue =
      (config as any)?.skipOfflineQueue ||
      url.includes('/auth/') ||
      url.includes('/sync') ||
      url.includes('/system/truncate-database') ||
      url.includes('/architecture/infra/backups') ||
      url.includes('/records-migration/extract-folder') ||
      url.includes('/records-migration/check-patient-match') ||
      url.includes('/medgemma') ||
      url.includes('/openmed') ||
      error.code === 'ECONNABORTED';

    // Check if it's a mutating request that failed due to real network disconnect
    const isMutation = ['post', 'put', 'patch', 'delete'].includes(config?.method?.toLowerCase() || '');
    const isOfflineOrNetworkError = 
      error.isOfflineTrigger ||
      error.message === 'Network Error' ||
      !error.response ||
      [502, 503, 504].includes(error.response?.status);

    if (isMutation && isOfflineOrNetworkError && !isExcludedFromOfflineQueue) {
      // Do not store massive file/image payloads in localStorage offline queue (exceeds 5MB localStorage limit)
      const dataStr = typeof config?.data === 'string' ? config.data : JSON.stringify(config?.data || {});
      if (dataStr.length > 100000) {
        return Promise.reject(error);
      }

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      let reqData = config.data;
      try {
        if (typeof reqData === 'string') {
          reqData = JSON.parse(reqData);
        }
      } catch (_) {}

      // Add to localStorage queue
      const queue = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]');
      queue.push({
        id: tempId,
        method: config.method,
        url: config.url,
        data: reqData,
        timestamp: Date.now(),
      });
      localStorage.setItem('offline_sync_queue', JSON.stringify(queue));

      // Notify Layout/Components
      window.dispatchEvent(new CustomEvent('offline-sync-updated', { detail: { count: queue.length } }));

      // Return simulated success response
      return Promise.resolve({
        data: {
          success: true,
          offline: true,
          id: tempId,
          ...reqData,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });
    }

    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('cached_user');
      window.dispatchEvent(new CustomEvent('auth-unauthorized'));
    }
    return Promise.reject(error);
  }
);

export const fhirApi = axios.create({
  baseURL: isElectron ? 'http://localhost:3000/fhir' : '/fhir',
  headers: {
    'Content-Type': 'application/fhir+json',
  },
});

fhirApi.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Background Offline Sync Engine ──
let isSyncing = false;

export async function runBackgroundSync() {
  if (isSyncing) return;
  
  const queue = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]');
  if (queue.length === 0) {
    window.dispatchEvent(new CustomEvent('offline-sync-updated', { detail: { count: 0 } }));
    return;
  }

  // Verify connectivity first
  try {
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_BASE_URL}/config/modules`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
  } catch {
    return; // offline
  }

  isSyncing = true;
  console.log(`[OfflineSync] Found ${queue.length} pending offline transactions. Syncing…`);

  const idMap = JSON.parse(localStorage.getItem('offline_id_mappings') || '{}');
  const remainingQueue = [];

  // Helper function to recursively replace tempIds in any object/string
  const replaceTempIds = (obj: any, mappings: Record<string, string>): any => {
    if (typeof obj === 'string') {
      return mappings[obj] || obj;
    }
    if (Array.isArray(obj)) {
      return obj.map(item => replaceTempIds(item, mappings));
    }
    if (obj !== null && typeof obj === 'object') {
      const newObj: any = {};
      for (const key of Object.keys(obj)) {
        newObj[key] = replaceTempIds(obj[key], mappings);
      }
      return newObj;
    }
    return obj;
  };

  for (const item of queue) {
    // 0. Sync triggers must not be in offline queue
    if (!item?.url || item.url.includes('/sync')) {
      console.log(`[OfflineSync] Removing non-replayable sync item from offline queue:`, item?.url);
      continue;
    }

    try {
      // 1. Resolve any temporary IDs in the URL
      let resolvedUrl = item.url;
      for (const [tempId, realId] of Object.entries(idMap)) {
        resolvedUrl = resolvedUrl.replace(tempId, realId as string);
      }

      // 2. Resolve any temporary IDs in the Payload
      const resolvedData = replaceTempIds(item.data, idMap);

      // 3. Resolve target URL cleanly without duplicate /api
      let targetUrl = resolvedUrl;
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        const base = (API_BASE_URL || '/api').replace(/\/$/, '');
        const cleanPath = targetUrl.replace(/^\//, '');
        if (cleanPath.startsWith('api/')) {
          targetUrl = `${base.replace(/\/api$/, '')}/${cleanPath}`;
        } else {
          targetUrl = `${base}/${cleanPath}`;
        }
      }

      // 4. Dispatch request to the server using basic axios to bypass interceptor queueing
      const token = localStorage.getItem('token');
      const response = await axios({
        method: item.method,
        url: targetUrl,
        data: resolvedData,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      // 5. Map the tempId to the returned database ID
      const responseData = response.data?.data || response.data;
      const realId = responseData?.id;
      if (realId && item.id) {
        idMap[item.id] = realId;
      }
      console.log(`[OfflineSync] Synced item ${item.url} successfully. Mapping: ${item.id} -> ${realId || 'none'}`);

    } catch (err: any) {
      const status = err.response?.status;
      // If the server answered with 4xx client errors (400, 404, 409, 422),
      // the server is online and rejected the payload. Evict from queue so it doesn't block sync forever.
      if (status && status >= 400 && status < 500) {
        console.warn(`[OfflineSync] Item ${item.url} permanently rejected with HTTP ${status}. Evicting from queue.`);
      } else {
        console.error(`[OfflineSync] Item sync failed for ${item.url}. Keeping in queue. Error:`, err.message);
        remainingQueue.push(item);
      }
    }
  }

  localStorage.setItem('offline_sync_queue', JSON.stringify(remainingQueue));
  localStorage.setItem('offline_id_mappings', JSON.stringify(idMap));
  isSyncing = false;

  window.dispatchEvent(new CustomEvent('offline-sync-updated', { detail: { count: remainingQueue.length } }));
}

export function clearOfflineSyncQueue() {
  localStorage.removeItem('offline_sync_queue');
  localStorage.removeItem('offline_id_mappings');
  window.dispatchEvent(new CustomEvent('offline-sync-updated', { detail: { count: 0 } }));
}

// Clean up any stale or invalid items in offline queue on load
if (typeof window !== 'undefined') {
  try {
    const rawQ = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]');
    const cleanedQ = rawQ.filter((item: any) => item && item.url && !item.url.includes('/sync'));
    if (cleanedQ.length !== rawQ.length) {
      localStorage.setItem('offline_sync_queue', JSON.stringify(cleanedQ));
      window.dispatchEvent(new CustomEvent('offline-sync-updated', { detail: { count: cleanedQ.length } }));
    }
  } catch (_) {}

  setInterval(runBackgroundSync, 10000);
  window.addEventListener('online', runBackgroundSync);
}
