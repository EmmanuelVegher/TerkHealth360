import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma.js';

const router = Router();

// Admin / Super Admin only guard
const adminOnlyGuard = (req: any, res: Response, next: any) => {
  const user = req.user;
  const roleUpper = String(user?.role || '').toUpperCase();
  const rolesUpper = (Array.isArray(user?.roles) ? user.roles : []).map((r: any) => String(r).toUpperCase());
  const desigLower = String(user?.designation || '').toLowerCase();

  const allowed =
    ['SUPER_ADMIN', 'ADMIN', 'HOSPITAL_ADMINISTRATOR'].includes(roleUpper) ||
    rolesUpper.some((r: string) => ['SUPER_ADMIN', 'ADMIN', 'HOSPITAL_ADMINISTRATOR'].includes(r)) ||
    desigLower.includes('super admin') ||
    desigLower.includes('hospital administrator') ||
    desigLower === 'admin';

  if (!allowed) {
    return res.status(403).json({
      success: false,
      message: 'Only Super Admin or Hospital Administrators can export or merge Module Data Packs.',
    });
  }
  next();
};

interface TableSpec {
  table: string;         // exact PostgreSQL table name (unquoted lowercase OR exact PascalCase)
  conflictCol: string;   // primary conflict column or natural unique key
  whereSql?: string;     // optional WHERE filter so shared tables export only pack-relevant rows
  label: string;
}

interface PackDefinition {
  id: 'patients' | 'staff_roles' | 'lab_inventory' | 'pharmacy_inventory';
  title: string;
  subtitle: string;
  badge: string;
  color: string;
  tables: TableSpec[];
  jsonFiles?: string[];
  notes: string;
}

const DISK_JSON_FILES = [
  'employees_metadata.json',
  'shift_definitions_config.json',
  'role_portfolios_config.json',
];

const PACKS: PackDefinition[] = [
  {
    id: 'patients',
    title: 'Patient Records Pack',
    subtitle: 'MPI Folders, Family Accounts, Demographics, Allergies, Visits, Vitals, SOAP Notes & Scanned Attachments',
    badge: 'Laptop 1 · Records',
    color: '#2563eb',
    notes: 'Exports only PATIENT users and patient clinical records. Upserts safely by patientNumber / familyNumber / visitNumber without touching staff accounts or inventories.',
    tables: [
      { table: 'family_accounts', conflictCol: 'familyNumber', label: 'Family Accounts' },
      { table: 'users', conflictCol: 'email', whereSql: `"role" = 'PATIENT'`, label: 'Patient User Accounts' },
      { table: 'patients', conflictCol: 'patientNumber', label: 'Patients (MPI)' },
      { table: 'patient_identifiers', conflictCol: 'id', label: 'Patient Identifiers' },
      { table: 'patient_telecoms', conflictCol: 'id', label: 'Patient Phone/Email' },
      { table: 'patient_addresses', conflictCol: 'id', label: 'Patient Addresses' },
      { table: 'allergies', conflictCol: 'id', label: 'Allergies' },
      { table: 'medical_histories', conflictCol: 'patientId', label: 'Medical Histories' },
      { table: 'visits', conflictCol: 'visitNumber', label: 'Visits' },
      { table: 'encounters', conflictCol: 'id', label: 'Encounters' },
      { table: 'triage_records', conflictCol: 'id', label: 'Triage & Vitals' },
      { table: 'conditions', conflictCol: 'id', label: 'Diagnoses (ICD-10)' },
      { table: 'consultation_notes', conflictCol: 'id', label: 'SOAP & Clinical Notes' },
      { table: 'clinical_attachments', conflictCol: 'id', label: 'Scanned Attachments' },
    ],
  },
  {
    id: 'staff_roles',
    title: 'Staff, Roles & Pharmacy Config Pack',
    subtitle: 'Staff Directory, Roles, Permissions, Department Mappings, Pharmacy Config + 3 Local Metadata JSON Files',
    badge: 'Laptop 2 · HR & Roles',
    color: '#7c3aed',
    notes: 'Includes employees_metadata.json, shift_definitions_config.json, and role_portfolios_config.json inside the .json pack (use .json for complete restore of supervisors, designations & shifts).',
    jsonFiles: DISK_JSON_FILES,
    tables: [
      { table: 'departments', conflictCol: 'code', label: 'Departments' },
      { table: 'roles', conflictCol: 'name', label: 'Roles' },
      { table: 'permissions', conflictCol: 'code', label: 'Permissions' },
      { table: 'role_permissions', conflictCol: 'roleId,permissionId', label: 'Role-Permission Mappings' },
      { table: 'users', conflictCol: 'email', whereSql: `"role" <> 'PATIENT'`, label: 'Staff User Accounts' },
      { table: 'user_role_mappings', conflictCol: 'userId,roleId', label: 'User Role Mappings' },
      { table: 'user_departments', conflictCol: 'userId,departmentId', label: 'User Department Links' },
      { table: 'staff', conflictCol: 'employeeId', label: 'Staff Profiles' },
      {
        table: 'system_config',
        conflictCol: 'key',
        whereSql: `"key" ILIKE '%PHARM%' OR "key" ILIKE '%ROLE%' OR "key" ILIKE '%SHIFT%' OR "key" ILIKE '%CHARGE_MASTER%' OR "key" ILIKE '%HR_%' OR "key" ILIKE '%DESIGNATION%'`,
        label: 'System Config (Pharmacy/HR/Roles)',
      },
    ],
  },
  {
    id: 'lab_inventory',
    title: 'Laboratory Catalog & Reagent Inventory Pack',
    subtitle: 'Lab Test Catalog, Reagents & Consumables, Stock Transactions, Lab Equipment & Linked Lab Prices',
    badge: 'Laptop 3 · Lab Store',
    color: '#0891b2',
    notes: 'Upserts safely by testCode / itemCode without modifying patient orders, results, or pharmacy stock.',
    tables: [
      { table: 'lab_test_catalog', conflictCol: 'testCode', label: 'Lab Test Catalog' },
      { table: 'lab_inventory_items', conflictCol: 'itemCode', label: 'Lab Reagents & Stock Items' },
      { table: 'lab_inventory_transactions', conflictCol: 'id', label: 'Lab Inventory Transactions' },
      { table: 'lab_equipment', conflictCol: 'id', label: 'Lab Equipment Registry' },
      {
        table: 'system_config',
        conflictCol: 'key',
        whereSql: `"key" = 'BILLING_CHARGE_MASTER_CUSTOM'`,
        label: 'Charge Master Custom Prices',
      },
    ],
  },
  {
    id: 'pharmacy_inventory',
    title: 'Pharmacy Inventory & Warehouses Pack',
    subtitle: 'Warehouses/Stores, Dept Links, Suppliers, Drug Catalogue, Stock Batches, Adjustments & Synced Charge Master',
    badge: 'Laptop 4 · Pharmacy Store',
    color: '#059669',
    notes: 'Upserts safely by warehouse code, supplierName, and drug itemCode without wiping patient prescriptions or lab reagents.',
    tables: [
      { table: 'PharmacyWarehouse', conflictCol: 'code', label: 'Warehouses & Dispensaries' },
      { table: 'warehouse_department_links', conflictCol: 'warehouse_id', label: 'Warehouse Dept Links' },
      { table: 'pharmacy_suppliers', conflictCol: 'supplierName', label: 'Pharmacy Suppliers' },
      { table: 'pharmacy_inventory_items', conflictCol: 'itemCode', label: 'Pharmacy Drug Catalogue' },
      { table: 'pharmacy_stock_batches', conflictCol: 'id', label: 'Pharmacy Stock Batches' },
      { table: 'pharmacy_stock_adjustments', conflictCol: 'id', label: 'Stock Adjustments Log' },
      {
        table: 'system_config',
        conflictCol: 'key',
        whereSql: `"key" = 'BILLING_CHARGE_MASTER_CUSTOM'`,
        label: 'Charge Master Custom Prices',
      },
    ],
  },
];

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

// Known composite primary keys for join tables (handles both new and previously exported packs)
const COMPOSITE_KEYS: Record<string, string[]> = {
  role_permissions: ['roleId', 'permissionId'],
  user_role_mappings: ['userId', 'roleId'],
  user_departments: ['userId', 'departmentId'],
};

function resolveConflictCols(tableName: string, rawConflictCol: string | undefined, dbColNames: Set<string>, fallbackFirstCol: string): string[] {
  const composite = COMPOSITE_KEYS[tableName];
  if (composite && composite.every((c) => dbColNames.has(c))) {
    return composite;
  }
  const parsed = String(rawConflictCol || '')
    .split(',')
    .map((s) => s.trim())
    .filter((c) => c && dbColNames.has(c));
  if (parsed.length > 0) return parsed;
  if (dbColNames.has('id')) return ['id'];
  return [fallbackFirstCol];
}

interface ColumnMeta {
  column_name: string;
  data_type: string;
  udt_name: string;
}

async function getTableColumns(tableName: string): Promise<ColumnMeta[]> {
  const rows = (await prisma.$queryRawUnsafe(
    `SELECT column_name, data_type, udt_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    tableName
  )) as ColumnMeta[];
  return rows || [];
}

async function tableExists(tableName: string): Promise<boolean> {
  const cols = await getTableColumns(tableName);
  return cols.length > 0;
}

function resolveDiskJsonPath(filename: string): string {
  const safeName = path.basename(filename);
  const candidates = [
    path.resolve(process.cwd(), safeName),
    path.resolve(process.cwd(), 'backend', safeName),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function readDiskJsonFile(filename: string): any | null {
  try {
    const filePath = resolveDiskJsonPath(filename);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function formatSqlLiteral(val: any, col: ColumnMeta): string {
  if (val === null || val === undefined) return 'NULL';
  const dt = (col.data_type || '').toLowerCase();
  const udt = (col.udt_name || '').toLowerCase();

  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 'NULL';
    return String(val);
  }
  if (val instanceof Date) {
    return `'${val.toISOString()}'::timestamptz`;
  }
  if (dt === 'jsonb' || dt === 'json') {
    const jsonStr = typeof val === 'string' ? val : JSON.stringify(val);
    return `'${jsonStr.replace(/'/g, "''")}'::${dt}`;
  }
  if (dt === 'array' || udt.startsWith('_')) {
    const arr = Array.isArray(val) ? val : [];
    const jsonArr = JSON.stringify(arr).replace(/'/g, "''");
    const elemType = udt.startsWith('_') ? udt.slice(1) : 'text';
    return `ARRAY(SELECT jsonb_array_elements_text('${jsonArr}'::jsonb))::${elemType}[]`;
  }
  if (dt.includes('timestamp')) {
    const s = String(val).replace(/'/g, "''");
    return `'${s}'::timestamp`;
  }
  if (dt === 'date') {
    const s = String(val).slice(0, 10).replace(/'/g, "''");
    return `'${s}'::date`;
  }
  const s = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `'${s.replace(/'/g, "''")}'`;
}

function coerceValueForPg(val: any, col: ColumnMeta): any {
  if (val === null || val === undefined) return null;
  const dt = (col.data_type || '').toLowerCase();
  if (dt === 'jsonb' || dt === 'json') {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  if (dt.includes('timestamp') || dt === 'date') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (dt === 'boolean') return Boolean(val);
  if (['integer', 'bigint', 'smallint'].includes(dt)) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (['numeric', 'decimal', 'double precision', 'real'].includes(dt)) {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return val;
}

function sanitizeJsonSafe(value: any): any {
  return JSON.parse(
    JSON.stringify(value, (_k, v) => {
      if (typeof v === 'bigint') return Number(v);
      return v;
    })
  );
}

// ── GET /api/data-packs — List 4 packs with live row counts & disk JSON status ──
router.get('/', adminOnlyGuard, async (_req: Request, res: Response) => {
  try {
    const result = [];
    for (const pack of PACKS) {
      const tableCounts: Array<{ table: string; label: string; count: number; exists: boolean; conflictCol: string }> = [];
      let totalRows = 0;
      for (const spec of pack.tables) {
        const exists = await tableExists(spec.table);
        let count = 0;
        if (exists) {
          try {
            const whereClause = spec.whereSql ? ` WHERE ${spec.whereSql}` : '';
            const rows = (await prisma.$queryRawUnsafe(
              `SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(spec.table)}${whereClause}`
            )) as any[];
            count = Number(rows?.[0]?.cnt || 0);
          } catch {
            count = 0;
          }
        }
        totalRows += count;
        tableCounts.push({
          table: spec.table,
          label: spec.label,
          count,
          exists,
          conflictCol: spec.conflictCol,
        });
      }

      const jsonFileStatus = (pack.jsonFiles || []).map((fname) => {
        const data = readDiskJsonFile(fname);
        let itemCount = 0;
        if (Array.isArray(data)) itemCount = data.length;
        else if (data && typeof data === 'object') itemCount = Object.keys(data).length;
        return { filename: fname, present: data !== null, itemCount };
      });

      result.push({
        id: pack.id,
        title: pack.title,
        subtitle: pack.subtitle,
        badge: pack.badge,
        color: pack.color,
        notes: pack.notes,
        totalRows,
        tables: tableCounts,
        jsonFiles: jsonFileStatus,
      });
    }

    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[DataPacks] List error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to inspect data packs.' });
  }
});

// ── GET /api/data-packs/:packId/export?format=json|sql ───────────────────────
router.get('/:packId/export', adminOnlyGuard, async (req: Request, res: Response) => {
  try {
    const packId = String(req.params.packId);
    const format = String(req.query.format || 'json').toLowerCase() === 'sql' ? 'sql' : 'json';
    const pack = PACKS.find((p) => p.id === packId);
    if (!pack) {
      return res.status(404).json({ success: false, message: `Unknown pack "${packId}".` });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const exportedTables: Record<string, { conflictCol: string; columns: ColumnMeta[]; rows: any[] }> = {};
    const counts: Record<string, number> = {};

    for (const spec of pack.tables) {
      const cols = await getTableColumns(spec.table);
      if (cols.length === 0) continue;
      const whereClause = spec.whereSql ? ` WHERE ${spec.whereSql}` : '';
      let rows: any[] = [];
      try {
        rows = (await prisma.$queryRawUnsafe(
          `SELECT * FROM ${quoteIdent(spec.table)}${whereClause}`
        )) as any[];
      } catch (qErr: any) {
        console.warn(`[DataPacks] Skipping table ${spec.table}:`, qErr?.message);
        continue;
      }
      const cleanRows = sanitizeJsonSafe(rows);
      exportedTables[spec.table] = {
        conflictCol: spec.conflictCol,
        columns: cols,
        rows: cleanRows,
      };
      counts[spec.table] = cleanRows.length;
    }

    const jsonFilesPayload: Record<string, any> = {};
    if (pack.jsonFiles?.length) {
      for (const fname of pack.jsonFiles) {
        const content = readDiskJsonFile(fname);
        if (content !== null) {
          jsonFilesPayload[fname] = content;
        }
      }
    }

    if (format === 'json') {
      const payload = {
        format: 'TERKHEALTH360_DATA_PACK',
        version: '1.0',
        packId: pack.id,
        packTitle: pack.title,
        exportedAt: new Date().toISOString(),
        counts,
        tables: exportedTables,
        jsonFiles: jsonFilesPayload,
      };
      const fileName = `terkhealth_${pack.id}_pack_${timestamp}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(JSON.stringify(payload, null, 2));
    }

    // Generate SAFE PostgreSQL Upsert .sql script (NO DROP, NO TRUNCATE!)
    const lines: string[] = [
      `-- =========================================================================`,
      `-- TerkHealth360 Safe Selective UPSERT Data Pack`,
      `-- Pack: ${pack.title} (${pack.id})`,
      `-- Generated: ${new Date().toISOString()}`,
      `-- SAFETY: Contains ZERO DROP or TRUNCATE statements.`,
      `--         Uses INSERT ... ON CONFLICT DO UPDATE to merge safely.`,
      `-- =========================================================================`,
      ``,
      `BEGIN;`,
      `SET LOCAL session_replication_role = 'replica';`,
      ``,
    ];

    for (const [tableName, meta] of Object.entries(exportedTables)) {
      lines.push(`-- Table: ${tableName} (${meta.rows.length} rows, conflict key: ${meta.conflictCol})`);
      if (meta.rows.length === 0) {
        lines.push(`-- (no rows)`);
        lines.push(``);
        continue;
      }
      const colNames = meta.columns.map((c) => c.column_name);
      const colSet = new Set(colNames);
      const quotedCols = colNames.map(quoteIdent).join(', ');
      const conflictCols = resolveConflictCols(tableName, meta.conflictCol, colSet, colNames[0]);
      const conflictSet = new Set(conflictCols);
      const conflictSql = conflictCols.map(quoteIdent).join(', ');
      const updateAssignments = colNames
        .filter((c) => !conflictSet.has(c) && c !== 'id')
        .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
        .join(', ');

      for (const row of meta.rows) {
        const vals = meta.columns.map((c) => formatSqlLiteral(row[c.column_name], c)).join(', ');
        if (updateAssignments) {
          lines.push(
            `INSERT INTO ${quoteIdent(tableName)} (${quotedCols}) VALUES (${vals}) ON CONFLICT (${conflictSql}) DO UPDATE SET ${updateAssignments};`
          );
        } else {
          lines.push(
            `INSERT INTO ${quoteIdent(tableName)} (${quotedCols}) VALUES (${vals}) ON CONFLICT (${conflictSql}) DO NOTHING;`
          );
        }
      }
      lines.push(``);
    }

    lines.push(`SET LOCAL session_replication_role = 'origin';`);
    lines.push(`COMMIT;`);
    lines.push(``);

    const fileName = `terkhealth_${pack.id}_upsert_${timestamp}.sql`;
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(lines.join('\n'));
  } catch (err: any) {
    console.error('[DataPacks] Export error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to export data pack.' });
  }
});

// ── POST /api/data-packs/import/preview — Dry-Run Preview (Zero DB writes) ──
router.post('/import/preview', adminOnlyGuard, async (req: Request, res: Response) => {
  try {
    const packPayload = req.body?.pack || req.body;
    if (!packPayload || packPayload.format !== 'TERKHEALTH360_DATA_PACK' || !packPayload.tables) {
      return res.status(400).json({
        success: false,
        message: 'Invalid file format. Please upload a .json Data Pack exported from TerkHealth360.',
      });
    }

    const tableSummaries: Array<{
      table: string;
      totalInPack: number;
      newRows: number;
      existingUpdates: number;
      conflictCol: string;
      existsInDb: boolean;
    }> = [];

    let totalNew = 0;
    let totalUpdates = 0;

    for (const [tableName, metaRaw] of Object.entries(packPayload.tables)) {
      const meta = metaRaw as { conflictCol: string; rows: any[] };
      const rows = Array.isArray(meta?.rows) ? meta.rows : [];
      const dbCols = await getTableColumns(tableName);
      if (dbCols.length === 0) {
        tableSummaries.push({
          table: tableName,
          totalInPack: rows.length,
          newRows: 0,
          existingUpdates: 0,
          conflictCol: meta?.conflictCol || 'id',
          existsInDb: false,
        });
        continue;
      }

      const dbColNames = new Set(dbCols.map((c) => c.column_name));
      const conflictCols = resolveConflictCols(tableName, meta.conflictCol, dbColNames, dbCols[0].column_name);
      const conflictDisplay = conflictCols.join(', ');

      let existingSet = new Set<string>();
      if (conflictCols.length === 1) {
        const conflictCol = conflictCols[0];
        const keys = rows.map((r) => r?.[conflictCol]).filter((v) => v !== null && v !== undefined && v !== '');
        if (keys.length > 0) {
          const existingRows = (await prisma.$queryRawUnsafe(
            `SELECT ${quoteIdent(conflictCol)}::text AS k FROM ${quoteIdent(tableName)} WHERE ${quoteIdent(conflictCol)}::text = ANY($1::text[])`,
            keys.map(String)
          )) as Array<{ k: string }>;
          existingSet = new Set(existingRows.map((r) => r.k));
        }
      } else {
        const concatExpr = conflictCols.map((c) => `COALESCE(${quoteIdent(c)}::text, '')`).join(` || '|' || `);
        const keys = rows.map((r) => conflictCols.map((c) => String(r?.[c] ?? '')).join('|'));
        if (keys.length > 0) {
          const existingRows = (await prisma.$queryRawUnsafe(
            `SELECT (${concatExpr}) AS k FROM ${quoteIdent(tableName)} WHERE (${concatExpr}) = ANY($1::text[])`,
            keys
          )) as Array<{ k: string }>;
          existingSet = new Set(existingRows.map((r) => r.k));
        }
      }

      let newRows = 0;
      let existingUpdates = 0;
      for (const r of rows) {
        const k = conflictCols.length === 1 ? r?.[conflictCols[0]] : conflictCols.map((c) => String(r?.[c] ?? '')).join('|');
        if (k !== null && k !== undefined && existingSet.has(String(k))) {
          existingUpdates++;
        } else {
          newRows++;
        }
      }

      totalNew += newRows;
      totalUpdates += existingUpdates;
      tableSummaries.push({
        table: tableName,
        totalInPack: rows.length,
        newRows,
        existingUpdates,
        conflictCol: conflictDisplay,
        existsInDb: true,
      });
    }

    const jsonFiles = Object.entries(packPayload.jsonFiles || {}).map(([filename, content]) => ({
      filename,
      entries: Array.isArray(content)
        ? content.length
        : content && typeof content === 'object'
        ? Object.keys(content).length
        : 0,
    }));

    res.json({
      success: true,
      preview: {
        packId: packPayload.packId,
        packTitle: packPayload.packTitle || packPayload.packId,
        exportedAt: packPayload.exportedAt,
        totalNew,
        totalUpdates,
        tableSummaries,
        jsonFiles,
      },
    });
  } catch (err: any) {
    console.error('[DataPacks] Preview error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to preview data pack.' });
  }
});

// ── POST /api/data-packs/import/commit — Safe Transactional Merge/Upsert ────
router.post('/import/commit', adminOnlyGuard, async (req: Request, res: Response) => {
  try {
    const packPayload = req.body?.pack || req.body;
    if (!packPayload || packPayload.format !== 'TERKHEALTH360_DATA_PACK' || !packPayload.tables) {
      return res.status(400).json({
        success: false,
        message: 'Invalid file format. Please upload a .json Data Pack exported from TerkHealth360.',
      });
    }

    const packDef = PACKS.find((p) => p.id === packPayload.packId);
    const orderedTableNames = packDef
      ? packDef.tables.map((t) => t.table).filter((t) => Boolean(packPayload.tables[t]))
      : Object.keys(packPayload.tables);

    // Append any extra tables present in payload not in ordered list
    for (const k of Object.keys(packPayload.tables)) {
      if (!orderedTableNames.includes(k)) orderedTableNames.push(k);
    }

    const stats: Array<{ table: string; merged: number; skipped: number; error?: string }> = [];

    await prisma.$transaction(
      async (tx) => {
        // Safely attempt to relax FK trigger ordering inside a SAVEPOINT so non-superuser DB roles never abort the tx
        let relaxedFks = false;
        await tx.$executeRawUnsafe(`SAVEPOINT sp_replica_mode`);
        try {
          await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
          await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sp_replica_mode`);
          relaxedFks = true;
        } catch {
          await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_replica_mode`);
        }

        for (const tableName of orderedTableNames) {
          const meta = packPayload.tables[tableName] as { conflictCol: string; rows: any[] };
          const rows = Array.isArray(meta?.rows) ? meta.rows : [];
          if (rows.length === 0) {
            stats.push({ table: tableName, merged: 0, skipped: 0 });
            continue;
          }

          const dbCols = (await tx.$queryRawUnsafe(
            `SELECT column_name, data_type, udt_name
             FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = $1
             ORDER BY ordinal_position`,
            tableName
          )) as ColumnMeta[];

          if (dbCols.length === 0) {
            stats.push({ table: tableName, merged: 0, skipped: rows.length, error: 'Table not present in target DB' });
            continue;
          }

          const colMap = new Map(dbCols.map((c) => [c.column_name, c]));
          const dbColNames = dbCols.map((c) => c.column_name);
          const dbColSet = new Set(dbColNames);
          const conflictCols = resolveConflictCols(tableName, meta.conflictCol, dbColSet, dbColNames[0]);
          const conflictSet = new Set(conflictCols);
          const conflictSql = conflictCols.map(quoteIdent).join(', ');

          let merged = 0;
          let skipped = 0;

          for (let rIdx = 0; rIdx < rows.length; rIdx++) {
            const row = rows[rIdx];
            const presentCols = dbColNames.filter((c) => Object.prototype.hasOwnProperty.call(row, c));
            if (presentCols.length === 0 || !conflictCols.every((c) => presentCols.includes(c))) {
              skipped++;
              continue;
            }
            const quotedCols = presentCols.map(quoteIdent).join(', ');
            const placeholders = presentCols
              .map((c, idx) => {
                const colMeta = colMap.get(c)!;
                const dt = (colMeta.data_type || '').toLowerCase();
                const udt = (colMeta.udt_name || '').toLowerCase();
                if (dt === 'jsonb' || dt === 'json') return `$${idx + 1}::${dt}`;
                if (dt.includes('timestamp')) return `$${idx + 1}::timestamp`;
                if (dt === 'date') return `$${idx + 1}::date`;
                if (colMeta.data_type === 'USER-DEFINED') return `$${idx + 1}::${quoteIdent(udt)}`;
                return `$${idx + 1}`;
              })
              .join(', ');

            const updateCols = presentCols.filter((c) => !conflictSet.has(c) && c !== 'id');
            const updateSql = updateCols.length
              ? `DO UPDATE SET ${updateCols.map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`).join(', ')}`
              : `DO NOTHING`;

            const values = presentCols.map((c) => coerceValueForPg(row[c], colMap.get(c)!));
            const sp = `sp_row_${rIdx}`;

            await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
            try {
              await tx.$executeRawUnsafe(
                `INSERT INTO ${quoteIdent(tableName)} (${quotedCols}) VALUES (${placeholders}) ON CONFLICT (${conflictSql}) ${updateSql}`,
                ...values
              );
              await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
              merged++;
            } catch (rowErr: any) {
              await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
              // Fallback: if natural key conflicted with an existing primary key "id", retry ON CONFLICT ("id")
              if (dbColSet.has('id') && !conflictSet.has('id') && presentCols.includes('id')) {
                const sp2 = `${sp}_id`;
                await tx.$executeRawUnsafe(`SAVEPOINT ${sp2}`);
                try {
                  const idUpdateCols = presentCols.filter((c) => c !== 'id');
                  const idUpdateSql = idUpdateCols.length
                    ? `DO UPDATE SET ${idUpdateCols.map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`).join(', ')}`
                    : `DO NOTHING`;
                  await tx.$executeRawUnsafe(
                    `INSERT INTO ${quoteIdent(tableName)} (${quotedCols}) VALUES (${placeholders}) ON CONFLICT ("id") ${idUpdateSql}`,
                    ...values
                  );
                  await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp2}`);
                  merged++;
                  continue;
                } catch {
                  await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp2}`);
                }
              }
              console.warn(`[DataPacks] Row merge warning in ${tableName}:`, rowErr?.message);
              skipped++;
            }
          }

          stats.push({ table: tableName, merged, skipped });
        }

        if (relaxedFks) {
          await tx.$executeRawUnsafe(`SAVEPOINT sp_origin_mode`);
          try {
            await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'origin'`);
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sp_origin_mode`);
          } catch {
            await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_origin_mode`);
          }
        }
      },
      { maxWait: 15000, timeout: 120000 }
    );

    // Safely merge bundled disk JSON config files (Staff metadata, shifts, role portfolios)
    const mergedJsonFiles: Array<{ filename: string; entries: number }> = [];
    if (packPayload.jsonFiles && typeof packPayload.jsonFiles === 'object') {
      for (const [fname, incoming] of Object.entries(packPayload.jsonFiles)) {
        if (!DISK_JSON_FILES.includes(fname)) continue;
        const targetPath = resolveDiskJsonPath(fname);
        try {
          const existing = readDiskJsonFile(fname);
          let combined: any = incoming;
          if (existing && typeof existing === 'object' && !Array.isArray(existing) && incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
            // Deep-safe key merge: preserve existing staff metadata while adding/updating incoming entries
            combined = { ...existing, ...incoming };
          } else if (Array.isArray(existing) && Array.isArray(incoming)) {
            const byId = new Map<string, any>();
            for (const item of existing) byId.set(String(item?.id || item?.code || item?.name || JSON.stringify(item)), item);
            for (const item of incoming) byId.set(String(item?.id || item?.code || item?.name || JSON.stringify(item)), item);
            combined = Array.from(byId.values());
          }
          fs.writeFileSync(targetPath, JSON.stringify(combined, null, 2), 'utf-8');
          const count = Array.isArray(combined) ? combined.length : Object.keys(combined || {}).length;
          mergedJsonFiles.push({ filename: fname, entries: count });
        } catch (fileErr: any) {
          console.warn(`[DataPacks] Could not merge JSON file ${fname}:`, fileErr?.message);
        }
      }
    }

    const totalMerged = stats.reduce((s, r) => s + r.merged, 0);
    const totalSkipped = stats.reduce((s, r) => s + r.skipped, 0);

    res.json({
      success: true,
      message: `Safely merged ${totalMerged} record(s) across ${stats.length} table(s)${mergedJsonFiles.length ? ` and ${mergedJsonFiles.length} config JSON file(s)` : ''}${totalSkipped ? ` (${totalSkipped} skipped)` : ''}. No unrelated data was touched.`,
      data: {
        totalMerged,
        totalSkipped,
        tableStats: stats,
        mergedJsonFiles,
      },
    });
  } catch (err: any) {
    console.error('[DataPacks] Commit error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to merge data pack.' });
  }
});

// ── Safe .sql Upsert Parser & Validator (Rejects DROP / TRUNCATE / DELETE) ──
function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarTag: string | null = null;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += '\n';
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (dollarTag !== null) {
      if (sqlText.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length - 1;
        dollarTag = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (inSingleQuote) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i++;
      } else if (ch === "'") {
        inSingleQuote = false;
      }
      continue;
    }

    if (inDoubleQuote) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i++;
      } else if (ch === '"') {
        inDoubleQuote = false;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
      continue;
    }

    if (ch === '"') {
      inDoubleQuote = true;
      current += ch;
      continue;
    }

    if (ch === '$') {
      const match = sqlText.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        dollarTag = match[0];
        current += dollarTag;
        i += dollarTag.length - 1;
        continue;
      }
    }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }
  return statements;
}

function analyzeAndValidateSafeSql(sqlText: string, filename = '') {
  const packHeaderMatch = sqlText.match(/^--\s*Pack:\s*(.+)$/m);
  const packTitle = packHeaderMatch ? packHeaderMatch[1].trim() : (filename || 'Selective .sql Upsert Pack');

  const rawStatements = splitSqlStatements(sqlText);
  const insertStatements: Array<{ sql: string; table: string; hasOnConflict: boolean }> = [];
  const tableMap = new Map<string, { table: string; statementCount: number; hasOnConflict: boolean }>();
  let usesReplicaRole = false;

  for (const stmt of rawStatements) {
    const normalized = stmt.replace(/\s+/g, ' ').trim();
    const upper = normalized.toUpperCase();

    // Ignore transaction wrappers (we manage the transaction + SAVEPOINTs server-side)
    if (upper === 'BEGIN' || upper === 'BEGIN TRANSACTION' || upper === 'COMMIT' || upper === 'END') {
      continue;
    }

    // Track session_replication_role directives (applied safely via SAVEPOINT server-side)
    if (/^SET\s+(LOCAL\s+)?SESSION_REPLICATION_ROLE\s*=/i.test(normalized)) {
      if (/'replica'/i.test(normalized)) usesReplicaRole = true;
      continue;
    }

    // Hard-block any destructive SQL
    if (/^(DROP|TRUNCATE|DELETE|ALTER|GRANT|REVOKE|CREATE|COPY|VACUUM|REINDEX)\b/i.test(normalized)) {
      const keyword = normalized.split(/\s+/)[0].toUpperCase();
      throw new Error(
        `Blocked unsafe SQL statement starting with "${keyword}". Safe Merge Import only allows non-destructive INSERT ... ON CONFLICT upsert files exported from Data Packs.`
      );
    }

    // Only allow INSERT INTO statements
    const insertMatch = normalized.match(/^INSERT\s+INTO\s+(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?\s*\(/i);
    if (!insertMatch) {
      throw new Error(
        `Unsupported SQL statement detected ("${normalized.slice(0, 60)}..."). Only INSERT INTO upsert statements are allowed in Safe Merge Import.`
      );
    }

    const tableName = insertMatch[1];
    const hasOnConflict = /\bON\s+CONFLICT\b/i.test(normalized);
    insertStatements.push({ sql: stmt, table: tableName, hasOnConflict });

    const existing = tableMap.get(tableName) || { table: tableName, statementCount: 0, hasOnConflict: true };
    existing.statementCount += 1;
    if (!hasOnConflict) existing.hasOnConflict = false;
    tableMap.set(tableName, existing);
  }

  if (insertStatements.length === 0) {
    throw new Error('No INSERT upsert statements were found in this .sql file.');
  }

  return {
    packTitle,
    usesReplicaRole,
    insertStatements,
    tableSummaries: Array.from(tableMap.values()),
  };
}

// ── POST /api/data-packs/import/sql/preview — Dry-Run Preview for .sql Upsert ──
router.post('/import/sql/preview', adminOnlyGuard, async (req: Request, res: Response) => {
  try {
    const sqlText = typeof req.body?.sql === 'string' ? req.body.sql : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : '';
    if (!sqlText.trim()) {
      return res.status(400).json({ success: false, message: 'Uploaded .sql file is empty.' });
    }

    const analysis = analyzeAndValidateSafeSql(sqlText, filename);
    res.json({
      success: true,
      preview: {
        format: 'sql',
        packTitle: analysis.packTitle,
        totalStatements: analysis.insertStatements.length,
        usesReplicaRole: analysis.usesReplicaRole,
        tableSummaries: analysis.tableSummaries.map((t) => ({
          table: t.table,
          conflictCol: t.hasOnConflict ? 'ON CONFLICT DO UPDATE' : 'INSERT',
          totalInPack: t.statementCount,
          newRows: t.statementCount,
          existingUpdates: 0,
        })),
        jsonFiles: [],
      },
    });
  } catch (err: any) {
    console.error('[DataPacks] SQL Preview error:', err?.message || err);
    res.status(400).json({ success: false, message: err?.message || 'Failed to validate .sql file.' });
  }
});

// ── POST /api/data-packs/import/sql/commit — Safe Transactional .sql Upsert ────
router.post('/import/sql/commit', adminOnlyGuard, async (req: Request, res: Response) => {
  try {
    const sqlText = typeof req.body?.sql === 'string' ? req.body.sql : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : '';
    if (!sqlText.trim()) {
      return res.status(400).json({ success: false, message: 'Uploaded .sql file is empty.' });
    }

    const analysis = analyzeAndValidateSafeSql(sqlText, filename);
    const tableStatsMap = new Map<string, { table: string; merged: number; skipped: number }>();
    const sampleErrors: string[] = [];

    await prisma.$transaction(
      async (tx) => {
        let replicaEnabled = false;
        if (analysis.usesReplicaRole) {
          try {
            await tx.$executeRawUnsafe(`SAVEPOINT sp_sql_rep_on`);
            await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sp_sql_rep_on`);
            replicaEnabled = true;
          } catch {
            try { await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_sql_rep_on`); } catch {}
          }
        }

        for (let idx = 0; idx < analysis.insertStatements.length; idx++) {
          const item = analysis.insertStatements[idx];
          const stat = tableStatsMap.get(item.table) || { table: item.table, merged: 0, skipped: 0 };
          const spName = `sp_sql_row_${idx}`;
          try {
            await tx.$executeRawUnsafe(`SAVEPOINT ${spName}`);
            await tx.$executeRawUnsafe(item.sql);
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${spName}`);
            stat.merged += 1;
          } catch (stmtErr: any) {
            try { await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${spName}`); } catch {}
            stat.skipped += 1;
            if (sampleErrors.length < 10) {
              sampleErrors.push(`[${item.table}] ${stmtErr?.message?.split('\n')[0] || 'Statement failed'}`);
            }
          }
          tableStatsMap.set(item.table, stat);
        }

        if (replicaEnabled) {
          try {
            await tx.$executeRawUnsafe(`SAVEPOINT sp_sql_rep_off`);
            await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'origin'`);
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sp_sql_rep_off`);
          } catch {
            try { await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_sql_rep_off`); } catch {}
          }
        }
      },
      { maxWait: 20000, timeout: 180000 }
    );

    const tableStats = Array.from(tableStatsMap.values());
    const totalMerged = tableStats.reduce((s, r) => s + r.merged, 0);
    const totalSkipped = tableStats.reduce((s, r) => s + r.skipped, 0);

    res.json({
      success: true,
      message: `Safely executed .sql upsert: ${totalMerged} statement(s) merged across ${tableStats.length} table(s)${totalSkipped ? ` (${totalSkipped} skipped)` : ''}. No unrelated tables were touched.`,
      data: {
        totalMerged,
        totalSkipped,
        tableStats,
        mergedJsonFiles: [],
        sampleErrors,
      },
    });
  } catch (err: any) {
    console.error('[DataPacks] SQL Commit error:', err);
    res.status(400).json({ success: false, message: err?.message || 'Failed to execute .sql upsert pack.' });
  }
});

export default router;
