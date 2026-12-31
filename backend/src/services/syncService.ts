/**
 * syncService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Offline-First Background Synchronization Service
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Local → Cloud delta sync (via sync_queue outbox triggers).
 * Cloud → Local reverse sync (after recovery from cloud-fallback period).
 *
 * Integrates with connectionManager so sync always uses the active DB layer.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import pg from 'pg';
const { Pool } = pg;
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getLayer, getPoolForLayer, connectionEvents, type DbLayer } from './connectionManager.js';
import { logFailoverEvent } from '../utils/failoverLog.js';

// ── Offline-First Cloud Reachability Guard ─────────────────────────────────
// Skips Neon completely when there is no internet, keeping the app 100% on
// the Hospital Local Primary PostgreSQL server without connection errors or timeouts.
let _cloudHostCached: string | null | undefined = undefined;
let _lastOfflineCheckAt = 0;
let _cloudCurrentlyOffline = false;

function getNeonHostname(): string | null {
  if (_cloudHostCached !== undefined) return _cloudHostCached;
  try {
    const rawUrl = process.env.NEON_DATABASE_URL || '';
    if (!rawUrl) {
      _cloudHostCached = null;
      return null;
    }
    _cloudHostCached = new URL(rawUrl).hostname || null;
  } catch {
    _cloudHostCached = null;
  }
  return _cloudHostCached;
}

async function isCloudInternetReachable(): Promise<boolean> {
  const host = getNeonHostname();
  if (!host) return false;

  // If offline was already detected within the last 45s, immediately skip Neon
  if (_cloudCurrentlyOffline && Date.now() - _lastOfflineCheckAt < 45_000) {
    return false;
  }

  try {
    await dns.promises.lookup(host);
    if (_cloudCurrentlyOffline) {
      console.log('[SyncService] 🌐 Internet restored — resuming Neon cloud sync.');
      _cloudCurrentlyOffline = false;
    }
    return true;
  } catch {
    _lastOfflineCheckAt = Date.now();
    if (!_cloudCurrentlyOffline) {
      console.log('[SyncService] 🏥 Offline mode — skipping Neon cloud and running strictly on Hospital Local Primary server.');
      _cloudCurrentlyOffline = true;
    }
    return false;
  }
}
import dotenv from 'dotenv';
dotenv.config();

const __syncFilename = fileURLToPath(import.meta.url);
const __syncDirname = path.dirname(__syncFilename);

// ── Configuration ─────────────────────────────────────────────────────────
const SYNC_ONLINE            = process.env.SYNC_ONLINE !== 'false';
const SYNC_INTERVAL_MS       = parseInt(process.env.SYNC_INTERVAL_MS || '5000', 10);
const CLOUD_PULL_INTERVAL_MS = parseInt(process.env.CLOUD_PULL_INTERVAL_MS || '20000', 10);
const CLOUD_SYNC_MODE        = (process.env.CLOUD_SYNC_MODE || 'EXECUTIVE_ONLY').toUpperCase(); // 'EXECUTIVE_ONLY' | 'FULL'
const MAX_ATTEMPTS           = 3;
const BATCH_SIZE             = 100;

// ── Executive-Only Cloud Allowlist (Zero Patient PHI / Zero Terminology) ──
// Ordered by foreign-key dependency so baseline & reverse syncs succeed cleanly.
export const EXECUTIVE_ONLY_TABLES_ORDERED: string[] = [
  'permissions',
  'roles',
  'role_permissions',
  'departments',
  'users',
  'user_role_mappings',
  'user_departments',
  'staff',
  'hospital_config',
  'system_config',
  'banks',
  'grant_tranche_categories',
  'tax_filings',
  'attendance_records',
];

export const EXECUTIVE_ONLY_TABLES = new Set<string>(EXECUTIVE_ONLY_TABLES_ORDERED);

export function isTableAllowedForCloud(tableName: string): boolean {
  if (CLOUD_SYNC_MODE === 'FULL') return true;
  return EXECUTIVE_ONLY_TABLES.has(tableName);
}

export function isRowAllowedForCloud(tableName: string, payload?: Record<string, unknown>): boolean {
  if (!isTableAllowedForCloud(tableName)) return false;
  if (CLOUD_SYNC_MODE === 'EXECUTIVE_ONLY' && tableName === 'users' && payload) {
    if (String(payload.role || '').toUpperCase() === 'PATIENT') return false;
  }
  return true;
}

// ── Connection pools ──────────────────────────────────────────────────────
// Use getPoolForLayer to access specific pools; sync reads from active layer
// and writes to CLOUD via connectionManager.
const cloudPool = getPoolForLayer('CLOUD');

// ── Tables with compound primary keys (no single "id" column) ────────────
// Values are the camelCase column names exactly as stored in PostgreSQL
const COMPOUND_PK_TABLES: Record<string, string[]> = {
  role_permissions:   ['roleId', 'permissionId'],
  user_role_mappings: ['userId', 'roleId'],
  user_departments:   ['userId', 'departmentId'],
};

// ── Tables with a non-id unique conflict target for upsert ───────────────
// When a table has a business-key unique constraint (not just id), the
// sync upsert must conflict on that column instead of the PK so that
// cloud rows with the same business key are updated rather than rejected.
const UNIQUE_CONFLICT_TABLES: Record<string, string[]> = {
  hospital_config:  ['moduleKey'],  // @@unique on moduleKey
  system_config:    ['key'],        // @@unique on key (HR/Finance/Approvals state)
};

// ── Build UPSERT SQL preserving camelCase column names ───────────────────
function buildUpsert(
  tableName: string,
  payload: Record<string, unknown>
): { sql: string; values: unknown[] } {
  const columns = Object.keys(payload);
  if (columns.length === 0) throw new Error('Empty payload');

  const colList         = columns.map(c => `"${c}"`).join(', ');
  const valPlaceholders = columns.map((_, i) => `$${i + 1}`).join(', ');
  const values          = columns.map(c => {
    const val = payload[c];
    if (val !== null && typeof val === 'object') {
      return JSON.stringify(val);
    }
    return val;
  });

  // Conflict target — prefer business-key unique columns when defined,
  // then fall back to compound PK, then the default single 'id' column.
  const uniqueCols = UNIQUE_CONFLICT_TABLES[tableName];
  const pkCols     = COMPOUND_PK_TABLES[tableName] ?? ['id'];
  const conflictCols = uniqueCols ?? pkCols;
  const conflictTarget = `(${conflictCols.map(c => `"${c}"`).join(', ')})`;

  // SET clause — exclude ALL conflict columns to avoid overwriting keys
  const excludeSet = new Set([...conflictCols, ...(COMPOUND_PK_TABLES[tableName] ?? ['id'])]);
  const setClauses = columns
    .filter(c => !excludeSet.has(c))
    .map(c => `"${c}" = EXCLUDED."${c}"`)
    .join(', ');

  const doClause = setClauses ? `DO UPDATE SET ${setClauses}` : 'DO NOTHING';

  const sql = `
    INSERT INTO "${tableName}" (${colList})
    VALUES (${valPlaceholders})
    ON CONFLICT ${conflictTarget} ${doClause};
  `;

  return { sql, values };
}

// ── Build a safe DO NOTHING upsert (used for sibling sync to skip conflicts) ─
function buildSafeInsert(
  tableName: string,
  payload: Record<string, unknown>
): { sql: string; values: unknown[] } {
  const columns = Object.keys(payload);
  if (columns.length === 0) throw new Error('Empty payload');

  const colList         = columns.map(c => `"${c}"`).join(', ');
  const valPlaceholders = columns.map((_, i) => `$${i + 1}`).join(', ');
  const values          = columns.map(c => {
    const val = payload[c];
    if (val !== null && typeof val === 'object') {
      return JSON.stringify(val);
    }
    return val;
  });

  // Use DO NOTHING so any unique constraint (not just PK) is silently skipped
  const sql = `
    INSERT INTO "${tableName}" (${colList})
    VALUES (${valPlaceholders})
    ON CONFLICT DO NOTHING;
  `;

  return { sql, values };
}

// ── Apply database write to a specific pool or client ────────────────────────
async function applyToLayer(
  client: pg.PoolClient | pg.Pool,
  row: {
    table_name: string;
    record_id: string;
    action: string;
    payload: Record<string, any>;
  }
): Promise<void> {
  const { table_name, action, payload } = row;

  if (action === 'DELETE') {
    const pkCols = COMPOUND_PK_TABLES[table_name];
    if (pkCols) {
      const whereClause = pkCols.map((k, i) => `"${k}" = $${i + 1}`).join(' AND ');
      await client.query(
        `DELETE FROM "${table_name}" WHERE ${whereClause}`,
        pkCols.map(k => payload[k])
      );
    } else {
      await client.query(
        `DELETE FROM "${table_name}" WHERE "id" = $1`,
        [row.record_id]
      );
    }
  } else {
    const { sql, values } = buildUpsert(table_name, payload);
    await client.query(sql, values);
  }
}

let isSyncing = false;
let lastCloudQuotaPauseTime = 0;
let cloudBaselineVerified = false;

// ── Automatic Cloud Schema Bootstrap (Zero-CLI for Packaged Electron App) ──
// If the user switches to a brand-new empty Neon database and launches the app
// while online, this automatically creates all required tables online from the
// bundled prisma/cloud_bootstrap.sql before pushing EXECUTIVE_ONLY data.
export async function ensureCloudSchemaBootstrapped(cloudClient: pg.PoolClient): Promise<boolean> {
  try {
    const { rows } = await cloudClient.query<{ c: number }>(`
      SELECT COUNT(*)::int AS c
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('users', 'staff', 'roles', 'departments', 'system_config', 'hospital_config')
    `);
    const { rows: idxRows } = await cloudClient.query<{ c: number }>(`
      SELECT COUNT(*)::int AS c
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('hospital_config_moduleKey_key', 'system_config_key_key')
    `);

    const tablesReady = (rows[0]?.c ?? 0) >= 6;
    const indexesReady = (idxRows[0]?.c ?? 0) >= 2;

    if (!tablesReady || !indexesReady) {
      console.log('[SyncService] New/incomplete Neon cloud database detected — automatically creating tables & indexes online…');

      const candidates = [
        path.resolve(__syncDirname, '../../prisma/cloud_bootstrap.sql'),
        path.resolve(process.cwd(), 'prisma/cloud_bootstrap.sql'),
        path.resolve(process.cwd(), 'backend/prisma/cloud_bootstrap.sql'),
      ];
      const sqlPath = candidates.find((p) => fs.existsSync(p));
      if (!sqlPath) {
        console.error('[SyncService] cloud_bootstrap.sql not found in:', candidates);
        return false;
      }

      const rawSql = fs.readFileSync(sqlPath, 'utf8');
      const cleanedSql = rawSql
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
      const statements = cleanedSql
        .split(/;\s*(?:\n|$)/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      let executed = 0;
      for (const stmt of statements) {
        try {
          await cloudClient.query(stmt);
          executed++;
        } catch (err: any) {
          // Ignore harmless "already exists" errors (42710 duplicate_object, 42P07 duplicate_table, 42701 duplicate_column)
          if (err?.code === '42710' || err?.code === '42P07' || err?.code === '42701') continue;
          console.warn(`[SyncService] Bootstrap DDL warning (${err?.code || 'ERR'}):`, (err?.message || '').slice(0, 140));
        }
      }

      console.log(`[SyncService] ✓ Cloud schema bootstrap complete (${executed} DDL statements applied).`);
    }

    // Ensure runtime-added columns & business-key unique indexes always exist on Neon
    const runtimePatches = [
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone" TEXT`,
      `ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "phone" TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "hospital_config_moduleKey_key" ON "hospital_config"("moduleKey")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "system_config_key_key" ON "system_config"("key")`,
    ];
    for (const patchSql of runtimePatches) {
      await cloudClient.query(patchSql).catch(() => null);
    }

    return true;
  } catch (err: any) {
    console.warn('[SyncService] Cloud schema bootstrap failed:', err?.message || err);
    return false;
  }
}

// ── One sync cycle ────────────────────────────────────────────────────────
async function runSyncCycle(): Promise<void> {
  if (!SYNC_ONLINE) return;
  // If currently in cloud fallback mode, skip outbox sync (cloud IS the source)
  if (getLayer() === 'CLOUD' || getLayer() === 'OFFLINE') return;
  // Offline-first guard: immediately skip Neon when there is no internet
  if (!(await isCloudInternetReachable())) return;
  // Back off if cloud database quota is exceeded (pause sync attempts for 5 minutes)
  if (Date.now() - lastCloudQuotaPauseTime < 300_000) return;
  if (isSyncing) return;

  isSyncing = true;
  const activeLayer = getLayer();
  const localPool  = getPoolForLayer(activeLayer as Exclude<DbLayer, 'OFFLINE'>);
  let localClient;
  let cloudClient;

  try {
    localClient = await localPool.connect();
    localClient.on('error', (err) => console.warn('[SyncService] localClient sync cycle background error:', err.message || err));

    const { rows } = await localClient.query<{
      id: string;
      table_name: string;
      record_id: string;
      action: string;
      payload: Record<string, unknown>;
      attempts: number;
    }>(`
      SELECT id, table_name, record_id, action, payload, attempts
      FROM   sync_queue
      WHERE  status IN ('PENDING', 'FAILED')
        AND  attempts < $1
      ORDER  BY created_at ASC
      LIMIT  $2
    `, [MAX_ATTEMPTS, BATCH_SIZE]);

    if (rows.length === 0) return;

    const needsCloud = rows.some((r) => isRowAllowedForCloud(r.table_name, r.payload));
    if (needsCloud) {
      cloudClient = await cloudPool.connect();
      cloudClient.on('error', (err) => console.warn('[SyncService] cloudClient sync cycle background error:', err.message || err));
    }

    const cloudRowsCount = rows.filter((r) => isRowAllowedForCloud(r.table_name, r.payload)).length;
    if (cloudRowsCount > 0) {
      console.log(`[SyncService] Syncing ${cloudRowsCount}/${rows.length} executive record(s) to cloud (mode=${CLOUD_SYNC_MODE})…`);
    }

    for (const row of rows) {
      try {
        // 1. Apply to Cloud ONLY if table + row is allowed by CLOUD_SYNC_MODE
        if (cloudClient && isRowAllowedForCloud(row.table_name, row.payload)) {
          await applyToLayer(cloudClient, row);
        }

        // 2. Best-effort sibling local replication (Primary <-> Standby) for ALL tables
        const otherLocalLayer: Exclude<DbLayer, 'CLOUD' | 'OFFLINE'> = activeLayer === 'PRIMARY' ? 'STANDBY' : 'PRIMARY';
        const otherPool = getPoolForLayer(otherLocalLayer);
        try {
          // Use safe insert (ON CONFLICT DO NOTHING) for sibling to avoid unique constraint noise
          if (row.action === 'DELETE') {
            await applyToLayer(otherPool, row);
          } else {
            const { sql, values } = buildSafeInsert(row.table_name, row.payload as Record<string, unknown>);
            await otherPool.query(sql, values);
          }
        } catch (siblingErr: any) {
          // Non-fatal — sibling may be offline
        }

        await localClient.query(`
          UPDATE sync_queue
          SET    status = 'SYNCED', synced_at = NOW(), error = NULL
          WHERE  id = $1
        `, [row.id]);
      } catch (err: any) {
        const newAttempts = row.attempts + 1;
        const newStatus   = newAttempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
        const errMsg      = err?.message?.substring(0, 500) ?? 'Unknown error';

        await localClient.query(`
          UPDATE sync_queue
          SET    attempts = $1, status = $2, error = $3
          WHERE  id = $4
        `, [newAttempts, newStatus, errMsg, row.id]);

        console.error(
          `[SyncService] ✗ ${row.table_name}#${row.record_id}:`, errMsg
        );
      }
    }

  } catch (err: any) {
    const msg = err?.message || String(err);
    const isQuotaError = msg.includes('exceeded the quota') || msg.includes('exceeded the compute time quota') || msg.includes('quota');
    if (isQuotaError) {
      lastCloudQuotaPauseTime = Date.now();
      console.warn('[SyncService] Cloud sync paused for 5m (Neon cloud database quota exceeded). Local PRIMARY database on port 5432 remains active and unaffected.');
    } else if (msg.includes('ECONNREFUSED') || msg.includes('timeout') || msg.includes('ENOTFOUND')) {
      console.warn(`[SyncService] Sync cycle skipped (cloud offline or unreachable): ${msg.split('\n')[0]}`);
    } else {
      console.warn('[SyncService] Sync cycle failed. Error:', msg);
    }
  } finally {
    if (localClient) {
      localClient.removeAllListeners('error');
      localClient.release();
    }
    if (cloudClient) {
      cloudClient.removeAllListeners('error');
      cloudClient.release();
    }
    isSyncing = false;
  }
}

export async function initialCloudSync(): Promise<void> {
  if (!SYNC_ONLINE) return;
  const activeLayer = getLayer();
  if (activeLayer === 'OFFLINE' || activeLayer === 'CLOUD') return;
  // Offline-first guard: stay on Hospital Local Primary when there is no internet
  if (!(await isCloudInternetReachable())) return;
  const localPool   = getPoolForLayer(activeLayer as Exclude<DbLayer, 'OFFLINE'>);
  let localClient;
  let cloudClient;

  const EXCLUDED = new Set([
    'sync_queue', 'audit_logs', '_prisma_migrations', 'refresh_tokens',
    'password_reset_tokens',
  ]);

  try {
    localClient = await localPool.connect();
    localClient.on('error', (err) => console.warn('[SyncService] localClient baseline sync background error:', err.message || err));

    cloudClient = await cloudPool.connect();
    cloudClient.on('error', (err) => console.warn('[SyncService] cloudClient baseline sync background error:', err.message || err));

    // Step 0: If this is a brand-new empty Neon DB, automatically create all tables online!
    const schemaReady = await ensureCloudSchemaBootstrapped(cloudClient);
    if (!schemaReady) {
      console.warn('[SyncService] Cloud schema not ready; will retry baseline sync when online.');
      return;
    }

    // Check on CLOUD (not just local) so switching to a brand-new empty Neon DB
    // automatically seeds the EXECUTIVE_ONLY governance tables on first startup.
    let alreadyRunOnCloud = false;
    try {
      const { rows: cloudConfigCheck } = await cloudClient.query(`
        SELECT 1 FROM "hospital_config" WHERE "moduleKey" = 'baseline_sync_completed'
      `);
      if (cloudConfigCheck.length > 0) {
        alreadyRunOnCloud = true;
      }
    } catch (_) {
      // Table may not exist yet on cloud
    }

    if (alreadyRunOnCloud) {
      cloudBaselineVerified = true;
      console.log(`[SyncService] Cloud baseline sync already completed (mode=${CLOUD_SYNC_MODE}). Skipping.`);
      return;
    }

    console.log(`[SyncService] Running initial cloud baseline sync (mode=${CLOUD_SYNC_MODE})…`);

    let targetTables: string[] = [];
    if (CLOUD_SYNC_MODE === 'EXECUTIVE_ONLY') {
      targetTables = EXECUTIVE_ONLY_TABLES_ORDERED;
    } else {
      const { rows: tables } = await localClient.query<{ tablename: string }>(`
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT LIKE '_prisma%'
      `);
      targetTables = tables.map((t) => t.tablename).filter((t) => !EXCLUDED.has(t));
    }

    for (const tablename of targetTables) {
      if (EXCLUDED.has(tablename)) continue;
      if (CLOUD_SYNC_MODE !== 'EXECUTIVE_ONLY' && COMPOUND_PK_TABLES[tablename]) continue;

      let records: any[] = [];
      try {
        if (CLOUD_SYNC_MODE === 'EXECUTIVE_ONLY' && tablename === 'users') {
          const res = await localClient.query(`SELECT * FROM "users" WHERE "role"::text != 'PATIENT'`);
          records = res.rows;
        } else if (CLOUD_SYNC_MODE === 'EXECUTIVE_ONLY' && (tablename === 'user_role_mappings' || tablename === 'user_departments')) {
          const res = await localClient.query(
            `SELECT t.* FROM "${tablename}" t JOIN "users" u ON u."id" = t."userId" WHERE u."role"::text != 'PATIENT'`
          );
          records = res.rows;
        } else {
          const res = await localClient.query(`SELECT * FROM "${tablename}"`);
          records = res.rows;
        }
      } catch (_) {
        continue; // Table may not exist yet
      }

      // Batch-upsert in chunks of 50 for fast cloud seeding (with row-by-row fallback on constraint error)
      const CHUNK_SIZE = 50;
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
        try {
          const cols = Object.keys(chunk[0]);
          const colList = cols.map((c) => `"${c}"`).join(', ');
          const values: unknown[] = [];
          const rowPlaceholders: string[] = [];
          let paramIdx = 1;
          for (const rec of chunk) {
            const ph: string[] = [];
            for (const c of cols) {
              const val = rec[c];
              values.push(val !== null && typeof val === 'object' && !(val instanceof Date) ? JSON.stringify(val) : val);
              ph.push(`$${paramIdx++}`);
            }
            rowPlaceholders.push(`(${ph.join(', ')})`);
          }
          const uniqueCols = UNIQUE_CONFLICT_TABLES[tablename];
          const pkCols = COMPOUND_PK_TABLES[tablename] ?? ['id'];
          const conflictCols = uniqueCols ?? pkCols;
          const conflictTarget = `(${conflictCols.map((c) => `"${c}"`).join(', ')})`;
          const excludeSet = new Set([...conflictCols, ...pkCols]);
          const setClauses = cols
            .filter((c) => !excludeSet.has(c))
            .map((c) => `"${c}" = EXCLUDED."${c}"`)
            .join(', ');
          const doClause = setClauses ? `DO UPDATE SET ${setClauses}` : 'DO NOTHING';
          await cloudClient.query(
            `INSERT INTO "${tablename}" (${colList}) VALUES ${rowPlaceholders.join(', ')} ON CONFLICT ${conflictTarget} ${doClause};`,
            values
          );
        } catch (_) {
          // Fallback to individual row upserts if a single row in the batch hits an FK/constraint error
          for (const record of chunk) {
            try {
              const { sql, values } = buildUpsert(tablename, record);
              await cloudClient.query(sql, values);
            } catch (_) {}
          }
        }
      }

      if (records.length > 0) {
        console.log(
          `[SyncService] Baseline synced ${records.length} row(s) → ${tablename}`
        );
      }
    }

    try {
      const markerSql = `
        INSERT INTO "hospital_config" ("id", "moduleKey", "description", "isActive", "updatedAt")
        VALUES (gen_random_uuid(), 'baseline_sync_completed', 'Baseline sync completed (${CLOUD_SYNC_MODE})', true, NOW())
        ON CONFLICT ("moduleKey") DO UPDATE SET "description" = EXCLUDED."description", "updatedAt" = NOW()
      `;
      await cloudClient.query(markerSql);
      await localClient.query(markerSql);
      cloudBaselineVerified = true;
    } catch (e) {
      console.warn('[SyncService] Failed to record baseline sync status:', e);
    }

    console.log('[SyncService] ✓ Initial baseline sync complete.');
  } catch (err: any) {
    const msg = err?.message || String(err);
    console.warn(`[SyncService] Baseline sync deferred (cloud offline or waking up): ${msg}`);
  } finally {
    if (localClient) {
      localClient.removeAllListeners('error');
      localClient.release();
    }
    if (cloudClient) {
      cloudClient.removeAllListeners('error');
      cloudClient.release();
    }
  }
}

// ── Public API ────────────────────────────────────────────────────────────

let _timer: ReturnType<typeof setInterval> | null = null;
let _pullTimer: ReturnType<typeof setInterval> | null = null;
let isPullingCloud = false;
let listenClient: pg.PoolClient | null = null;
let isListening = false;
let listenReconnectTimer: NodeJS.Timeout | null = null;

// ── Bi-Directional Cloud → Local Pull for Remote Admin & Bishop Approvals ──
// Periodically checks Neon for newer executive governance rows (Payment Vouchers,
// Timesheets, Leave Requests, Roster Shifts, Staff/User edits) and merges them
// into Local PostgreSQL without re-triggering outbound sync loops.
export async function pullCloudExecutiveApprovals(): Promise<{
  pulled: number;
  keysUpdated: string[];
}> {
  if (!SYNC_ONLINE) return { pulled: 0, keysUpdated: [] };
  const activeLayer = getLayer();
  if (activeLayer === 'OFFLINE' || activeLayer === 'CLOUD') return { pulled: 0, keysUpdated: [] };
  // Offline-first guard: skip Neon pull when there is no internet
  if (!(await isCloudInternetReachable())) return { pulled: 0, keysUpdated: [] };
  if (Date.now() - lastCloudQuotaPauseTime < 300_000) return { pulled: 0, keysUpdated: [] };
  if (isPullingCloud) return { pulled: 0, keysUpdated: [] };

  isPullingCloud = true;
  const localPool = getPoolForLayer(activeLayer as Exclude<DbLayer, 'OFFLINE'>);
  let localClient: pg.PoolClient | null = null;
  let cloudClient: pg.PoolClient | null = null;
  let pulled = 0;
  const keysUpdated: string[] = [];

  try {
    cloudClient = await cloudPool.connect();
    cloudClient.on('error', (err) => console.warn('[SyncService] cloudClient pull background error:', err.message || err));

    localClient = await localPool.connect();
    localClient.on('error', (err) => console.warn('[SyncService] localClient pull background error:', err.message || err));

    // Prevent pulled rows from firing sync_queue triggers and bouncing back to Neon
    await localClient.query("SET session_replication_role = 'replica'").catch(() => null);

    // 1. Pull system_config (Payment Vouchers, Timesheets, Leaves, Roster, Charge Master, Metadata)
    const { rows: cloudConfigs } = await cloudClient.query<{
      id: string;
      key: string;
      value: string;
      updatedAt: Date;
      createdAt: Date;
    }>(`SELECT "id", "key", "value", "updatedAt", "createdAt" FROM "system_config"`);

    if (cloudConfigs.length > 0) {
      const { rows: localConfigs } = await localClient.query<{
        key: string;
        updatedAt: Date;
      }>(`SELECT "key", "updatedAt" FROM "system_config"`);
      const localMap = new Map(localConfigs.map((r) => [r.key, new Date(r.updatedAt).getTime()]));

      for (const cfg of cloudConfigs) {
        const cloudTs = new Date(cfg.updatedAt).getTime();
        const localTs = localMap.get(cfg.key);
        if (localTs === undefined || cloudTs > localTs + 500) {
          const { sql, values } = buildUpsert('system_config', cfg as unknown as Record<string, unknown>);
          await localClient.query(sql, values);
          pulled++;
          keysUpdated.push(cfg.key);
        }
      }
    }

    // 2. Pull newer hospital_config, users, staff, role mappings & attendance_records
    for (const tablename of ['hospital_config', 'users', 'staff', 'attendance_records'] as const) {
      try {
        const { rows: localMaxRows } = await localClient.query(
          `SELECT MAX("updatedAt") AS max_ts FROM "${tablename}"`
        );
        const localMax = localMaxRows[0]?.max_ts;
        const { rows: cloudRows } = localMax
          ? await cloudClient.query(`SELECT * FROM "${tablename}" WHERE "updatedAt" > $1`, [localMax])
          : await cloudClient.query(`SELECT * FROM "${tablename}"`);

        for (const rec of cloudRows) {
          const { sql, values } = buildUpsert(tablename, rec);
          await localClient.query(sql, values);
          pulled++;
        }
      } catch (_) {
        // Skip if table schema differs slightly
      }
    }

    // 2b. Pull any new user_role_mappings / user_departments added remotely
    for (const mapTable of ['user_role_mappings', 'user_departments'] as const) {
      try {
        const { rows: cloudMaps } = await cloudClient.query(`SELECT * FROM "${mapTable}"`);
        for (const rec of cloudMaps) {
          const { sql, values } = buildSafeInsert(mapTable, rec);
          const res = await localClient.query(sql, values);
          if (res.rowCount && res.rowCount > 0) pulled++;
        }
      } catch (_) {}
    }

    // 3. Rehydrate in-memory HR & Finance caches immediately if remote approvals arrived
    if (keysUpdated.length > 0) {
      console.log(`[SyncService] ↓ Pulled ${pulled} remote executive update(s) from Neon: [${keysUpdated.join(', ')}]`);
      const hrChanged = keysUpdated.some((k) => k.startsWith('HR_') || k === 'BILLING_CASHIER_SHIFTS');
      const financeChanged = keysUpdated.includes('FINANCE_PAYMENT_VOUCHERS');

      if (hrChanged) {
        try {
          const { reloadHRStateFromDb } = await import('../routes/hr.js');
          await reloadHRStateFromDb();
        } catch (e) {
          console.warn('[SyncService] Failed to reload HR state after cloud pull:', e);
        }
      }
      if (keysUpdated.includes('BILLING_CASHIER_SHIFTS')) {
        try {
          const { reloadBillingShiftsFromDb } = await import('../routes/billing.js');
          await reloadBillingShiftsFromDb();
        } catch (e) {
          console.warn('[SyncService] Failed to reload Billing shifts after cloud pull:', e);
        }
      }
      if (financeChanged) {
        try {
          const { hydrateFinanceVouchersFromDb } = await import('../routes/finance.js');
          await hydrateFinanceVouchersFromDb(true);
        } catch (e) {
          console.warn('[SyncService] Failed to reload Finance vouchers after cloud pull:', e);
        }
      }
    }

    return { pulled, keysUpdated };
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (msg.includes('quota')) {
      lastCloudQuotaPauseTime = Date.now();
    }
    return { pulled, keysUpdated };
  } finally {
    try {
      if (localClient) await localClient.query("SET session_replication_role = 'origin'").catch(() => null);
    } catch (_) {}
    if (localClient) {
      localClient.removeAllListeners('error');
      localClient.release();
    }
    if (cloudClient) {
      cloudClient.removeAllListeners('error');
      cloudClient.release();
    }
    isPullingCloud = false;
  }
}

export async function setupListenNotify(): Promise<void> {
  if (!SYNC_ONLINE) return;

  if (listenReconnectTimer) {
    clearTimeout(listenReconnectTimer);
    listenReconnectTimer = null;
  }

  // Clean up any existing listener client
  if (listenClient) {
    try {
      listenClient.removeAllListeners('notification');
      listenClient.removeAllListeners('error');
      listenClient.release();
    } catch (_) {}
    listenClient = null;
  }
  isListening = false;

  const currentLayer = getLayer();
  if (currentLayer === 'OFFLINE' || currentLayer === 'CLOUD') {
    // Offline or Cloud mode (direct write to cloud) does not listen locally
    return;
  }

  const localPool = getPoolForLayer(currentLayer as Exclude<DbLayer, 'OFFLINE'>);

  try {
    listenClient = await localPool.connect();

    listenClient.on('notification', (msg) => {
      if (msg.channel === 'sync_queue_channel') {
        console.log('[SyncService] ⚡ Database change detected! Running sync cycle…');
        runSyncCycle();
      }
    });

    listenClient.on('error', (err) => {
      console.warn('[SyncService] Listener connection error. Reconnecting in 5s...', err);
      isListening = false;
      if (listenReconnectTimer) clearTimeout(listenReconnectTimer);
      listenReconnectTimer = setTimeout(() => {
        listenReconnectTimer = null;
        setupListenNotify();
      }, 5000);
    });

    await listenClient.query('LISTEN sync_queue_channel');
    isListening = true;
    console.log('[SyncService] ⚡ Connected and listening on "sync_queue_channel" for database writes.');

    // Run one sync cycle on start to fetch any outstanding rows
    runSyncCycle();
  } catch (err: any) {
    if (listenClient) {
      try {
        listenClient.removeAllListeners('notification');
        listenClient.removeAllListeners('error');
        listenClient.release();
      } catch (_) {}
      listenClient = null;
    }
    isListening = false;
    const isConnRefused =
      err?.code === 'ECONNREFUSED' ||
      (Array.isArray(err?.errors) && err.errors.some((e: any) => e?.code === 'ECONNREFUSED'));

    if (isConnRefused) {
      console.warn(`[SyncService] Could not establish LISTEN connection on layer ${currentLayer} (connection refused). Will re-bind when database layer recovers.`);
    } else {
      console.warn('[SyncService] Failed to establish LISTEN connection, retrying in 5s...', err);
      if (listenReconnectTimer) clearTimeout(listenReconnectTimer);
      listenReconnectTimer = setTimeout(() => {
        listenReconnectTimer = null;
        setupListenNotify();
      }, 5000);
    }
  }
}

let _cloudWatcherTimer: ReturnType<typeof setInterval> | null = null;
const _lastSeenCloudConfigTs = new Map<string, number>();
let _cloudWatcherInitialized = false;

function isCloudPrimaryInstance(): boolean {
  return Boolean(
    process.env.RENDER === 'true' ||
    process.env.DATABASE_URL?.includes('neon.tech')
  );
}

// ── Cloud Instance Live Cache Watcher (for Render / CLOUD-only deployments) ──
// When running on Render (DATABASE_URL points to Neon, RENDER=true, SYNC_ONLINE=false,
// or activeLayer=CLOUD), the local hospital server pushes new clock-ins, roster shifts,
// timesheets, and vouchers directly into Neon's system_config. This lightweight 15s
// check detects newer updatedAt timestamps and refreshes Node.js in-memory caches immediately.
async function checkCloudConfigFreshness(): Promise<void> {
  try {
    const activeLayer = getLayer();
    const pool = isCloudPrimaryInstance()
      ? getPoolForLayer('PRIMARY')
      : activeLayer === 'CLOUD'
        ? cloudPool
        : getPoolForLayer(activeLayer === 'OFFLINE' ? 'CLOUD' : (activeLayer as Exclude<DbLayer, 'OFFLINE'>));
    const { rows } = await pool.query<{ key: string; updatedAt: Date }>(`
      SELECT "key", "updatedAt"
      FROM "system_config"
      WHERE "key" IN (
        'HR_ATTENDANCE_LOGS',
        'HR_ROSTER_SHIFTS',
        'HR_ROSTER_SHIFT_DEFINITIONS',
        'HR_ROLE_PORTFOLIOS',
        'HR_TIMESHEETS',
        'HR_LEAVE_REQUESTS',
        'HR_EMPLOYEES_METADATA',
        'BILLING_CASHIER_SHIFTS',
        'FINANCE_PAYMENT_VOUCHERS'
      )
    `);

    const changedKeys: string[] = [];
    for (const r of rows) {
      const ts = new Date(r.updatedAt).getTime();
      const prev = _lastSeenCloudConfigTs.get(r.key);
      if (!_cloudWatcherInitialized) {
        _lastSeenCloudConfigTs.set(r.key, ts);
      } else if (prev === undefined || ts > prev) {
        _lastSeenCloudConfigTs.set(r.key, ts);
        changedKeys.push(r.key);
      }
    }
    _cloudWatcherInitialized = true;

    if (changedKeys.length === 0) return;

    console.log(`[SyncService] ↻ Cloud DB state updated externally: [${changedKeys.join(', ')}]. Refreshing in-memory caches…`);

    if (changedKeys.some((k) => k.startsWith('HR_') || k === 'BILLING_CASHIER_SHIFTS')) {
      try {
        const { reloadHRStateFromDb } = await import('../routes/hr.js');
        await reloadHRStateFromDb();
      } catch (e) {
        console.warn('[SyncService] Cloud cache watcher failed to reload HR state:', e);
      }
    }
    if (changedKeys.includes('BILLING_CASHIER_SHIFTS')) {
      try {
        const { reloadBillingShiftsFromDb } = await import('../routes/billing.js');
        await reloadBillingShiftsFromDb();
      } catch (e) {
        console.warn('[SyncService] Cloud cache watcher failed to reload Billing shifts:', e);
      }
    }
    if (changedKeys.includes('FINANCE_PAYMENT_VOUCHERS')) {
      try {
        const { hydrateFinanceVouchersFromDb } = await import('../routes/finance.js');
        await hydrateFinanceVouchersFromDb(true);
      } catch (e) {
        console.warn('[SyncService] Cloud cache watcher failed to reload Finance vouchers:', e);
      }
    }
  } catch (_) {
    // Non-fatal transient query error
  }
}

export async function startSyncService(): Promise<void> {
  if (isListening || _timer || _cloudWatcherTimer) return;

  const isCloudHost = isCloudPrimaryInstance();
  const mode = (isCloudHost || !SYNC_ONLINE)
    ? 'CLOUD PRIMARY (Live 15s Neon Cache Watcher active)'
    : `ONLINE (Real-time LISTEN/NOTIFY + Bi-Directional ${CLOUD_SYNC_MODE})`;
  console.log(`[SyncService] Started — mode=${mode}`);

  // When running on Render (DATABASE_URL=Neon or RENDER=true), SYNC_ONLINE=false,
  // or direct CLOUD mode, watch Neon system_config timestamps every 15s so local
  // clock-ins, shifts, and vouchers appear live online without restarting Render.
  if (isCloudHost || !SYNC_ONLINE || getLayer() === 'CLOUD') {
    void checkCloudConfigFreshness();
    _cloudWatcherTimer = setInterval(() => {
      void checkCloudConfigFreshness();
    }, 15_000);
    if (isCloudHost || !SYNC_ONLINE) return;
  }

  // Sync existing local data to cloud first
  if (SYNC_ONLINE) await initialCloudSync();

  // Setup LISTEN/NOTIFY real-time triggering
  await setupListenNotify();

  // Re-bind listener client if the database layer fails over
  connectionEvents.on('failover', (payload: any) => {
    const from = payload?.from as DbLayer | undefined;
    const to = payload?.to as DbLayer | undefined;
    
    console.log(`[SyncService] Active layer changed from ${from ?? 'UNKNOWN'} to ${to ?? 'UNKNOWN'}. Re-binding database listener…`);
    setupListenNotify();
    
    if (from && to) {
      const priority: Record<DbLayer, number> = { PRIMARY: 3, STANDBY: 2, CLOUD: 1, OFFLINE: 0 };
      if (priority[to] > priority[from] && to !== 'OFFLINE' && to !== 'CLOUD') {
        console.log(`[SyncService] Recovery transition detected (${from} → ${to}). Triggering automatic cloud-to-local reverse sync…`);
        void reverseSyncFromCloud();
      }
    }
  });

  // Slow fallback interval (every 2 mins) just as a fail-safe for outbound queue
  _timer = setInterval(runSyncCycle, 120_000);

  // Automatic bi-directional pull from Neon for remote Admin & Bishop approvals
  // Also auto-bootstraps + seeds a brand-new Neon DB if the app originally started offline.
  if (SYNC_ONLINE) {
    _pullTimer = setInterval(async () => {
      if (!cloudBaselineVerified) {
        await initialCloudSync();
      }
      await pullCloudExecutiveApprovals();
    }, CLOUD_PULL_INTERVAL_MS);
  }
}

export function stopSyncService(): void {
  if (_timer) {
    clearInterval(_timer);
    _timer = null;
  }
  if (_pullTimer) {
    clearInterval(_pullTimer);
    _pullTimer = null;
  }
  if (_cloudWatcherTimer) {
    clearInterval(_cloudWatcherTimer);
    _cloudWatcherTimer = null;
  }
  if (listenClient) {
    try {
      listenClient.removeAllListeners('notification');
      listenClient.removeAllListeners('error');
      listenClient.release();
    } catch (_) {}
    listenClient = null;
  }
  isListening = false;
  console.log('[SyncService] Stopped.');
}

export async function getSyncStatus(): Promise<{
  pending: number;
  synced: number;
  failed: number;
  lastSyncedAt: string | null;
  activeLayer: string;
  syncMode: string;
}> {
  const activeLayer = getLayer();
  if (activeLayer === 'OFFLINE' || activeLayer === 'CLOUD') {
    return { pending: 0, synced: 0, failed: 0, lastSyncedAt: null, activeLayer, syncMode: CLOUD_SYNC_MODE };
  }
  const pool   = getPoolForLayer(activeLayer as Exclude<DbLayer, 'OFFLINE'>);
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      status: string;
      count: string;
      last_synced: string | null;
    }>(`
      SELECT status, COUNT(*) AS count, MAX(synced_at) AS last_synced
      FROM   sync_queue
      GROUP  BY status
    `);

    const result = { pending: 0, synced: 0, failed: 0, lastSyncedAt: null as string | null, activeLayer: getLayer(), syncMode: CLOUD_SYNC_MODE };
    for (const r of rows) {
      if (r.status === 'PENDING') result.pending  = parseInt(r.count);
      if (r.status === 'SYNCED')  { result.synced  = parseInt(r.count); result.lastSyncedAt = r.last_synced; }
      if (r.status === 'FAILED')  result.failed   = parseInt(r.count);
    }
    return result;
  } finally {
    client.release();
  }
}

const REPLICATION_TABLES = [
  'permissions',
  'roles',
  'role_permissions',
  'departments',
  'wards',
  'beds',
  'insurance_providers',
  'insurance_benefit_plans',
  'users',
  'user_role_mappings',
  'staff',
  'patients',
  'patient_addresses',
  'patient_telecoms',
  'family_accounts',
  'patient_card_reprints',
  'appointments',
  'encounters',
  'observations',
  'medication_requests',
  'admissions',
  'invoices',
  'attendance_records',
  'monnify_virtual_accounts',
  'monnify_wallet_transactions',
];

// ── Reverse Sync: Cloud → Local (called after recovering from cloud-fallback) ─
export async function reverseSyncFromCloud(): Promise<{
  imported: number;
  conflicts: number;
}> {
  const activeLayer = getLayer();
  if (activeLayer === 'OFFLINE' || activeLayer === 'CLOUD') {
    return { imported: 0, conflicts: 0 };
  }
  const localPool   = getPoolForLayer(activeLayer as Exclude<DbLayer, 'OFFLINE'>);
  let localClient;
  let cloudClient;

  // Best-effort replication sync to the sibling database too if it's online
  const otherLocalLayer = activeLayer === 'PRIMARY' ? 'STANDBY' : 'PRIMARY';
  const otherPool = getPoolForLayer(otherLocalLayer);
  let otherClient;

  let imported  = 0;
  let conflicts = 0;

  try {
    localClient = await localPool.connect();
    localClient.on('error', (err) => console.warn('[SyncService] localClient reverse sync background error:', err.message || err));

    cloudClient = await cloudPool.connect();
    cloudClient.on('error', (err) => console.warn('[SyncService] cloudClient reverse sync background error:', err.message || err));

    try {
      otherClient = await otherPool.connect();
      otherClient.on('error', (err) => console.warn('[SyncService] otherClient reverse sync background error:', err.message || err));
    } catch (_) {
      // Sibling is offline, ignore
    }

    // Temporarily bypass foreign key constraints/triggers during bulk recovery replication
    await localClient.query("SET session_replication_role = 'replica'").catch(() => null);
    if (otherClient) {
      await otherClient.query("SET session_replication_role = 'replica'").catch(() => null);
    }

    console.log(`[SyncService] Reverse sync: pulling cloud records to local active layer (${activeLayer}, mode=${CLOUD_SYNC_MODE})…`);

    const tablesToPull = CLOUD_SYNC_MODE === 'EXECUTIVE_ONLY'
      ? EXECUTIVE_ONLY_TABLES_ORDERED
      : REPLICATION_TABLES;

    for (const tablename of tablesToPull) {
      try {
        // Inspect the columns of the table locally to determine timestamp strategy
        const { rows: colCheck } = await localClient.query(`
          SELECT column_name 
          FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = $1
        `, [tablename]);

        const columns = colCheck.map(c => c.column_name);
        const hasUpdatedAt = columns.includes('updatedAt') || columns.includes('updated_at');
        const hasCreatedAt = columns.includes('createdAt') || columns.includes('created_at');

        let querySql = `SELECT * FROM "${tablename}"`;
        let queryParams: any[] = [];

        if (hasUpdatedAt || hasCreatedAt) {
          const timeCol = columns.includes('updatedAt') ? 'updatedAt' : (columns.includes('updated_at') ? 'updated_at' : (columns.includes('createdAt') ? 'createdAt' : 'created_at'));
          // Find max timestamp locally
          const { rows: localMax } = await localClient.query(`
            SELECT MAX("${timeCol}") as max_time FROM "${tablename}"
          `);
          const maxTime = localMax[0]?.max_time;
          if (maxTime) {
            querySql += ` WHERE "${timeCol}" > $1`;
            queryParams.push(maxTime);
          }
        }

        const hasId = columns.includes('id');
        if (hasCreatedAt) {
          const timeCol = columns.includes('createdAt') ? 'createdAt' : 'created_at';
          querySql += ` ORDER BY "${timeCol}" ASC`;
        } else if (hasId) {
          querySql += ' ORDER BY "id" ASC';
        }

        const { rows: cloudRecords } = await cloudClient.query(querySql, queryParams);
        if (cloudRecords.length > 0) {
          console.log(`[SyncService]   Table "${tablename}": syncing ${cloudRecords.length} records…`);
        }

        for (const record of cloudRecords) {
          // Clear fallback flags before inserting locally
          if (record.cloud_fallback !== undefined) record.cloud_fallback = false;
          if (record.cloudFallback !== undefined) record.cloudFallback = false;

          // Check if record exists locally
          const pkCols = UNIQUE_CONFLICT_TABLES[tablename] ?? COMPOUND_PK_TABLES[tablename] ?? ['id'];
          const whereClause = pkCols.map((k, i) => `"${k}" = $${i + 1}`).join(' AND ');
          const pkValues = pkCols.map(k => record[k]);

          const { rows: existing } = await localClient.query(
            `SELECT * FROM "${tablename}" WHERE ${whereClause}`, pkValues
          );

          if (existing.length > 0) {
            const localRecord = existing[0];
            const localUpdate = localRecord.updatedAt || localRecord.updated_at || localRecord.createdAt || localRecord.created_at;
            const cloudUpdate = record.updatedAt || record.updated_at || record.createdAt || record.created_at;

            if (cloudUpdate && localUpdate && new Date(cloudUpdate) > new Date(localUpdate)) {
              const { sql, values } = buildUpsert(tablename, record);
              await localClient.query(sql, values);
              if (otherClient) {
                try {
                  const { sql: sSql, values: sVals } = buildSafeInsert(tablename, record);
                  await otherClient.query(sSql, sVals);
                } catch (_) {}
              }
              imported++;
            }
          } else {
            try {
              const { sql, values } = buildUpsert(tablename, record);
              await localClient.query(sql, values);
              if (otherClient) {
                try {
                  const { sql: sSql, values: sVals } = buildSafeInsert(tablename, record);
                  await otherClient.query(sSql, sVals);
                } catch (_) {}
              }
              imported++;
            } catch (e: any) {
              conflicts++;
            }
          }
        }
      } catch (err: any) {
        console.error(`[SyncService] Error syncing table "${tablename}":`, err.message || err);
      }
    }

    console.log(`[SyncService] Reverse sync complete: ${imported} imported, ${conflicts} conflicts.`);

    if (imported > 0) {
      try {
        const { reloadHRStateFromDb } = await import('../routes/hr.js');
        await reloadHRStateFromDb();
      } catch (_) {}
      try {
        const { hydrateFinanceVouchersFromDb } = await import('../routes/finance.js');
        await hydrateFinanceVouchersFromDb(true);
      } catch (_) {}
    }

    logFailoverEvent({
      eventType:   'REVERSE_SYNC',
      description: `Reverse sync complete. ${imported} cloud records imported, ${conflicts} conflicts flagged.`,
      metadata:    { imported, conflicts },
    });

    return { imported, conflicts };
  } catch (err) {
    console.error('[SyncService] Reverse sync error:', err);
    return { imported, conflicts };
  } finally {
    try {
      if (localClient) await localClient.query("SET session_replication_role = 'origin'").catch(() => null);
    } catch (_) {}
    try {
      if (otherClient) await otherClient.query("SET session_replication_role = 'origin'").catch(() => null);
    } catch (_) {}

    if (localClient) {
      localClient.removeAllListeners('error');
      localClient.release();
    }
    if (cloudClient) {
      cloudClient.removeAllListeners('error');
      cloudClient.release();
    }
    if (otherClient) {
      otherClient.removeAllListeners('error');
      otherClient.release();
    }
  }
}
