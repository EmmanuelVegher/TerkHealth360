import { prisma } from '../prisma.js';

export const HR_STATE_KEYS = {
  ATTENDANCE_LOGS: 'HR_ATTENDANCE_LOGS',
  ROSTER_SHIFTS: 'HR_ROSTER_SHIFTS',
  ROSTER_SHIFT_DEFINITIONS: 'HR_ROSTER_SHIFT_DEFINITIONS',
  ROLE_PORTFOLIOS: 'HR_ROLE_PORTFOLIOS',
  CASHIER_SHIFTS: 'BILLING_CASHIER_SHIFTS',
  TIMESHEETS: 'HR_TIMESHEETS',
  LEAVE_REQUESTS: 'HR_LEAVE_REQUESTS',
  APPRAISALS: 'HR_APPRAISALS',
  EMPLOYEES_METADATA: 'HR_EMPLOYEES_METADATA',
  CHARGE_MASTER_CUSTOM: 'BILLING_CHARGE_MASTER_CUSTOM',
  REGISTRATION_CATEGORIES: 'BILLING_REGISTRATION_CATEGORIES',
  FINANCE_PAYMENT_VOUCHERS: 'FINANCE_PAYMENT_VOUCHERS',
} as const;

export async function loadPersistedArray<T = any>(key: string): Promise<T[] | null> {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key } });
    if (!row || !row.value) return null;
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : null;
  } catch (err: any) {
    console.warn(`[StateStore] Failed to load ${key}:`, err?.message || err);
    return null;
  }
}

export async function savePersistedArray(key: string, data: any[]): Promise<void> {
  try {
    const serialized = JSON.stringify(data);
    await prisma.systemConfig.upsert({
      where: { key },
      update: { value: serialized },
      create: { key, value: serialized },
    });
  } catch (err: any) {
    console.warn(`[StateStore] Failed to save ${key}:`, err?.message || err);
  }
}

export async function loadPersistedObject<T extends Record<string, any> = Record<string, any>>(key: string): Promise<T | null> {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key } });
    if (!row || !row.value) return null;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null;
  } catch (err: any) {
    console.warn(`[StateStore] Failed to load object ${key}:`, err?.message || err);
    return null;
  }
}

export async function savePersistedObject(key: string, data: Record<string, any>): Promise<void> {
  try {
    const serialized = JSON.stringify(data);
    await prisma.systemConfig.upsert({
      where: { key },
      update: { value: serialized },
      create: { key, value: serialized },
    });
  } catch (err: any) {
    console.warn(`[StateStore] Failed to save object ${key}:`, err?.message || err);
  }
}

export async function clearPersistedKey(key: string): Promise<void> {
  try {
    await prisma.systemConfig.deleteMany({ where: { key } });
  } catch (err: any) {
    console.warn(`[StateStore] Failed to clear ${key}:`, err?.message || err);
  }
}
