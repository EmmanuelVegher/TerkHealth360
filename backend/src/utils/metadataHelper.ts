import fs from 'fs';
import path from 'path';
import { HR_STATE_KEYS, loadPersistedObject, savePersistedObject } from './hrStateStore.js';

const filePath = path.resolve(process.cwd(), 'employees_metadata.json');

export interface EmployeeMetadata {
  id: string;
  phone?: string;
  salaryGrade?: string;
  baseSalary?: number;
  bankName?: string;
  accountNo?: string;
  pensionPin?: string;
  taxId?: string;
  designation?: string;
  fundingSource?: string;
  donorProgramme?: string;
  licenseExpiry?: string;
  status?: string;
  queries?: any[];
  [key: string]: any;
}

export function loadEmployeeMetadata(): Record<string, EmployeeMetadata> {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Failed to load employee metadata:', err);
  }
  return {};
}

export function saveEmployeeMetadata(metadata: Record<string, EmployeeMetadata>) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(metadata, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save employee metadata:', err);
  }
  // Mirror to PostgreSQL system_configs so .dump and .sql backups always capture supervisor mappings & HR metadata
  savePersistedObject(HR_STATE_KEYS.EMPLOYEES_METADATA, metadata).catch(() => {});
}

export async function restoreEmployeeMetadataFromDb(): Promise<void> {
  try {
    const dbMeta = await loadPersistedObject<Record<string, EmployeeMetadata>>(HR_STATE_KEYS.EMPLOYEES_METADATA);
    if (dbMeta && Object.keys(dbMeta).length > 0) {
      fs.writeFileSync(filePath, JSON.stringify(dbMeta, null, 2), 'utf8');
    } else if (fs.existsSync(filePath)) {
      // Seed DB with current disk metadata if DB didn't have it yet
      const diskMeta = loadEmployeeMetadata();
      if (Object.keys(diskMeta).length > 0) {
        await savePersistedObject(HR_STATE_KEYS.EMPLOYEES_METADATA, diskMeta);
      }
    }
  } catch (err) {
    console.warn('Failed to sync employee metadata with PostgreSQL:', err);
  }
}
