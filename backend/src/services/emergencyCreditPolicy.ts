import { prisma } from '../prisma.js';

export interface EmergencyCreditPolicyConfig {
  enabled: boolean;
  windowHours: number;
  creditLimitNgn: number;
  warningThresholdPercent: number;
  coveredDepartments: {
    pharmacy: boolean;
    laboratory: boolean;
    radiology: boolean;
    emar: boolean;
    procedures: boolean;
  };
  updatedAt?: string;
}

export interface EmergencyCreditStatus {
  policyEnabled: boolean;
  isEmergencyActive: boolean;
  arrivalId: string | null;
  arrivalTime: string | null;
  windowHours: number;
  creditLimitNgn: number;
  elapsedHours: number;
  remainingHours: number;
  remainingMinutes: number;
  unpaidEmergencyAmount: number;
  remainingCreditNgn: number;
  percentUsed: number;
  shieldActive: boolean;
  status: 'ACTIVE' | 'WARNING_80' | 'CAP_REACHED' | 'WINDOW_EXPIRED' | 'DISABLED' | 'NOT_EMERGENCY';
  statusLabel: string;
  reason: string;
  breakdown: {
    pharmacyUnpaid: number;
    labUnpaid: number;
    radiologyUnpaid: number;
    invoiceUnpaid: number;
  };
}

const CONFIG_KEY = 'emergency_credit_policy';

export const DEFAULT_EMERGENCY_CREDIT_POLICY: EmergencyCreditPolicyConfig = {
  enabled: true,
  windowHours: 24,
  creditLimitNgn: 50000,
  warningThresholdPercent: 80,
  coveredDepartments: {
    pharmacy: true,
    laboratory: true,
    radiology: true,
    emar: true,
    procedures: true,
  },
};

let cachedPolicy: { value: EmergencyCreditPolicyConfig; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 15_000;

export async function getEmergencyCreditPolicy(): Promise<EmergencyCreditPolicyConfig> {
  if (cachedPolicy && Date.now() - cachedPolicy.fetchedAt < CACHE_TTL_MS) {
    return cachedPolicy.value;
  }
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key: CONFIG_KEY } });
    if (row?.value) {
      const parsed = JSON.parse(row.value);
      const merged: EmergencyCreditPolicyConfig = {
        ...DEFAULT_EMERGENCY_CREDIT_POLICY,
        ...parsed,
        coveredDepartments: {
          ...DEFAULT_EMERGENCY_CREDIT_POLICY.coveredDepartments,
          ...(parsed.coveredDepartments || {}),
        },
        updatedAt: row.updatedAt?.toISOString(),
      };
      cachedPolicy = { value: merged, fetchedAt: Date.now() };
      return merged;
    }
  } catch (err) {
    console.warn('[EmergencyCreditPolicy] Could not read SystemConfig, using default:', err);
  }
  cachedPolicy = { value: { ...DEFAULT_EMERGENCY_CREDIT_POLICY }, fetchedAt: Date.now() };
  return cachedPolicy.value;
}

export async function updateEmergencyCreditPolicy(
  partial: Partial<EmergencyCreditPolicyConfig>
): Promise<EmergencyCreditPolicyConfig> {
  const current = await getEmergencyCreditPolicy();
  const next: EmergencyCreditPolicyConfig = {
    enabled: typeof partial.enabled === 'boolean' ? partial.enabled : current.enabled,
    windowHours:
      typeof partial.windowHours === 'number' && partial.windowHours > 0
        ? Math.min(168, Math.max(1, partial.windowHours))
        : current.windowHours,
    creditLimitNgn:
      typeof partial.creditLimitNgn === 'number' && partial.creditLimitNgn >= 0
        ? partial.creditLimitNgn
        : current.creditLimitNgn,
    warningThresholdPercent:
      typeof partial.warningThresholdPercent === 'number'
        ? Math.min(99, Math.max(50, partial.warningThresholdPercent))
        : current.warningThresholdPercent,
    coveredDepartments: {
      ...current.coveredDepartments,
      ...(partial.coveredDepartments || {}),
    },
    updatedAt: new Date().toISOString(),
  };

  await prisma.systemConfig.upsert({
    where: { key: CONFIG_KEY },
    create: { key: CONFIG_KEY, value: JSON.stringify(next) },
    update: { value: JSON.stringify(next) },
  });

  cachedPolicy = { value: next, fetchedAt: Date.now() };
  return next;
}

function buildNotEmergencyStatus(policy: EmergencyCreditPolicyConfig): EmergencyCreditStatus {
  return {
    policyEnabled: policy.enabled,
    isEmergencyActive: false,
    arrivalId: null,
    arrivalTime: null,
    windowHours: policy.windowHours,
    creditLimitNgn: policy.creditLimitNgn,
    elapsedHours: 0,
    remainingHours: 0,
    remainingMinutes: 0,
    unpaidEmergencyAmount: 0,
    remainingCreditNgn: 0,
    percentUsed: 0,
    shieldActive: false,
    status: policy.enabled ? 'NOT_EMERGENCY' : 'DISABLED',
    statusLabel: 'Standard Pay-As-You-Go',
    reason: 'Patient is not currently under an active Emergency Ward (A&E) stabilization window.',
    breakdown: { pharmacyUnpaid: 0, labUnpaid: 0, radiologyUnpaid: 0, invoiceUnpaid: 0 },
  };
}

export async function evaluateEmergencyCreditStatus(
  patientId?: string | null,
  knownArrival?: { id: string; arrivalTime: Date | string } | null
): Promise<EmergencyCreditStatus> {
  const policy = await getEmergencyCreditPolicy();
  if (!patientId) {
    // Unregistered temporary emergency tag — if knownArrival exists and within window, allow stabilization
    if (knownArrival && policy.enabled) {
      const arrivalDate = new Date(knownArrival.arrivalTime);
      const elapsedMs = Math.max(0, Date.now() - arrivalDate.getTime());
      const elapsedHours = elapsedMs / (1000 * 60 * 60);
      const remainingMs = Math.max(0, policy.windowHours * 3600 * 1000 - elapsedMs);
      const remainingHours = Math.floor(remainingMs / 3600000);
      const remainingMinutes = Math.floor((remainingMs % 3600000) / 60000);
      const expired = elapsedHours >= policy.windowHours;
      return {
        policyEnabled: true,
        isEmergencyActive: true,
        arrivalId: knownArrival.id,
        arrivalTime: arrivalDate.toISOString(),
        windowHours: policy.windowHours,
        creditLimitNgn: policy.creditLimitNgn,
        elapsedHours: Number(elapsedHours.toFixed(2)),
        remainingHours,
        remainingMinutes,
        unpaidEmergencyAmount: 0,
        remainingCreditNgn: expired ? 0 : policy.creditLimitNgn,
        percentUsed: 0,
        shieldActive: !expired,
        status: expired ? 'WINDOW_EXPIRED' : 'ACTIVE',
        statusLabel: expired
          ? `${policy.windowHours}h Window Expired — Pay-As-You-Go`
          : `Emergency Shield Active (${remainingHours}h ${remainingMinutes}m left)`,
        reason: expired
          ? `The ${policy.windowHours}-hour emergency stabilization window has elapsed. Standard Pay-As-You-Go billing now applies.`
          : `Unblocked emergency stabilization active for unregistered/temporary A&E patient.`,
        breakdown: { pharmacyUnpaid: 0, labUnpaid: 0, radiologyUnpaid: 0, invoiceUnpaid: 0 },
      };
    }
    return buildNotEmergencyStatus(policy);
  }

  // Find active EmergencyArrival (or active EMERGENCY Visit created within the last 7 days)
  let arrival = knownArrival
    ? { id: knownArrival.id, arrivalTime: new Date(knownArrival.arrivalTime) }
    : await prisma.emergencyArrival.findFirst({
        where: {
          patientId,
          status: { notIn: ['DISCHARGED', 'DECEASED', 'LEFT_AGAINST_MEDICAL_ADVICE'] },
        },
        orderBy: { arrivalTime: 'desc' },
        select: { id: true, arrivalTime: true },
      });

  if (!arrival) {
    // Check if there is an active EMERGENCY Visit from Records check-in
    const emVisit = await prisma.visit.findFirst({
      where: {
        patientId,
        visitType: 'EMERGENCY',
        status: { notIn: ['CLOSED', 'DISCHARGED', 'CANCELLED'] },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    });
    if (emVisit) {
      arrival = { id: emVisit.id, arrivalTime: emVisit.createdAt };
    }
  }

  if (!arrival) {
    return buildNotEmergencyStatus(policy);
  }

  const arrivalDate = new Date(arrival.arrivalTime);
  // Lookback slightly (15 mins before arrivalTime) to catch orders placed right at Records check-in
  const billingCutoff = new Date(arrivalDate.getTime() - 15 * 60 * 1000);

  const [unpaidRx, unpaidLabs, unpaidInvoices] = await Promise.all([
    prisma.pharmacyPrescription.findMany({
      where: {
        patientId,
        orderedAt: { gte: billingCutoff },
        paymentStatus: { in: ['UNPAID', 'PENDING', 'PARTIAL'] },
      },
      select: { totalAmount: true },
    }),
    prisma.labOrder.findMany({
      where: {
        patientId,
        orderedAt: { gte: billingCutoff },
        paymentStatus: { in: ['UNPAID', 'PENDING', 'PARTIAL'] },
      },
      select: { totalAmount: true },
    }),
    prisma.invoice.findMany({
      where: {
        patientId,
        createdAt: { gte: billingCutoff },
        status: { notIn: ['PAID', 'CANCELLED', 'VOID', 'WAIVED'] },
      },
      select: { total: true, amountPaid: true },
    }),
  ]);

  const pharmacyUnpaid = unpaidRx.reduce((sum, r) => sum + Number(r.totalAmount || 0), 0);
  const labUnpaid = unpaidLabs.reduce((sum, l) => sum + Number(l.totalAmount || 0), 0);
  const radiologyUnpaid = 0;
  const invoiceUnpaid = unpaidInvoices.reduce(
    (sum, inv) => sum + Math.max(0, Number(inv.total || 0) - Number(inv.amountPaid || 0)),
    0
  );

  // Use the higher of itemized pharmacy+lab or consolidated unpaid invoices to avoid double-counting while capturing all unpaid bills
  const unpaidEmergencyAmount = Math.max(pharmacyUnpaid + labUnpaid + radiologyUnpaid, invoiceUnpaid);

  const elapsedMs = Math.max(0, Date.now() - arrivalDate.getTime());
  const elapsedHours = elapsedMs / (1000 * 60 * 60);
  const remainingMs = Math.max(0, policy.windowHours * 3600 * 1000 - elapsedMs);
  const remainingHours = Math.floor(remainingMs / 3600000);
  const remainingMinutes = Math.floor((remainingMs % 3600000) / 60000);

  const remainingCreditNgn = Math.max(0, policy.creditLimitNgn - unpaidEmergencyAmount);
  const percentUsed =
    policy.creditLimitNgn > 0
      ? Math.min(100, Math.round((unpaidEmergencyAmount / policy.creditLimitNgn) * 100))
      : 100;

  if (!policy.enabled) {
    return {
      policyEnabled: false,
      isEmergencyActive: true,
      arrivalId: arrival.id,
      arrivalTime: arrivalDate.toISOString(),
      windowHours: policy.windowHours,
      creditLimitNgn: policy.creditLimitNgn,
      elapsedHours: Number(elapsedHours.toFixed(2)),
      remainingHours,
      remainingMinutes,
      unpaidEmergencyAmount,
      remainingCreditNgn: 0,
      percentUsed,
      shieldActive: false,
      status: 'DISABLED',
      statusLabel: 'Emergency Shield Disabled (Pay-As-You-Go)',
      reason: 'Emergency Stabilization Credit Shield is currently turned off in Hospital Settings.',
      breakdown: { pharmacyUnpaid, labUnpaid, radiologyUnpaid, invoiceUnpaid },
    };
  }

  const windowExpired = elapsedHours >= policy.windowHours;
  const capReached = unpaidEmergencyAmount >= policy.creditLimitNgn;

  if (windowExpired) {
    return {
      policyEnabled: true,
      isEmergencyActive: true,
      arrivalId: arrival.id,
      arrivalTime: arrivalDate.toISOString(),
      windowHours: policy.windowHours,
      creditLimitNgn: policy.creditLimitNgn,
      elapsedHours: Number(elapsedHours.toFixed(2)),
      remainingHours: 0,
      remainingMinutes: 0,
      unpaidEmergencyAmount,
      remainingCreditNgn: 0,
      percentUsed,
      shieldActive: false,
      status: 'WINDOW_EXPIRED',
      statusLabel: `${policy.windowHours}h Window Expired — Pay-As-You-Go`,
      reason: `The ${policy.windowHours}-hour emergency stabilization window has elapsed. Standard Pay-As-You-Go billing now applies. Please settle at Cashier.`,
      breakdown: { pharmacyUnpaid, labUnpaid, radiologyUnpaid, invoiceUnpaid },
    };
  }

  if (capReached) {
    return {
      policyEnabled: true,
      isEmergencyActive: true,
      arrivalId: arrival.id,
      arrivalTime: arrivalDate.toISOString(),
      windowHours: policy.windowHours,
      creditLimitNgn: policy.creditLimitNgn,
      elapsedHours: Number(elapsedHours.toFixed(2)),
      remainingHours,
      remainingMinutes,
      unpaidEmergencyAmount,
      remainingCreditNgn: 0,
      percentUsed: 100,
      shieldActive: false,
      status: 'CAP_REACHED',
      statusLabel: `Credit Cap Reached (₦${unpaidEmergencyAmount.toLocaleString()} / ₦${policy.creditLimitNgn.toLocaleString()})`,
      reason: `Emergency unpaid balance (₦${unpaidEmergencyAmount.toLocaleString()}) has reached the ₦${policy.creditLimitNgn.toLocaleString()} stabilization limit. Pay at Cashier to reduce balance below ₦${policy.creditLimitNgn.toLocaleString()} to resume unblocked emergency care within the remaining ${remainingHours}h ${remainingMinutes}m.`,
      breakdown: { pharmacyUnpaid, labUnpaid, radiologyUnpaid, invoiceUnpaid },
    };
  }

  const isWarning = percentUsed >= policy.warningThresholdPercent;

  return {
    policyEnabled: true,
    isEmergencyActive: true,
    arrivalId: arrival.id,
    arrivalTime: arrivalDate.toISOString(),
    windowHours: policy.windowHours,
    creditLimitNgn: policy.creditLimitNgn,
    elapsedHours: Number(elapsedHours.toFixed(2)),
    remainingHours,
    remainingMinutes,
    unpaidEmergencyAmount,
    remainingCreditNgn,
    percentUsed,
    shieldActive: true,
    status: isWarning ? 'WARNING_80' : 'ACTIVE',
    statusLabel: isWarning
      ? `Near Cap (${percentUsed}%) • ${remainingHours}h ${remainingMinutes}m left`
      : `Emergency Shield Active • ${remainingHours}h ${remainingMinutes}m left`,
    reason: `Unblocked emergency care active: ₦${remainingCreditNgn.toLocaleString()} of ₦${policy.creditLimitNgn.toLocaleString()} credit remaining (${remainingHours}h ${remainingMinutes}m left).`,
    breakdown: { pharmacyUnpaid, labUnpaid, radiologyUnpaid, invoiceUnpaid },
  };
}
