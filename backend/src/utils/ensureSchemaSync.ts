import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { prisma } from '../prisma.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Runs a safe, additive-only `prisma db push --skip-generate` (NEVER passing --accept-data-loss)
 * whenever `backend/prisma/schema.prisma` changes on a newer Electron or server build.
 * Tracked via SHA-256 hash in `system_config` so subsequent boots skip it in 0ms.
 */
async function autoSyncPrismaSchemaIfChanged(): Promise<void> {
  const candidateSchemas = [
    path.resolve(__dirname, '../../prisma/schema.prisma'),
    path.resolve(process.cwd(), 'prisma/schema.prisma'),
    path.resolve(process.cwd(), 'backend/prisma/schema.prisma'),
  ];
  const schemaPath = candidateSchemas.find((p) => fs.existsSync(p));
  if (!schemaPath) return;

  const schemaContent = fs.readFileSync(schemaPath, 'utf-8');
  const currentHash = crypto.createHash('sha256').update(schemaContent).digest('hex');

  try {
    const existing = await prisma.systemConfig.findUnique({
      where: { key: 'prisma_schema_sync_hash' },
    }).catch(() => null);
    if (existing?.value === currentHash) {
      return; // Schema already synced for this exact build
    }
  } catch {
    // system_config might not exist yet on a brand-new DB; proceed with push
  }

  const backendRoot = path.resolve(schemaPath, '../..');
  const prismaCli = path.join(backendRoot, 'node_modules', 'prisma', 'build', 'index.js');
  if (!fs.existsSync(prismaCli)) {
    console.warn('[SchemaSync] Prisma CLI not bundled at', prismaCli, '— relying on SQL ensureSchemaSync statements.');
    return;
  }

  try {
    console.log('[SchemaSync] Detected updated prisma/schema.prisma — running safe additive `prisma db push --skip-generate`...');
    await execFileAsync(process.execPath, [prismaCli, 'db', 'push', '--skip-generate', '--schema', schemaPath], {
      cwd: backendRoot,
      env: process.env,
      timeout: 120000,
      maxBuffer: 1024 * 1024 * 10,
    });
    await prisma.systemConfig.upsert({
      where: { key: 'prisma_schema_sync_hash' },
      update: { value: currentHash },
      create: { key: 'prisma_schema_sync_hash', value: currentHash },
    }).catch(() => {});
    console.log('[SchemaSync] Prisma schema auto-synced successfully (hash:', currentHash.slice(0, 12), ').');
  } catch (err: any) {
    // Never crash startup — if Prisma detects a destructive change, it safely refuses without --accept-data-loss
    console.warn('[SchemaSync] Safe prisma db push skipped/warning:', err?.stderr || err?.message || err);
  }
}

/**
 * ensureSchemaSync.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Safeguard schema synchronizer that ensures critical columns and supplementary
 * tables exist in PostgreSQL without risking table drops or data loss.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export async function ensureSchemaSync(): Promise<void> {
  // 0. Automatically apply any new additive tables/columns from prisma/schema.prisma on updated builds
  await autoSyncPrismaSchemaIfChanged().catch(() => {});

  const statements = [
    // 1. Staff regulatory & licensing columns + phone login support
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS phone TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS mdcn_folio_number TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS nmcn_number TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS pcn_number TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS mlscn_number TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS national_provider_id TEXT`,
    `ALTER TABLE staff ADD COLUMN IF NOT EXISTS regulatory_council TEXT`,

    // 1b. WebAuthn / Mobile Fingerprint biometric login credentials
    `CREATE TABLE IF NOT EXISTS user_biometric_credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT,
      device_label TEXT,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMP WITHOUT TIME ZONE
    )`,
    `CREATE INDEX IF NOT EXISTS user_biometric_credentials_user_id_idx ON user_biometric_credentials(user_id)`,

    // 2. Pharmacy inventory classifications & Pack-to-Tablet dispensing metadata
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS atc_code TEXT`,
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS atc_name TEXT`,
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS therapeutic_class TEXT`,
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS units_per_pack INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS allow_split_dispensing BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE pharmacy_inventory_items ADD COLUMN IF NOT EXISTS base_dispensing_unit TEXT NOT NULL DEFAULT 'Unit'`,

    // 3. NMRS / NHTDAO Facility identifiers
    `ALTER TABLE nmrs_configs ADD COLUMN IF NOT EXISTS facility_dhprs_code TEXT DEFAULT 'DHPRS-FCT-0482'`,
    `ALTER TABLE nmrs_configs ADD COLUMN IF NOT EXISTS facility_nhfr_code TEXT DEFAULT 'NHFR-2489-01'`,
    `ALTER TABLE nmrs_configs ADD COLUMN IF NOT EXISTS nhtdao_registered BOOLEAN DEFAULT TRUE`,

    // 4. Break glass access & DPO audit logs
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS patient_id TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS action_performed TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS accessed_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS ip_address TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS user_role TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS severity TEXT DEFAULT 'EMERGENCY'`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS reviewed_by_dpo BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITHOUT TIME ZONE`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS reviewed_by_id TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS dpo_notes TEXT`,
    `ALTER TABLE break_glass_logs ADD COLUMN IF NOT EXISTS dpo_action TEXT`,

    // 5. Patient NDPC consents table
    `CREATE TABLE IF NOT EXISTS patient_consents (
      id TEXT PRIMARY KEY,
      "fhirId" TEXT UNIQUE,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      scope TEXT NOT NULL DEFAULT 'PATIENT_PRIVACY',
      category TEXT NOT NULL DEFAULT 'DATA_PROCESSING',
      provision_type TEXT NOT NULL DEFAULT 'PERMIT',
      purpose_of_use TEXT NOT NULL,
      data_classes_allowed TEXT,
      data_classes_restricted TEXT,
      consenting_party_name TEXT,
      consenting_party_rel TEXT NOT NULL DEFAULT 'SELF',
      signature_type TEXT NOT NULL DEFAULT 'DIGITAL',
      signature_ref TEXT,
      valid_from TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
      valid_to TIMESTAMP WITHOUT TIME ZONE,
      revoked_at TIMESTAMP WITHOUT TIME ZONE,
      revoked_reason TEXT,
      witness_staff_id TEXT REFERENCES staff(id) ON DELETE SET NULL,
      dpo_reviewed BOOLEAN NOT NULL DEFAULT TRUE,
      ndpc_lawful_basis TEXT NOT NULL DEFAULT 'EXPLICIT_CONSENT',
      notes TEXT,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS patient_consents_patient_id_status_idx ON patient_consents(patient_id, status)`,
    `CREATE INDEX IF NOT EXISTS patient_consents_scope_status_idx ON patient_consents(scope, status)`,
    `CREATE INDEX IF NOT EXISTS patient_consents_created_at_idx ON patient_consents(created_at)`,

    // 6. DHIS2 configs
    `CREATE TABLE IF NOT EXISTS dhis2_configs (
      id TEXT PRIMARY KEY,
      base_url TEXT NOT NULL DEFAULT 'https://dhis2nigeria.org.ng/dhis',
      auth_type TEXT NOT NULL DEFAULT 'BASIC',
      username TEXT,
      password TEXT,
      personal_access_token TEXT,
      org_unit_uid TEXT,
      data_set_uid TEXT,
      attribute_option_combo_uid TEXT,
      period_type TEXT NOT NULL DEFAULT 'Monthly',
      auto_submit_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      submission_day_of_month INT NOT NULL DEFAULT 5,
      openhexa_feed_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      openhexa_api_key TEXT,
      last_connection_status TEXT,
      last_connection_at TIMESTAMP WITHOUT TIME ZONE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
    )`,

    // 7. DHIS2 Data Element Mappings
    `CREATE TABLE IF NOT EXISTS dhis2_data_element_mappings (
      id TEXT PRIMARY KEY,
      indicator_key TEXT UNIQUE NOT NULL,
      data_element_uid TEXT,
      category_option_combo_uid TEXT,
      is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
    )`,

    // 8. DHIS2 Submissions
    `CREATE TABLE IF NOT EXISTS dhis2_submissions (
      id TEXT PRIMARY KEY,
      period TEXT NOT NULL,
      data_set_uid TEXT,
      org_unit_uid TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      dry_run BOOLEAN NOT NULL DEFAULT FALSE,
      trigger TEXT NOT NULL DEFAULT 'MANUAL',
      payload JSONB NOT NULL,
      import_summary JSONB,
      imported_count INT NOT NULL DEFAULT 0,
      updated_count INT NOT NULL DEFAULT 0,
      ignored_count INT NOT NULL DEFAULT 0,
      error_message TEXT,
      submitted_by_id TEXT,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS dhis2_submissions_period_idx ON dhis2_submissions(period)`,
    `CREATE INDEX IF NOT EXISTS dhis2_submissions_status_created_at_idx ON dhis2_submissions(status, created_at)`,

    // 9. Universal Interop Database Connectors
    `CREATE TABLE IF NOT EXISTS interop_db_connectors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      dialect TEXT NOT NULL,
      host TEXT,
      port INT,
      database_name TEXT NOT NULL,
      username TEXT,
      password TEXT,
      options JSONB DEFAULT '{}'::jsonb,
      status TEXT DEFAULT 'CONNECTED',
      last_introspected_at TIMESTAMP WITHOUT TIME ZONE,
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )`,

    // 10. Universal Interop Table Mappings
    `CREATE TABLE IF NOT EXISTS interop_db_mappings (
      id TEXT PRIMARY KEY,
      connector_id TEXT NOT NULL,
      source_table TEXT NOT NULL,
      source_query TEXT,
      target_table TEXT,
      target_entity TEXT NOT NULL,
      field_mappings JSONB DEFAULT '[]'::jsonb,
      filter_condition TEXT,
      sync_mode TEXT DEFAULT 'MANUAL',
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )`,

    // 11. Universal Interop Application Endpoints
    `CREATE TABLE IF NOT EXISTS interop_app_endpoints (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      app_type TEXT NOT NULL,
      endpoint_token TEXT UNIQUE NOT NULL,
      secret_key TEXT,
      target_entity TEXT NOT NULL,
      payload_format TEXT DEFAULT 'JSON',
      field_mappings JSONB DEFAULT '[]'::jsonb,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )`,

    // 12. Universal Interop Ingest Audit Logs
    `CREATE TABLE IF NOT EXISTS interop_ingest_logs (
      id TEXT PRIMARY KEY,
      endpoint_token TEXT,
      source_type TEXT,
      source_name TEXT,
      target_entity TEXT,
      records_ingested INT DEFAULT 0,
      processing_ms INT DEFAULT 0,
      status TEXT DEFAULT 'SUCCESS',
      error_message TEXT,
      payload JSONB,
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )`,

    // 13. Recent operational columns & tables (Warehouse -> Department link, Newborn chest circumference, Staff rotation requests)
    `ALTER TABLE warehouse_locations ADD COLUMN IF NOT EXISTS department_id TEXT`,
    `ALTER TABLE warehouse_locations ADD COLUMN IF NOT EXISTS "departmentId" TEXT`,
    `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS chest_circumference DOUBLE PRECISION`,
    `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS "chestCircumference" DOUBLE PRECISION`,
    `CREATE TABLE IF NOT EXISTS staff_rotation_requests (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      user_id TEXT,
      staff_name TEXT NOT NULL,
      staff_role TEXT,
      from_department_id TEXT,
      from_department_name TEXT,
      to_department_id TEXT,
      to_department_name TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING_MATRON_APPROVAL',
      requested_by_id TEXT,
      requested_by_name TEXT,
      requested_by_role TEXT,
      approved_by_id TEXT,
      approved_by_name TEXT,
      approved_at TIMESTAMP WITHOUT TIME ZONE,
      rejection_reason TEXT,
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )`
  ];

  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch {
      // Non-fatal if table or column already exists / schema varies
    }
  }
}
