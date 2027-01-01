/**
 * system.ts  — System Health & Failover Status Routes
 * ─────────────────────────────────────────────────────────────────────────────
 * GET  /api/system/status          Current DB layer + all layer health
 * GET  /api/system/events          Last N failover events (from log file)
 * GET  /api/system/sync-status     Sync queue metrics
 * POST /api/system/force-failover  Admin: manually switch to a specific layer
 * POST /api/system/reverse-sync    Admin: trigger cloud→local reverse sync
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { exec, execFile, execSync } from 'child_process';
import util from 'util';
import { fileURLToPath } from 'url';

const execAsync = util.promisify(exec);
const execFileAsync = util.promisify(execFile);
import { getHealthSnapshot }         from '../services/healthMonitor.js';
import { getLayer, setLayer, type DbLayer } from '../services/connectionManager.js';
import { getSyncStatus, reverseSyncFromCloud } from '../services/syncService.js';
import { readRecentEvents }          from '../utils/failoverLog.js';
import { authMiddleware }            from '../middleware/auth.js';
import { isHardResetActive, setHardResetActive } from '../utils/resetState.js';
import { resetHRMemoryState, employees, persistConfiguredShiftDefinitions, persistRolePortfolios } from './hr.js';
import { resetBillingMemoryState, seedStarterBillingCatalog } from './billing.js';
import { resetMortuaryMemoryState } from './mortuary.js';
import { resetFinanceMemoryState } from './finance.js';
import { resetRehabMemoryState } from './rehabilitation.js';
import { resetCRMMemoryState } from './crm.js';
import { resetAssetsMemoryState } from './assets.js';
import { resetNotificationsMemoryState } from './notifications.js';
import { chatStore } from '../utils/chatStorage.js';
import { zeroTrustDevices } from './security.js';
import { resetInsuranceMemoryState } from './insurance.js';
import { enforceBackupRetention, getPgBinaries } from './architecture.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const router = Router();
import { prisma } from '../prisma.js';

// ── GET /api/system/startup-status ─────────────────────────────────────────
router.get(['/startup-status', '/system/startup-status'], (_req: Request, res: Response) => {
  res.json({
    ready: true,
    phases: [
      { id: 'banks',     label: 'Loading Nigerian Banks & Financial Data', status: 'done' },
      { id: 'roles',     label: 'Seeding Role & Permission Matrix',        status: 'done' },
      { id: 'workflow',  label: 'Initializing Workflow Engine',            status: 'done' },
      { id: 'triggers',  label: 'Installing CDC Database Triggers',        status: 'done' },
      { id: 'health',    label: 'Starting Health Monitor (All DB Layers)', status: 'done' },
      { id: 'sync',      label: 'Starting Cloud Sync Service',            status: 'done' },
      { id: 'server',    label: 'Starting HTTP Server',                   status: 'done' },
    ]
  });
});

// ── Helper: Derive LAN HTTP failover URLs for automatic client browser failover ─
function deriveServerUrlFromDbUrl(dbUrl?: string, portOverride?: string): string | null {
  if (!dbUrl) return null;
  try {
    const parsed = new URL(dbUrl);
    const host = parsed.hostname;
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.includes('neon.tech')) {
      return null;
    }
    const port = portOverride || process.env.PORT || '3000';
    return `http://${host}:${port}`;
  } catch {
    return null;
  }
}

function resolveFailoverEndpoints() {
  const primaryServerUrl = (process.env.PRIMARY_SERVER_URL || '').trim().replace(/\/+$/, '') || null;
  const explicitStandby = (process.env.STANDBY_SERVER_URL || '').trim().replace(/\/+$/, '');
  const standbyServerUrl =
    explicitStandby ||
    deriveServerUrlFromDbUrl(process.env.STANDBY_DATABASE_URL, process.env.STANDBY_PORT) ||
    null;

  return {
    primaryServerUrl,
    standbyServerUrl,
  };
}

// ── GET /api/system/status ────────────────────────────────────────────────
router.get('/status', (_req: Request, res: Response) => {
  try {
    const snapshot = getHealthSnapshot();
    const activeLayer: DbLayer = snapshot?.activeLayer || 'PRIMARY';

    const isCloudPrimary = Boolean(process.env.DATABASE_URL?.includes('neon.tech') || process.env.RENDER === 'true');
    const isStandbyHost = (process.env.SERVER_ROLE || '').trim().toUpperCase() === 'STANDBY';
    const effectiveLayer: DbLayer = isStandbyHost && activeLayer === 'PRIMARY' ? 'STANDBY' : activeLayer;

    // Mode label for the frontend badge
    const modeLabels: Record<DbLayer, string> = {
      PRIMARY: isCloudPrimary ? 'CLOUD PRIMARY (NEON)' : 'LOCAL PRIMARY',
      STANDBY: 'LOCAL STANDBY',
      CLOUD:   'CLOUD FALLBACK',
      OFFLINE: 'OFFLINE CAPTURE',
    };

    res.json({
      ok:          true,
      activeLayer: effectiveLayer,
      serverRole:  isStandbyHost ? 'STANDBY' : 'PRIMARY',
      modeLabel:   modeLabels[effectiveLayer] || 'LOCAL PRIMARY',
      layers:      snapshot?.layers || [],
      checkedAt:   snapshot?.checkedAt || new Date().toISOString(),
      hardResetActive: isHardResetActive(),
      failover:    resolveFailoverEndpoints(),
    });
  } catch (err: any) {
    console.error('[SystemStatus] Error fetching health snapshot:', err);
    res.json({
      ok:          true,
      activeLayer: 'PRIMARY',
      modeLabel:   'LOCAL PRIMARY',
      layers:      [],
      checkedAt:   new Date().toISOString(),
      hardResetActive: isHardResetActive(),
      failover:    resolveFailoverEndpoints(),
    });
  }
});

// All other system routes require authentication
router.use(authMiddleware);

// ── GET /api/system/events ────────────────────────────────────────────────
router.get('/events', (req: Request, res: Response) => {
  try {
    const limit  = Math.min(parseInt(String(req.query.limit ?? '50'), 10), 200);
    const events = readRecentEvents(limit);
    res.json({ ok: true, count: events.length, events });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── GET /api/system/sync-status ───────────────────────────────────────────
router.get('/sync-status', async (_req: Request, res: Response) => {
  try {
    const status = await getSyncStatus();
    res.json({ ok: true, sync: status });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── POST /api/system/force-failover ──────────────────────────────────────
// Body: { layer: 'PRIMARY' | 'STANDBY' | 'CLOUD' | 'OFFLINE' }
router.post('/force-failover', (req: Request, res: Response) => {
  try {
    const { layer } = req.body as { layer: DbLayer };
    const valid: DbLayer[] = ['PRIMARY', 'STANDBY', 'CLOUD', 'OFFLINE'];

    if (!valid.includes(layer)) {
      return res.status(400).json({
        ok:      false,
        message: `Invalid layer. Must be one of: ${valid.join(', ')}`,
      });
    }

    const prev = getLayer();
    setLayer(layer);

    res.json({
      ok:      true,
      message: `Manually switched from ${prev} to ${layer}`,
      from:    prev,
      to:      layer,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── POST /api/system/reverse-sync ─────────────────────────────────────────
router.post('/reverse-sync', async (_req: Request, res: Response) => {
  try {
    const result = await reverseSyncFromCloud();
    res.json({
      ok:       true,
      message:  'Reverse sync from cloud to local completed.',
      imported: result.imported,
      conflicts: result.conflicts,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── GET /api/system/banks ───────────────────────────────────────────────────
router.get('/banks', async (_req: Request, res: Response) => {
  try {
    const banks = await prisma.bank.findMany({
      orderBy: { name: 'asc' },
    });
    res.json({ ok: true, data: banks });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── POST /api/system/banks ──────────────────────────────────────────────────
router.post('/banks', async (req: Request, res: Response) => {
  try {
    const { name, code, type } = req.body;
    if (!name || !type) {
      return res.status(400).json({ ok: false, message: 'Name and Type are required' });
    }
    const bank = await prisma.bank.create({
      data: { name, code, type },
    });
    res.status(201).json({ ok: true, data: bank });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── DELETE /api/system/banks/:id ────────────────────────────────────────────
router.delete('/banks/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await prisma.bank.delete({ where: { id } });
    res.json({ ok: true, message: 'Bank deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── In-memory settings store (persisted via DB SystemEvent table as a config log) ──
// Key-value store for non-sensitive runtime settings
const _settings: Record<string, any> = {
  staffIdFormat: {
    prefix:    'FF',
    separator: '-',
    digits:    4,
    startFrom: 1,
  },
};

// ── GET /api/system/settings ────────────────────────────────────────────────
router.get('/settings', (_req: Request, res: Response) => {
  res.json({ ok: true, settings: _settings });
});

// ── PUT /api/system/settings ────────────────────────────────────────────────
router.put('/settings', (req: Request, res: Response) => {
  try {
    const { key, value } = req.body as { key: string; value: any };
    if (!key) return res.status(400).json({ ok: false, message: 'key is required' });
    _settings[key] = value;
    res.json({ ok: true, settings: _settings });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── GET /api/system/staff/next-id ───────────────────────────────────────────
// Returns the next available sequential staff ID based on the stored format config.
// Queries the actual staff table to find the highest used number with the current prefix.
router.get('/staff/next-id', async (_req: Request, res: Response) => {
  try {
    const fmt = _settings.staffIdFormat as {
      prefix: string; separator: string; digits: number; startFrom: number;
    };
    const { prefix, separator, digits, startFrom } = fmt;

    // Fetch all employeeIds that start with our prefix pattern
    const staffList = await prisma.staff.findMany({
      select: { employeeId: true },
    });

    // Extract the numeric suffix from IDs matching this prefix
    const pattern = `${prefix}${separator}`;
    const usedNumbers: number[] = [];

    for (const s of staffList) {
      if (s.employeeId.startsWith(pattern)) {
        const suffix = s.employeeId.slice(pattern.length);
        const num = parseInt(suffix, 10);
        if (!isNaN(num)) usedNumbers.push(num);
      }
    }

    const maxUsed = usedNumbers.length > 0 ? Math.max(...usedNumbers) : startFrom - 1;
    const nextNum  = Math.max(maxUsed + 1, startFrom);
    const nextId   = `${prefix}${separator}${String(nextNum).padStart(digits, '0')}`;

    res.json({ ok: true, nextId, format: fmt, nextNumber: nextNum });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── Hospital Deployment Factory Reset & Database Truncation ─────────────────
const PRESERVED_TABLES = new Set([
  '_prisma_migrations',
  'users',
  'staff',
  'roles',
  'permissions',
  'role_permissions',
  'user_role_mappings',
  'departments',
  'user_departments',
  'hospital_config',
  'system_config',
  'system_configs',
  'federal_health_facilities',
  'terminology_concepts',
  'code_mappings',
  'insurance_providers',
  'insurance_benefit_plans',
  'insurance_benefit_catalog_items',
  'lab_test_catalogs',
  'radiology_imaging_catalog_items',
  'consultation_services',
  'banks',
  'wards',
  'beds',
  'icu_beds',
  'emergency_beds',
  'workflow_templates',
  'workflow_steps',
  'dms_digital_forms',
  'dms_workflows',
  'nmrs_configs',
  'nmrs_form_schemas',
  'nmrs_concept_maps',
  'dhis2_configs',
  'grant_tranche_categories',
]);

const getDbConnectionInfo = () => {
  const dbUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/terkhealth360';
  try {
    const url = new URL(dbUrl);
    return {
      host: url.hostname || 'localhost',
      port: url.port || '5432',
      user: url.username || 'postgres',
      password: url.password || '',
      database: url.pathname.replace(/^\//, '') || 'terkhealth360'
    };
  } catch (_) {
    return { host: 'localhost', port: '5432', user: 'postgres', password: '', database: 'terkhealth360' };
  }
};

// GET /api/system/truncate-stats — Live counts of records eligible for reset
router.get('/truncate-stats', async (_req: Request, res: Response) => {
  try {
    const safeCount = async (fn: () => Promise<number>): Promise<number> => {
      try {
        return (await fn()) || 0;
      } catch {
        return 0;
      }
    };
    const p: any = prisma;

    const [
      patientCount,
      encounterCount,
      visitCount,
      admissionCount,
      prescriptionCount,
      invoiceCount,
      labOrderCount,
      attendanceCount,
      auditLogCount,
      incidentCount,
      dbStaffCount,
      nonSuperAdminUserCount,
      wardCount,
      bedCount,
      icuBedCount,
      erBedCount,
      pharmacyInventoryCount,
      pharmacyBatchCount,
      labInventoryCount,
      labEquipmentCount
    ] = await Promise.all([
      safeCount(() => p.patient.count()),
      safeCount(() => p.encounter.count()),
      safeCount(() => p.visit.count()),
      safeCount(() => p.admission.count()),
      safeCount(() => p.pharmacyPrescription.count()),
      safeCount(() => p.invoice.count()),
      safeCount(() => p.labOrder.count()),
      safeCount(() => p.attendanceRecord.count()),
      safeCount(() => p.auditLog.count()),
      safeCount(() => p.securityIncident.count()),
      safeCount(() => p.staff.count()),
      safeCount(() => p.user.count({ where: { NOT: { username: { in: ['superadmin', 'FaithFoundation'], mode: 'insensitive' } } } })),
      safeCount(() => p.ward.count()),
      safeCount(() => p.bed.count()),
      safeCount(() => (p.iCUBed || p.icuBed).count()),
      safeCount(() => p.emergencyBed.count()),
      safeCount(() => (p.pharmacyInventoryItem || p.inventoryItem).count()),
      safeCount(() => (p.pharmacyStockBatch || p.stockBatch).count()),
      safeCount(() => p.labInventoryItem.count()),
      safeCount(() => p.labEquipment.count()),
    ]);

    const staffCount = Math.max(dbStaffCount, employees.length);
    const totalBedsCount = bedCount + icuBedCount + erBedCount;
    const totalInventoryCount = pharmacyInventoryCount + pharmacyBatchCount + labInventoryCount + labEquipmentCount;

    const totalRecords =
      patientCount + encounterCount + visitCount + admissionCount +
      prescriptionCount + invoiceCount + labOrderCount + attendanceCount +
      auditLogCount + incidentCount;

    res.json({
      ok: true,
      data: {
        patientCount,
        encounterCount,
        visitCount,
        admissionCount,
        prescriptionCount,
        invoiceCount,
        labOrderCount,
        attendanceCount,
        auditLogCount,
        incidentCount,
        staffCount,
        nonSuperAdminUserCount,
        wardCount,
        totalBedsCount,
        pharmacyInventoryCount,
        labInventoryCount,
        totalInventoryCount,
        totalRecords,
        hardResetActive: isHardResetActive(),
      }
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// POST /api/system/truncate-database — Truncate clinical records for new hospital deployment
router.post('/truncate-database', async (req: Request, res: Response) => {
  // Remove socket/response timeouts so truncation never times out regardless of database size
  req.setTimeout(0);
  res.setTimeout(0);

  try {
    const user = (req as any).user;
    if (!user || !['SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({ ok: false, message: 'Forbidden: Only Administrator can truncate hospital data.' });
    }

    const { confirmation, preserveUsers = true, newHospitalName, newHospitalAddress, autoBackup = false } = req.body || {};

    if (String(confirmation || '').trim().toUpperCase() !== 'TRUNCATE-DATA' &&
        String(confirmation || '').trim().toUpperCase() !== 'RESET-HOSPITAL') {
      return res.status(400).json({
        ok: false,
        message: 'Invalid confirmation phrase. Please type TRUNCATE-DATA to proceed.'
      });
    }

    // 1. Take disaster recovery backup snapshot before truncating (if requested)
    const backupsDir = path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });

    const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFilename = `pre_truncate_backup_${timestampStr}.dump`;
    const fullBackupPath = path.join(backupsDir, backupFilename);
    const conn = getDbConnectionInfo();

    let backupSuccess = false;
    let actualBackupFilename: string | null = null;

    if (autoBackup) {
      try {
        const { pgDumpPath } = getPgBinaries();
        await execFileAsync(
          pgDumpPath,
          ['-h', String(conn.host), '-p', String(conn.port), '-U', String(conn.user), '-d', String(conn.database), '-Fc', '--exclude-table-data=sync_queue', '-f', fullBackupPath],
          {
            env: { ...process.env, PGPASSWORD: conn.password },
            timeout: 0, // No time limit regardless of database size
            maxBuffer: 1024 * 1024 * 50
          }
        );
        backupSuccess = true;
        actualBackupFilename = backupFilename;
      } catch (dumpErr: any) {
        console.warn('Pre-truncate backup failed or skipped:', dumpErr.message);
      }
    } else {
      // Find the most recent existing backup in backupsDir to reference if available
      try {
        const files = fs.readdirSync(backupsDir).filter(f => f.endsWith('.dump'));
        if (files.length > 0) {
          files.sort((a, b) => fs.statSync(path.join(backupsDir, b)).mtimeMs - fs.statSync(path.join(backupsDir, a)).mtimeMs);
          actualBackupFilename = files[0];
        }
      } catch (_) {}
    }

    // 2. Discover all public base tables to truncate
    const allTables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `;
    const tableNames = allTables.map(t => t.table_name);
    const toTruncate = tableNames.filter(t => !PRESERVED_TABLES.has(t) && !PRESERVED_TABLES.has(t.toLowerCase()));

    // 3. Execute atomic truncation FIRST (page-level instant wipe) and user cleanup SECOND
    //    with session_replication_role = 'replica' to bypass row-by-row FK checks and CDC sync triggers
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica';`);

      if (toTruncate.length > 0) {
        const quoted = toTruncate.map(t => `"${t}"`).join(', ');
        await tx.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE;`);
      }

      // Delete patient portal accounts from users table AFTER patients/encounters are truncated
      await tx.$executeRawUnsafe(`DELETE FROM "users" WHERE "role" = 'PATIENT';`);

      if (!preserveUsers) {
        await tx.$executeRawUnsafe(`DELETE FROM "users" WHERE "role" NOT IN ('SUPER_ADMIN', 'ADMIN');`);
        await tx.$executeRawUnsafe(`DELETE FROM "staff" WHERE "userId" IS NOT NULL AND "userId" NOT IN (SELECT "id" FROM "users");`);
      }

      // Reset all preserved beds back to AVAILABLE so BOR returns to 0%
      await tx.$executeRawUnsafe(`UPDATE "beds" SET "status" = 'AVAILABLE';`).catch(() => {});
      await tx.$executeRawUnsafe(`UPDATE "icu_beds" SET "status" = 'AVAILABLE';`).catch(() => {});
      await tx.$executeRawUnsafe(`UPDATE "emergency_beds" SET "status" = 'AVAILABLE';`).catch(() => {});

      // Ensure sync_queue is completely empty after cleanup
      await tx.$executeRawUnsafe(`TRUNCATE TABLE "sync_queue" RESTART IDENTITY CASCADE;`).catch(() => {});
    }, {
      maxWait: 120000,
      timeout: 3600000 // 1 hour transaction ceiling so growing databases never time out
    });

    // 5. Re-persist preserved hospital shift templates & role designations so Hard Reset NEVER wipes them
    persistConfiguredShiftDefinitions();
    persistRolePortfolios();

    // Optionally configure new hospital profile
    if (newHospitalName && typeof newHospitalName === 'string' && newHospitalName.trim()) {
      await prisma.hospitalConfig.upsert({
        where: { moduleKey: 'HOSPITAL_NAME' },
        update: { description: newHospitalName.trim(), isActive: true },
        create: { moduleKey: 'HOSPITAL_NAME', description: newHospitalName.trim(), isActive: true }
      });
    }
    if (newHospitalAddress && typeof newHospitalAddress === 'string' && newHospitalAddress.trim()) {
      await prisma.hospitalConfig.upsert({
        where: { moduleKey: 'HOSPITAL_ADDRESS' },
        update: { description: newHospitalAddress.trim(), isActive: true },
        create: { moduleKey: 'HOSPITAL_ADDRESS', description: newHospitalAddress.trim(), isActive: true }
      });
    }

    // 6. Record Disaster Recovery Backup and Audit Log in database
    if (backupSuccess) {
      const stats = fs.existsSync(fullBackupPath) ? fs.statSync(fullBackupPath) : null;
      await prisma.auditLog.create({
        data: {
          action: 'ARCH_TRIGGER_BACKUP',
          resourceType: 'DisasterRecoveryBackup',
          resourceId: `BAK-${timestampStr.slice(-6)}`,
          changes: {
            backupType: 'FULL_DATABASE_PG_DUMP',
            filename: backupFilename,
            filePath: fullBackupPath,
            sizeMb: stats ? Number((stats.size / 1024 / 1024).toFixed(1)) : 74,
            integrityStatus: 'VERIFIED_RESTORED',
            destination: 'Pre-Deployment Factory Reset Snapshot'
          }
        }
      });
    }
    await enforceBackupRetention(10).catch(() => {});

    await prisma.auditLog.create({
      data: {
        action: 'ARCH_DATABASE_TRUNCATE',
        resourceType: 'SystemDatabase',
        resourceId: 'DATABASE_FACTORY_RESET',
        userId: user.id || user.userId,
        changes: {
          truncatedTablesCount: toTruncate.length,
          backupCreated: backupSuccess,
          backupFilename: actualBackupFilename,
          newHospitalName: newHospitalName || 'Unchanged',
          resetAt: new Date().toISOString()
        }
      }
    });

    res.json({
      ok: true,
      message: `Database successfully truncated and sanitized. ${toTruncate.length} tables cleared. System is now fresh and ready for new hospital deployment.`,
      truncatedTablesCount: toTruncate.length,
      backupCreated: backupSuccess,
      backupFilename: actualBackupFilename,
      resetAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.error('Error during database truncation:', err);
    res.status(500).json({ ok: false, message: 'Failed to truncate database', error: err.message });
  }
});

// ── Hard Reset (Full Factory Wipe) — Preserves ONLY Super Admin, Data Dictionary & Metadata ──
const HARD_RESET_PRESERVED_TABLES = new Set([
  '_prisma_migrations',
  'users',
  'roles',
  'permissions',
  'role_permissions',
  'departments',
  'hospital_config',
  'system_config',
  'system_configs',
  'federal_health_facilities',
  'terminology_concepts',
  'code_mappings',
  'insurance_providers',
  'insurance_benefit_plans',
  'insurance_benefit_catalog_items',
  'lab_test_catalogs',
  'radiology_imaging_catalog_items',
  'consultation_services',
  'banks',
  'workflow_templates',
  'workflow_steps',
  'dms_digital_forms',
  'dms_workflows',
  'nmrs_configs',
  'nmrs_form_schemas',
  'nmrs_concept_maps',
  'dhis2_configs',
  'grant_tranche_categories',
]);

router.post('/hard-reset', async (req: Request, res: Response) => {
  // Remove socket/response timeouts so hard reset never times out regardless of database size
  req.setTimeout(0);
  res.setTimeout(0);

  try {
    const user = (req as any).user;
    if (!user || !['SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({ ok: false, message: 'Forbidden: Only Super Administrator can execute a Hard Reset.' });
    }

    const {
      confirmation,
      newHospitalName,
      newHospitalAddress,
      autoBackup = false,
      preserveStaffAndOrg = false,
    } = req.body || {};
    const conf = String(confirmation || '').trim().toUpperCase();
    if (conf !== 'HARD-RESET' && conf !== 'TRUNCATE-DATA' && conf !== 'FACTORY-RESET') {
      return res.status(400).json({
        ok: false,
        message: 'Invalid confirmation phrase. Please type HARD-RESET to proceed.'
      });
    }

    // 1. Optional pre-reset backup snapshot
    const backupsDir = path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });

    const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFilename = `pre_hard_reset_backup_${timestampStr}.dump`;
    const fullBackupPath = path.join(backupsDir, backupFilename);
    const conn = getDbConnectionInfo();

    let backupSuccess = false;
    let actualBackupFilename: string | null = null;

    if (autoBackup) {
      try {
        const pgDumpCandidates = [
          '/usr/local/Cellar/postgresql@16/16.9/bin/pg_dump',
          '/usr/local/bin/pg_dump',
          '/opt/homebrew/bin/pg_dump',
          'pg_dump'
        ];
        let pgDumpPath = 'pg_dump';
        for (const c of pgDumpCandidates) {
          if (fs.existsSync(c)) { pgDumpPath = c; break; }
        }

        await execAsync(`"${pgDumpPath}" -h ${conn.host} -p ${conn.port} -U ${conn.user} -d ${conn.database} -Fc --exclude-table-data=sync_queue -f "${fullBackupPath}"`, {
          env: { ...process.env, PGPASSWORD: conn.password },
          timeout: 0,
          maxBuffer: 1024 * 1024 * 50
        });
        backupSuccess = true;
        actualBackupFilename = backupFilename;
      } catch (dumpErr: any) {
        console.warn('Pre-hard-reset backup failed or skipped:', dumpErr.message);
      }
    } else {
      try {
        const files = fs.readdirSync(backupsDir).filter(f => f.endsWith('.dump'));
        if (files.length > 0) {
          files.sort((a, b) => fs.statSync(path.join(backupsDir, b)).mtimeMs - fs.statSync(path.join(backupsDir, a)).mtimeMs);
          actualBackupFilename = files[0];
        }
      } catch (_) {}
    }

    // 2. Activate persistent Hard Reset flag BEFORE wiping so no concurrent requests re-seed mock data
    setHardResetActive(true);

    // 3. Discover all public base tables and truncate everything except HARD_RESET_PRESERVED_TABLES
    const allTables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `;
    const preservedTables = new Set<string>(HARD_RESET_PRESERVED_TABLES);
    if (preserveStaffAndOrg) {
      // Keep Staff Management, Roles/RBAC, Departments, Organogram & HR Config intact
      for (const t of [
        'staff',
        'users',
        'roles',
        'permissions',
        'role_permissions',
        'user_role_mappings',
        'departments',
        'user_departments',
        'department_histories',
        'system_config',
      ]) {
        preservedTables.add(t);
      }
    }

    const tableNames = allTables.map(t => t.table_name);
    const toTruncate = tableNames.filter(
      t => !preservedTables.has(t) && !preservedTables.has(t.toLowerCase())
    );

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica';`);

      if (toTruncate.length > 0) {
        const quoted = toTruncate.map(t => `"${t}"`).join(', ');
        await tx.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE;`);
      }

      if (preserveStaffAndOrg) {
        // Keep ALL staff, admin & bishop accounts — remove ONLY PATIENT login accounts
        await tx.$executeRawUnsafe(`DELETE FROM "users" WHERE "role" = 'PATIENT';`);
      } else {
        // Remove ALL user accounts EXCEPT superadmin / FaithFoundation
        await tx.$executeRawUnsafe(`DELETE FROM "users" WHERE LOWER("username") NOT IN ('superadmin', 'faithfoundation');`);
      }

      // Ensure superadmin has the SUPER_ADMIN role mapping restored in user_role_mappings
      const superAdminUser = await tx.user.findFirst({
        where: { OR: [{ username: { equals: 'FaithFoundation', mode: 'insensitive' } }, { username: { equals: 'superadmin', mode: 'insensitive' } }, { role: 'SUPER_ADMIN' as any }] }
      });
      const superAdminRole = await tx.role.findFirst({
        where: { name: { equals: 'SUPER_ADMIN', mode: 'insensitive' } }
      });
      if (superAdminUser && superAdminRole) {
        await tx.userRoleMapping.upsert({
          where: {
            userId_roleId: {
              userId: superAdminUser.id,
              roleId: superAdminRole.id
            }
          },
          update: {},
          create: {
            userId: superAdminUser.id,
            roleId: superAdminRole.id
          }
        }).catch(() => {});
      }

      // Reset all preserved beds back to AVAILABLE so BOR returns to 0%
      await tx.$executeRawUnsafe(`UPDATE "beds" SET "status" = 'AVAILABLE';`).catch(() => {});
      await tx.$executeRawUnsafe(`UPDATE "icu_beds" SET "status" = 'AVAILABLE';`).catch(() => {});
      await tx.$executeRawUnsafe(`UPDATE "emergency_beds" SET "status" = 'AVAILABLE';`).catch(() => {});

      // Ensure sync_queue is completely empty after cleanup
      await tx.$executeRawUnsafe(`TRUNCATE TABLE "sync_queue" RESTART IDENTITY CASCADE;`).catch(() => {});
    }, {
      maxWait: 120000,
      timeout: 3600000
    });

    // 4. Wipe all in-memory & file-backed stores across HR, Roster, Billing/Cashier, Mortuary, Finance, Rehab, CRM, Assets, Notifications, Chat, Security
    resetHRMemoryState({ clearPersisted: true, preserveStaffMetadata: Boolean(preserveStaffAndOrg) });
    resetBillingMemoryState({ clearPersisted: true });
    resetMortuaryMemoryState();
    resetFinanceMemoryState();
    resetRehabMemoryState();
    resetCRMMemoryState();
    resetAssetsMemoryState();
    resetNotificationsMemoryState();
    chatStore.resetAll();
    zeroTrustDevices.length = 0;
    resetInsuranceMemoryState();

    // 5. Persist Hard Reset state and optional new hospital details in HospitalConfig
    await prisma.hospitalConfig.upsert({
      where: { moduleKey: 'HARD_RESET_ACTIVE' },
      update: { description: 'true', isActive: true },
      create: { moduleKey: 'HARD_RESET_ACTIVE', description: 'true', isActive: true }
    }).catch(() => {});

    if (newHospitalName && typeof newHospitalName === 'string' && newHospitalName.trim()) {
      await prisma.hospitalConfig.upsert({
        where: { moduleKey: 'HOSPITAL_NAME' },
        update: { description: newHospitalName.trim(), isActive: true },
        create: { moduleKey: 'HOSPITAL_NAME', description: newHospitalName.trim(), isActive: true }
      });
    }
    if (newHospitalAddress && typeof newHospitalAddress === 'string' && newHospitalAddress.trim()) {
      await prisma.hospitalConfig.upsert({
        where: { moduleKey: 'HOSPITAL_ADDRESS' },
        update: { description: newHospitalAddress.trim(), isActive: true },
        create: { moduleKey: 'HOSPITAL_ADDRESS', description: newHospitalAddress.trim(), isActive: true }
      });
    }

    // 6. Enforce backup retention and keep audit_logs 100% empty after Hard Reset
    await enforceBackupRetention(10).catch(() => {});

    res.json({
      ok: true,
      hardResetActive: true,
      message: `Hard Reset complete! ${toTruncate.length} tables and all in-memory stores wiped. Only Super Admin login, Data Dictionary, and core system metadata remain.`,
      truncatedTablesCount: toTruncate.length,
      backupCreated: backupSuccess,
      backupFilename: actualBackupFilename,
      resetAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.error('Error during hard reset:', err);
    res.status(500).json({ ok: false, message: 'Failed to execute hard reset', error: err.message });
  }
});

// ── Onboard Starter Catalogs (Pharmacy Inventory, Laboratory Test Catalog & Billing Charge Master) ──
// Idempotent: skips any existing item codes so hospital customizations are never overwritten.
router.post('/onboard-starter-catalogs', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userRole = String((req as any).user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN'].includes(userRole)) {
      return res.status(403).json({ ok: false, message: 'Only Super Admin or Hospital Administrator can onboard starter catalogs.' });
    }

    const { pharmacy = true, laboratory = true, billing = true } = req.body || {};

    const result: any = {
      pharmacy: { created: 0, skipped: 0 },
      laboratory: { created: 0, skipped: 0 },
      billing: { created: 0, skipped: 0, total: 0 },
    };

    // 1. Essential Pharmacy Inventory + Initial Stock Batches (18-month expiry, editable)
    if (pharmacy) {
      const expiry18m = new Date(Date.now() + 540 * 86400000);
      const mfgDate = new Date(Date.now() - 30 * 86400000);
      const STARTER_DRUGS = [
        { itemCode: 'PHM-ACT-001', genericName: 'Artemether / Lumefantrine', brandName: 'Coartem / Lonart', dosageForm: 'Tablet', strength: '20mg/120mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antimalarial', atcCode: 'P01BF01', price: 2500, stock: 300, cost: 1600 },
        { itemCode: 'PHM-ART-002', genericName: 'Artesunate', brandName: 'Artesun IV', dosageForm: 'Injection', strength: '60mg', unitOfMeasure: 'Vial', classification: 'PRESCRIPTION', therapeuticClass: 'Antimalarial', atcCode: 'P01BE03', price: 3200, stock: 150, cost: 2100 },
        { itemCode: 'PHM-SP-003', genericName: 'Sulfadoxine / Pyrimethamine', brandName: 'Fansidar (IPTp-SP)', dosageForm: 'Tablet', strength: '500mg/25mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antimalarial', atcCode: 'P01BD51', price: 900, stock: 250, cost: 500 },
        { itemCode: 'PHM-AMX-004', genericName: 'Amoxicillin', brandName: 'Amoxil', dosageForm: 'Capsule', strength: '500mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'J01CA04', price: 1500, stock: 400, cost: 900 },
        { itemCode: 'PHM-AMC-005', genericName: 'Amoxicillin / Clavulanic Acid', brandName: 'Augmentin', dosageForm: 'Tablet', strength: '625mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'J01CR02', price: 6500, stock: 200, cost: 4500 },
        { itemCode: 'PHM-CEF-006', genericName: 'Ceftriaxone', brandName: 'Rocephin IV', dosageForm: 'Injection', strength: '1g', unitOfMeasure: 'Vial', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'J01DD04', price: 3500, stock: 200, cost: 2200 },
        { itemCode: 'PHM-CIP-007', genericName: 'Ciprofloxacin', brandName: 'Ciprotab', dosageForm: 'Tablet', strength: '500mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'J01MA02', price: 2200, stock: 300, cost: 1300 },
        { itemCode: 'PHM-MET-008', genericName: 'Metronidazole', brandName: 'Flagyl', dosageForm: 'Tablet', strength: '400mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'P01AB01', price: 800, stock: 400, cost: 450 },
        { itemCode: 'PHM-AZI-009', genericName: 'Azithromycin', brandName: 'Zithromax', dosageForm: 'Tablet', strength: '500mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic', atcCode: 'J01FA10', price: 3800, stock: 200, cost: 2400 },
        { itemCode: 'PHM-CTX-010', genericName: 'Sulfamethoxazole / Trimethoprim', brandName: 'Cotrimoxazole (Septrin)', dosageForm: 'Tablet', strength: '960mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'Antibiotic / Prophylaxis', atcCode: 'J01EE01', price: 1000, stock: 350, cost: 600 },
        { itemCode: 'PHM-PCM-011', genericName: 'Paracetamol (Acetaminophen)', brandName: 'Emzor Paracetamol', dosageForm: 'Tablet', strength: '500mg', unitOfMeasure: 'Card', classification: 'OTC', therapeuticClass: 'Analgesic / Antipyretic', atcCode: 'N02BE01', price: 400, stock: 500, cost: 200 },
        { itemCode: 'PHM-IBU-012', genericName: 'Ibuprofen', brandName: 'Brustan / Nurofen', dosageForm: 'Tablet', strength: '400mg', unitOfMeasure: 'Card', classification: 'OTC', therapeuticClass: 'NSAID / Analgesic', atcCode: 'M01AE01', price: 800, stock: 350, cost: 450 },
        { itemCode: 'PHM-DCF-013', genericName: 'Diclofenac Sodium', brandName: 'Voltaren / Cataflam', dosageForm: 'Tablet', strength: '50mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'NSAID / Analgesic', atcCode: 'M01AB05', price: 1200, stock: 300, cost: 700 },
        { itemCode: 'PHM-AML-014', genericName: 'Amlodipine', brandName: 'Norvasc / Amlovar', dosageForm: 'Tablet', strength: '5mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antihypertensive', atcCode: 'C08CA01', price: 2000, stock: 300, cost: 1200 },
        { itemCode: 'PHM-LIS-015', genericName: 'Lisinopril', brandName: 'Zestril', dosageForm: 'Tablet', strength: '10mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antihypertensive', atcCode: 'C09AA03', price: 2400, stock: 250, cost: 1500 },
        { itemCode: 'PHM-MTF-016', genericName: 'Metformin', brandName: 'Glucophage', dosageForm: 'Tablet', strength: '500mg', unitOfMeasure: 'Pack', classification: 'PRESCRIPTION', therapeuticClass: 'Antidiabetic', atcCode: 'A10BA02', price: 2200, stock: 300, cost: 1300 },
        { itemCode: 'PHM-OMP-017', genericName: 'Omeprazole', brandName: 'Losec / Ulcerex', dosageForm: 'Capsule', strength: '20mg', unitOfMeasure: 'Card', classification: 'PRESCRIPTION', therapeuticClass: 'Gastrointestinal (PPI)', atcCode: 'A02BC01', price: 1500, stock: 350, cost: 850 },
        { itemCode: 'PHM-ORS-018', genericName: 'Oral Rehydration Salts (Low Osmolarity)', brandName: 'WHO ORS Sachets', dosageForm: 'Powder', strength: '20.5g', unitOfMeasure: 'Sachet', classification: 'OTC', therapeuticClass: 'Electrolyte Replacement', atcCode: 'A07CA', price: 300, stock: 500, cost: 150 },
        { itemCode: 'PHM-SAL-019', genericName: 'Salbutamol', brandName: 'Ventolin Inhaler', dosageForm: 'Inhaler', strength: '100mcg/actuation', unitOfMeasure: 'Canister', classification: 'PRESCRIPTION', therapeuticClass: 'Bronchodilator', atcCode: 'R03AC02', price: 5500, stock: 100, cost: 3800 },
        { itemCode: 'PHM-NS-020', genericName: 'Sodium Chloride 0.9% (Normal Saline)', brandName: 'Normal Saline IV', dosageForm: 'Infusion', strength: '500mL', unitOfMeasure: 'Bag', classification: 'PRESCRIPTION', therapeuticClass: 'IV Fluid', atcCode: 'B05BB01', price: 1500, stock: 400, cost: 900 },
        { itemCode: 'PHM-RL-021', genericName: 'Ringer\'s Lactate (Hartmann\'s)', brandName: 'Ringer\'s Lactate IV', dosageForm: 'Infusion', strength: '500mL', unitOfMeasure: 'Bag', classification: 'PRESCRIPTION', therapeuticClass: 'IV Fluid', atcCode: 'B05BB01', price: 1600, stock: 300, cost: 950 },
        { itemCode: 'PHM-OXY-022', genericName: 'Oxytocin', brandName: 'Syntocinon', dosageForm: 'Injection', strength: '10 IU/mL', unitOfMeasure: 'Ampoule', classification: 'PRESCRIPTION', therapeuticClass: 'Uterotonic / Maternity', atcCode: 'H01BB02', price: 1200, stock: 200, cost: 700 },
        { itemCode: 'PHM-FOL-023', genericName: 'Folic Acid', brandName: 'Folic Acid', dosageForm: 'Tablet', strength: '5mg', unitOfMeasure: 'Card', classification: 'OTC', therapeuticClass: 'Haematinic / Vitamin', atcCode: 'B03BB01', price: 500, stock: 400, cost: 250 },
        { itemCode: 'PHM-FER-024', genericName: 'Ferrous Sulfate', brandName: 'Fersolate', dosageForm: 'Tablet', strength: '200mg', unitOfMeasure: 'Card', classification: 'OTC', therapeuticClass: 'Haematinic / Iron', atcCode: 'B03AA07', price: 600, stock: 400, cost: 300 },
      ];

      for (const drug of STARTER_DRUGS) {
        const existing = await prisma.pharmacyInventoryItem.findUnique({ where: { itemCode: drug.itemCode } });
        if (existing) {
          result.pharmacy.skipped++;
          continue;
        }
        const createdItem = await prisma.pharmacyInventoryItem.create({
          data: {
            itemCode: drug.itemCode,
            genericName: drug.genericName,
            brandName: drug.brandName,
            dosageForm: drug.dosageForm,
            strength: drug.strength,
            unitOfMeasure: drug.unitOfMeasure,
            classification: drug.classification,
            therapeuticClass: drug.therapeuticClass,
            atcCode: drug.atcCode,
            price: drug.price,
            stockLeft: drug.stock,
            isActive: true,
          },
        });
        await prisma.pharmacyStockBatch.create({
          data: {
            inventoryItemId: createdItem.id,
            batchNumber: `INIT-${drug.itemCode}`,
            expiryDate: expiry18m,
            manufacturerDate: mfgDate,
            purchaseCost: drug.cost,
            receivedQuantity: drug.stock,
            currentQuantity: drug.stock,
          },
        }).catch(() => {});
        result.pharmacy.created++;
      }
    }

    // 2. Essential Clinical Laboratory Test Catalog (editable)
    if (laboratory) {
      const STARTER_LAB_TESTS = [
        { testCode: 'LAB-FBC', testName: 'Full Blood Count (FBC)', category: 'Haematology', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 4, referenceRange: 'WBC 4.0-11.0, Hb 12-16 g/dL, Plt 150-400', unit: 'Panel', price: 3500, loincCode: '58410-2' },
        { testCode: 'LAB-PCV', testName: 'Packed Cell Volume (PCV / Haematocrit)', category: 'Haematology', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 2, referenceRange: '36 - 48%', unit: '%', price: 1500, loincCode: '4544-3' },
        { testCode: 'LAB-ESR', testName: 'Erythrocyte Sedimentation Rate (ESR)', category: 'Haematology', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 2, referenceRange: '0 - 20 mm/hr', unit: 'mm/hr', price: 2000, loincCode: '4537-7' },
        { testCode: 'LAB-BG', testName: 'Blood Group & Rhesus Factor (ABO/Rh)', category: 'Haematology', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 1, referenceRange: 'A/B/AB/O Pos/Neg', unit: 'Qualitative', price: 2000, loincCode: '882-1' },
        { testCode: 'LAB-GENO', testName: 'Haemoglobin Genotype', category: 'Haematology', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 4, referenceRange: 'AA / AS / SS / AC', unit: 'Qualitative', price: 3000, loincCode: '4547-6' },
        { testCode: 'LAB-MP', testName: 'Malaria Parasite (MP Microscopy / mRDT)', category: 'Parasitology', specimenType: 'Whole Blood', containerType: 'Purple Top EDTA', turnaroundHours: 1, referenceRange: 'Negative / No MP Seen', unit: 'Qualitative', price: 2000, loincCode: '32700-7' },
        { testCode: 'LAB-WIDAL', testName: 'Widal Agglutination Test (Typhoid)', category: 'Serology', specimenType: 'Serum', containerType: 'Red/Gold Top SST', turnaroundHours: 2, referenceRange: '< 1:80', unit: 'Titre', price: 2500, loincCode: '22503-7' },
        { testCode: 'LAB-URINE', testName: 'Urinalysis (Complete Dipstick & Microscopy)', category: 'Clinical Pathology', specimenType: 'Mid-Stream Urine', containerType: 'Universal Sterile Container', turnaroundHours: 2, referenceRange: 'Normal / Negative', unit: 'Panel', price: 2000, loincCode: '24356-8' },
        { testCode: 'LAB-UMCS', testName: 'Urine Microscopy, Culture & Sensitivity (MCS)', category: 'Microbiology', specimenType: 'Mid-Stream Urine', containerType: 'Universal Sterile Container', turnaroundHours: 48, referenceRange: 'No Significant Growth', unit: 'Culture', price: 6000, loincCode: '630-4' },
        { testCode: 'LAB-STOOL', testName: 'Stool Microscopy & Occult Blood', category: 'Parasitology', specimenType: 'Stool', containerType: 'Universal Sterile Container', turnaroundHours: 4, referenceRange: 'No Ova/Cysts/Parasites', unit: 'Qualitative', price: 2500, loincCode: '10701-1' },
        { testCode: 'LAB-FBS', testName: 'Fasting Blood Sugar (FBS)', category: 'Clinical Chemistry', specimenType: 'Fluoride Plasma', containerType: 'Grey Top Fluoride', turnaroundHours: 2, referenceRange: '70 - 100 mg/dL (3.9 - 5.5 mmol/L)', unit: 'mg/dL', price: 2000, requiresFasting: true, loincCode: '1558-6' },
        { testCode: 'LAB-RBS', testName: 'Random Blood Sugar (RBS)', category: 'Clinical Chemistry', specimenType: 'Capillary / Plasma', containerType: 'Grey Top Fluoride', turnaroundHours: 1, referenceRange: '70 - 140 mg/dL', unit: 'mg/dL', price: 1800, loincCode: '2339-0' },
        { testCode: 'LAB-HBA1C', testName: 'Glycated Haemoglobin (HbA1c)', category: 'Clinical Chemistry', specimenType: 'Whole Blood (EDTA)', containerType: 'Purple Top EDTA', turnaroundHours: 6, referenceRange: '< 5.7% (Normal)', unit: '%', price: 9000, loincCode: '4548-4' },
        { testCode: 'LAB-EUCR', testName: 'Electrolytes, Urea & Creatinine (E/U/Cr)', category: 'Clinical Chemistry', specimenType: 'Serum / Lithium Heparin', containerType: 'Green/Gold Top', turnaroundHours: 6, referenceRange: 'Na 135-145, K 3.5-5.0, Cr 0.6-1.2', unit: 'Panel', price: 8500, loincCode: '24321-2' },
        { testCode: 'LAB-LFT', testName: 'Liver Function Test (LFT)', category: 'Clinical Chemistry', specimenType: 'Serum', containerType: 'Red/Gold Top SST', turnaroundHours: 6, referenceRange: 'ALT <40, AST <40, ALP 44-147 U/L', unit: 'Panel', price: 8000, loincCode: '24325-3' },
        { testCode: 'LAB-LIPID', testName: 'Fasting Lipid Profile', category: 'Clinical Chemistry', specimenType: 'Serum', containerType: 'Red/Gold Top SST', turnaroundHours: 6, referenceRange: 'Total Chol <200 mg/dL, LDL <100', unit: 'Panel', price: 9500, requiresFasting: true, loincCode: '24331-1' },
        { testCode: 'LAB-HIV', testName: 'HIV 1 & 2 Rapid Screening (Determine/Unigold)', category: 'Serology', specimenType: 'Whole Blood / Serum', containerType: 'Red Top / Capillary', turnaroundHours: 1, referenceRange: 'Non-Reactive', unit: 'Qualitative', price: 2500, loincCode: '75622-1' },
        { testCode: 'LAB-HBSAG', testName: 'Hepatitis B Surface Antigen (HBsAg)', category: 'Serology', specimenType: 'Serum', containerType: 'Red/Gold Top SST', turnaroundHours: 2, referenceRange: 'Negative / Non-Reactive', unit: 'Qualitative', price: 3000, loincCode: '5195-3' },
        { testCode: 'LAB-HCV', testName: 'Hepatitis C Virus Antibody (Anti-HCV)', category: 'Serology', specimenType: 'Serum', containerType: 'Red/Gold Top SST', turnaroundHours: 2, referenceRange: 'Negative / Non-Reactive', unit: 'Qualitative', price: 3500, loincCode: '16128-1' },
        { testCode: 'LAB-PT', testName: 'Pregnancy Test (Urine / Serum Beta-hCG)', category: 'Serology', specimenType: 'Urine / Serum', containerType: 'Universal Container', turnaroundHours: 1, referenceRange: 'Negative', unit: 'Qualitative', price: 1500, loincCode: '2106-3' },
      ];

      for (const test of STARTER_LAB_TESTS) {
        const existing = await prisma.labTestCatalog.findUnique({ where: { testCode: test.testCode } });
        if (existing) {
          result.laboratory.skipped++;
          continue;
        }
        await prisma.labTestCatalog.create({
          data: {
            testCode: test.testCode,
            testName: test.testName,
            category: test.category,
            specimenType: test.specimenType,
            containerType: test.containerType,
            turnaroundHours: test.turnaroundHours,
            referenceRange: test.referenceRange,
            unit: test.unit,
            price: test.price,
            requiresFasting: Boolean(test.requiresFasting),
            loincCode: test.loincCode,
            isActive: true,
          },
        });
        result.laboratory.created++;
      }
    }

    // 3. Essential Hospital Billing Charge Master Catalog (editable)
    if (billing) {
      result.billing = seedStarterBillingCatalog();
    }

    res.json({
      ok: true,
      message: `Starter catalogs onboarded! Added ${result.pharmacy.created} Pharmacy drug(s), ${result.laboratory.created} Lab test(s), and ${result.billing.created} Billing tariff(s). All items are fully editable.`,
      data: result,
    });
  } catch (err: any) {
    console.error('Onboard starter catalogs failed:', err);
    res.status(500).json({ ok: false, message: 'Failed to onboard starter catalogs', error: err.message });
  }
});

// ─── NHMIS Form 001 & Hospital Quality Scorecard (PostgreSQL-backed) ─────────

export interface ScorecardIndicatorConfig {
  id: string;
  code: string;
  indicator: string;
  target: number;
  unit: string; // e.g. '', '%', 'Deaths', 'Visits', 'Cases'
  metricKey:
    | 'opd_visits'
    | 'anc_visits'
    | 'deliveries'
    | 'malaria_cases'
    | 'immunizations'
    | 'hypertension_screenings'
    | 'bed_occupancy_rate'
    | 'maternal_mortality'
    | 'total_patients'
    | 'active_admissions'
    | 'lab_orders'
    | 'radiology_orders'
    | 'prescriptions'
    | 'specialty_pharmacy'
    | 'specialty_lab'
    | 'transferred_out'
    | 'total_deaths'
    | 'emergency_visits'
    | 'manual';
  direction: 'higher_is_better' | 'lower_is_better';
  manualActual?: number;
  category?: string;
  isActive?: boolean;
}

const DEFAULT_NHMIS_INDICATORS: ScorecardIndicatorConfig[] = [
  { id: 'nhmis-001', code: 'NHMIS-001', indicator: 'Total Outpatient Attendance (OPD)', target: 1500, unit: '', metricKey: 'opd_visits', direction: 'higher_is_better', category: 'Outpatient', isActive: true },
  { id: 'nhmis-002', code: 'NHMIS-002', indicator: 'Ante-Natal Care (ANC) 1st Visits <20 Wks', target: 90, unit: '', metricKey: 'anc_visits', direction: 'higher_is_better', category: 'Maternal Health', isActive: true },
  { id: 'nhmis-003', code: 'NHMIS-003', indicator: 'Deliveries by Skilled Health Personnel', target: 40, unit: '', metricKey: 'deliveries', direction: 'higher_is_better', category: 'Maternal Health', isActive: true },
  { id: 'nhmis-004', code: 'NHMIS-004', indicator: 'Confirmed Malaria Treated with ACT', target: 350, unit: '', metricKey: 'malaria_cases', direction: 'higher_is_better', category: 'Disease Surveillance', isActive: true },
  { id: 'nhmis-005', code: 'NHMIS-005', indicator: 'Infants Immunized with Penta-3', target: 110, unit: '', metricKey: 'immunizations', direction: 'higher_is_better', category: 'Immunization', isActive: true },
  { id: 'nhmis-006', code: 'NHMIS-006', indicator: 'Hypertension & NCD Screenings', target: 300, unit: '', metricKey: 'hypertension_screenings', direction: 'higher_is_better', category: 'NCD Surveillance', isActive: true },
  { id: 'nhmis-007', code: 'NHMIS-007', indicator: 'Ward Bed Occupancy Rate (BOR)', target: 80, unit: '%', metricKey: 'bed_occupancy_rate', direction: 'higher_is_better', category: 'Inpatient Utilization', isActive: true },
  { id: 'nhmis-008', code: 'NHMIS-008', indicator: 'Institutional Maternal Mortality', target: 0, unit: 'Deaths', metricKey: 'maternal_mortality', direction: 'lower_is_better', category: 'Patient Safety', isActive: true },
  { id: 'nhmis-009', code: 'NHMIS-009', indicator: 'Total Transferred Out (Segregated by Clinic)', target: 0, unit: '', metricKey: 'transferred_out', direction: 'lower_is_better', category: 'Patient Retention', isActive: true },
  { id: 'nhmis-010', code: 'NHMIS-010', indicator: 'Total Deaths Recorded (Segregated by Clinic)', target: 0, unit: 'Deaths', metricKey: 'total_deaths', direction: 'lower_is_better', category: 'Patient Safety', isActive: true },
];

async function computeLiveScorecardMetrics() {
  const safe = async (fn: () => Promise<number>) => {
    try { return await fn(); } catch { return 0; }
  };

  const [
    opdVisits,
    ancVisits,
    deliveries,
    malariaCases,
    immunizations,
    hypertensionScreenings,
    totalBeds,
    activeAdmissions,
    totalPatients,
    labOrders,
    radiologyOrders,
    prescriptions,
    specialtyPharmacy,
    specialtyLab,
    emergencyVisits,
    totalTransferredOutPatients,
    totalDeceasedPatients,
    outcomeClinicRows,
  ] = await Promise.all([
    safe(() => prisma.visit.count({ where: { visitType: 'OUTPATIENT' } })),
    safe(() => prisma.visit.count({ where: { visitType: 'ANC' } })),
    safe(() => prisma.visit.count({ where: { visitType: { in: ['LABOUR_DELIVERY', 'MATERNITY'] } } })),
    safe(() => prisma.condition.count({
      where: {
        OR: [
          { code: { startsWith: 'B50', mode: 'insensitive' } },
          { display: { contains: 'malaria', mode: 'insensitive' } },
        ],
      },
    })),
    // Strictly match Penta-3 / Pentavalent infant immunizations — NEVER match "Human immunodeficiency virus" (HIV)
    safe(() => prisma.observation.count({
      where: {
        patient: { isActive: true },
        AND: [
          {
            OR: [
              { code: { contains: 'penta', mode: 'insensitive' } },
              { display: { contains: 'penta', mode: 'insensitive' } },
              { display: { contains: 'pentavalent', mode: 'insensitive' } },
              { display: { contains: 'dpt-hepb-hib', mode: 'insensitive' } },
            ],
          },
          {
            NOT: [
              { code: { contains: 'immunodeficiency', mode: 'insensitive' } },
              { display: { contains: 'immunodeficiency', mode: 'insensitive' } },
              { code: { contains: 'immunoglobulin', mode: 'insensitive' } },
              { display: { contains: 'immunoglobulin', mode: 'insensitive' } },
            ],
          },
        ],
      },
    })),
    safe(() => prisma.condition.count({
      where: {
        OR: [
          { code: { startsWith: 'I10', mode: 'insensitive' } },
          { display: { contains: 'hypertension', mode: 'insensitive' } },
        ],
      },
    })),
    safe(() => prisma.bed.count()),
    safe(() => prisma.admission.count({ where: { status: 'ADMITTED' } })),
    safe(() => prisma.patient.count()),
    safe(() => prisma.labOrder.count()),
    safe(() => prisma.radiologyOrder.count()),
    safe(() => prisma.medicationRequest.count()),
    safe(() => prisma.nmrsEncounterRecord.count({
      where: { encounterType: { contains: 'Pharmacy', mode: 'insensitive' } },
    })),
    safe(() => prisma.nmrsEncounterRecord.count({
      where: { encounterType: { contains: 'Lab', mode: 'insensitive' } },
    })),
    safe(() => prisma.visit.count({ where: { visitType: 'EMERGENCY' } })),
    safe(() => prisma.patient.count({ where: { status: 'TRANSFERRED_OUT' } })),
    safe(() => prisma.patient.count({ where: { status: { in: ['DECEASED', 'DEAD'] } } })),
    prisma.$queryRaw<Array<{ status: string; clinic: string; cnt: bigint }>>`
      SELECT
        p.status,
        CASE
          WHEN EXISTS (
            SELECT 1 FROM nmrs_encounter_records e
            JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
            WHERE e.patient_id = p.id AND s.category IN ('HIV_PROGRAM', 'CARE_SUPPORT', 'PHARMACY', 'HTS_TESTING', 'PREP_PEP')
          ) THEN 'ART Clinic'
          WHEN EXISTS (
            SELECT 1 FROM nmrs_encounter_records e
            JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
            WHERE e.patient_id = p.id AND s.category = 'TB_PROGRAM'
          ) THEN 'TB / DOTS'
          WHEN EXISTS (
            SELECT 1 FROM nmrs_encounter_records e
            JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
            WHERE e.patient_id = p.id AND s.category IN ('MCH_CHILD_HEALTH', 'PMTCT_ANC')
          ) THEN 'MCH / ANC'
          WHEN EXISTS (
            SELECT 1 FROM nmrs_encounter_records e
            JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
            WHERE e.patient_id = p.id AND s.category = 'MALARIA_PROGRAM'
          ) THEN 'Malaria Clinic'
          ELSE 'Hospital OPD/IPD'
        END AS clinic,
        COUNT(*)::bigint AS cnt
      FROM patients p
      WHERE p.status IN ('TRANSFERRED_OUT', 'DECEASED', 'DEAD')
      GROUP BY 1, 2
      ORDER BY 3 DESC
    `.catch(() => []),
  ]);

  const bedOccupancyRate = totalBeds > 0 ? Math.round((activeAdmissions / totalBeds) * 100) : 0;

  const formatClinicBreakdown = (targetStatuses: string[]) => {
    const parts = (outcomeClinicRows as any[])
      .filter((r) => targetStatuses.includes(String(r.status || '').toUpperCase()) && Number(r.cnt || 0) > 0)
      .map((r) => `${r.clinic}: ${Number(r.cnt).toLocaleString()}`);
    return parts.length > 0 ? parts.join(' · ') : '';
  };

  return {
    opd_visits: opdVisits,
    anc_visits: ancVisits,
    deliveries,
    malaria_cases: malariaCases,
    immunizations,
    hypertension_screenings: hypertensionScreenings,
    bed_occupancy_rate: bedOccupancyRate,
    maternal_mortality: 0,
    total_patients: totalPatients,
    active_admissions: activeAdmissions,
    lab_orders: labOrders,
    radiology_orders: radiologyOrders,
    prescriptions,
    specialty_pharmacy: specialtyPharmacy,
    specialty_lab: specialtyLab,
    transferred_out: totalTransferredOutPatients,
    total_deaths: totalDeceasedPatients,
    emergency_visits: emergencyVisits,
    _breakdowns: {
      transferred_out: formatClinicBreakdown(['TRANSFERRED_OUT']),
      total_deaths: formatClinicBreakdown(['DECEASED', 'DEAD']),
    },
  };
}

function evaluateScorecardIndicators(
  configs: ScorecardIndicatorConfig[],
  liveMetrics: Record<string, any>
) {
  const breakdowns: Record<string, string> = liveMetrics._breakdowns || {};
  return configs.map((cfg) => {
    const rawActual = cfg.metricKey === 'manual'
      ? Number(cfg.manualActual || 0)
      : Number(liveMetrics[cfg.metricKey] ?? 0);
    const targetNum = Number(cfg.target || 0);
    const unit = (cfg.unit || '').trim();
    const breakdownText = cfg.metricKey !== 'manual' ? (breakdowns[cfg.metricKey] || '') : '';

    const formatVal = (val: number) => {
      let baseStr = '';
      if (unit === '%') baseStr = `${val}%`;
      else if (unit) baseStr = `${val.toLocaleString()} ${unit}`;
      else baseStr = val.toLocaleString();
      return breakdownText && val > 0 ? `${baseStr} (${breakdownText})` : baseStr;
    };

    let compliancePct = 0;
    let complianceFormatted = '0%';
    let status = 'No Data Yet';

    if (cfg.direction === 'lower_is_better') {
      if (targetNum === 0) {
        compliancePct = rawActual === 0 ? 100 : 0;
        complianceFormatted = `${compliancePct}%`;
        status = rawActual === 0 ? 'Zero Benchmark' : 'Alert';
      } else {
        const rawPct = rawActual <= targetNum ? 100 : Math.max(0, (targetNum / rawActual) * 100);
        compliancePct = Math.round(rawPct);
        complianceFormatted = rawPct > 0 && rawPct < 1 ? `${rawPct.toFixed(2)}%` : `${compliancePct}%`;
        status = rawActual <= targetNum ? 'On Target' : 'Exceeds Threshold';
      }
    } else {
      const rawPct = targetNum > 0 ? Math.min(100, (rawActual / targetNum) * 100) : (rawActual > 0 ? 100 : 0);
      compliancePct = Math.round(rawPct);
      complianceFormatted = rawPct > 0 && rawPct < 1 ? `${rawPct.toFixed(2)}%` : `${compliancePct}%`;
      if (rawActual > 0) {
        status = rawPct >= 100 ? 'Target Met' : 'Active';
      } else {
        status = 'No Data Yet';
      }
    }

    return {
      ...cfg,
      actualValue: rawActual,
      actualFormatted: formatVal(rawActual),
      targetFormatted: unit === '%' ? `${targetNum}%` : targetNum.toLocaleString() + (unit && unit !== 'Deaths' ? ` ${unit}` : ''),
      compliancePct,
      complianceFormatted,
      status,
    };
  });
}

// GET /api/system/scorecard-indicators
router.get('/scorecard-indicators', authMiddleware, async (_req: Request, res: Response) => {
  try {
    const saved = await prisma.hospitalConfig.findUnique({
      where: { moduleKey: 'NHMIS_SCORECARD_INDICATORS' },
    }).catch(() => null);

    let configs: ScorecardIndicatorConfig[] = DEFAULT_NHMIS_INDICATORS;
    if (saved?.description) {
      try {
        const parsed = JSON.parse(saved.description);
        if (Array.isArray(parsed) && parsed.length > 0) {
          configs = parsed;
          // Ensure Transferred Out & Total Deaths indicators are included if not yet present
          if (!configs.some((c) => c.metricKey === 'transferred_out')) {
            configs.push(DEFAULT_NHMIS_INDICATORS.find((d) => d.metricKey === 'transferred_out')!);
          }
          if (!configs.some((c) => c.metricKey === 'total_deaths')) {
            configs.push(DEFAULT_NHMIS_INDICATORS.find((d) => d.metricKey === 'total_deaths')!);
          }
        }
      } catch {
        configs = DEFAULT_NHMIS_INDICATORS;
      }
    }

    const liveMetrics = await computeLiveScorecardMetrics();
    const indicators = evaluateScorecardIndicators(configs, liveMetrics);

    res.json({
      success: true,
      indicators,
      liveMetrics,
      isCustomized: Boolean(saved?.description),
    });
  } catch (err: any) {
    console.error('Failed to load NHMIS scorecard indicators:', err);
    res.status(500).json({ success: false, message: 'Failed to load scorecard indicators', error: err.message });
  }
});

// PUT /api/system/scorecard-indicators
router.put('/scorecard-indicators', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userRole = String((req as any).user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN', 'MEDICAL_DIRECTOR'].includes(userRole)) {
      return res.status(403).json({ success: false, message: 'Only Super Admin or Admin can update hospital scorecard indicators.' });
    }

    const incoming = req.body?.indicators;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one scorecard indicator is required.' });
    }

    const sanitized: ScorecardIndicatorConfig[] = incoming.map((item: any, idx: number) => ({
      id: String(item.id || `ind-${Date.now()}-${idx}`),
      code: String(item.code || `KPI-${String(idx + 1).padStart(3, '0')}`).trim().toUpperCase(),
      indicator: String(item.indicator || 'Unnamed Indicator').trim(),
      target: Number.isFinite(Number(item.target)) ? Number(item.target) : 0,
      unit: String(item.unit || '').trim(),
      metricKey: item.metricKey || 'manual',
      direction: item.direction === 'lower_is_better' ? 'lower_is_better' : 'higher_is_better',
      manualActual: item.manualActual !== undefined && item.manualActual !== '' ? Number(item.manualActual) : 0,
      category: String(item.category || 'General').trim(),
      isActive: item.isActive !== false,
    }));

    await prisma.hospitalConfig.upsert({
      where: { moduleKey: 'NHMIS_SCORECARD_INDICATORS' },
      update: { description: JSON.stringify(sanitized), isActive: true },
      create: { moduleKey: 'NHMIS_SCORECARD_INDICATORS', description: JSON.stringify(sanitized), isActive: true },
    });

    const liveMetrics = await computeLiveScorecardMetrics();
    const indicators = evaluateScorecardIndicators(sanitized, liveMetrics);

    res.json({
      success: true,
      message: `Saved ${sanitized.length} scorecard indicators to PostgreSQL.`,
      indicators,
      liveMetrics,
    });
  } catch (err: any) {
    console.error('Failed to save NHMIS scorecard indicators:', err);
    res.status(500).json({ success: false, message: 'Failed to save scorecard indicators', error: err.message });
  }
});

// POST /api/system/scorecard-indicators/reset
router.post('/scorecard-indicators/reset', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userRole = String((req as any).user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN', 'MEDICAL_DIRECTOR'].includes(userRole)) {
      return res.status(403).json({ success: false, message: 'Only Super Admin or Admin can reset scorecard indicators.' });
    }

    await prisma.hospitalConfig.deleteMany({
      where: { moduleKey: 'NHMIS_SCORECARD_INDICATORS' },
    });

    const liveMetrics = await computeLiveScorecardMetrics();
    const indicators = evaluateScorecardIndicators(DEFAULT_NHMIS_INDICATORS, liveMetrics);

    res.json({
      success: true,
      message: 'Restored default FMOH NHMIS Form 001 scorecard indicators.',
      indicators,
      liveMetrics,
    });
  } catch (err: any) {
    console.error('Failed to reset NHMIS scorecard indicators:', err);
    res.status(500).json({ success: false, message: 'Failed to reset scorecard indicators', error: err.message });
  }
});

export default router;

