import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { logAudit } from '../utils/auditHelper.js';
import { prisma } from '../prisma.js';
import bcrypt from 'bcryptjs';
import { loadEmployeeMetadata, saveEmployeeMetadata, restoreEmployeeMetadataFromDb } from '../utils/metadataHelper.js';
import { cashierShifts, syncShiftBalances, ensureShiftsInitialized, hydrateBillingShiftsFromDb, reloadBillingShiftsFromDb, persistCashierShifts } from './billing.js';
import { addPayrollJournalVoucher } from './finance.js';
import { isHardResetActive } from '../utils/resetState.js';
import { HR_STATE_KEYS, loadPersistedArray, savePersistedArray, loadPersistedObject, savePersistedObject, clearPersistedKey } from '../utils/hrStateStore.js';

const __hrFilename = fileURLToPath(import.meta.url);
const __hrDirname = path.dirname(__hrFilename);
const BUNDLED_SHIFT_DEFS_PATH = path.resolve(__hrDirname, '../../shift_definitions_config.json');
const USER_DATA_SHIFT_DEFS_PATH = process.env.USER_DATA_DIR
  ? path.join(process.env.USER_DATA_DIR, 'shift_definitions_config.json')
  : null;
const BUNDLED_PORTFOLIOS_PATH = path.resolve(__hrDirname, '../../role_portfolios_config.json');
const USER_DATA_PORTFOLIOS_PATH = process.env.USER_DATA_DIR
  ? path.join(process.env.USER_DATA_DIR, 'role_portfolios_config.json')
  : null;

export let configuredRolePortfolios: Record<string, string[]> = {};

function readRolePortfoliosFromDisk(): Record<string, string[]> | null {
  for (const p of [USER_DATA_PORTFOLIOS_PATH, BUNDLED_PORTFOLIOS_PATH]) {
    if (!p) continue;
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch (_) {}
  }
  return null;
}

export function persistRolePortfolios(): void {
  if (!configuredRolePortfolios || Object.keys(configuredRolePortfolios).length === 0) return;
  const snapshot = { ...configuredRolePortfolios };
  savePersistedObject(HR_STATE_KEYS.ROLE_PORTFOLIOS, snapshot).catch(() => {});
  const serialized = JSON.stringify(snapshot, null, 2);
  for (const p of [USER_DATA_PORTFOLIOS_PATH, BUNDLED_PORTFOLIOS_PATH]) {
    if (!p) continue;
    try {
      fs.writeFileSync(p, serialized, 'utf8');
    } catch (_) {}
  }
}

function readShiftDefsFromDisk(): any[] | null {
  for (const p of [USER_DATA_SHIFT_DEFS_PATH, BUNDLED_SHIFT_DEFS_PATH]) {
    if (!p) continue;
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
  }
  return null;
}

export function persistConfiguredShiftDefinitions(): void {
  const snapshot = [...configuredRosterShifts];
  savePersistedArray(HR_STATE_KEYS.ROSTER_SHIFT_DEFINITIONS, snapshot).catch(() => {});
  const serialized = JSON.stringify(snapshot, null, 2);
  for (const p of [USER_DATA_SHIFT_DEFS_PATH, BUNDLED_SHIFT_DEFS_PATH]) {
    if (!p) continue;
    try {
      fs.writeFileSync(p, serialized, 'utf8');
    } catch (_) {
      // Read-only asar/app directory inside packaged Electron is expected; USER_DATA_DIR + DB persist it
    }
  }
}

const router = Router();

let hrStateHydrated = false;
let hrStateHydrationPromise: Promise<void> | null = null;

export async function hydrateHRStateFromDb(forceReload = false): Promise<void> {
  if (hrStateHydrated && !forceReload) return;
  if (forceReload) {
    hrStateHydrated = false;
    hrStateHydrationPromise = null;
  }
  if (!hrStateHydrationPromise) {
    hrStateHydrationPromise = (async () => {
      const [savedAttendance, savedRoster, savedShiftDefs, savedRolePortfolios, savedTimesheets, savedLeaves, savedAppraisals] = await Promise.all([
        loadPersistedArray(HR_STATE_KEYS.ATTENDANCE_LOGS),
        loadPersistedArray(HR_STATE_KEYS.ROSTER_SHIFTS),
        loadPersistedArray(HR_STATE_KEYS.ROSTER_SHIFT_DEFINITIONS),
        loadPersistedObject<Record<string, string[]>>(HR_STATE_KEYS.ROLE_PORTFOLIOS),
        loadPersistedArray(HR_STATE_KEYS.TIMESHEETS),
        loadPersistedArray(HR_STATE_KEYS.LEAVE_REQUESTS),
        loadPersistedArray(HR_STATE_KEYS.APPRAISALS),
        forceReload ? reloadBillingShiftsFromDb() : hydrateBillingShiftsFromDb(),
        restoreEmployeeMetadataFromDb(),
      ]);
      if (savedRolePortfolios && Object.keys(savedRolePortfolios).length > 0) {
        configuredRolePortfolios = savedRolePortfolios;
      } else {
        const diskPortfolios = readRolePortfoliosFromDisk();
        if (diskPortfolios && Object.keys(diskPortfolios).length > 0) {
          configuredRolePortfolios = diskPortfolios;
          savePersistedObject(HR_STATE_KEYS.ROLE_PORTFOLIOS, configuredRolePortfolios).catch(() => {});
        }
      }
      if (savedShiftDefs && savedShiftDefs.length > 0) {
        configuredRosterShifts.splice(0, configuredRosterShifts.length, ...savedShiftDefs);
      } else {
        const diskShiftDefs = readShiftDefsFromDisk();
        if (diskShiftDefs && diskShiftDefs.length > 0) {
          configuredRosterShifts.splice(0, configuredRosterShifts.length, ...diskShiftDefs);
          savePersistedArray(HR_STATE_KEYS.ROSTER_SHIFT_DEFINITIONS, configuredRosterShifts).catch(() => {});
        }
      }
      if (savedAttendance) {
        attendanceLogs.splice(0, attendanceLogs.length, ...savedAttendance);
      } else if (forceReload) {
        attendanceLogs.length = 0;
      }
      if (savedRoster) {
        rosterShifts.splice(0, rosterShifts.length, ...savedRoster);
      } else if (forceReload) {
        rosterShifts.length = 0;
      }
      if (savedTimesheets) {
        timesheets.splice(0, timesheets.length, ...savedTimesheets);
      } else if (forceReload) {
        timesheets.length = 0;
      }
      if (savedLeaves) {
        leaveRequests.splice(0, leaveRequests.length, ...savedLeaves);
      } else if (forceReload) {
        leaveRequests.length = 0;
      }
      if (savedAppraisals) {
        appraisals.splice(0, appraisals.length, ...savedAppraisals);
      } else if (forceReload) {
        appraisals.length = 0;
      }
      hrStateHydrated = true;
    })().finally(() => {
      hrStateHydrationPromise = null;
    });
  }
  await hrStateHydrationPromise;
}

export async function reloadHRStateFromDb(): Promise<void> {
  await hydrateHRStateFromDb(true);
}

function persistAttendanceLogs(): void {
  savePersistedArray(HR_STATE_KEYS.ATTENDANCE_LOGS, attendanceLogs).catch(() => {});
}

function persistRosterShifts(): void {
  savePersistedArray(HR_STATE_KEYS.ROSTER_SHIFTS, rosterShifts).catch(() => {});
}

function persistTimesheets(): void {
  savePersistedArray(HR_STATE_KEYS.TIMESHEETS, timesheets).catch(() => {});
}

function persistLeaveRequests(): void {
  savePersistedArray(HR_STATE_KEYS.LEAVE_REQUESTS, leaveRequests).catch(() => {});
}

router.use(async (_req, _res, next) => {
  await hydrateHRStateFromDb();
  enforcePerStaffAutoClockOutAndRollover();
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// STATE STORES (Mock Database)
// ─────────────────────────────────────────────────────────────────────────────

export const employees: any[] = [];

export const getHREmployees = () => employees;

let vacancies: any[] = [];

let rosterShifts: any[] = [];

const todayIso = new Date().toISOString().slice(0, 10);
const yesterdayIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

let attendanceLogs: any[] = [];

let leaveRequests: any[] = [];

let appraisals: any[] = [];

let cpdCourses: any[] = [
  {
    id: 'CPD-01',
    name: 'Advanced Infection Prevention & Control (IPC)',
    category: 'MANDATORY',
    provider: 'National Centre for Disease Control (NCDC)',
    credits: 10,
    durationHours: 16,
    targetAudience: 'All Clinical Staff & Ward Orderlies',
    deliveryMode: 'HYBRID',
    passingScore: 80,
    renewalMonths: 12,
    completedCount: 42,
    totalEnrolled: 48,
    nextDueDate: '2026-10-15',
    status: 'ACTIVE',
    description: 'Comprehensive aseptic techniques, barrier nursing, sterilization validation, antimicrobial surface decontamination, and outbreak containment.'
  },
  {
    id: 'CPD-02',
    name: 'Basic Life Support (BLS) & CPR Certification',
    category: 'MANDATORY',
    provider: 'American Heart Association (AHA) / Resuscitation Council',
    credits: 5,
    durationHours: 8,
    targetAudience: 'All Medical, Nursing, and Allied Staff',
    deliveryMode: 'PRACTICAL_SIMULATION',
    passingScore: 85,
    renewalMonths: 24,
    completedCount: 89,
    totalEnrolled: 92,
    nextDueDate: '2026-12-31',
    status: 'ACTIVE',
    description: 'High-quality CPR for adults, children, and infants, bag-valve-mask ventilation, automated external defibrillator (AED) usage, and foreign-body airway obstruction management.'
  },
  {
    id: 'CPD-03',
    name: 'Advanced Cardiovascular Life Support (ACLS)',
    category: 'CLINICAL_CME',
    provider: 'Nigerian Cardiac Society & AHA',
    credits: 15,
    durationHours: 24,
    targetAudience: 'Physicians, Anaesthetists, ICU & Emergency Nurses',
    deliveryMode: 'PRACTICAL_SIMULATION',
    passingScore: 85,
    renewalMonths: 24,
    completedCount: 28,
    totalEnrolled: 30,
    nextDueDate: '2026-11-20',
    status: 'ACTIVE',
    description: 'Advanced airway management, pharmacology, ECG rhythm interpretation, electrical cardioversion, pacing, and systemic post-cardiac arrest care.'
  },
  {
    id: 'CPD-04',
    name: 'Neonatal Resuscitation Program (NRP)',
    category: 'MANDATORY',
    provider: 'Pediatric Association of Nigeria (PAN)',
    credits: 10,
    durationHours: 12,
    targetAudience: 'Obstetricians, Pediatricians, Midwives & Labor Ward Nurses',
    deliveryMode: 'PRACTICAL_SIMULATION',
    passingScore: 80,
    renewalMonths: 24,
    completedCount: 34,
    totalEnrolled: 36,
    nextDueDate: '2026-11-05',
    status: 'ACTIVE',
    description: 'Evidence-based protocol for resuscitating newborns in the delivery room, positive pressure ventilation, chest compressions, and umbilical vein catheterization.'
  },
  {
    id: 'CPD-05',
    name: 'Safe Blood Transfusion & Hemovigilance Standards',
    category: 'CLINICAL_CME',
    provider: 'National Blood Transfusion Commission (NBTC)',
    credits: 8,
    durationHours: 10,
    targetAudience: 'Laboratory Scientists, Clinicians & Transfusion Nurses',
    deliveryMode: 'WORKSHOP',
    passingScore: 75,
    renewalMonths: 12,
    completedCount: 39,
    totalEnrolled: 44,
    nextDueDate: '2026-09-30',
    status: 'ACTIVE',
    description: 'Cross-matching protocols, acute hemolytic reaction management, cold chain integrity, donor screening algorithms, and hemovigilance incident reporting.'
  },
  {
    id: 'CPD-06',
    name: 'Medical Ethics, Confidentiality & Patient Rights (MDCN Module)',
    category: 'ETHICS_LEGAL',
    provider: 'Medical & Dental Council of Nigeria (MDCN)',
    credits: 10,
    durationHours: 12,
    targetAudience: 'All Medical Doctors, Pharmacists, Nurses & Admin Officers',
    deliveryMode: 'E_LEARNING',
    passingScore: 75,
    renewalMonths: 12,
    completedCount: 45,
    totalEnrolled: 48,
    nextDueDate: '2026-12-15',
    status: 'ACTIVE',
    description: 'Informed consent, NDPR / HIPAA patient data confidentiality, medical malpractice liability avoidance, bioethics in end-of-life care, and statutory disclosure.'
  },
  {
    id: 'CPD-07',
    name: 'Antimicrobial Stewardship & Rational Prescribing',
    category: 'CLINICAL_CME',
    provider: 'Clinical Pharmacy Association of Nigeria & WHO AFRO',
    credits: 8,
    durationHours: 10,
    targetAudience: 'Prescribing Physicians, Clinical Pharmacists, Lab Microbiologists',
    deliveryMode: 'HYBRID',
    passingScore: 80,
    renewalMonths: 12,
    completedCount: 31,
    totalEnrolled: 35,
    nextDueDate: '2026-10-30',
    status: 'ACTIVE',
    description: 'Combating multidrug-resistant hospital pathogens, WHO AWaRe antibiotic framework, hospital antibiogram surveillance, and surgical antibiotic prophylaxis timing.'
  },
  {
    id: 'CPD-08',
    name: 'Emergency Triage Assessment and Treatment (ETAT+)',
    category: 'CLINICAL_CME',
    provider: 'West African College of Physicians (WACP)',
    credits: 12,
    durationHours: 18,
    targetAudience: 'A&E Clinicians, Emergency Nurses & Paramedics',
    deliveryMode: 'WORKSHOP',
    passingScore: 80,
    renewalMonths: 24,
    completedCount: 26,
    totalEnrolled: 28,
    nextDueDate: '2026-12-05',
    status: 'ACTIVE',
    description: 'Rapid identification of emergency and priority signs in acutely ill patients, airway support, shock resuscitation, and rapid triage triage algorithms.'
  },
  {
    id: 'CPD-09',
    name: 'Healthcare Leadership, Supervisory Skills & Clinical Audit',
    category: 'LEADERSHIP',
    provider: 'Institute of Health Service Administrators (IHSAN)',
    credits: 10,
    durationHours: 14,
    targetAudience: 'Heads of Department, Unit Leads, Matrons & Supervisors',
    deliveryMode: 'WORKSHOP',
    passingScore: 75,
    renewalMonths: 24,
    completedCount: 22,
    totalEnrolled: 25,
    nextDueDate: '2026-11-30',
    status: 'ACTIVE',
    description: 'Clinical governance, root cause analysis, shift roster optimization, performance appraisal coaching, and conflict de-escalation.'
  }
];

let cpdRecords: any[] = [
  {
    id: 'REC-001',
    staffId: 'EMP-001',
    staffName: 'Dr. Amina Bello',
    designation: 'Chief Medical Director',
    department: 'Executive Administration',
    courseId: 'CPD-01',
    courseName: 'Advanced Infection Prevention & Control (IPC)',
    creditsEarned: 10,
    completionDate: '2026-04-12',
    expiryDate: '2027-04-12',
    certificateNo: 'NCDC-IPC-2026-9041',
    scorePercent: 96,
    status: 'VALID',
    accreditationBody: 'NCDC / MDCN',
    verifiedBy: 'Dr. Amina Bello (CMD)'
  },
  {
    id: 'REC-002',
    staffId: 'EMP-001',
    staffName: 'Dr. Amina Bello',
    designation: 'Chief Medical Director',
    department: 'Executive Administration',
    courseId: 'CPD-06',
    courseName: 'Medical Ethics, Confidentiality & Patient Rights',
    creditsEarned: 10,
    completionDate: '2026-05-10',
    expiryDate: '2027-05-10',
    certificateNo: 'MDCN-ETH-2026-4412',
    scorePercent: 98,
    status: 'VALID',
    accreditationBody: 'Medical & Dental Council of Nigeria (MDCN)',
    verifiedBy: 'Hospital Ethics Board'
  },
  {
    id: 'REC-003',
    staffId: 'EMP-002',
    staffName: 'Dr. Emeka Okafor',
    designation: 'Consultant Cardiologist',
    department: 'Cardiology & Internal Medicine',
    courseId: 'CPD-03',
    courseName: 'Advanced Cardiovascular Life Support (ACLS)',
    creditsEarned: 15,
    completionDate: '2026-03-20',
    expiryDate: '2028-03-20',
    certificateNo: 'AHA-ACLS-2026-0192',
    scorePercent: 95,
    status: 'VALID',
    accreditationBody: 'AHA / Nigerian Cardiac Society',
    verifiedBy: 'Dr. Amina Bello'
  },
  {
    id: 'REC-004',
    staffId: 'EMP-003',
    staffName: 'Nurse Chioma Adeleke',
    designation: 'Chief Nursing Officer',
    department: 'Nursing Services',
    courseId: 'CPD-02',
    courseName: 'Basic Life Support (BLS) & CPR Certification',
    creditsEarned: 5,
    completionDate: '2026-01-15',
    expiryDate: '2028-01-15',
    certificateNo: 'RC-BLS-2026-7781',
    scorePercent: 92,
    status: 'VALID',
    accreditationBody: 'Resuscitation Council / NMCN',
    verifiedBy: 'Matron Chioma Adeleke'
  },
  {
    id: 'REC-005',
    staffId: 'EMP-004',
    staffName: 'Pharm. Ibrahim Yusuf',
    designation: 'Head of Pharmacy',
    department: 'Pharmacy & Therapeutics',
    courseId: 'CPD-07',
    courseName: 'Antimicrobial Stewardship & Rational Prescribing',
    creditsEarned: 8,
    completionDate: '2026-02-28',
    expiryDate: '2027-02-28',
    certificateNo: 'PCN-AMS-2026-3390',
    scorePercent: 90,
    status: 'VALID',
    accreditationBody: 'Pharmacists Council of Nigeria (PCN)',
    verifiedBy: 'Dr. Amina Bello'
  },
  {
    id: 'REC-006',
    staffId: 'EMP-005',
    staffName: 'Mrs. Funke Akindele',
    designation: 'Revenue Lead',
    department: 'Finance & Accounts',
    courseId: 'CPD-09',
    courseName: 'Healthcare Leadership, Supervisory Skills & Clinical Audit',
    creditsEarned: 10,
    completionDate: '2026-05-02',
    expiryDate: '2028-05-02',
    certificateNo: 'IHSAN-LDR-2026-1120',
    scorePercent: 88,
    status: 'VALID',
    accreditationBody: 'IHSAN',
    verifiedBy: 'Tunde Fashola (Admin)'
  },
  {
    id: 'REC-007',
    staffId: 'EMP-006',
    staffName: 'Dr. Zainab Ahmed',
    designation: 'Consultant Obstetrician',
    department: 'Obstetrics & Gynaecology',
    courseId: 'CPD-04',
    courseName: 'Neonatal Resuscitation Program (NRP)',
    creditsEarned: 10,
    completionDate: '2026-06-11',
    expiryDate: '2028-06-11',
    certificateNo: 'PAN-NRP-2026-5521',
    scorePercent: 94,
    status: 'VALID',
    accreditationBody: 'Pediatric Association of Nigeria',
    verifiedBy: 'Dr. Amina Bello'
  }
];

let payrollHistory: any[] = [
  { id: 'PAY-001', payPeriod: 'June 2026', totalGross: 14200000, deductions: 1850000, netPaid: 12350000, status: 'DISBURSED', processedAt: '2026-06-28', signedByBishop: true, bishopSignatureDate: '2026-06-28', bishopSealApplied: true }
];

// ─── EPISCOPAL WORKFLOW DATA STORES ───────────────────────────────────────────

let adminTimesheets: any[] = [];

let bishopAuditLog: any[] = [
  {
    id: 'BAL-001',
    type: 'PAYROLL_SIGNED',
    referenceId: 'PAY-001',
    title: 'Payroll for June 2026 — Episcopal Seal Applied',
    decidedBy: 'Bishop',
    decisionDate: '2026-06-28',
    action: 'APPROVED',
    amount: 12350000,
    remarks: 'All staff salaries verified and authorized for disbursement.'
  },
  {
    id: 'BAL-002',
    type: 'TIMESHEET_APPROVED',
    referenceId: 'TS-002',
    title: 'Admin Timesheet — May 2026 Approved',
    decidedBy: 'Bishop',
    decisionDate: '2026-05-31',
    action: 'APPROVED',
    amount: null,
    remarks: 'Excellent service delivery for May. Well done.'
  },
  {
    id: 'BAL-003',
    type: 'PROJECT_APPROVED',
    referenceId: 'REQ-006',
    title: 'Advanced MRI Imaging Unit Procurement — Cleared',
    decidedBy: 'Bishop',
    decisionDate: '2026-07-14',
    action: 'APPROVED',
    amount: 85000000,
    remarks: 'Critical diagnostic equipment. Approved subject to procurement committee oversight.'
  }
];

let governanceRisks: any[] = [
  { id: 'HRK-01', category: 'COMPLIANCE', title: 'Expired professional practice license risk', impact: 'HIGH', likelihood: 'MEDIUM', mitigation: 'Automated 30-day dashboard notifications & auto-suspension triggers', status: 'ACTIVE' },
  { id: 'HRK-02', category: 'SUCCESSION', title: 'Single Consultant dependency in Pediatric ICU', impact: 'CRITICAL', likelihood: 'HIGH', mitigation: 'Approved locum consultants framework', status: 'ACTIVE' }
];

// ─────────────────────────────────────────────────────────────────────────────
// §19.1 - EMPLOYEE RECORDS, VACANCIES & CREDENTIALING - Updated
// ─────────────────────────────────────────────────────────────────────────────

export const getLiveEmployeesList = async (): Promise<any[]> => {
  try {
    const dbStaff = await prisma.staff.findMany({
      include: { user: true }
    });

    const meta = loadEmployeeMetadata();
    const list = [...employees];

    for (const s of dbStaff) {
      const index = list.findIndex(e => e.id === s.employeeId);
      const m = meta[s.employeeId];

      const roleStr = `${s.designation || ''} ${m?.designation || ''}`.toLowerCase();
      const defaultHierarchyLevel =
        roleStr.includes('bishop') || roleStr.includes('patron') ? 1 :
        roleStr.includes('administrator') || roleStr.includes('admin') || roleStr.includes('medical director') || roleStr.includes('cmd') ? 2 :
        (m?.unitLeadershipRole === 'UNIT_LEAD' || roleStr.includes('director') || roleStr.includes('chief') || roleStr.includes('head')) ? 3 :
        (m?.unitLeadershipRole === 'DEPUTY_LEAD' || roleStr.includes('senior') || roleStr.includes('lead') || roleStr.includes('supervisor') || roleStr.includes('consultant')) ? 4 : 5;
      const defaultApprovalTier =
        defaultHierarchyLevel === 1 ? 'TIER_5_BOARD' :
        defaultHierarchyLevel === 2 ? 'TIER_4_EXECUTIVE' :
        defaultHierarchyLevel === 3 ? 'TIER_3_ADMIN' :
        defaultHierarchyLevel === 4 ? 'TIER_2_FINANCE' : 'TIER_1_CLINICAL';

      const mappedEmp = {
        id: s.employeeId,
        firstName: s.firstName,
        lastName: s.lastName,
        email: s.user?.email || '',
        phone: m?.phone || '080-0000-0000',
        role: s.designation || 'Staff',
        department: s.department || '',
        unit: m?.unit || list[index]?.unit || s.department || 'General Operations',
        status: m?.status || (s.isActive ? 'ACTIVE' : 'INACTIVE'),
        salaryGrade: m?.salaryGrade || 'L8-Step 1',
        baseSalary: m?.baseSalary || 120000,
        bankName: m?.bankName || 'Access Bank',
        accountNo: m?.accountNo || '0000000000',
        licenseNo: s.licenseNumber || 'N/A',
        licenseExpiry: m?.licenseExpiry || '2099-12-31',
        fundingSource: m?.fundingSource || 'HOSPITAL_FUNDED',
        donorProgramme: m?.donorProgramme || undefined,
        pensionPin: m?.pensionPin || list[index]?.pensionPin || 'PEN1009849201 (Stanbic IBTC)',
        taxId: m?.taxId || list[index]?.taxId || 'TIN-BEN-2026-9941',
        designation: m?.designation || s.designation || list[index]?.designation || list[index]?.role || 'Staff',
        unitLeadershipRole: m?.unitLeadershipRole || list[index]?.unitLeadershipRole || 'NONE',
        supervisorId: m?.supervisorId !== undefined ? m.supervisorId : (list[index]?.supervisorId ?? null),
        supervisorName: m?.supervisorName !== undefined ? m.supervisorName : (list[index]?.supervisorName ?? null),
        supervisorRole: m?.supervisorRole !== undefined ? m.supervisorRole : (list[index]?.supervisorRole ?? null),
        supervisorEmail: m?.supervisorEmail !== undefined ? m.supervisorEmail : (list[index]?.supervisorEmail ?? null),
        secondarySupervisorId: m?.secondarySupervisorId !== undefined ? m.secondarySupervisorId : (list[index]?.secondarySupervisorId ?? null),
        secondarySupervisorName: m?.secondarySupervisorName !== undefined ? m.secondarySupervisorName : (list[index]?.secondarySupervisorName ?? null),
        hierarchyLevel: m?.hierarchyLevel !== undefined ? Number(m.hierarchyLevel) : (list[index]?.hierarchyLevel ?? defaultHierarchyLevel),
        approvalTier: m?.approvalTier || list[index]?.approvalTier || defaultApprovalTier,
        employmentType: m?.employmentType || 'PERMANENT',
        postingEndDate: m?.postingEndDate || '',
        excludeFromPayroll: Boolean(m?.excludeFromPayroll),
        institutionName: m?.institutionName || '',
        isPostingExpired: Boolean(m?.postingEndDate && new Date().toISOString().slice(0, 10) > String(m.postingEndDate)),
        profilePicture: s.user?.profilePicture || undefined,
        queries: m?.queries || []
      };

      if (index !== -1) {
        list[index] = {
          ...list[index],
          ...mappedEmp,
          phone: m?.phone || list[index].phone || mappedEmp.phone,
          status: m?.status || list[index].status || mappedEmp.status,
          salaryGrade: m?.salaryGrade || list[index].salaryGrade || mappedEmp.salaryGrade,
          baseSalary: m?.baseSalary !== undefined ? m.baseSalary : (list[index].baseSalary ?? mappedEmp.baseSalary),
          bankName: m?.bankName || list[index].bankName || mappedEmp.bankName,
          accountNo: m?.accountNo || list[index].accountNo || mappedEmp.accountNo,
          licenseExpiry: m?.licenseExpiry || list[index].licenseExpiry || mappedEmp.licenseExpiry,
          fundingSource: m?.fundingSource || list[index].fundingSource || mappedEmp.fundingSource,
          donorProgramme: m?.donorProgramme || list[index].donorProgramme || undefined,
          pensionPin: m?.pensionPin || list[index].pensionPin || mappedEmp.pensionPin,
          taxId: m?.taxId || list[index].taxId || mappedEmp.taxId,
          designation: m?.designation || list[index].designation || mappedEmp.designation,
          unitLeadershipRole: m?.unitLeadershipRole || list[index].unitLeadershipRole || 'NONE',
          employmentType: m?.employmentType || list[index].employmentType || 'PERMANENT',
          postingEndDate: m?.postingEndDate !== undefined ? m.postingEndDate : (list[index].postingEndDate || ''),
          excludeFromPayroll: m?.excludeFromPayroll !== undefined ? Boolean(m.excludeFromPayroll) : Boolean(list[index].excludeFromPayroll),
          institutionName: m?.institutionName !== undefined ? m.institutionName : (list[index].institutionName || ''),
          isPostingExpired: Boolean((m?.postingEndDate || list[index].postingEndDate) && new Date().toISOString().slice(0, 10) > String(m?.postingEndDate || list[index].postingEndDate)),
          profilePicture: s.user?.profilePicture || list[index].profilePicture || undefined,
          queries: m?.queries || list[index].queries || []
        };
      } else {
        list.push(mappedEmp);
      }
    }
    return list;
  } catch (err) {
    return employees;
  }
};

router.get('/employees', async (req: Request, res: Response) => {
  try {
    await autoSyncOrganogramFromUnitLeads({ preserveExisting: true }).catch(() => {});
    const list = await getLiveEmployeesList();
    res.json({ success: true, data: list, total: list.length });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch employees' });
  }
});

const mapJobRoleToSystemRole = (jobRole: string): string => {
  const r = jobRole?.trim().toLowerCase() || '';
  if (r.includes('doctor') || r.includes('pathologist') || r.includes('radiologist') || r.includes('physiotherapist')) return 'DOCTOR';
  if (r.includes('nurse')) return 'NURSE';
  if (r.includes('pharmacist')) return 'PHARMACIST';
  if (r.includes('lab') || r.includes('technician')) return 'LAB_TECHNICIAN';
  if (r.includes('receptionist') || r.includes('record officer')) return 'RECEPTIONIST';
  if (r.includes('admin')) return 'ADMIN';
  if (r.includes('super')) return 'SUPER_ADMIN';
  return 'STAFF';
};

type UnitLeadershipRole = 'NONE' | 'UNIT_LEAD' | 'DEPUTY_LEAD';

function normalizeUnitLeadershipRole(val?: any): UnitLeadershipRole {
  const upper = String(val || 'NONE').toUpperCase().trim();
  if (upper === 'UNIT_LEAD' || upper === 'LEAD' || upper === 'HOD') return 'UNIT_LEAD';
  if (upper === 'DEPUTY_LEAD' || upper === 'DEPUTY') return 'DEPUTY_LEAD';
  return 'NONE';
}

function normalizeRoleGroupForLeadership(roleVal?: any, desigVal?: any): string {
  const combined = `${roleVal || ''} ${desigVal || ''}`.toLowerCase();
  if (combined.includes('nurse') || combined.includes('matron') || combined.includes('midwif') || combined.includes('nursing')) return 'Nurse';
  if (combined.includes('doctor') || combined.includes('physician') || combined.includes('surgeon') || combined.includes('consultant') || combined.includes('registrar') || combined.includes('medical officer') || combined.includes('house officer')) return 'Doctor';
  if (combined.includes('pharmac')) return 'Pharmacist';
  if (combined.includes('lab') || combined.includes('patholog') || combined.includes('scientist')) return 'Lab Scientist';
  if (combined.includes('radiolog') || combined.includes('radiograph') || combined.includes('sonograph')) return 'Radiologist';
  if (combined.includes('physio') || combined.includes('rehab')) return 'Physiotherapist';
  if (combined.includes('cashier') || combined.includes('treasury') || combined.includes('billing')) return 'Cashier';
  if (combined.includes('record') || combined.includes('reception') || combined.includes('front desk') || combined.includes('him')) return 'Record Officer';
  if (combined.includes('insurance') || combined.includes('hmo') || combined.includes('nhia')) return 'Insurance Officer';
  if (combined.includes('accountant') || combined.includes('finance') || combined.includes('cfo') || combined.includes('bursar')) return 'Accountant';
  if (combined.includes('audit')) return 'Auditor';
  if (combined.includes('mortician') || combined.includes('mortuary')) return 'Mortician';
  if (combined.includes('bishop')) return 'Bishop';
  if (combined.includes('admin')) return 'Admin';
  return String(roleVal || desigVal || 'Staff').trim();
}

async function checkAndResolveUnitLeadership(params: {
  staffRole: string;
  designation?: string;
  department: string;
  requestedRole: UnitLeadershipRole;
  excludeEmpIds: string[];
  confirmSwap: boolean;
}) {
  const { staffRole, designation, department, requestedRole, excludeEmpIds, confirmSwap } = params;
  const targetRoleGroup = normalizeRoleGroupForLeadership(staffRole, designation);
  if (requestedRole === 'NONE' || !targetRoleGroup) {
    return { conflict: null, swappedFrom: null };
  }

  const excluded = new Set(excludeEmpIds.filter(Boolean).map(id => id.toLowerCase()));
  const meta = loadEmployeeMetadata();
  const dbStaff = await prisma.staff.findMany({ where: { isActive: true }, include: { user: true } });

  const inactiveStatuses = new Set(['INACTIVE', 'RESIGNED', 'TERMINATED', 'DECEASED', 'TRANSFERRED', 'SUSPENDED']);
  let conflictHolder: { id: string; name: string; designation: string; department: string } | null = null;

  const extractNursingWardKey = (deptStr?: string | null, desigStr?: string | null): string => {
    const hay = `${deptStr || ''} ${desigStr || ''}`.toLowerCase();
    const groups: Array<[string, string[]]> = [
      ['maternity', ['maternity', 'labour', 'labor', 'anc', 'antenatal', 'postnatal', 'obstetric']],
      ['medical_ward', ['medical ward', 'general medicine', 'medical']],
      ['surgical_ward', ['surgical ward', 'surgery', 'surgical']],
      ['opd', ['opd', 'outpatient', 'triage']],
      ['theatre', ['theatre', 'theater', 'operating', 'pacu']],
      ['emergency', ['emergency', 'a&e', 'trauma', 'resuscitation']],
      ['paediatric', ['paediatric', 'pediatric', 'paed', 'peds']],
      ['icu', ['icu', 'intensive care']],
      ['private', ['private', 'vip']],
      ['immunization', ['immunization', 'epi']],
      ['tb_art', ['tb-dots', 'art clinic', 'hiv']],
    ];
    for (const [key, kws] of groups) {
      if (kws.some((kw) => hay.includes(kw))) return key;
    }
    return '';
  };

  const targetWardKey =
    requestedRole === 'DEPUTY_LEAD' && targetRoleGroup.toLowerCase() === 'nursing'
      ? extractNursingWardKey(department, designation)
      : '';

  for (const s of dbStaff) {
    if (excluded.has(s.employeeId.toLowerCase())) continue;
    const m = meta[s.employeeId];
    const empStatus = String(m?.status || 'ACTIVE').toUpperCase();
    if (inactiveStatuses.has(empStatus)) continue;
    const empRoleGroup = normalizeRoleGroupForLeadership(s.user?.role || m?.role, m?.designation || s.designation);
    if (empRoleGroup.toLowerCase() !== targetRoleGroup.toLowerCase()) continue;
    if (normalizeUnitLeadershipRole(m?.unitLeadershipRole) === requestedRole) {
      // For Nursing DEPUTY_LEAD (Ward / Sub-Unit Heads), allow multiple ward heads across different wards
      // (Maternity, Medical Ward, Surgical Ward, OPD, Theatre, etc.) — only conflict on the SAME ward.
      if (requestedRole === 'DEPUTY_LEAD' && targetRoleGroup.toLowerCase() === 'nursing') {
        const holderWardKey = extractNursingWardKey(m?.department || s.department, m?.designation || s.designation);
        if (!targetWardKey || !holderWardKey || targetWardKey !== holderWardKey) {
          continue;
        }
      }
      conflictHolder = {
        id: s.employeeId,
        name: `${s.firstName} ${s.lastName}`.trim(),
        designation: m?.designation || s.designation || 'Staff',
        department: `${targetRoleGroup} Role (${s.department || department || 'Hospital'})`,
      };
      break;
    }
  }

  if (!conflictHolder) {
    return { conflict: null, swappedFrom: null };
  }

  const roleLabel = requestedRole === 'UNIT_LEAD' ? 'Unit / Department Lead' : 'Deputy Unit Lead';
  if (!confirmSwap) {
    return {
      conflict: {
        ...conflictHolder,
        conflictRole: requestedRole,
        roleLabel,
        message: `${conflictHolder.name} (${conflictHolder.id}) is currently assigned as ${roleLabel} for the ${targetRoleGroup} role. Confirm to swap leadership to this staff member.`,
      },
      swappedFrom: null,
    };
  }

  // Perform swap: demote previous holder to NONE
  if (meta[conflictHolder.id]) {
    meta[conflictHolder.id].unitLeadershipRole = 'NONE';
  } else {
    meta[conflictHolder.id] = { id: conflictHolder.id, unitLeadershipRole: 'NONE' };
  }
  saveEmployeeMetadata(meta);
  const inMemIdx = employees.findIndex(e => e.id === conflictHolder!.id);
  if (inMemIdx !== -1) {
    employees[inMemIdx].unitLeadershipRole = 'NONE';
  }

  return { conflict: null, swappedFrom: conflictHolder };
}

router.post('/employees', async (req: Request, res: Response) => {
  try {
    let empId = req.body.id;
    if (!empId) {
      empId = `EMP-${String(employees.length + 1).padStart(3, '0')}`;
    }

    const requestedLeadership = normalizeUnitLeadershipRole(req.body.unitLeadershipRole);
    const leadershipCheck = await checkAndResolveUnitLeadership({
      staffRole: req.body.role || '',
      designation: req.body.designation || '',
      department: req.body.department || '',
      requestedRole: requestedLeadership,
      excludeEmpIds: [empId],
      confirmSwap: Boolean(req.body.confirmSwapLeadership),
    });
    if (leadershipCheck.conflict) {
      return res.status(409).json({
        success: false,
        code: 'LEADERSHIP_CONFLICT',
        currentHolder: leadershipCheck.conflict,
        message: leadershipCheck.conflict.message,
      });
    }

    const existingEmp = await prisma.staff.findUnique({ where: { employeeId: empId } });
    if (existingEmp) {
      return res.status(400).json({ success: false, message: 'Staff ID / Employee ID is already registered' });
    }

    const existingUser = await prisma.user.findUnique({ where: { username: empId } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Username matching this Staff ID is already taken' });
    }

    if (req.body.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: req.body.email } });
      if (existingEmail) {
        return res.status(400).json({ success: false, message: 'Email address is already registered' });
      }
    }

    const systemRole = mapJobRoleToSystemRole(req.body.role);
    const hashedPassword = bcrypt.hashSync(empId, 12);

    await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          username: empId,
          email: req.body.email,
          passwordHash: hashedPassword,
          isTemporaryPassword: true,
          isActive: true,
          role: systemRole as any,
          profilePicture: req.body.profilePicture || null,
        },
      });

      await tx.staff.create({
        data: {
          userId: newUser.id,
          employeeId: empId,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          department: req.body.department,
          designation: req.body.role,
          specialization: req.body.specialization || null,
          licenseNumber: req.body.licenseNo || null,
          isActive: true,
        },
      });

      if (req.body.phone) {
        const cleanPhone = String(req.body.phone).trim();
        await tx.$executeRawUnsafe(`UPDATE users SET phone = $1 WHERE id = $2`, cleanPhone, newUser.id).catch(() => {});
        await tx.$executeRawUnsafe(`UPDATE staff SET phone = $1 WHERE "userId" = $2`, cleanPhone, newUser.id).catch(() => {});
      }

      const roleObj = await tx.role.findFirst({
        where: { name: { equals: systemRole, mode: 'insensitive' } },
      });
      if (roleObj) {
        await tx.userRoleMapping.create({
          data: {
            userId: newUser.id,
            roleId: roleObj.id,
          },
        });
      }

      const deptObj = await tx.department.findFirst({
        where: {
          OR: [
            { name: { equals: req.body.department, mode: 'insensitive' } },
            { code: { equals: req.body.department, mode: 'insensitive' } },
          ],
        },
      });
      if (deptObj) {
        await tx.userDepartment.create({
          data: {
            userId: newUser.id,
            departmentId: deptObj.id,
          },
        });
      }
    });

    const meta = loadEmployeeMetadata();
    const empType = req.body.employmentType || 'PERMANENT';
    const isUnpaidDefault = ['STUDENT_CLINICAL_POSTING', 'NYSC_CORPS', 'SIWES_INTERN'].includes(empType);
    const excludePayroll = req.body.excludeFromPayroll !== undefined
      ? (req.body.excludeFromPayroll === true || req.body.excludeFromPayroll === 'true')
      : isUnpaidDefault;
    meta[empId] = {
      id: empId,
      phone: req.body.phone,
      salaryGrade: req.body.salaryGrade,
      baseSalary: req.body.baseSalary !== undefined && req.body.baseSalary !== '' ? Number(req.body.baseSalary) : (excludePayroll ? 0 : undefined),
      bankName: req.body.bankName,
      accountNo: req.body.accountNo,
      fundingSource: req.body.fundingSource,
      donorProgramme: req.body.donorProgramme,
      licenseExpiry: req.body.licenseExpiry,
      pensionPin: req.body.pensionPin,
      taxId: req.body.taxId,
      designation: req.body.designation || req.body.role,
      unitLeadershipRole: requestedLeadership,
      employmentType: empType,
      postingEndDate: req.body.postingEndDate || '',
      excludeFromPayroll: excludePayroll,
      institutionName: req.body.institutionName || '',
    };
    saveEmployeeMetadata(meta);

    const emp = {
      id: empId,
      ...req.body,
      status: 'ACTIVE',
      pensionPin: req.body.pensionPin || 'PEN1009849201 (Stanbic IBTC)',
      taxId: req.body.taxId || 'TIN-BEN-2026-9941',
      designation: req.body.designation || req.body.role || 'Staff',
      unitLeadershipRole: requestedLeadership,
    };
    employees.unshift(emp);
    // Auto-sync Organogram reporting lines from Unit Leads / Ward Heads
    const syncRes = await autoSyncOrganogramFromUnitLeads(
      requestedLeadership === 'UNIT_LEAD' || requestedLeadership === 'DEPUTY_LEAD'
        ? { onlyDepartment: emp.department || req.body.department, includeNursing: true }
        : { onlyEmployeeId: emp.id }
    ).catch(() => ({ updatedCount: 0, mappings: [] }));
    await logAudit({ userId: (req as any).user?.id, action: 'CREATE_EMPLOYEE_RECORD', resourceType: 'Employee', resourceId: emp.id, changes: emp });
    res.status(201).json({ success: true, data: emp, organogramSyncedCount: syncRes.updatedCount });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to create employee record' });
  }
});

router.put('/employees/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const newId = req.body.id || id;

    const staffObj = await prisma.staff.findUnique({
      where: { employeeId: id },
      include: { user: true },
    });

    const index = employees.findIndex(e => e.id === id);
    if (!staffObj && index === -1) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const existingMetaForLeadership = loadEmployeeMetadata()[id];
    const requestedLeadership = req.body.unitLeadershipRole !== undefined
      ? normalizeUnitLeadershipRole(req.body.unitLeadershipRole)
      : normalizeUnitLeadershipRole(existingMetaForLeadership?.unitLeadershipRole);
    const targetDepartment = req.body.department || staffObj?.department || '';
    const targetStaffRole = req.body.role || existingMetaForLeadership?.role || '';
    const targetDesignation = req.body.designation || staffObj?.designation || existingMetaForLeadership?.designation || '';

    const leadershipCheck = await checkAndResolveUnitLeadership({
      staffRole: targetStaffRole,
      designation: targetDesignation,
      department: targetDepartment,
      requestedRole: requestedLeadership,
      excludeEmpIds: [id, newId],
      confirmSwap: Boolean(req.body.confirmSwapLeadership),
    });
    if (leadershipCheck.conflict) {
      return res.status(409).json({
        success: false,
        code: 'LEADERSHIP_CONFLICT',
        currentHolder: leadershipCheck.conflict,
        message: leadershipCheck.conflict.message,
      });
    }

    if (newId !== id) {
      const existingEmp = await prisma.staff.findUnique({ where: { employeeId: newId } });
      if (existingEmp) {
        return res.status(400).json({ success: false, message: 'Staff ID / Employee ID is already registered' });
      }
      const existingUser = await prisma.user.findUnique({ where: { username: newId } });
      if (existingUser) {
        return res.status(400).json({ success: false, message: 'Username matching this Staff ID is already taken' });
      }
    }

    if (req.body.email && staffObj && staffObj.user && req.body.email !== staffObj.user.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: req.body.email } });
      if (existingEmail) {
        return res.status(400).json({ success: false, message: 'Email address is already registered' });
      }
    }

    if (staffObj) {
      const systemRole = req.body.role ? mapJobRoleToSystemRole(req.body.role) : undefined;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: staffObj.userId },
          data: {
            username: newId !== id ? newId : undefined,
            email: req.body.email || undefined,
            role: systemRole ? (systemRole as any) : undefined,
            profilePicture: req.body.profilePicture || undefined,
          },
        });

        if (systemRole) {
          await tx.userRoleMapping.deleteMany({
            where: { userId: staffObj.userId },
          });

          const roleObj = await tx.role.findFirst({
            where: { name: { equals: systemRole, mode: 'insensitive' } },
          });
          if (roleObj) {
            await tx.userRoleMapping.create({
              data: {
                userId: staffObj.userId,
                roleId: roleObj.id,
              },
            });
          }
        }

        await tx.staff.update({
          where: { id: staffObj.id },
          data: {
            employeeId: newId !== id ? newId : undefined,
            firstName: req.body.firstName || undefined,
            lastName: req.body.lastName || undefined,
            department: req.body.department || undefined,
            designation: req.body.role || undefined,
            licenseNumber: req.body.licenseNo || undefined,
          },
        });

        if (req.body.phone) {
          const cleanPhone = String(req.body.phone).trim();
          await tx.$executeRawUnsafe(`UPDATE users SET phone = $1 WHERE id = $2`, cleanPhone, staffObj.userId).catch(() => {});
          await tx.$executeRawUnsafe(`UPDATE staff SET phone = $1 WHERE id = $2`, cleanPhone, staffObj.id).catch(() => {});
        }
      });
    } else if (index !== -1) {
      const emp = employees[index];
      const updatedRole = req.body.role || emp.role;
      const systemRole = mapJobRoleToSystemRole(updatedRole);
      const hashedPassword = bcrypt.hashSync(newId, 12);

      let user = await prisma.user.findFirst({
        where: {
          OR: [
            { username: newId },
            { email: req.body.email || emp.email || `${(req.body.firstName || emp.firstName).toLowerCase()}@hospital.com` }
          ]
        }
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            username: newId,
            email: req.body.email || emp.email || `${(req.body.firstName || emp.firstName).toLowerCase()}@hospital.com`,
            passwordHash: hashedPassword,
            isTemporaryPassword: true,
            isActive: true,
            role: systemRole as any,
          }
        });
      } else {
        await prisma.user.update({
          where: { id: user.id },
          data: { role: systemRole as any }
        });
      }

      await prisma.staff.create({
        data: {
          userId: user.id,
          employeeId: newId,
          firstName: req.body.firstName || emp.firstName,
          lastName: req.body.lastName || emp.lastName || '',
          department: req.body.department || emp.department,
          designation: updatedRole,
          isActive: true,
        }
      });
    }

    const meta = loadEmployeeMetadata();
    const existingMeta = meta[id] || meta[newId] || {};
    const empType = req.body.employmentType || existingMeta.employmentType || 'PERMANENT';
    const excludePayroll = req.body.excludeFromPayroll !== undefined
      ? (req.body.excludeFromPayroll === true || req.body.excludeFromPayroll === 'true')
      : Boolean(existingMeta.excludeFromPayroll);
    meta[newId] = {
      ...existingMeta,
      id: newId,
      phone: req.body.phone,
      salaryGrade: req.body.salaryGrade,
      baseSalary: req.body.baseSalary !== undefined && req.body.baseSalary !== '' ? Number(req.body.baseSalary) : (excludePayroll ? 0 : existingMeta.baseSalary),
      bankName: req.body.bankName,
      accountNo: req.body.accountNo,
      fundingSource: req.body.fundingSource,
      donorProgramme: req.body.donorProgramme,
      licenseExpiry: req.body.licenseExpiry,
      pensionPin: req.body.pensionPin,
      taxId: req.body.taxId,
      designation: req.body.designation || req.body.role,
      unitLeadershipRole: requestedLeadership,
      employmentType: empType,
      postingEndDate: req.body.postingEndDate !== undefined ? req.body.postingEndDate : (existingMeta.postingEndDate || ''),
      excludeFromPayroll: excludePayroll,
      institutionName: req.body.institutionName !== undefined ? req.body.institutionName : (existingMeta.institutionName || ''),
      isRotational: req.body.isRotational !== undefined ? Boolean(req.body.isRotational) : Boolean(existingMeta.isRotational),
      additionalDepartmentIds: Array.isArray(req.body.additionalDepartmentIds) ? req.body.additionalDepartmentIds : (existingMeta.additionalDepartmentIds || []),
      additionalDepartmentNames: Array.isArray(req.body.additionalDepartmentNames) ? req.body.additionalDepartmentNames : (existingMeta.additionalDepartmentNames || []),
    };
    if (newId !== id) {
      delete meta[id];
    }
    saveEmployeeMetadata(meta);

    const updatedEmp = {
      id: newId,
      firstName: req.body.firstName || staffObj?.firstName || '',
      lastName: req.body.lastName || staffObj?.lastName || '',
      email: req.body.email || staffObj?.user?.email || '',
      phone: req.body.phone || '080-0000-0000',
      role: req.body.role || staffObj?.designation || 'Staff',
      designation: req.body.designation || req.body.role || staffObj?.designation || 'Staff',
      unitLeadershipRole: requestedLeadership,
      department: req.body.department || staffObj?.department || '',
      status: staffObj?.isActive ? 'ACTIVE' : 'INACTIVE',
      salaryGrade: req.body.salaryGrade || 'L8-Step 1',
      baseSalary: req.body.baseSalary ? Number(req.body.baseSalary) : 120000,
      bankName: req.body.bankName || 'Access Bank',
      accountNo: req.body.accountNo || '0000000000',
      licenseNo: req.body.licenseNo || staffObj?.licenseNumber || 'N/A',
      licenseExpiry: req.body.licenseExpiry || '2099-12-31',
      fundingSource: req.body.fundingSource || 'HOSPITAL_FUNDED',
      donorProgramme: req.body.donorProgramme || undefined,
      pensionPin: req.body.pensionPin || 'PEN1009849201 (Stanbic IBTC)',
      taxId: req.body.taxId || 'TIN-BEN-2026-9941',
    };

    if (index !== -1) {
      employees[index] = { ...employees[index], ...updatedEmp };
    } else {
      employees.unshift(updatedEmp);
    }

    // Auto-sync Organogram reporting lines from Unit Leads / Ward Heads
    const syncRes = await autoSyncOrganogramFromUnitLeads(
      requestedLeadership === 'UNIT_LEAD' || requestedLeadership === 'DEPUTY_LEAD'
        ? { onlyDepartment: updatedEmp.department, includeNursing: true }
        : { onlyEmployeeId: updatedEmp.id }
    ).catch(() => ({ updatedCount: 0, mappings: [] }));

    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_EMPLOYEE_RECORD', resourceType: 'Employee', resourceId: newId, changes: req.body });
    res.json({ success: true, data: updatedEmp, organogramSyncedCount: syncRes.updatedCount });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update employee record' });
  }
});

router.patch('/employees/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const index = employees.findIndex(e => e.id === id);
    
    const meta = loadEmployeeMetadata();
    if (!meta[id]) meta[id] = { id };
    meta[id].status = status;
    saveEmployeeMetadata(meta);

    if (index !== -1) {
      employees[index].status = status;
    }
    
    // Sync with database if staff exists
    const staffObj = await prisma.staff.findUnique({ where: { employeeId: id } });
    if (staffObj) {
      const active = status === 'ACTIVE' || status === 'ON_LEAVE' || status === 'MATERNITY_LEAVE';
      await prisma.staff.update({
        where: { id: staffObj.id },
        data: { isActive: active }
      });
      await prisma.user.update({
        where: { id: staffObj.userId },
        data: { isActive: active }
      });
    }

    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_EMPLOYEE_STATUS', resourceType: 'Employee', resourceId: id, changes: { to: status } });
    res.json({ success: true, message: 'Employee status updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update employee status' });
  }
});

router.delete('/employees/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const reqUser = (req as any).user;

    // Look up staff record by employeeId OR primary key id (do NOT include: { user: true } so orphaned rows never crash)
    const staffObj = await prisma.staff.findFirst({
      where: { OR: [{ employeeId: id }, { id }] },
    });

    if (staffObj && reqUser?.id && staffObj.userId === reqUser.id) {
      return res.status(400).json({ success: false, message: 'You cannot permanently delete your own currently logged-in account.' });
    }

    const index = employees.findIndex(e => e.id === id || (staffObj && e.id === staffObj.employeeId));
    let emp = null;
    if (index !== -1) {
      emp = employees[index];
      employees.splice(index, 1);
    }

    let permanentlyDeleted = false;
    let reassignedToName = '';

    if (staffObj) {
      const targetStaffId = staffObj.id;
      const targetUserId = staffObj.userId;

      // Find an active Admin/Super Admin fallback owner for non-nullable historical clinical/audit FKs
      const fallbackAdminUser = await prisma.user.findFirst({
        where: {
          id: { not: targetUserId },
          isActive: true,
          role: { in: ['SUPER_ADMIN', 'ADMIN'] as any },
        },
        include: { staff: true },
        orderBy: { createdAt: 'asc' },
      });
      const fallbackUserId = (reqUser?.id && reqUser.id !== targetUserId ? reqUser.id : null) || fallbackAdminUser?.id || null;
      const fallbackStaff =
        (fallbackUserId
          ? await prisma.staff.findFirst({ where: { userId: fallbackUserId, id: { not: targetStaffId } } })
          : null) ||
        (fallbackAdminUser?.staff && fallbackAdminUser.staff.id !== targetStaffId ? fallbackAdminUser.staff : null) ||
        (await prisma.staff.findFirst({ where: { id: { not: targetStaffId }, isActive: true } }));
      const fallbackStaffId = fallbackStaff?.id || null;
      if (fallbackStaff) {
        reassignedToName = `${fallbackStaff.firstName} ${fallbackStaff.lastName}`.trim();
      }

      const quoteIdent = (n: string) => `"${n.replace(/"/g, '""')}"`;

      // Tables whose rows belong strictly to the deleted user/staff account (safe to DELETE)
      const OWNED_CHILD_TABLES = new Set([
        'refresh_tokens',
        'user_role_mappings',
        'user_departments',
        'department_histories',
        'user_sessions',
        'user_digital_signatures',
        'ward_nurse_rosters',
        'attendance_records',
        'leave_requests',
        'staff_rotation_requests',
        'timesheet_entries',
        'timesheets',
        'payroll_items',
        'notifications',
        'messages',
        'password_resets',
        'staff_shift_assignments',
        'biometric_credentials',
      ]);

      const detachForeignKeys = async (tx: any, refTable: 'staff' | 'users', targetId: string, fallbackId: string | null) => {
        const fks = (await tx.$queryRawUnsafe(
          `SELECT
             tc.table_name,
             kcu.column_name,
             c.is_nullable
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
           JOIN information_schema.constraint_column_usage ccu
             ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
           JOIN information_schema.columns c
             ON c.table_name = tc.table_name AND c.column_name = kcu.column_name AND c.table_schema = tc.table_schema
           WHERE tc.constraint_type = 'FOREIGN KEY'
             AND tc.table_schema = 'public'
             AND ccu.table_name = $1
             AND ccu.column_name = 'id'`,
          refTable
        )) as Array<{ table_name: string; column_name: string; is_nullable: string }>;

        for (let i = 0; i < fks.length; i++) {
          const fk = fks[i];
          // Skip self-table staff -> users handled explicitly below
          if (refTable === 'users' && fk.table_name === 'staff') continue;
          const tbl = quoteIdent(fk.table_name);
          const col = quoteIdent(fk.column_name);
          const sp = `fk_sp_${refTable}_${i}`;

          await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
          try {
            if (OWNED_CHILD_TABLES.has(fk.table_name.toLowerCase())) {
              await tx.$executeRawUnsafe(`DELETE FROM ${tbl} WHERE ${col} = $1`, targetId);
            } else if (fk.is_nullable === 'YES') {
              await tx.$executeRawUnsafe(`UPDATE ${tbl} SET ${col} = NULL WHERE ${col} = $1`, targetId);
            } else if (fallbackId) {
              // Preserve non-nullable clinical/audit records by reassigning ownership to active Admin/Super Admin
              await tx.$executeRawUnsafe(`UPDATE ${tbl} SET ${col} = $1 WHERE ${col} = $2`, fallbackId, targetId);
            } else {
              await tx.$executeRawUnsafe(`DELETE FROM ${tbl} WHERE ${col} = $1`, targetId);
            }
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
          } catch {
            await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
            // If reassignment hit a UNIQUE constraint (e.g., mapping row), remove duplicate row safely
            const sp2 = `${sp}_del`;
            await tx.$executeRawUnsafe(`SAVEPOINT ${sp2}`);
            try {
              await tx.$executeRawUnsafe(`DELETE FROM ${tbl} WHERE ${col} = $1`, targetId);
              await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp2}`);
            } catch {
              await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp2}`);
            }
          }
        }
      };

      await prisma.$transaction(
        async (tx) => {
          // 1. Detach/reassign all FKs referencing staff.id
          await detachForeignKeys(tx, 'staff', targetStaffId, fallbackStaffId);
          // 2. Detach/reassign all FKs referencing users.id
          await detachForeignKeys(tx, 'users', targetUserId, fallbackUserId);
          // 3. Permanently delete Staff profile & User login account (safe even if User row was already removed)
          try {
            await tx.staff.deleteMany({ where: { id: targetStaffId } });
            if (targetUserId) {
              await tx.user.deleteMany({ where: { id: targetUserId } });
            }
          } catch {
            // Last-resort safeguard inside this transaction if any secondary trigger/FK resisted
            await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
            await tx.$executeRawUnsafe(`DELETE FROM "staff" WHERE "id" = $1`, targetStaffId);
            if (targetUserId) {
              await tx.$executeRawUnsafe(`DELETE FROM "users" WHERE "id" = $1`, targetUserId);
            }
            await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'origin'`);
          }
        },
        { maxWait: 15000, timeout: 60000 }
      );
      permanentlyDeleted = true;
    }

    const meta = loadEmployeeMetadata();
    delete meta[id];
    if (staffObj?.employeeId) delete meta[staffObj.employeeId];
    if (staffObj?.id) delete meta[staffObj.id];
    saveEmployeeMetadata(meta);

    await logAudit({
      userId: reqUser?.id,
      action: 'DELETE_EMPLOYEE_RECORD_PERMANENT',
      resourceType: 'Employee',
      resourceId: id,
      changes: { emp, permanentlyDeleted, historicalRefsReassignedTo: reassignedToName || null },
    });

    res.json({
      success: true,
      permanentlyDeleted,
      message: permanentlyDeleted
        ? `Staff profile & login account permanently deleted${reassignedToName ? ` (past clinical/audit references preserved under ${reassignedToName})` : ''}.`
        : 'Employee record deleted successfully.',
    });
  } catch (err: any) {
    console.error('[HR] Permanent employee delete error:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to permanently delete employee record' });
  }
});

router.get('/vacancies', (req: Request, res: Response) => {
  res.json({ success: true, data: vacancies });
});

router.post('/vacancies', async (req: Request, res: Response) => {
  try {
    const vac = { id: `VAC-${String(vacancies.length + 1).padStart(2, '0')}`, ...req.body, status: 'OPEN', datePosted: new Date().toISOString().slice(0, 10) };
    vacancies.unshift(vac);
    await logAudit({ userId: (req as any).user?.id, action: 'CREATE_VACANCY', resourceType: 'Vacancy', resourceId: vac.id, changes: vac });
    res.status(201).json({ success: true, data: vac });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to post vacancy' });
  }
});

router.put('/vacancies/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const index = vacancies.findIndex(v => v.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Vacancy not found' });
    vacancies[index] = { ...vacancies[index], ...req.body };
    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_VACANCY', resourceType: 'Vacancy', resourceId: id, changes: req.body });
    res.json({ success: true, data: vacancies[index] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update vacancy' });
  }
});

router.patch('/vacancies/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const index = vacancies.findIndex(v => v.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Vacancy not found' });
    const old = vacancies[index].status;
    vacancies[index].status = status;
    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_VACANCY_STATUS', resourceType: 'Vacancy', resourceId: id, changes: { from: old, to: status } });
    res.json({ success: true, data: vacancies[index] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update vacancy status' });
  }
});

router.delete('/vacancies/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const index = vacancies.findIndex(v => v.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Vacancy not found' });
    const vac = vacancies[index];
    vacancies.splice(index, 1);
    await logAudit({ userId: (req as any).user?.id, action: 'DELETE_VACANCY', resourceType: 'Vacancy', resourceId: id, changes: vac });
    res.json({ success: true, message: 'Vacancy deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete vacancy' });
  }
});

// §19.1.3 - CREDENTIALS — derived from employee records with license data
router.get('/credentials', (req: Request, res: Response) => {
  const clinical = employees.filter(e => e.licenseNo && e.licenseNo !== 'N/A');
  const now = new Date();
  const withDays = clinical.map(e => {
    const expiry = new Date(e.licenseExpiry);
    const daysLeft = Math.round((expiry.getTime() - now.getTime()) / 86400000);
    return { ...e, daysLeft, isExpired: daysLeft < 0, licenseStatus: daysLeft < 0 ? 'EXPIRED' : 'ACTIVE' };
  });
  res.json({ success: true, data: withDays, total: withDays.length });
});

router.patch('/credentials/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const index = employees.findIndex(e => e.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Employee not found' });
    const { licenseNo, licenseExpiry } = req.body;
    if (licenseNo !== undefined) employees[index].licenseNo = licenseNo;
    if (licenseExpiry !== undefined) employees[index].licenseExpiry = licenseExpiry;
    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_CREDENTIAL', resourceType: 'Employee', resourceId: id, changes: req.body });
    res.json({ success: true, data: employees[index] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update credential' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// §19.2 - ATTENDANCE, ROSTERING & LEAVE
// ─────────────────────────────────────────────────────────────────────────────

export function recordShiftClockInAttendance(cashierName: string, cashierId: string, shiftWindow?: string) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const existing = attendanceLogs.find(a => a.name && a.name.toLowerCase().includes(cashierName.toLowerCase()) && a.date === todayStr);
  if (existing) {
    existing.status = 'PRESENT';
    existing.clockIn = nowTime;
    existing.source = 'CASHIER_TILL_CLOCKIN';
    persistAttendanceLogs();
    return existing;
  }
  const emp = employees.find(e => `${e.firstName} ${e.lastName}`.toLowerCase().includes(cashierName.toLowerCase()) || e.id === cashierId);
  const newLog = {
    id: `ATT-${Date.now()}`,
    empId: emp?.id || `EMP-${cashierId || 'REV'}`,
    name: cashierName,
    date: todayStr,
    clockIn: nowTime,
    clockOut: '—',
    status: 'PRESENT',
    source: 'CASHIER_TILL_CLOCKIN',
    shift: shiftWindow || 'Morning Shift'
  };
  attendanceLogs.unshift(newLog);
  persistAttendanceLogs();
  return newLog;
}

export function recordShiftClockOutAttendance(cashierName: string, cashierId: string) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const isMary = String(cashierId).toLowerCase().includes('mary') || cashierId === 'EMP-006' || cashierId === 'cashier' || (cashierName && cashierName.toLowerCase().includes('mary'));
  const existing = attendanceLogs.find(a => 
    (a.empId === cashierId || (a.name && cashierName && a.name.toLowerCase().includes(cashierName.toLowerCase())) || (isMary && (a.empId === 'EMP-006' || a.name?.toLowerCase().includes('mary')))) && 
    (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
  ) || attendanceLogs.find(a => 
    (a.empId === cashierId || (a.name && cashierName && a.name.toLowerCase().includes(cashierName.toLowerCase())) || (isMary && (a.empId === 'EMP-006' || a.name?.toLowerCase().includes('mary')))) && 
    a.date === todayStr
  );
  if (existing) {
    existing.clockOut = nowTime;
    existing.clockOutIso = new Date().toISOString();
    persistAttendanceLogs();
    return existing;
  }
}

export const computeAttendanceHours = (a: any): string => {
  if (!a || a.status === 'ABSENT' || !a.clockIn || a.clockIn === '—' || !a.clockOut || a.clockOut === '—') {
    return a?.status === 'ABSENT' ? '0h 0m' : (a?.hours || '0h 0m');
  }

  // 1. Try ISO timestamps if available and on valid dates
  if (a.clockInIso && a.clockOutIso) {
    const tIn = new Date(a.clockInIso).getTime();
    const tOut = new Date(a.clockOutIso).getTime();
    if (!isNaN(tIn) && !isNaN(tOut) && tOut >= tIn) {
      const diffMin = Math.round((tOut - tIn) / 60000);
      const hrs = Math.floor(diffMin / 60);
      const mins = diffMin % 60;
      return `${hrs}h ${mins}m`;
    }
  }

  // 2. Parse time strings "HH:mm"
  const inMatch = String(a.clockIn).match(/(\d{1,2}):(\d{2})/);
  const outMatch = String(a.clockOut).match(/(\d{1,2}):(\d{2})/);
  if (inMatch && outMatch) {
    const inH = parseInt(inMatch[1], 10);
    const inM = parseInt(inMatch[2], 10);
    const outH = parseInt(outMatch[1], 10);
    const outM = parseInt(outMatch[2], 10);

    let diffMin = (outH * 60 + outM) - (inH * 60 + inM);
    if (diffMin < 0) {
      diffMin += 24 * 60; // Overnight shift
    }
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return `${hrs}h ${mins}m`;
  }

  return a.hours || '0h 0m';
};

export const isClockInLate = (clockInStr?: string, shiftStr?: string): boolean => {
  if (!clockInStr || clockInStr === '—' || !shiftStr) return false;
  const match = shiftStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return false;
  const shiftStartHour = parseInt(match[1], 10);
  const shiftStartMinute = parseInt(match[2], 10);
  const shiftStartMinutes = shiftStartHour * 60 + shiftStartMinute;

  const clockInMatch = clockInStr.match(/(\d{1,2}):(\d{2})/);
  if (!clockInMatch) return false;
  const clockInHour = parseInt(clockInMatch[1], 10);
  const clockInMinute = parseInt(clockInMatch[2], 10);
  const clockInMinutes = clockInHour * 60 + clockInMinute;

  return clockInMinutes > shiftStartMinutes + 5;
};

// ─────────────────────────────────────────────────────────────────────────────
// PER-STAFF AUTO CLOCK-OUT (60-MIN GRACE) & BACK-TO-BACK SHIFT ROLLOVER ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const AUTO_CLOCKOUT_GRACE_MS = 3 * 60 * 60 * 1000; // 3 hours (180 min) emergency & handover grace
let lastAutoClockOutSweepMs = 0;

function to24HourHHMM(hourStr: string, minStr?: string, meridiem?: string): string {
  let h = Number(hourStr) || 0;
  const min = Number(minStr || 0) || 0;
  const mer = (meridiem || '').trim().toLowerCase();
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;
  h = ((h % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function parseShiftTimesFromText(text?: string): { start: string; end: string } | null {
  if (!text) return null;
  const raw = String(text);
  // Matches 24h ("20:00–08:00") AND 12h ("8pm–8am", "8:00 pm - 8:00 am", "7am-2pm")
  const m = raw.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:–|—|-|\bto\b)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i
  );
  if (!m) return null;
  // Require either ":MM" or "am/pm" on at least one side so plain numbers like "24-hour" don't false-match
  if (!m[2] && !m[3] && !m[5] && !m[6]) return null;
  return {
    start: to24HourHHMM(m[1], m[2], m[3]),
    end: to24HourHHMM(m[4], m[5], m[6]),
  };
}

function resolveLogClockInDate(log: any): Date | null {
  if (typeof log?.clockInTimestamp === 'number' && !Number.isNaN(log.clockInTimestamp)) {
    return new Date(log.clockInTimestamp);
  }
  if (log?.clockInIso) {
    const isoDt = new Date(log.clockInIso);
    if (!Number.isNaN(isoDt.getTime())) return isoDt;
  }
  if (log?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(log.date)) && log?.clockIn) {
    const m = String(log.clockIn).trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)?/i);
    if (m) {
      const hhmm = to24HourHHMM(m[1], m[2], m[3]);
      const [y, mo, d] = String(log.date).split('-').map(Number);
      const [hh, mm] = hhmm.split(':').map(Number);
      const dt = new Date(y, mo - 1, d, hh, mm, 0, 0);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
  }
  return null;
}

function buildShiftDateBounds(dateIso: string, startHHMM: string, endHHMM: string): { startDt: Date; endDt: Date } | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const [y, mo, d] = dateIso.split('-').map(Number);
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([y, mo, d, sh, sm, eh, em].some(n => Number.isNaN(n))) return null;

  const startDt = new Date(y, mo - 1, d, sh, sm, 0, 0);
  const endDt = new Date(y, mo - 1, d, eh, em, 0, 0);
  // Overnight (e.g. 20:00-08:00, 22:00-07:00) or 24h call (08:00-08:00) ends the next calendar day
  if (endDt.getTime() <= startDt.getTime()) {
    endDt.setDate(endDt.getDate() + 1);
  }
  return { startDt, endDt };
}

function formatLocalHHMM(dt: Date): string {
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function formatLocalDateIso(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function staffMatchesRecord(
  target: { empId?: string; userId?: string; name?: string },
  candidate: { empId?: string; cashierId?: string; userId?: string; name?: string; cashierName?: string }
): boolean {
  const norm = (v?: string) => String(v || '').trim().toLowerCase();
  const cleanName = (v?: string) => norm(v).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const tIds = [norm(target.empId), norm(target.userId)].filter(Boolean);
  const cIds = [norm(candidate.empId), norm(candidate.cashierId), norm(candidate.userId)].filter(Boolean);
  if (tIds.some(id => cIds.includes(id))) return true;
  const tName = cleanName(target.name);
  const cName = cleanName(candidate.name || candidate.cashierName);
  if (tName && cName && (tName === cName || tName.includes(cName) || cName.includes(tName))) return true;
  return false;
}

/**
 * Finds a contiguous or re-assigned follow-up shift for the SAME staff member
 * starting before or within the 60-min grace window of `currentEndDt` and ending
 * strictly later than `currentEndDt`.
 */
function findContiguousNextShiftForStaff(
  staff: { empId?: string; userId?: string; name?: string },
  currentEndDt: Date,
  excludeShiftId?: string
): {
  source: 'cashierShift' | 'rosterShift';
  record: any;
  startDt: Date;
  endDt: Date;
  label: string;
  location: string;
} | null {
  const graceDeadlineMs = currentEndDt.getTime() + AUTO_CLOCKOUT_GRACE_MS;
  const minExtensionMs = currentEndDt.getTime() + 30 * 60 * 1000;

  // 1. Check SCHEDULED / re-assigned shifts in cashierShifts (used across all roles in Duty Roster)
  for (const s of cashierShifts) {
    if (!s || s.id === excludeShiftId) continue;
    if (s.status !== 'SCHEDULED') continue;
    if (!staffMatchesRecord(staff, s)) continue;
    if (!s.scheduledDate || !s.startTime || !s.endTime) continue;
    const bounds = buildShiftDateBounds(s.scheduledDate, s.startTime, s.endTime);
    if (!bounds) continue;
    if (bounds.startDt.getTime() <= graceDeadlineMs && bounds.endDt.getTime() >= minExtensionMs) {
      return {
        source: 'cashierShift',
        record: s,
        startDt: bounds.startDt,
        endDt: bounds.endDt,
        label: `${s.startTime} – ${s.endTime} (${s.shiftType || 'REASSIGNED SHIFT'})`,
        location: s.location || 'Assigned Duty Station',
      };
    }
  }

  // 2. Check rosterShifts
  for (const r of rosterShifts) {
    if (!r || r.id === excludeShiftId || r.shiftType === 'OFF_DUTY') continue;
    if (!staffMatchesRecord(staff, r)) continue;
    if (!r.date || !r.start || !r.end || r.start === '—' || r.end === '—') continue;
    const bounds = buildShiftDateBounds(r.date, r.start, r.end);
    if (!bounds) continue;
    if (bounds.startDt.getTime() <= graceDeadlineMs && bounds.endDt.getTime() >= minExtensionMs) {
      return {
        source: 'rosterShift',
        record: r,
        startDt: bounds.startDt,
        endDt: bounds.endDt,
        label: `${r.start} – ${r.end} (${r.shiftType || 'ROSTER SHIFT'})`,
        location: r.location || 'Assigned Duty Station',
      };
    }
  }

  return null;
}

export function enforcePerStaffAutoClockOutAndRollover(force = false): { autoClosed: number; rolledOver: number } {
  const nowMs = Date.now();
  if (!force && nowMs - lastAutoClockOutSweepMs < 30_000) {
    return { autoClosed: 0, rolledOver: 0 };
  }
  lastAutoClockOutSweepMs = nowMs;

  let autoClosed = 0;
  let rolledOver = 0;
  let attendanceChanged = false;
  let shiftsChanged = false;

  // Snapshot current open attendance logs so newly appended rollover logs aren't re-evaluated in the same pass
  const openLogs = attendanceLogs.filter(
    (a) =>
      a &&
      a.status !== 'ABSENT' &&
      a.status !== 'ON_LEAVE' &&
      a.clockIn &&
      a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
  );

  for (const log of openLogs) {
    const matchedOpenShift = cashierShifts.find(
      (s) => s.status === 'OPEN' && staffMatchesRecord(log, s)
    );

    let shiftBounds: { startDt: Date; endDt: Date } | null = null;
    if (matchedOpenShift?.scheduledDate && matchedOpenShift?.startTime && matchedOpenShift?.endTime) {
      shiftBounds = buildShiftDateBounds(matchedOpenShift.scheduledDate, matchedOpenShift.startTime, matchedOpenShift.endTime);
    }
    if (!shiftBounds) {
      const parsed = parseShiftTimesFromText(log.shift);
      if (parsed && log.date) {
        shiftBounds = buildShiftDateBounds(log.date, parsed.start, parsed.end);
      }
    }
    if (!shiftBounds) {
      const clockInStart = resolveLogClockInDate(log);
      if (clockInStart) {
        // Respect 24-hour call / 24h shifts explicitly (24h + 3h grace = 27h); default unparsed shifts to 12h + 3h grace
        const shiftTextLower = String(log.shift || '').toLowerCase();
        const is24hShift = /\b24\s*h|\b24-?hour|\bcall\s*duty\b/.test(shiftTextLower);
        const fallbackHours = is24hShift ? 24 : 12;
        shiftBounds = {
          startDt: clockInStart,
          endDt: new Date(clockInStart.getTime() + fallbackHours * 60 * 60 * 1000),
        };
      }
    }
    if (!shiftBounds) continue;

    // Wait until scheduled shift end + 3-hour handover/emergency grace window has elapsed
    if (nowMs < shiftBounds.endDt.getTime() + AUTO_CLOCKOUT_GRACE_MS) {
      continue;
    }

    const closeTimeStr = formatLocalHHMM(shiftBounds.endDt);
    const closeIsoStr = shiftBounds.endDt.toISOString();

    // Check if THIS staff member has a contiguous / re-assigned follow-up shift
    const nextShift = findContiguousNextShiftForStaff(log, shiftBounds.endDt, matchedOpenShift?.id);

    if (nextShift) {
      // ── SEAMLESS BACK-TO-BACK / RE-ASSIGNED SHIFT ROLLOVER ──
      log.clockOut = closeTimeStr;
      log.clockOutIso = closeIsoStr;
      log.clockOutTimestamp = shiftBounds.endDt.getTime();
      log.clockOutLocation = log.clockInLocation || 'Duty Station';
      log.hours = computeAttendanceHours(log);
      log.autoRollover = true;
      log.notes = `${log.notes ? `${log.notes} · ` : ''}Auto-rollover at ${closeTimeStr} into contiguous/re-assigned shift (${nextShift.label})`;
      attendanceChanged = true;

      if (matchedOpenShift) {
        syncShiftBalances();
        matchedOpenShift.status = 'CLOSED';
        matchedOpenShift.closedAt = closeIsoStr;
        matchedOpenShift.actualClosingBalance = matchedOpenShift.expectedClosingBalance;
        matchedOpenShift.autoRollover = true;
        matchedOpenShift.pendingReconciliation = true;
        matchedOpenShift.notes = `${matchedOpenShift.notes ? `${matchedOpenShift.notes} · ` : ''}Auto-sealed at ${closeTimeStr} on seamless rollover to next shift`;
        shiftsChanged = true;
      }

      if (nextShift.source === 'cashierShift') {
        nextShift.record.status = 'OPEN';
        nextShift.record.openedAt = closeIsoStr;
        nextShift.record.notes = `${nextShift.record.notes ? `${nextShift.record.notes} · ` : ''}Auto-started via seamless back-to-back shift rollover`;
        shiftsChanged = true;
      }

      // Check if the next shift is a Shift Cover reassigned by a Unit Lead / Deputy Lead
      const nextCoveredShift = cashierShifts.find(
        (cs: any) =>
          cs.isCoverShift &&
          (String(cs.cashierId || '') === String(log.empId || '') ||
            String(cs.coveredByStaffId || '') === String(log.empId || '') ||
            String(cs.coveredByStaffName || '').toLowerCase() === String(log.name || '').toLowerCase()) &&
          (cs.scheduledDate === formatLocalDateIso(shiftBounds.endDt) || cs.startTime === (nextShift.record?.start || nextShift.record?.startTime))
      );

      // Open the new active attendance leg for Shift 2 so staff stays ON DUTY without interruption
      attendanceLogs.unshift({
        id: `ATT-ROLL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        empId: log.empId,
        userId: log.userId,
        name: log.name,
        role: log.role,
        department: log.department,
        date: formatLocalDateIso(shiftBounds.endDt),
        clockIn: closeTimeStr,
        clockInIso: closeIsoStr,
        clockInTimestamp: shiftBounds.endDt.getTime(),
        clockOut: '—',
        status: 'PRESENT',
        source: 'AUTO_SHIFT_ROLLOVER',
        shift: nextShift.label,
        clockInLocation: nextShift.location || log.clockInLocation || 'Duty Station',
        clockOutLocation: '—',
        autoRolloverFromId: log.id,
        ...(nextCoveredShift ? {
          isCoverShift: true,
          coveredForStaffId: nextCoveredShift.coveredForStaffId,
          coveredForStaffName: nextCoveredShift.coveredForStaffName,
          coveredByStaffId: nextCoveredShift.coveredByStaffId || log.empId,
          coveredByStaffName: nextCoveredShift.coveredByStaffName || log.name,
          coverAuthorizedBy: nextCoveredShift.coverAuthorizedBy,
          coverReason: nextCoveredShift.coverReason,
        } : {}),
        notes: nextCoveredShift
          ? `Seamless rollover covering shift for ${nextCoveredShift.coveredForStaffName} (Authorized by ${nextCoveredShift.coverAuthorizedBy || 'Unit Lead'})`
          : `Seamless rollover from previous shift into ${nextShift.label}`,
      });
      rolledOver++;
      continue;
    }

    // ── STANDARD PER-STAFF AUTO CLOCK-OUT (NO FOLLOW-UP SHIFT ASSIGNED) ──
    log.clockOut = closeTimeStr;
    log.clockOutIso = closeIsoStr;
    log.clockOutTimestamp = shiftBounds.endDt.getTime();
    log.clockOutLocation = log.clockInLocation || 'Auto-Closed (System)';
    log.hours = computeAttendanceHours(log);
    log.autoClockedOut = true;
    log.notes = `${log.notes ? `${log.notes} · ` : ''}Auto-closed at scheduled shift end (${closeTimeStr}) after 60m handover grace window (missed manual clock-out)`;
    attendanceChanged = true;

    // Close ALL OPEN cashier tills belonging to this staff member (including manually opened Drawer tills)
    const logNameLower = String(log.name || '').trim().toLowerCase();
    const matchingOpenTills = cashierShifts.filter((s: any) => {
      if (s.status !== 'OPEN') return false;
      if (matchedOpenShift && s.id === matchedOpenShift.id) return true;
      if (log.userId && (s.userId === log.userId || s.cashierId === log.userId)) return true;
      if (log.empId && (s.cashierId === log.empId || s.employeeId === log.empId)) return true;
      if (logNameLower && String(s.cashierName || '').trim().toLowerCase() === logNameLower) return true;
      return false;
    });
    if (matchingOpenTills.length > 0) {
      syncShiftBalances();
      for (const till of matchingOpenTills) {
        till.status = 'CLOSED';
        till.closedAt = closeIsoStr;
        till.actualClosingBalance = till.expectedClosingBalance;
        till.autoClosed = true;
        till.pendingReconciliation = true;
        till.notes = `${till.notes ? `${till.notes} · ` : ''}Auto-closed with staff auto clock-out at ${closeTimeStr} — pending physical till reconciliation`;
      }
      shiftsChanged = true;
    }
    autoClosed++;
  }

  // Also check any orphaned OPEN cashierShifts:
  // 1) Scheduled shifts whose end + grace has passed
  // 2) Manually opened Drawer tills whose cashier has already clocked out (or opened > 16h ago)
  for (const shift of cashierShifts) {
    if (shift.status !== 'OPEN') continue;

    if (shift.scheduledDate && shift.startTime && shift.endTime) {
      const bounds = buildShiftDateBounds(shift.scheduledDate, shift.startTime, shift.endTime);
      if (!bounds) continue;
      if (nowMs < bounds.endDt.getTime() + AUTO_CLOCKOUT_GRACE_MS) continue;

      const closeIsoStr = bounds.endDt.toISOString();
      const closeTimeStr = formatLocalHHMM(bounds.endDt);
      const nextShift = findContiguousNextShiftForStaff(
        { empId: shift.cashierId, userId: shift.userId, name: shift.cashierName },
        bounds.endDt,
        shift.id
      );

      syncShiftBalances();
      shift.status = 'CLOSED';
      shift.closedAt = closeIsoStr;
      shift.actualClosingBalance = shift.expectedClosingBalance;
      shift.pendingReconciliation = true;

      if (nextShift && nextShift.source === 'cashierShift') {
        shift.autoRollover = true;
        nextShift.record.status = 'OPEN';
        nextShift.record.openedAt = closeIsoStr;
        rolledOver++;
      } else {
        shift.autoClosed = true;
        shift.notes = `${shift.notes ? `${shift.notes} · ` : ''}Auto-closed at ${closeTimeStr} after grace window — pending till reconciliation`;
        autoClosed++;
      }
      shiftsChanged = true;
      continue;
    }

    // Manually opened till (no scheduledDate/endTime): close automatically if the cashier's attendance was already closed/auto-clocked-out OR opened > 16h ago
    const shiftNameLower = String(shift.cashierName || '').trim().toLowerCase();
    const openedMs = shift.openedAt ? new Date(shift.openedAt).getTime() : 0;
    const hasActiveAttendance = attendanceLogs.some((l: any) => {
      if (l.clockOut && l.clockOut !== '—') return false;
      if (shift.userId && l.userId === shift.userId) return true;
      if (shift.cashierId && (l.empId === shift.cashierId || l.userId === shift.cashierId)) return true;
      if (shiftNameLower && String(l.name || '').trim().toLowerCase() === shiftNameLower) return true;
      return false;
    });
    const hasRecentAutoClockOut = attendanceLogs.some((l: any) => {
      if (!l.clockOut || l.clockOut === '—') return false;
      const outMs = l.clockOutTimestamp || (l.clockOutIso ? new Date(l.clockOutIso).getTime() : 0);
      if (!outMs || (openedMs && outMs < openedMs)) return false;
      if (shift.userId && l.userId === shift.userId) return true;
      if (shift.cashierId && (l.empId === shift.cashierId || l.userId === shift.cashierId)) return true;
      if (shiftNameLower && String(l.name || '').trim().toLowerCase() === shiftNameLower) return true;
      return false;
    });
    const exceededMaxManualAge = openedMs > 0 && nowMs - openedMs > 16 * 60 * 60 * 1000;

    if (!hasActiveAttendance && (hasRecentAutoClockOut || exceededMaxManualAge)) {
      syncShiftBalances();
      const closeIsoStr = new Date().toISOString();
      shift.status = 'CLOSED';
      shift.closedAt = closeIsoStr;
      shift.actualClosingBalance = shift.expectedClosingBalance;
      shift.autoClosed = true;
      shift.pendingReconciliation = true;
      shift.notes = `${shift.notes ? `${shift.notes} · ` : ''}Auto-closed because cashier shift ended / auto-clocked out — pending till reconciliation`;
      autoClosed++;
      shiftsChanged = true;
    }
  }

  if (attendanceChanged) persistAttendanceLogs();
  if (shiftsChanged) persistCashierShifts();

  if (autoClosed > 0 || rolledOver > 0) {
    console.log(`[AutoClockOut] Swept expired shifts: ${autoClosed} auto-closed, ${rolledOver} seamlessly rolled over.`);
  }
  return { autoClosed, rolledOver };
}

// Background sweep every 60 seconds so expired shifts close even when nobody clicks
setInterval(() => {
  if (hrStateHydrated) {
    enforcePerStaffAutoClockOutAndRollover(true);
  }
}, 60_000);

router.get('/attendance', async (req: Request, res: Response) => {
  const { date, dept, search, all, month } = req.query;

  // Build live lookup maps from PostgreSQL staff + metadata so every attendance log shows the staff's real Role/Designation, Department & FF-xxxx ID
  const liveStaff = await getLiveEmployeesList().catch(() => employees);
  const byId = new Map<string, any>();
  const byUserId = new Map<string, any>();
  const byName = new Map<string, any>();
  for (const e of liveStaff) {
    if (e.id) byId.set(String(e.id).toLowerCase(), e);
    if (e.userId) byUserId.set(String(e.userId).toLowerCase(), e);
    const full = `${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase();
    if (full) byName.set(full, e);
  }

  const enrichAttendanceLog = (a: any) => {
    const copy = { ...a };
    const matched =
      (copy.empId && (byId.get(String(copy.empId).toLowerCase()) || byUserId.get(String(copy.empId).toLowerCase()))) ||
      (copy.userId && (byUserId.get(String(copy.userId).toLowerCase()) || byId.get(String(copy.userId).toLowerCase()))) ||
      (copy.name && byName.get(String(copy.name).trim().toLowerCase()));

    if (matched) {
      copy.staffCode = matched.id;
      copy.empId = matched.id;
      copy.designation = matched.designation || matched.role || copy.role || 'Staff';
      copy.role = matched.designation || matched.role || copy.role || 'Staff';
      copy.department = matched.department || copy.department || 'General';
    } else {
      copy.designation = copy.designation || copy.role || copy.department || 'Staff';
      copy.role = copy.designation;
    }

    if (copy.clockIn && copy.clockIn !== '—' && copy.clockOut && copy.clockOut !== '—') {
      copy.hours = computeAttendanceHours(copy);
    }
    return copy;
  };

  // Support fetching full monthly / all attendance history for Timesheets & Bishop Attendance Report
  if (all === 'true' || month) {
    let allLogs = attendanceLogs.map(enrichAttendanceLog);
    if (month && typeof month === 'string') {
      allLogs = allLogs.filter(a => String(a.date || '').startsWith(month));
    }
    return res.json({ success: true, data: allLogs, total: allLogs.length });
  }

  const targetDate = (date as string) || new Date().toISOString().slice(0, 10);
  let logsForDate = attendanceLogs.filter(a => a.date === targetDate).map(enrichAttendanceLog);

  // Auto-flag late arrivals and calculate accurate hours for all completed punch logs
  logsForDate.forEach(a => {
    if (a.clockIn && a.clockIn !== '—' && isClockInLate(a.clockIn, a.shift)) {
      a.status = 'LATE';
    }
    if (a.clockIn && a.clockIn !== '—' && a.clockOut && a.clockOut !== '—') {
      a.hours = computeAttendanceHours(a);
    }
  });

  // Synthesize absent records for rostered staff without punch logs or active shifts on requested date
  const dayNum = parseInt(targetDate.split('-')[2], 10) || new Date().getDate();
  const absentLogs: any[] = [];
  const isToday = targetDate === new Date().toISOString().slice(0, 10);

  employees.forEach(emp => {
    // Check if employee already has a punch log
    const hasPunch = logsForDate.some(a => (a.empId === emp.id || a.userId === emp.id) && a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—');
    const hasActiveSession = attendanceLogs.some(a => 
      (a.empId === emp.id || a.userId === emp.id) &&
      a.status !== 'ABSENT' &&
      a.clockIn && a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
    );
    const hasActiveShift = cashierShifts.some(s =>
      (s.cashierId === emp.id || s.userId === emp.id) &&
      s.status === 'OPEN'
    );

    if (!hasPunch && !hasActiveSession && !hasActiveShift) {
      // Check if scheduled on roster
      const schedule = STAFF_ROSTER_SCHEDULES[emp.id];
      const isRostered = schedule && schedule.days.includes(dayNum);
      const isShiftScheduled = rosterShifts.some(s => s.empId === emp.id && s.date === targetDate && s.shiftType !== 'OFF_DUTY');

      if (isRostered || isShiftScheduled) {
        absentLogs.push({
          id: `ATT-ABSENT-${emp.id}-${targetDate}`,
          empId: emp.id,
          name: `${emp.firstName} ${emp.lastName}`,
          role: emp.role || 'Staff Officer',
          department: emp.department || 'Clinical / Revenue',
          date: targetDate,
          clockIn: '—',
          clockOut: '—',
          hours: '0h 0m',
          status: 'ABSENT',
          source: 'DUTY_ROSTER_SCHEDULE',
          shift: schedule?.shiftName || 'Standard Day Shift (08:00 – 16:00)',
          notes: 'Configured on duty roster for shift but did not clock in'
        });
      }
    }
  });

  // If viewing today, also bring in any ongoing active sessions that started on previous dates
  let ongoingSessions: any[] = [];
  if (isToday) {
    ongoingSessions = attendanceLogs.filter(a =>
      a.date !== targetDate &&
      a.status !== 'ABSENT' &&
      a.clockIn && a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '') &&
      !logsForDate.some(existing => existing.id === a.id)
    );
  }

  let filtered = [...logsForDate, ...ongoingSessions, ...absentLogs];

  if (dept && dept !== 'ALL' && dept !== 'All') {
    filtered = filtered.filter(a => (a.department || '').toLowerCase().includes((dept as string).toLowerCase()) || (a.role || '').toLowerCase().includes((dept as string).toLowerCase()));
  }
  if (search) {
    const q = (search as string).toLowerCase();
    filtered = filtered.filter(a => (a.name || '').toLowerCase().includes(q) || (a.empId || '').toLowerCase().includes(q) || (a.shift || '').toLowerCase().includes(q));
  }

  res.json({ success: true, data: filtered, total: filtered.length });
});

function parseHHMMToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (isNaN(h) || isNaN(min)) return null;
  return h * 60 + min;
}

function formatLocalYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isShiftWindowActiveNow(shiftDate: string, startStr?: string, endStr?: string, graceBeforeMinutes = 15): boolean {
  const startMin = parseHHMMToMinutes(startStr);
  const endMin = parseHHMMToMinutes(endStr);
  if (startMin === null || endMin === null) return true;

  const now = new Date();
  const todayStr = formatLocalYMD(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayStr = formatLocalYMD(yesterday);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const isOvernight = endMin <= startMin; // e.g., 22:00 -> 07:00 next day
  if (!isOvernight) {
    if (shiftDate !== todayStr) return false;
    return nowMin >= (startMin - graceBeforeMinutes) && nowMin <= endMin;
  }

  // Overnight shift (e.g., 22:00 – 07:00):
  // - On shiftDate: active from (start - grace) to 23:59, OR early morning 00:00 to end (when assigned for today's date during the overnight window)
  // - On day after shiftDate (shiftDate === yesterdayStr): active from 00:00 to end
  if (shiftDate === todayStr) {
    return nowMin >= (startMin - graceBeforeMinutes) || nowMin <= endMin;
  }
  if (shiftDate === yesterdayStr) {
    return nowMin <= endMin;
  }
  return false;
}

function evaluateStaffShiftWindow(params: {
  empId?: string;
  userId?: string;
  staffName?: string;
  department?: string;
  role?: string;
}) {
  const now = new Date();
  const todayStr = formatLocalYMD(now);
  const yesterdayStr = formatLocalYMD(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const idSet = new Set(
    [params.empId, params.userId].filter(Boolean).map(v => String(v).toLowerCase())
  );
  const nameLower = (params.staffName || '').trim().toLowerCase();

  const isMine = (s: any) => {
    if (!s) return false;
    const sEmp = String(s.empId || '').toLowerCase();
    const sName = String(s.name || '').trim().toLowerCase();
    if (sEmp && idSet.has(sEmp)) return true;
    if (nameLower && sName && (sName === nameLower || sName.includes(nameLower) || nameLower.includes(sName))) return true;
    return false;
  };

  const myRecentShifts = rosterShifts.filter(s =>
    isMine(s) &&
    (s.date === todayStr || s.date === yesterdayStr) &&
    String(s.shiftType || '').toUpperCase() !== 'OFF_DUTY'
  );

  // Build list of staff currently on shift right now (either clocked in OR rostered in an active shift window)
  const deptNorm = (params.department || '').trim().toLowerCase();
  const colleaguesMap = new Map<string, { name: string; role: string; department: string; shift: string; clockIn?: string; sameDept: boolean }>();

  for (const log of attendanceLogs) {
    if (
      log.status !== 'ABSENT' &&
      log.clockIn && log.clockIn !== '—' &&
      (!log.clockOut || log.clockOut === '—' || log.clockOut === '')
    ) {
      const logEmp = String(log.empId || '').toLowerCase();
      const logName = String(log.name || '').trim();
      if (!logName || idSet.has(logEmp) || (nameLower && logName.toLowerCase() === nameLower)) continue;
      const logDept = String(log.department || '').trim();
      colleaguesMap.set(logName.toLowerCase(), {
        name: logName,
        role: log.role || 'Staff',
        department: logDept || 'Hospital Operations',
        shift: log.shift || 'Active Shift',
        clockIn: log.clockIn,
        sameDept: Boolean(deptNorm && logDept.toLowerCase() === deptNorm),
      });
    }
  }

  for (const rs of rosterShifts) {
    if (String(rs.shiftType || '').toUpperCase() === 'OFF_DUTY') continue;
    if (rs.reassignedTo || rs.relievedBy || rs.status === 'REASSIGNED') continue;
    if (!isShiftWindowActiveNow(rs.date, rs.start, rs.end, 15)) continue;
    if (isMine(rs)) continue;
    const rsName = String(rs.name || '').trim();
    if (!rsName) continue;
    if (!colleaguesMap.has(rsName.toLowerCase())) {
      const empRec = employees.find(e => e.id === rs.empId);
      const rsDept = String(empRec?.department || rs.location || '').trim();
      colleaguesMap.set(rsName.toLowerCase(), {
        name: rsName,
        role: rs.role || empRec?.role || 'Staff',
        department: rsDept || 'Hospital Operations',
        shift: `${rs.shiftType || 'Shift'} (${rs.start || '—'} – ${rs.end || '—'})`,
        sameDept: Boolean(deptNorm && rsDept.toLowerCase() === deptNorm),
      });
    }
  }

  const allColleagues = Array.from(colleaguesMap.values());
  const sameDeptColleagues = allColleagues.filter(c => c.sameDept);
  const currentShiftColleagues = (sameDeptColleagues.length > 0 ? sameDeptColleagues : allColleagues).map(
    ({ sameDept: _s, ...rest }) => rest
  );

  // Check if any APPROVED assigned shift is active right now (exclude unapproved PENDING_MATRON_APPROVAL drafts)
  const activeAssigned = myRecentShifts.find(
    s =>
      !s.reassignedTo &&
      !s.relievedBy &&
      s.status !== 'REASSIGNED' &&
      s.status !== 'PENDING_MATRON_APPROVAL' &&
      isShiftWindowActiveNow(s.date, s.start, s.end, 15)
  );
  if (activeAssigned) {
    return {
      allowedToClockIn: true,
      reason: 'ON_SHIFT_WINDOW' as const,
      assignedShift: {
        id: activeAssigned.id,
        date: activeAssigned.date,
        shiftType: activeAssigned.shiftType,
        start: activeAssigned.start,
        end: activeAssigned.end,
        label: `${activeAssigned.shiftType || 'Assigned Shift'} (${activeAssigned.start} – ${activeAssigned.end})`,
      },
      reassignedTo: null,
      currentShiftColleagues,
    };
  }

  // Hard-lock biometric clock-in if the staff's nursing shift is still awaiting Nursing Unit Lead approval
  const pendingApprovalShift =
    myRecentShifts.find(s => s.status === 'PENDING_MATRON_APPROVAL') ||
    cashierShifts.find(cs => {
      if (cs.status !== 'PENDING_MATRON_APPROVAL') return false;
      if (cs.scheduledDate !== todayStr && cs.scheduledDate !== yesterdayStr) return false;
      const csId = String(cs.cashierId || cs.userId || '').toLowerCase();
      const csName = String(cs.cashierName || '').trim().toLowerCase();
      return (csId && idSet.has(csId)) || (nameLower && csName && (csName === nameLower || csName.includes(nameLower)));
    });
  if (pendingApprovalShift) {
    const pStart = pendingApprovalShift.start || pendingApprovalShift.startTime || '07:00';
    const pEnd = pendingApprovalShift.end || pendingApprovalShift.endTime || '15:00';
    return {
      allowedToClockIn: false,
      reason: 'PENDING_MATRON_APPROVAL' as const,
      assignedShift: {
        id: pendingApprovalShift.id,
        date: pendingApprovalShift.date || pendingApprovalShift.scheduledDate || todayStr,
        shiftType: pendingApprovalShift.shiftType,
        start: pStart,
        end: pEnd,
        label: `${pendingApprovalShift.shiftName || pendingApprovalShift.shiftType || 'Nursing Shift'} (${pStart} – ${pEnd})`,
      },
      reassignedTo: null,
      currentShiftColleagues,
    };
  }

  // Check if today's shift was reassigned to someone else
  const reassignedShift = myRecentShifts.find(
    s => s.date === todayStr && (s.reassignedTo || s.relievedBy || s.status === 'REASSIGNED')
  );
  if (reassignedShift) {
    return {
      allowedToClockIn: false,
      reason: 'SHIFT_REASSIGNED' as const,
      assignedShift: {
        id: reassignedShift.id,
        date: reassignedShift.date,
        shiftType: reassignedShift.shiftType,
        start: reassignedShift.start,
        end: reassignedShift.end,
        label: `${reassignedShift.shiftType || 'Assigned Shift'} (${reassignedShift.start} – ${reassignedShift.end})`,
      },
      reassignedTo: reassignedShift.reassignedTo || reassignedShift.relievedBy || 'Another Staff Member',
      currentShiftColleagues,
    };
  }

  // Check if there is an assigned shift for today that hasn't started yet (or already ended)
  const todayAssigned = myRecentShifts.find(s => s.date === todayStr);
  if (todayAssigned) {
    return {
      allowedToClockIn: false,
      reason: 'OUTSIDE_SHIFT_WINDOW' as const,
      assignedShift: {
        id: todayAssigned.id,
        date: todayAssigned.date,
        shiftType: todayAssigned.shiftType,
        start: todayAssigned.start,
        end: todayAssigned.end,
        label: `${todayAssigned.shiftType || 'Assigned Shift'} (${todayAssigned.start} – ${todayAssigned.end})`,
      },
      reassignedTo: null,
      currentShiftColleagues,
    };
  }

  return {
    allowedToClockIn: false,
    reason: 'NO_ASSIGNED_SHIFT' as const,
    assignedShift: null,
    reassignedTo: null,
    currentShiftColleagues,
  };
}

// GET /hr/attendance/status or /hr/attendance/status/:empId — Get current clock-in state
async function resolveStaffStandingLeadershipDuty(params: {
  userId?: string;
  empId?: string;
  role?: string;
  roles?: string[];
  designation?: string;
}) {
  const roleUpper = String(params.role || '').toUpperCase();
  const rolesUpper = (Array.isArray(params.roles) ? params.roles : []).map((r: any) => String(r).toUpperCase());
  const isExec =
    ['SUPER_ADMIN', 'ADMIN', 'BISHOP', 'MEDICAL_DIRECTOR'].includes(roleUpper) ||
    rolesUpper.some((r: string) => ['SUPER_ADMIN', 'ADMIN', 'BISHOP', 'MEDICAL_DIRECTOR'].includes(r));

  if (isExec) {
    return {
      isStandingLead: true,
      start: '08:00',
      end: '16:00',
      expectedHours: 8,
      shiftCode: 'EXEC_LEAD_8H',
      label: 'Executive Leadership Duty (8am–4pm)',
    };
  }

  const lookupKeys = [params.userId, params.empId].filter(Boolean).map(String);
  let dbStaff: any = null;
  if (lookupKeys.length > 0) {
    dbStaff = await prisma.staff.findFirst({
      where: {
        OR: lookupKeys.flatMap((k) => [{ userId: k }, { employeeId: k }]),
      },
      include: { user: true },
    }).catch(() => null);
  }

  const meta = loadEmployeeMetadata();
  const empCode = dbStaff?.employeeId || params.empId || '';
  const empRecord = employees.find(
    (e) =>
      (empCode && String(e.id) === String(empCode)) ||
      (params.userId && (String(e.id) === String(params.userId) || String(e.userId) === String(params.userId)))
  );
  const empMeta = (empCode && meta[empCode]) || (empRecord?.id && meta[empRecord.id]) || undefined;

  const leadership = normalizeUnitLeadershipRole(empMeta?.unitLeadershipRole || empRecord?.unitLeadershipRole);
  const roleGroup = normalizeRoleGroupForLeadership(
    params.role || dbStaff?.user?.role || empMeta?.role || empRecord?.role,
    params.designation || empMeta?.designation || dbStaff?.designation || empRecord?.designation
  );

  // Nursing Unit Lead AND Nursing Deputy Lead work standing 8am–5pm (9h) with 24/7 emergency clock-in
  if (roleGroup === 'Nurse' && (leadership === 'UNIT_LEAD' || leadership === 'DEPUTY_LEAD')) {
    return {
      isStandingLead: true,
      start: '08:00',
      end: '17:00',
      expectedHours: 9,
      shiftCode: 'NURSING_LEAD_9H',
      label: 'Nursing Leadership Duty (8am–5pm)',
    };
  }

  // Every other Role's Unit Lead works standing 8am–4pm (8h) with 24/7 emergency clock-in
  if (leadership === 'UNIT_LEAD') {
    return {
      isStandingLead: true,
      start: '08:00',
      end: '16:00',
      expectedHours: 8,
      shiftCode: 'UNIT_LEAD_8H',
      label: `${roleGroup} Unit Lead Duty (8am–4pm)`,
    };
  }

  return {
    isStandingLead: false,
    start: '08:00',
    end: '16:00',
    expectedHours: 8,
    shiftCode: '',
    label: '',
  };
}

const handleAttendanceStatus = async (req: Request, res: Response) => {
  const reqUser = (req as any).user || {};
  const queryName = String(req.query.staffName || req.query.name || '').toLowerCase();
  const queryUsername = String(req.query.username || '').toLowerCase();
  const queryEmail = String(req.query.email || '').toLowerCase();
  const queryStaffId = String(req.query.staffId || '').toLowerCase();

  const empId = req.params.empId || reqUser.id || reqUser.staffId || reqUser.empId || reqUser.username || queryStaffId || queryUsername || '';
  const todayStr = new Date().toISOString().slice(0, 10);
  
  const currentFullName = (`${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim().toLowerCase()) || queryName;
  const currentUsername = String(reqUser.username || '').toLowerCase() || queryUsername;
  const currentEmail = String(reqUser.email || '').toLowerCase() || queryEmail;
  const currentStaffId = String(reqUser.staffId || reqUser.empId || '').toLowerCase() || queryStaffId;
  const currentId = String(reqUser.id || '').toLowerCase();
  const targetId = String(empId).toLowerCase();

  const emp = employees.find(e => 
    (e.id && e.id.toLowerCase() === targetId) || 
    (e.staffId && e.staffId.toLowerCase() === targetId) || 
    (e.email && e.email.toLowerCase() === targetId) ||
    (currentId && e.id?.toLowerCase() === currentId) ||
    (currentEmail && e.email?.toLowerCase() === currentEmail) ||
    (currentFullName && `${e.firstName} ${e.lastName}`.toLowerCase().includes(currentFullName)) ||
    (currentFullName && currentFullName.includes(`${e.firstName} ${e.lastName}`.toLowerCase())) ||
    (currentFullName && (currentFullName.includes('okon') || currentFullName.includes('mary')) && e.id === 'EMP-006') ||
    (targetId && (targetId.includes('d8496374') || targetId === 'cashier') && e.id === 'EMP-006') ||
    (currentId && currentId.includes('d8496374') && e.id === 'EMP-006')
  );
  const empName = emp ? `${emp.firstName} ${emp.lastName}`.toLowerCase() : '';
  const isMary = targetId.includes('mary') || targetId.includes('okon') || targetId === 'emp-006' || targetId === 'cashier' || targetId.includes('d8496374') || currentId.includes('d8496374') || currentFullName.includes('mary') || currentFullName.includes('okon') || (empName && (empName.includes('mary') || empName.includes('okon')));
  const isChinedu = targetId.includes('chinedu') || currentFullName.includes('chinedu') || currentUsername.includes('chinedu') || (empName && empName.includes('chinedu')) || targetId === 'emp-009' || currentStaffId === 'emp-009' || currentId === 'c1fd506d-d642-45bd-84c5-796c5ee31e1b';
  const isEmeka = targetId.includes('emeka') || currentFullName.includes('emeka') || currentUsername.includes('emeka') || (empName && empName.includes('emeka')) || targetId === 'emp-001' || currentStaffId === 'emp-001';

  const matchesLog = (a: any) => {
    if (!a) return false;
    const aEmp = String(a.empId || '').toLowerCase();
    const aUser = String(a.userId || '').toLowerCase();
    const aName = String(a.name || '').toLowerCase();

    if (targetId && (aEmp === targetId || aUser === targetId)) return true;
    if (currentId && (aEmp === currentId || aUser === currentId)) return true;
    if (currentStaffId && (aEmp === currentStaffId || aUser === currentStaffId)) return true;
    if (emp && aEmp === emp.id?.toLowerCase()) return true;
    if (isChinedu && (aName.includes('chinedu') || aEmp === 'emp-009' || aUser === 'c1fd506d-d642-45bd-84c5-796c5ee31e1b')) return true;
    if (isEmeka && (aName.includes('emeka') || aEmp === 'emp-001')) return true;
    if (isMary) {
      if (aEmp === 'emp-006' || aUser === 'cashier' || aUser === 'emp-006' || aUser.includes('d8496374') || aEmp.includes('d8496374')) return true;
      if (aName.includes('mary') || aName.includes('okon')) return true;
      return false;
    }
    const isGenericRole = ['cashier', 'admin', 'nurse', 'doctor', 'pharmacist', 'lab', 'user', 'staff', 'cfo', 'accountant'].includes(currentUsername);
    if (currentFullName && aName && (aName.includes(currentFullName) || currentFullName.includes(aName))) return true;
    if (currentUsername && (aEmp === currentUsername || aUser === currentUsername || (!isGenericRole && aName.includes(currentUsername)))) return true;
    return false;
  };

  const matchesShift = (s: any) => {
    if (!s) return false;
    const sCashier = String(s.cashierId || '').toLowerCase();
    const sUser = String(s.userId || '').toLowerCase();
    const sName = String(s.cashierName || '').toLowerCase();

    if (targetId && (sCashier === targetId || sUser === targetId)) return true;
    if (currentId && (sCashier === currentId || sUser === currentId)) return true;
    if (currentStaffId && (sCashier === currentStaffId || sUser === currentStaffId)) return true;
    if (emp && sCashier === emp.id?.toLowerCase()) return true;
    if (isChinedu && (sName.includes('chinedu') || sCashier === 'emp-009' || sUser === 'c1fd506d-d642-45bd-84c5-796c5ee31e1b')) return true;
    if (isEmeka && (sName.includes('emeka') || sCashier === 'emp-001')) return true;
    if (isMary) {
      if (sCashier === 'cashier' || sCashier === 'emp-006' || sUser === 'cashier' || sCashier.includes('d8496374') || sUser.includes('d8496374')) return true;
      if (sName.includes('mary') || sName.includes('okon')) return true;
      return false;
    }
    const isGenericRole = ['cashier', 'admin', 'nurse', 'doctor', 'pharmacist', 'lab', 'user', 'staff', 'cfo', 'accountant'].includes(currentUsername);
    if (currentFullName && sName && (sName.includes(currentFullName) || currentFullName.includes(sName))) return true;
    if (currentUsername && (sCashier === currentUsername || sUser === currentUsername || (!isGenericRole && sName.includes(currentUsername)))) return true;
    return false;
  };

  // Prioritize active (un-clocked-out) log first (even if started on previous days for 24h/48h shifts)
  let activeLog = attendanceLogs.find(a => matchesLog(a) && a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—' && (!a.clockOut || a.clockOut === '—' || a.clockOut === ''));

  // If not currently clocked in, find the latest log for today or recent
  let todayLog = activeLog || attendanceLogs.find(a => matchesLog(a) && a.date === todayStr);

  // Check active open shift
  const activeShift = cashierShifts.find(s => matchesShift(s) && s.status === 'OPEN');

  const scheduledShift = cashierShifts.find(s =>
    matchesShift(s) &&
    s.status === 'SCHEDULED' &&
    (s.scheduledDate === todayStr || (!s.scheduledDate && s.id?.includes('today')))
  );

  const hasCompletedClockOut = Boolean(todayLog?.clockOut && todayLog.clockOut !== '—' && !activeLog);

  // Dynamic Approved Leave Check for this specific staff member
  const approvedLeaveToday = leaveRequests.find(l => {
    const isApproved = l.status === 'APPROVED' || l.status === 'Approved' || l.status === 'Approved & Synced';
    if (!isApproved) return false;
    const isMatch =
      (emp && (l.empId === emp.id || l.staffId === emp.id)) ||
      (currentStaffId && (l.empId?.toLowerCase() === currentStaffId || l.staffId?.toLowerCase() === currentStaffId)) ||
      (targetId && (l.empId?.toLowerCase() === targetId || l.staffId?.toLowerCase() === targetId)) ||
      (isMary && (l.empId === 'EMP-006' || l.name?.toLowerCase().includes('mary okon') || l.name?.toLowerCase().includes('okon') || l.name?.toLowerCase().includes('mary'))) ||
      (isChinedu && (l.empId === 'EMP-009' || l.name?.toLowerCase().includes('chinedu'))) ||
      (currentFullName && l.name && (l.name.toLowerCase().includes(currentFullName.toLowerCase()) || currentFullName.toLowerCase().includes(l.name.toLowerCase())));
    if (!isMatch) return false;
    const s = l.startDate;
    const e = l.endDate || l.startDate;
    return todayStr >= s && todayStr <= e;
  });

  const isClockedIn = Boolean(
    !hasCompletedClockOut && (
      activeLog ||
      activeShift ||
      (todayLog && todayLog.status !== 'ABSENT' && todayLog.clockIn && todayLog.clockIn !== '—' && (!todayLog.clockOut || todayLog.clockOut === '—' || todayLog.clockOut === ''))
    )
  );

  const safeClockInIso = isClockedIn ? (
    (activeLog?.clockInIso && !isNaN(new Date(activeLog.clockInIso).getTime()) ? activeLog.clockInIso : null) ||
    (activeLog?.date && activeLog?.clockIn && activeLog.clockIn !== '—' && /^\d{1,2}:\d{2}/.test(activeLog.clockIn) ? `${activeLog.date}T${activeLog.clockIn}:00` : null) ||
    (todayLog?.clockInIso && !isNaN(new Date(todayLog.clockInIso).getTime()) ? todayLog.clockInIso : null) ||
    (activeShift?.openedAt && !isNaN(new Date(activeShift.openedAt).getTime()) ? activeShift.openedAt : null) ||
    null
  ) : null;

  const safeClockInTime = isClockedIn ? (
    (activeLog?.clockIn && activeLog.clockIn !== '—' && activeLog.clockIn !== 'Invalid Date' ? activeLog.clockIn : null) ||
    (todayLog?.clockIn && todayLog.clockIn !== '—' && todayLog.clockIn !== 'Invalid Date' && todayLog.status !== 'ABSENT' ? todayLog.clockIn : null) ||
    (activeShift?.openedAt && !isNaN(new Date(activeShift.openedAt).getTime()) ? new Date(activeShift.openedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null) ||
    null
  ) : null;

  const standingDuty = await resolveStaffStandingLeadershipDuty({
    userId: currentId,
    empId: emp?.id || currentStaffId || targetId,
    role: reqUser?.role || emp?.role,
    roles: reqUser?.roles,
    designation: reqUser?.designation || emp?.designation,
  });

  const baseShiftAccess = evaluateStaffShiftWindow({
    empId: emp?.id || currentStaffId || targetId,
    userId: currentId,
    staffName: emp ? `${emp.firstName} ${emp.lastName}`.trim() : currentFullName,
    department: emp?.department || (reqUser as any)?.department || '',
    role: emp?.role || reqUser?.role || '',
  });

  // Unit Leads (8am–4pm) & Nursing Unit Lead / Deputy Lead (8am–5pm) have 24/7 emergency clock-in and are never blocked by shift windows
  const shiftAccess = standingDuty.isStandingLead
    ? {
        ...baseShiftAccess,
        allowedToClockIn: true,
        reason: 'ON_SHIFT_WINDOW' as const,
        assignedShift: {
          id: 'STANDING_LEADERSHIP',
          date: todayStr,
          shiftType: standingDuty.shiftCode,
          start: standingDuty.start,
          end: standingDuty.end,
          label: standingDuty.label,
        },
      }
    : baseShiftAccess;

  res.json({
    success: true,
    data: {
      isClockedIn,
      isOnApprovedLeave: Boolean(approvedLeaveToday),
      approvedLeave: approvedLeaveToday || null,
      activeLog: activeLog || null,
      todayLog: todayLog || null,
      activeShift: activeShift || null,
      scheduledShift: scheduledShift || null,
      shiftAccess,
      clockInIso: safeClockInIso,
      clockInTime: safeClockInTime,
      clockInDate: activeLog?.date || todayLog?.date || todayStr,
      serverTime: new Date().toISOString(),
    }
  });
};

router.get('/attendance/status', handleAttendanceStatus);
router.get('/attendance/status/:empId', handleAttendanceStatus);

// POST /hr/attendance/clock-in — Direct Biometric / Web Clock-In
router.post('/attendance/clock-in', async (req: Request, res: Response) => {
  try {
    const { empId, staffName, role, department, shift, notes, autoStartShift, location, clockInLocation, gpsLat, gpsLng } = req.body;
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    const emp = employees.find(e => e.id === empId || e.staffId === empId || e.email === empId);
    const resolvedName = staffName || (emp ? `${emp.firstName} ${emp.lastName}` : 'Hospital Staff Member');
    const resolvedRole = role || emp?.role || emp?.designation || 'Staff Officer';
    const resolvedDept = department || emp?.department || 'General Clinical';
    const isMary = String(empId).toLowerCase().includes('mary') || empId === 'EMP-006' || resolvedName.toLowerCase().includes('mary');

    // ── LEAVE LOCK CHECK: Prevent clock-in if employee has an active approved leave today ──
    const activeApprovedLeave = leaveRequests.find(l => {
      const isApproved = l.status === 'APPROVED' || l.status === 'Approved' || l.status === 'Approved & Synced';
      if (!isApproved) return false;
      const isMatch =
        (emp && (l.empId === emp.id || l.staffId === emp.id)) ||
        (l.empId === empId || l.staffId === empId) ||
        (isMary && (l.empId === 'EMP-006' || l.name?.toLowerCase().includes('mary okon'))) ||
        (l.name && (l.name.toLowerCase().includes(resolvedName.toLowerCase()) || resolvedName.toLowerCase().includes(l.name.toLowerCase())));
      if (!isMatch) return false;
      const s = l.startDate;
      const e = l.endDate || l.startDate;
      return todayStr >= s && todayStr <= e;
    });

    if (activeApprovedLeave) {
      return res.status(400).json({
        success: false,
        code: 'ON_APPROVED_LEAVE_LOCKED',
        message: `🚫 Clock-In Locked: You are currently on Approved ${activeApprovedLeave.type || 'Annual'} Leave (${activeApprovedLeave.startDate} to ${activeApprovedLeave.endDate}). Your shifts have been reassigned to relief officer ${activeApprovedLeave.reliefOfficer || 'Relief Officer'}. Biometric clock-in is locked during approved leave periods.`,
        data: {
          leave: activeApprovedLeave
        }
      });
    }

    // ── ASSIGNED SHIFT WINDOW CHECK: Enforce rostered shift hours (Unit Leads 8am–4pm & Nursing Lead/Deputy 8am–5pm have 24/7 emergency clock-in) ──
    const reqUserRole = String((req as any).user?.role || '').toUpperCase();
    const standingDuty = await resolveStaffStandingLeadershipDuty({
      userId: String((req as any).user?.userId || (req as any).user?.id || ''),
      empId: emp?.id || String(empId || ''),
      role: (req as any).user?.role || resolvedRole,
      roles: (req as any).user?.roles,
      designation: (req as any).user?.designation || emp?.designation,
    });
    const isExemptLead = standingDuty.isStandingLead;

    if (!isExemptLead) {
      const shiftCheck = evaluateStaffShiftWindow({
        empId: emp?.id || String(empId || ''),
        userId: String((req as any).user?.id || ''),
        staffName: resolvedName,
        department: resolvedDept,
        role: resolvedRole,
      });
      if (!shiftCheck.allowedToClockIn) {
        const colleaguesText = shiftCheck.currentShiftColleagues.length > 0
          ? ` Currently on shift: ${shiftCheck.currentShiftColleagues.map(c => c.name).join(', ')}.`
          : '';
        return res.status(403).json({
          success: false,
          code: shiftCheck.reason,
          shiftAccess: shiftCheck,
          message: shiftCheck.reason === 'PENDING_MATRON_APPROVAL'
            ? `Your nursing duty roster (${shiftCheck.assignedShift?.label}) is awaiting approval from the Nursing Unit Lead before clock-in is enabled.`
            : shiftCheck.reason === 'SHIFT_REASSIGNED'
            ? `Your shift (${shiftCheck.assignedShift?.label}) has been reassigned to ${shiftCheck.reassignedTo}.${colleaguesText}`
            : shiftCheck.reason === 'NO_ASSIGNED_SHIFT'
            ? `No duty shift has been assigned to you yet. Please contact your Unit Lead or Hospital Administrator to assign your shift before clocking in.${colleaguesText}`
            : `You are not yet on your assigned shift (${shiftCheck.assignedShift?.label}) and cannot clock in until your shift starts.${colleaguesText}`,
        });
      }
    }

    // Check if already clocked in (even if started on previous days for 24h/48h shifts)
    let existingLog = attendanceLogs.find(a => 
      (a.empId === empId || (emp && a.empId === emp.id) || a.name?.toLowerCase() === resolvedName.toLowerCase() || (isMary && (a.empId === 'EMP-006' || a.name?.toLowerCase().includes('mary')))) && 
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
    );

    if (existingLog) {
      return res.json({ 
        success: true, 
        message: `${resolvedName} is already clocked in from ${existingLog.date} at ${existingLog.clockIn}.`, 
        data: existingLog 
      });
    }

    const assignedShift = shift || 'Standard Day Shift (08:00 – 16:00)';
    const isLate = isClockInLate(nowTime, assignedShift);

    // Detect whether the clocking-in staff member is a Cashier / Billing / Revenue officer
    const cashierRoleHay = `${reqUserRole} ${resolvedRole} ${resolvedDept} ${resolvedName} ${assignedShift}`.toLowerCase();
    const isCashierOfficer =
      ['CASHIER', 'BILLING_OFFICER', 'REVENUE_OFFICER', 'BURSAR'].includes(reqUserRole) ||
      /(cashier|billing|revenue|cash desk|bursar)/.test(cashierRoleHay);

    // Auto-start matching scheduled shift for today if requested or exists
    let startedShift: any = null;
    const scheduledShift = cashierShifts.find(s => 
      (s.cashierId === empId || (emp && s.cashierId === emp.id) || s.cashierName?.toLowerCase().includes(resolvedName.toLowerCase()) || (isMary && (s.cashierId === 'cashier' || s.cashierName?.toLowerCase().includes('mary')))) &&
      s.status === 'SCHEDULED' &&
      (s.scheduledDate === todayStr || (!s.scheduledDate && s.id.includes('today')))
    );

    if (scheduledShift) {
      scheduledShift.status = 'OPEN';
      scheduledShift.openedAt = nowIso;
      // Auto-assign default Cash Drawer for Cashiers even if HR left cashDrawer blank on the roster
      const curDrawer = String(scheduledShift.cashDrawer || '').trim();
      if (isCashierOfficer && (!curDrawer || curDrawer === '—' || curDrawer === '-' || curDrawer.toLowerCase() === 'n/a')) {
        scheduledShift.cashDrawer = 'Main Cash Desk — Drawer A';
        if (scheduledShift.openingBalance == null) {
          scheduledShift.openingBalance = 0;
          scheduledShift.expectedClosingBalance = 0;
        }
      }
      startedShift = scheduledShift;
      syncShiftBalances();
    } else if (isCashierOfficer) {
      // Cashier clocked in without a pre-scheduled till shift — auto-open a default till so they can collect immediately
      const existingOpenTill = cashierShifts.find(s =>
        s.status === 'OPEN' &&
        (s.cashierId === empId || (emp && s.cashierId === emp.id) || s.cashierName?.toLowerCase().includes(resolvedName.toLowerCase()))
      );
      if (existingOpenTill) {
        const curDrawer = String(existingOpenTill.cashDrawer || '').trim();
        if (!curDrawer || curDrawer === '—' || curDrawer === '-' || curDrawer.toLowerCase() === 'n/a') {
          existingOpenTill.cashDrawer = 'Main Cash Desk — Drawer A';
        }
        startedShift = existingOpenTill;
      } else {
        const autoTillShift = {
          id: `shift_auto_till_${emp?.id || empId || 'cashier'}_${todayStr}_${Date.now().toString().slice(-4)}`,
          shiftNumber: `SHF-${new Date().getFullYear()}-${String(cashierShifts.length + 1).padStart(3, '0')}`,
          location: clockInLocation || location || 'Main Outpatient Cash Desk #01',
          cashDrawer: 'Main Cash Desk — Drawer A',
          cashierId: emp?.id || empId || 'cashier',
          userId: String((req as any).user?.id || emp?.id || empId || ''),
          cashierName: `${resolvedName} (${resolvedRole || 'Cashier'})`,
          staffRole: resolvedRole || 'Cashier',
          shiftType: assignedShift,
          shiftName: assignedShift,
          scheduledDate: todayStr,
          startTime: nowTime,
          endTime: '16:00',
          openingBalance: 0,
          expectedClosingBalance: 0,
          actualClosingBalance: null,
          cashCollected: 0,
          posCollected: 0,
          transferCollected: 0,
          hmoBilled: 0,
          totalInflow: 0,
          variance: 0,
          status: 'OPEN',
          openedAt: nowIso,
          closedAt: null,
          isReconciled: false,
          configuredBy: 'Auto-Till on Biometric Clock-In',
        };
        cashierShifts.unshift(autoTillShift);
        startedShift = autoTillShift;
      }
      syncShiftBalances();
    }

    const assignedLocation = clockInLocation || location || (startedShift?.location) || 'Main Outpatient Cash Desk #01';
    const isCoveredShift = Boolean(startedShift?.isCoverShift || startedShift?.isReliefShift || startedShift?.coveredForStaffName);

    const newLog: any = {
      id: `ATT-${Date.now()}`,
      empId: empId || emp?.id || (isMary ? 'EMP-006' : 'EMP-001'),
      name: resolvedName,
      role: resolvedRole,
      department: resolvedDept,
      date: todayStr,
      clockIn: nowTime,
      clockInIso: nowIso,
      clockInTimestamp: Date.now(),
      clockInLocation: assignedLocation,
      clockOut: '—',
      clockOutLocation: '—',
      gpsLat: typeof gpsLat === 'number' ? gpsLat : null,
      gpsLng: typeof gpsLng === 'number' ? gpsLng : null,
      geofenceStatus: typeof gpsLat === 'number' ? 'WITHIN_PREMISES' : 'VERIFIED_STATION',
      status: isLate ? 'LATE' : 'PRESENT',
      source: 'BIOMETRIC_PORTAL',
      shift: assignedShift,
      notes: notes || (isCoveredShift
        ? `Shift cover for ${startedShift?.coveredForStaffName || startedShift?.relievingFor || 'colleague'} (Authorized by ${startedShift?.coverAuthorizedBy || 'Unit Lead'})`
        : (isLate ? 'Clocked in after shift scheduled start (Late Arrival)' : 'Clocked in via Biometric Attendance Portal')),
      ...(isCoveredShift ? {
        isCoverShift: true,
        isReliefShift: true,
        coveredForStaffId: startedShift?.coveredForStaffId || startedShift?.previousCashierId || null,
        coveredForStaffName: startedShift?.coveredForStaffName || startedShift?.relievingFor || startedShift?.previousCashierName || null,
        coveredByStaffId: emp?.id || empId || null,
        coveredByStaffName: resolvedName,
        coverAuthorizedBy: startedShift?.coverAuthorizedBy || startedShift?.reassignedBy || 'Unit Lead',
        coverReason: startedShift?.coverReason || startedShift?.reassignmentNotes || 'Authorized Shift Cover',
        shiftId: startedShift?.id || null,
      } : {}),
    };

    attendanceLogs.unshift(newLog);
    persistAttendanceLogs();
    if (startedShift) persistCashierShifts();

    res.status(201).json({ 
      success: true, 
      message: `Clock-In registered successfully for ${resolvedName} at ${nowTime}!`, 
      data: newLog,
      startedShift
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to clock in' });
  }
});

// ── Helper: Identify generic auto-generated clock notes vs real handover notes ──
function isSubstantiveHandoverNote(note: any): boolean {
  const s = String(note || '').trim();
  if (s.length < 6) return false;
  const genericPatterns = [
    /^clocked in via biometric attendance portal$/i,
    /^clocked in after shift scheduled start/i,
    /^dashboard 1-click biometric punch$/i,
    /^clock-out logged directly$/i,
    /^biometric shift logged$/i,
    /^handover completed successfully$/i,
    /^auto-closed/i,
    /^seamless rollover from previous shift/i,
    /^shift updated in-place from/i,
  ];
  if (genericPatterns.some(rx => rx.test(s))) return false;
  if (/auto-closed at scheduled shift end/i.test(s) && /seamless rollover|shift updated in-place/i.test(s)) return false;
  return true;
}

function saveHandoverAudioFile(handoverId: string, dataUrl?: string | null): string | null {
  try {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:audio/')) return null;
    const match = dataUrl.match(/^data:audio\/([a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/);
    if (!match) return null;
    const rawExt = match[1].toLowerCase();
    const ext = rawExt.includes('ogg') ? 'ogg' : rawExt.includes('wav') ? 'wav' : rawExt.includes('mp4') || rawExt.includes('m4a') ? 'm4a' : 'webm';
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length < 200 || buf.length > 15 * 1024 * 1024) return null;
    const dir = path.join(process.cwd(), 'uploads', 'handovers');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const safeId = handoverId.replace(/[^A-Za-z0-9_-]/g, '');
    const fileName = `${safeId}.${ext}`;
    fs.writeFileSync(path.join(dir, fileName), buf);
    return `/uploads/handovers/${fileName}`;
  } catch {
    return null;
  }
}

// ── GET /api/hr/attendance/incoming-handovers ─────────────────────────────────
// Returns outgoing handover notes from the previous shift(s) for the same role/unit
router.get('/attendance/incoming-handovers', async (req: Request, res: Response) => {
  try {
    const reqUser: any = (req as any).user || {};
    const qRole = String(req.query.role || reqUser.role || '').trim().toLowerCase();
    const qDept = String(req.query.department || '').trim().toLowerCase();
    const qEmpId = String(req.query.empId || reqUser.userId || '').trim().toLowerCase();
    const qStaffName = String(req.query.staffName || '').trim().toLowerCase();

    const cutoffMs = Date.now() - 28 * 60 * 60 * 1000; // Last 28 hours (covers 24h & overnight shifts)

    const normalizeRoleKey = (r: string) => {
      const s = r.toLowerCase();
      if (/nurs|matron|midwi/.test(s)) return 'nurse';
      if (/record|recept|front|him/.test(s)) return 'records';
      if (/cashier|billing|revenue|bursar/.test(s)) return 'cashier';
      if (/doctor|physician|consultant|medical|surgeon/.test(s)) return 'doctor';
      if (/pharm/.test(s)) return 'pharmacy';
      if (/lab|scientist|pathol/.test(s)) return 'lab';
      if (/radio|scan|imag/.test(s)) return 'radiology';
      if (/insur|hmo/.test(s)) return 'insurance';
      if (/finance|account/.test(s)) return 'finance';
      return s;
    };

    const targetRoleKey = normalizeRoleKey(qRole);

    const seen = new Set<string>();
    const handovers: any[] = [];

    for (const log of attendanceLogs) {
      if (!log.clockOut || log.clockOut === '—' || log.clockOut === '') continue;
      const outMs = log.clockOutIso ? new Date(log.clockOutIso).getTime() : 0;
      if (outMs && outMs < cutoffMs) continue;

      const rawNote = String(log.handoverNote || log.notes || '').trim();
      if (!isSubstantiveHandoverNote(rawNote)) continue;

      // Exclude self
      const logEmpId = String(log.empId || '').toLowerCase();
      const logName = String(log.name || '').trim().toLowerCase();
      if ((qEmpId && logEmpId === qEmpId) || (qStaffName && logName && logName === qStaffName)) continue;

      // Match same role category strictly (never cross-show Lab handovers to Pharmacy, etc.)
      const logRoleKey = normalizeRoleKey(String(log.role || ''));
      const logDept = String(log.department || '').trim().toLowerCase();
      const genericDepts = new Set(['clinical operations', 'hospital operations', 'general', 'hospital', 'all', 'staff']);
      const knownRoleFamilies = new Set(['nurse', 'records', 'cashier', 'doctor', 'pharmacy', 'lab', 'radiology', 'insurance', 'finance']);

      // If both incoming and outgoing belong to distinct known clinical/unit role families, NEVER mix them
      if (knownRoleFamilies.has(targetRoleKey) && knownRoleFamilies.has(logRoleKey) && targetRoleKey !== logRoleKey) {
        continue;
      }

      const roleMatch = Boolean(targetRoleKey && logRoleKey && targetRoleKey === logRoleKey);
      const deptMatch = Boolean(
        qDept &&
        logDept &&
        !genericDepts.has(qDept) &&
        !genericDepts.has(logDept) &&
        (logDept === qDept || logDept.includes(qDept) || qDept.includes(logDept))
      );

      if (!roleMatch && !deptMatch) continue;

      const dedupKey = `${logName}_${log.date}_${log.clockOut}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      handovers.push({
        id: log.id,
        handoverId: log.handoverId || null,
        staffName: log.name || 'Outgoing Staff',
        role: log.role || 'Staff',
        department: log.department || 'Hospital Operations',
        shiftName: log.shift || 'Previous Shift',
        date: log.date,
        clockIn: log.clockIn || '—',
        clockOut: log.clockOut || '—',
        clockOutIso: log.clockOutIso || null,
        handoverNote: rawNote,
        handoverAudioUrl: log.handoverAudioUrl || null,
      });
    }

    handovers.sort((a, b) => {
      const ta = a.clockOutIso ? new Date(a.clockOutIso).getTime() : 0;
      const tb = b.clockOutIso ? new Date(b.clockOutIso).getTime() : 0;
      return tb - ta;
    });

    res.json({
      success: true,
      count: handovers.length,
      data: handovers.slice(0, 6),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to load incoming handover notes' });
  }
});

// ── GET /api/hr/attendance/handover-draft ─────────────────────────────────────
// Generates a detailed draft shift handover report covering the staff's entire active shift (including overnight shifts)
router.get('/attendance/handover-draft', async (req: Request, res: Response) => {
  try {
    const reqUser: any = (req as any).user || {};
    const qEmpId = String(req.query.empId || reqUser.userId || '').trim();
    const qStaffName = String(req.query.staffName || '').trim();
    const qRole = String(req.query.role || reqUser.role || 'Staff').trim();
    const qDept = String(req.query.department || '').trim();

    const emp = employees.find(e => e.id === qEmpId || e.staffId === qEmpId || e.email === qEmpId);
    const resolvedName = qStaffName || (emp ? `${emp.firstName} ${emp.lastName}` : (reqUser.name || 'Staff Officer'));
    const resolvedRole = qRole || emp?.role || 'Staff';
    const resolvedDept = qDept || emp?.department || 'Hospital Operations';

    // Locate the staff member's currently active shift log (even if clocked in yesterday on a night shift)
    const activeLog = attendanceLogs.find(a =>
      (a.empId === qEmpId || (emp && a.empId === emp.id) || (resolvedName && a.name?.toLowerCase().includes(resolvedName.toLowerCase()))) &&
      a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
    );

    const userId = String(reqUser.id || reqUser.userId || '');
    const now = new Date();
    const resolvedClockInDt = activeLog ? resolveLogClockInDate(activeLog) : null;
    let shiftStartDate = resolvedClockInDt;
    if (!shiftStartDate && userId) {
      const lastLogin = await prisma.auditLog.findFirst({
        where: { userId, action: { in: ['auth.login', 'auth.biometric_login', 'auth.quick_switch'] } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }).catch(() => null);
      if (lastLogin?.createdAt) shiftStartDate = new Date(lastLogin.createdAt);
    }
    if (!shiftStartDate || Number.isNaN(shiftStartDate.getTime())) {
      shiftStartDate = new Date(now.getTime() - 8 * 60 * 60 * 1000);
    }

    const forceRefresh = String(req.query.refresh || '').toLowerCase() === 'true';

    // Preserve any custom staff remarks from an earlier saved handover on this active shift,
    // while ALWAYS regenerating the live natural-language shift summary!
    let preservedCustomRemarks = '';
    if (!forceRefresh && activeLog?.handoverDraft && String(activeLog.handoverDraft).trim().length > 5) {
      const prevText = String(activeLog.handoverDraft);
      const markers = ['Pending / Remarks for Incoming Shift:', 'ADDITIONAL STAFF REMARKS / PENDING FOLLOW-UP:'];
      const matchedMarker = markers.find((m) => prevText.includes(m));
      if (matchedMarker) {
        const tail = prevText.slice(prevText.indexOf(matchedMarker) + matchedMarker.length).trim();
        const defaultRemarks = new Set([
          '• All desk/unit responsibilities handed over cleanly to the incoming shift.',
          'All desk and unit responsibilities have been handed over smoothly to the incoming team.',
        ]);
        if (tail && !defaultRemarks.has(tail)) {
          preservedCustomRemarks = tail;
        }
      } else if (!prevText.startsWith('SHIFT HANDOVER REPORT') && !prevText.startsWith('Shift Handover —')) {
        preservedCustomRemarks = prevText.trim();
      }
    }

    const roleLower = `${resolvedRole} ${resolvedDept}`.toLowerCase();
    const timeRange = { gte: shiftStartDate, lte: now };

    const activityBullets: string[] = [];
    const pendingNotes: string[] = [];
    const metrics: Record<string, any> = {};

    const startLabel = shiftStartDate.toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    const endLabel = now.toLocaleString('en-GB', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });

    const isRecords = /record|recept|front|him/.test(roleLower);
    const isCashier = /cashier|billing|revenue|bursar|finance/.test(roleLower);
    const isNurse = /nurs|matron|midwi/.test(roleLower);
    const isDoctor = /doctor|physician|consultant|medical|surgeon/.test(roleLower) && !isRecords && !isNurse;
    const isPharm = /pharm/.test(roleLower);
    const isLab = !isPharm && /lab|scientist|pathol/.test(roleLower);

    let defaultClosing = 'All desk and unit responsibilities have been handed over cleanly to the incoming shift.';

    // 1. Records / Reception / Front Desk
    if (isRecords) {
      defaultClosing = 'The reception desk, patient folders, and registration logs are up to date and handed over cleanly.';
      const [newPatients, recentVisits, waitingVisits, appointmentsCount, totalNewPats, totalVisits] = await Promise.all([
        prisma.patient.findMany({
          where: { createdAt: timeRange },
          select: { firstName: true, lastName: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }).catch(() => [] as any[]),
        prisma.visit.findMany({
          where: { createdAt: timeRange },
          include: { patient: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }).catch(() => [] as any[]),
        prisma.visit.count({ where: { status: { in: ['WAITING', 'CHECKED_IN'] } } }).catch(() => 0),
        prisma.appointment.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.patient.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.visit.count({ where: { createdAt: timeRange } }).catch(() => 0),
      ]);
      metrics.newPatients = totalNewPats;
      metrics.visitsOpened = totalVisits;
      metrics.waitingPatients = waitingVisits;
      metrics.appointmentsLogged = appointmentsCount;

      const names = newPatients.map((p: any) => `${p.firstName || ''} ${p.lastName || ''}`.trim()).filter(Boolean);
      const vNames = Array.from(new Set(recentVisits.map((v: any) => `${v.patient?.firstName || ''} ${v.patient?.lastName || ''}`.trim()).filter(Boolean)));

      activityBullets.push(
        `Registered ${totalNewPats} new patient${totalNewPats === 1 ? '' : 's'} into the MPI${names.length > 0 ? ` (${names.join(', ')}${totalNewPats > names.length ? ', and others' : ''})` : ''}.`
      );
      activityBullets.push(
        `Checked in ${totalVisits} patient visit${totalVisits === 1 ? '' : 's'}${vNames.length > 0 ? ` (${vNames.slice(0, 4).join(', ')}${totalVisits > 4 ? ', and others' : ''})` : ''}.`
      );
      activityBullets.push(`Scheduled / logged ${appointmentsCount} clinic appointment${appointmentsCount === 1 ? '' : 's'}.`);
      if (waitingVisits > 0) {
        pendingNotes.push(`${waitingVisits} patient${waitingVisits === 1 ? ' is' : 's are'} currently waiting in the queue for the next clinical unit.`);
      }
    }

    // 2. Cashier / Billing / Revenue
    if (isCashier) {
      defaultClosing = 'Please verify physical cash in the drawer upon clock-in. All receipts and billing entries are reconciled.';
      const [paidInvoices, invoicesCount] = await Promise.all([
        prisma.invoice.findMany({
          where: { createdAt: timeRange, status: { in: ['PAID', 'PARTIALLY_PAID', 'SETTLED'] } },
          select: { amountPaid: true, total: true },
        }).catch(() => [] as any[]),
        prisma.invoice.count({ where: { createdAt: timeRange } }).catch(() => 0),
      ]);
      const totalCollected = paidInvoices.reduce((sum: number, inv: any) => sum + Number(inv.amountPaid || inv.total || 0), 0);
      metrics.receiptsIssued = paidInvoices.length;
      metrics.totalCollected = totalCollected;
      metrics.invoicesCount = invoicesCount;

      activityBullets.push(`Processed ${invoicesCount} patient bill${invoicesCount === 1 ? '' : 's'} during the shift.`);
      activityBullets.push(`Issued ${paidInvoices.length} official payment receipt${paidInvoices.length === 1 ? '' : 's'} totaling ₦${totalCollected.toLocaleString()}.`);
    }

    // 3. Nursing / Midwifery
    if (isNurse) {
      defaultClosing = 'All vital signs charts, fluid sheets, and scheduled medication rounds are up to date. Ward left clean and orderly.';
      const [triages, emarCount, newAdmissions, activeAdmissions] = await Promise.all([
        prisma.triageRecord.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.eMARRecord.count({ where: { administeredTime: timeRange } }).catch(() => 0),
        prisma.admission.count({ where: { admittedAt: timeRange } }).catch(() => 0),
        prisma.admission.count({ where: { status: 'ADMITTED' } }).catch(() => 0),
      ]);
      metrics.triages = triages;
      metrics.emarAdministered = emarCount;
      metrics.newAdmissions = newAdmissions;
      metrics.activeInpatients = activeAdmissions;

      activityBullets.push(`Recorded triage and vital signs assessments for ${triages} patient${triages === 1 ? '' : 's'}.`);
      activityBullets.push(`Administered ${emarCount} scheduled ward medication dose${emarCount === 1 ? '' : 's'} on eMAR.`);
      activityBullets.push(`Handled ${newAdmissions} new ward admission${newAdmissions === 1 ? '' : 's'} (current ward census: ${activeAdmissions} active inpatient${activeAdmissions === 1 ? '' : 's'}).`);
      if (activeAdmissions > 0) {
        pendingNotes.push(`Continue scheduled vital signs monitoring and due medication rounds for ${activeAdmissions} active inpatient${activeAdmissions === 1 ? '' : 's'}.`);
      }
    }

    // 4. Doctors / Clinicians
    if (isDoctor) {
      defaultClosing = 'All consulted patients have documented clinical plans. Please review returning investigation results and continue inpatient follow-ups.';
      const [encounters, prescriptions, labOrders, recentEncounters] = await Promise.all([
        prisma.encounter.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.pharmacyPrescription.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.labOrder.count({ where: { createdAt: timeRange } }).catch(() => 0),
        prisma.encounter.findMany({
          where: { createdAt: timeRange },
          include: { patient: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 4,
        }).catch(() => [] as any[]),
      ]);
      metrics.encounters = encounters;
      metrics.prescriptions = prescriptions;
      metrics.labOrders = labOrders;

      const pNames = Array.from(new Set(recentEncounters.map((e: any) => `${e.patient?.firstName || ''} ${e.patient?.lastName || ''}`.trim()).filter(Boolean)));
      activityBullets.push(`Attended to ${encounters} clinical consultation${encounters === 1 ? '' : 's'}${pNames.length > 0 ? ` (${pNames.join(', ')})` : ''}.`);
      activityBullets.push(`Wrote and dispatched ${prescriptions} medication prescription${prescriptions === 1 ? '' : 's'}.`);
      activityBullets.push(`Requested ${labOrders} laboratory investigation${labOrders === 1 ? '' : 's'}.`);
      if (labOrders > 0) {
        pendingNotes.push('Follow up on pending laboratory results requested during this shift and adjust treatment plans accordingly.');
      }
    }

    // 5. Pharmacy
    if (isPharm) {
      defaultClosing = 'Dispensary shelves, cold-chain storage, and controlled drug registers are in good order.';
      const [dispensedRows, dispensedCount, pendingRx] = await Promise.all([
        prisma.pharmacyPrescription.findMany({
          where: { updatedAt: timeRange, status: 'DISPENSED' },
          include: { patient: { select: { firstName: true, lastName: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        }).catch(() => [] as any[]),
        prisma.pharmacyPrescription.count({ where: { updatedAt: timeRange, status: 'DISPENSED' } }).catch(() => 0),
        prisma.pharmacyPrescription.count({ where: { status: { in: ['PENDING', 'PENDING_VERIFICATION', 'VERIFIED'] } } }).catch(() => 0),
      ]);
      metrics.dispensed = dispensedCount;
      metrics.pendingRx = pendingRx;

      const pNames = Array.from(new Set(dispensedRows.map((r: any) => `${r.patient?.firstName || ''} ${r.patient?.lastName || ''}`.trim()).filter(Boolean)));
      activityBullets.push(`Verified and dispensed ${dispensedCount} prescription${dispensedCount === 1 ? '' : 's'}${pNames.length > 0 ? ` (${pNames.slice(0, 4).join(', ')}${dispensedCount > 4 ? ', and others' : ''})` : ''}.`);
      if (pendingRx > 0) {
        pendingNotes.push(`${pendingRx} pending prescription${pendingRx === 1 ? ' is' : 's are'} in the dispensary queue awaiting verification and dispensing.`);
      }
    }

    // 6. Laboratory
    if (isLab) {
      defaultClosing = 'Workbenches, reagents, and analyzers have been left clean and ready for the incoming shift.';
      const [completedRows, completedLabs, pendingLabs] = await Promise.all([
        prisma.labOrder.findMany({
          where: { updatedAt: timeRange, status: 'COMPLETED' },
          include: { patient: { select: { firstName: true, lastName: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        }).catch(() => [] as any[]),
        prisma.labOrder.count({ where: { updatedAt: timeRange, status: 'COMPLETED' } }).catch(() => 0),
        prisma.labOrder.count({ where: { status: { in: ['PENDING', 'IN_PROGRESS', 'SAMPLE_COLLECTED', 'SPECIMEN_COLLECTED'] } } }).catch(() => 0),
      ]);
      metrics.completedLabs = completedLabs;
      metrics.pendingLabs = pendingLabs;

      const lNames = Array.from(new Set(completedRows.map((r: any) => `${r.patient?.firstName || ''} ${r.patient?.lastName || ''}`.trim()).filter(Boolean)));
      activityBullets.push(`Completed and released verified results for ${completedLabs} lab test order${completedLabs === 1 ? '' : 's'}${lNames.length > 0 ? ` (${lNames.slice(0, 4).join(', ')})` : ''}.`);
      if (pendingLabs > 0) {
        pendingNotes.push(`${pendingLabs} pending sample${pendingLabs === 1 ? '/order is' : 's/orders are'} awaiting processing or result release.`);
      }
    }

    // 7. Comprehensive cross-unit AuditLog activity scanner (captures ALL saved staff actions across every module — including out-of-jurisdiction procedures, referrals, discharges, certificates, etc.)
    if (userId) {
      const userAuditLogs = await prisma.auditLog.findMany({
        where: { userId, createdAt: timeRange },
        select: { action: true, resourceType: true, changes: true },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }).catch(() => [] as any[]);

      const humanActionMap: Record<string, string> = {
        'emr.finalize_note': 'Finalized patient clinical notes',
        'emr.save_soap': 'Documented clinical SOAP notes',
        'nursing.procedure.completed': 'Completed & billed nursing/bedside procedures',
        'nursing.procedure.ordered': 'Ordered oxygen / respiratory or nursing procedures',
        'nursing.procedure.started': 'Started oxygen / respiratory equipment timers',
        'appointment.specialist_referral': 'Booked Specialist Clinic referral appointments',
        'appointment.create': 'Scheduled clinic appointments',
        'appointment.cancel': 'Cancelled clinic appointments',
        'specialist_clinics.update': 'Updated Specialist Clinic schedules',
        'ipd.discharge': 'Completed formal inpatient discharges',
        'emergency.discharge': 'Completed Emergency (A&E) patient discharges',
        'birth_certificate.issue': 'Issued official Birth Certificates',
        'death_certificate.certify': 'Certified official Medical Cause of Death Certificates',
        'death_certificate.issue': 'Issued official Death Certificates',
        'pharmacy.drug_return_logged': 'Verified unused drug returns & generated Cashier Credit Notes',
        'billing.drug_return_refunded': 'Settled Pharmacy drug return refunds / bill deductions',
        'CREATE_INVENTORY_ITEM': 'Added new pharmacy stock items',
        'UPDATE_INVENTORY_ITEM': 'Updated pharmacy stock records',
        'CREATE_CHARGE_ITEM': 'Added hospital service tariffs',
        'UPDATE_CHARGE_ITEM': 'Updated hospital service tariffs',
      };

      const grouped = new Map<string, { count: number; details: string[] }>();
      for (const al of userAuditLogs) {
        const act = String(al.action || '').trim();
        if (!act) continue;
        // Skip purely technical/internal/AI/auth noise
        if (/^(openmed|auth|login|logout|token|ai|sync|queue|notification|system|ping|health)[._:-]?/i.test(act)) continue;
        if (act.toLowerCase().includes('login') || act.toLowerCase().includes('refresh_token')) continue;

        let label = humanActionMap[act];
        if (!label) {
          // Humanize any other saved hospital action (cross-unit / out-of-jurisdiction)
          const cleaned = act
            .replace(/[._-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          label = `Recorded ${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1).toLowerCase()}`;
        }

        let detailStr = '';
        try {
          const ch = typeof al.changes === 'string' ? JSON.parse(al.changes) : (al.changes || {});
          if (ch && typeof ch === 'object') {
            if (ch.procedureName && ch.patientName) {
              const amt = ch.totalAmount ? ` — ₦${Number(ch.totalAmount).toLocaleString()}` : '';
              const inv = ch.invoiceNo ? ` (${ch.invoiceNo})` : '';
              detailStr = `${ch.procedureName} for ${ch.patientName}${amt}${inv}`;
            } else if (ch.clinic && ch.date) {
              detailStr = `${ch.clinic} on ${ch.date}`;
            } else if (ch.patientName) {
              detailStr = String(ch.patientName);
            }
          }
        } catch {
          // ignore malformed JSON
        }

        const existing = grouped.get(label) || { count: 0, details: [] };
        existing.count += 1;
        if (detailStr && existing.details.length < 4 && !existing.details.includes(detailStr)) {
          existing.details.push(detailStr);
        }
        grouped.set(label, existing);
      }

      for (const [label, info] of Array.from(grouped.entries()).slice(0, 15)) {
        const suffix = info.details.length > 0 ? `: ${info.details.join('; ')}` : '';
        activityBullets.push(`${label} (${info.count})${suffix}.`);
      }
      metrics.auditActivitiesCount = userAuditLogs.length;
    }

    if (activityBullets.length === 0) {
      activityBullets.push('Completed routine unit duties smoothly during this shift with no major incidents.');
    }

    const lines: string[] = [
      'SHIFT HANDOVER REPORT',
      `Staff Name: ${resolvedName}`,
      `Designation: ${resolvedRole}`,
      `Shift: ${activeLog?.shift || 'Duty Shift'}`,
      `Clock-In Time: ${startLabel} | Handover Time: ${endLabel}`,
      '',
      'Activities Completed During Shift:',
      ...activityBullets.map((b) => `• ${b}`),
      '',
      'Pending / Remarks for Incoming Shift:',
    ];

    if (pendingNotes.length > 0) {
      for (const pn of pendingNotes) {
        lines.push(`• ${pn}`);
      }
    }
    if (preservedCustomRemarks) {
      lines.push(preservedCustomRemarks);
    } else if (pendingNotes.length === 0) {
      lines.push(`• ${defaultClosing}`);
    }

    const draft = lines.join('\n');

    res.json({
      success: true,
      hasExistingDraft: Boolean(activeLog?.handoverDraft),
      hasSavedHandover: Boolean(activeLog?.handoverId),
      handoverId: activeLog?.handoverId || null,
      handoverSavedAt: activeLog?.handoverSavedAt || null,
      shiftId: activeLog?.shiftId || null,
      shiftStartIso: shiftStartDate.toISOString(),
      shiftName: activeLog?.shift || 'Duty Shift',
      draft,
      metrics,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to generate handover report draft' });
  }
});

// ── POST /api/hr/attendance/handover-draft ────────────────────────────────────
// Saves a handover note with a unique Handover ID (HO-YYYYMMDD-XXXX) tied to the active shift
router.post('/attendance/handover-draft', async (req: Request, res: Response) => {
  try {
    const reqUser: any = (req as any).user || {};
    const { empId, staffName, handoverNote, handoverAudioData } = req.body || {};
    const cleanNote = String(handoverNote || '').trim();
    if (!cleanNote) {
      return res.status(400).json({ success: false, message: 'Please enter or dictate your handover note before saving.' });
    }

    const qEmpId = String(empId || reqUser.userId || '').trim();
    const emp = employees.find(e => e.id === qEmpId || e.staffId === qEmpId || e.email === qEmpId);
    const resolvedName = String(staffName || (emp ? `${emp.firstName} ${emp.lastName}` : (reqUser.name || ''))).trim();

    const activeLog = attendanceLogs.find(a =>
      (a.empId === qEmpId || (emp && a.empId === emp.id) || (resolvedName && a.name?.toLowerCase().includes(resolvedName.toLowerCase()))) &&
      a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
    );

    if (!activeLog) {
      return res.status(400).json({
        success: false,
        message: 'You must be clocked in on an active shift to attach a shift handover note.',
      });
    }

    const nowIso = new Date().toISOString();
    const ymd = nowIso.slice(0, 10).replace(/-/g, '');
    const handoverId = activeLog.handoverId || `HO-${ymd}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    activeLog.handoverId = handoverId;
    activeLog.handoverDraft = cleanNote;
    activeLog.handoverNote = cleanNote;
    activeLog.handoverSavedAt = nowIso;
    const savedAudioUrl = saveHandoverAudioFile(handoverId, handoverAudioData);
    if (savedAudioUrl) activeLog.handoverAudioUrl = savedAudioUrl;

    // Also link handoverId + note to any matching active OPEN shift in cashierShifts
    const resolvedBaseName = resolvedName.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    for (const s of cashierShifts) {
      if (s.status !== 'OPEN') continue;
      const sName = String(s.cashierName || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
      if (
        s.cashierId === qEmpId ||
        s.userId === qEmpId ||
        (emp && (s.cashierId === emp.id || s.userId === emp.id)) ||
        (resolvedBaseName && sName && sName === resolvedBaseName)
      ) {
        s.handoverId = handoverId;
        s.handoverDraft = cleanNote;
        s.handoverNote = cleanNote;
        s.handoverSavedAt = nowIso;
        if (!activeLog.shiftId) activeLog.shiftId = s.id;
      }
    }

    persistAttendanceLogs();
    persistCashierShifts();

    res.json({
      success: true,
      message: `Handover note saved and linked to your active shift (${handoverId}).`,
      data: {
        handoverId,
        shiftId: activeLog.shiftId || null,
        handoverNote: cleanNote,
        handoverSavedAt: nowIso,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to save shift handover note' });
  }
});

// POST /hr/attendance/clock-out — Direct Biometric / Web Clock-Out
router.post('/attendance/clock-out', async (req: Request, res: Response) => {
  try {
    const { empId, staffName, notes, handoverAudioData, autoCloseShift, location, clockOutLocation, gpsLat, gpsLng } = req.body;
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    const emp = employees.find(e => e.id === empId || e.staffId === empId || e.email === empId);
    const resolvedName = staffName || (emp ? `${emp.firstName} ${emp.lastName}` : '');
    const isMary = String(empId).toLowerCase().includes('mary') || empId === 'EMP-006' || (resolvedName && resolvedName.toLowerCase().includes('mary'));

    // Look for active unclocked log across any dates (supports 24h, 36h, 48h shifts)
    let todayLog = attendanceLogs.find(a => 
      (a.empId === empId || (emp && a.empId === emp.id) || (resolvedName && a.name?.toLowerCase().includes(resolvedName.toLowerCase())) || (isMary && (a.empId === 'EMP-006' || a.name?.toLowerCase().includes('mary')))) && 
      a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—' &&
      (!a.clockOut || a.clockOut === '—' || a.clockOut === '')
    );

    if (!todayLog) {
      todayLog = attendanceLogs.find(a => 
        (a.empId === empId || (emp && a.empId === emp.id) || (resolvedName && a.name?.toLowerCase().includes(resolvedName.toLowerCase())) || (isMary && (a.empId === 'EMP-006' || a.name?.toLowerCase().includes('mary')))) && 
        a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—' &&
        a.date === todayStr
      );
    }

    const resolvedOutLocation = clockOutLocation || location || todayLog?.clockInLocation || 'Main Outpatient Cash Desk #01';

    if (todayLog) {
      todayLog.clockOut = nowTime;
      todayLog.clockOutIso = nowIso;
      todayLog.clockOutLocation = resolvedOutLocation;
      if (typeof gpsLat === 'number') {
        todayLog.clockOutGpsLat = gpsLat;
        todayLog.clockOutGpsLng = gpsLng;
      }
      const finalHandoverText = String(notes || todayLog.handoverDraft || todayLog.handoverNote || '').trim();
      if (finalHandoverText) {
        if (!todayLog.handoverId) {
          const ymd = nowIso.slice(0, 10).replace(/-/g, '');
          todayLog.handoverId = `HO-${ymd}-${String(Math.floor(1000 + Math.random() * 9000))}`;
        }
        todayLog.handoverNote = finalHandoverText;
        todayLog.handoverDraft = finalHandoverText;
        const savedOutAudioUrl = saveHandoverAudioFile(todayLog.handoverId, handoverAudioData);
        if (savedOutAudioUrl) todayLog.handoverAudioUrl = savedOutAudioUrl;
        todayLog.notes = (todayLog.notes ? `${todayLog.notes} · ` : '') + finalHandoverText;
      }
      todayLog.hours = computeAttendanceHours(todayLog);
    } else {
      // Create completed log
      todayLog = {
        id: `ATT-${Date.now()}`,
        empId: empId || emp?.id || (isMary ? 'EMP-006' : 'EMP-001'),
        name: resolvedName || 'Hospital Staff',
        role: emp?.role || 'Staff Officer',
        department: emp?.department || 'General Clinical',
        date: todayStr,
        clockIn: '08:00',
        clockInIso: todayStr + 'T08:00:00.000Z',
        clockInLocation: resolvedOutLocation,
        clockOut: nowTime,
        clockOutIso: nowIso,
        clockOutLocation: resolvedOutLocation,
        gpsLat: typeof gpsLat === 'number' ? gpsLat : null,
        gpsLng: typeof gpsLng === 'number' ? gpsLng : null,
        status: 'PRESENT',
        source: 'BIOMETRIC_PORTAL',
        shift: 'Day Shift',
        hours: '0h 0m',
        notes: notes || 'Clock-out logged directly'
      };
      todayLog.hours = computeAttendanceHours(todayLog);
      attendanceLogs.unshift(todayLog);
    }

    // Sync all open shift balances BEFORE closing so expectedClosingBalance & totalInflow are accurate
    syncShiftBalances();

    // Auto-close all open shifts belonging to this staff member (both Duty Roster shift and Cashier Till shift)
    let closedShift: any = null;
    const resolvedBaseName = String(resolvedName || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const matchingOpenShifts = cashierShifts.filter(s => {
      if (s.status !== 'OPEN') return false;
      const sName = String(s.cashierName || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
      return (
        s.cashierId === empId ||
        s.userId === empId ||
        (emp && (s.cashierId === emp.id || s.userId === emp.id || s.cashierId === emp.staffId)) ||
        (resolvedBaseName && sName && sName === resolvedBaseName) ||
        (isMary && (s.cashierId === 'cashier' || sName.includes('mary')))
      );
    });

    if (matchingOpenShifts.length > 0) {
      // Carry forward the highest till collection totals across linked shifts if staff had both a roster shift and a till shift
      const primaryFinancialShift = matchingOpenShifts.reduce((best, cur) =>
        (Number(cur.expectedClosingBalance || cur.totalInflow || 0) > Number(best.expectedClosingBalance || best.totalInflow || 0)) ? cur : best,
        matchingOpenShifts[0]
      );
      const syncedOpening = Number(primaryFinancialShift.openingBalance || 0);
      const syncedExpected = Number(primaryFinancialShift.expectedClosingBalance || primaryFinancialShift.totalInflow || 0);

      for (const openShift of matchingOpenShifts) {
        if (syncedOpening > 0 && !openShift.openingBalance) openShift.openingBalance = syncedOpening;
        if (syncedExpected > 0 && !openShift.expectedClosingBalance) {
          openShift.expectedClosingBalance = syncedExpected;
          openShift.totalInflow = primaryFinancialShift.totalInflow || syncedExpected;
          openShift.cashCollected = primaryFinancialShift.cashCollected || 0;
          openShift.posCollected = primaryFinancialShift.posCollected || 0;
          openShift.transferCollected = primaryFinancialShift.transferCollected || 0;
        }
        openShift.status = 'CLOSED';
        openShift.closedAt = nowIso;
        openShift.actualClosingBalance = openShift.actualClosingBalance != null
          ? Number(openShift.actualClosingBalance)
          : Number(openShift.expectedClosingBalance || openShift.totalInflow || 0);
        openShift.variance = Number(openShift.actualClosingBalance) - Number(openShift.expectedClosingBalance || 0);
        openShift.isReconciled = true;
      }
      closedShift = primaryFinancialShift;
      persistCashierShifts();
    }

    persistAttendanceLogs();
    reconcileSubmittedTimesheetOnClockOut(todayLog);

    res.json({ 
      success: true, 
      message: `Clock-Out recorded successfully at ${nowTime}. Total duty hours calculated.`, 
      data: todayLog,
      closedShift 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to clock out' });
  }
});

router.post('/attendance', async (req: Request, res: Response) => {
  try {
    const { empId, status, clockIn, clockOut } = req.body;
    const emp = employees.find(e => e.id === empId);
    const log = {
      id: `ATT-${Date.now()}`,
      empId,
      name: emp ? `${emp.firstName} ${emp.lastName}` : 'Unknown Employee',
      date: new Date().toISOString().slice(0, 10),
      clockIn: clockIn || '08:00',
      clockOut: clockOut || '16:00',
      status: status || 'PRESENT',
      source: 'BIOMETRIC',
    };
    attendanceLogs.unshift(log);
    persistAttendanceLogs();
    res.status(201).json({ success: true, data: log });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to log attendance' });
  }
});

// ─── CENTRALIZED DUTY ROSTER SHIFT DEFINITIONS & TEMPLATES ──────────────
export let configuredRosterShifts: any[] = [
  // General
  { code: 'MORNING_8H', name: 'Standard Morning Shift (7am–3pm)', role: 'ALL', startTime: '07:00', endTime: '15:00', description: 'General hospital morning duty coverage', color: '#2563eb' },
  { code: 'AFTERNOON_8H', name: 'Standard Afternoon Shift (2pm–10pm)', role: 'ALL', startTime: '14:00', endTime: '22:00', description: 'General hospital afternoon duty coverage', color: '#d97706' },
  { code: 'NIGHT_12H', name: 'Overnight Shift (8pm–8am)', role: 'ALL', startTime: '20:00', endTime: '08:00', description: 'General hospital 12-hour night duty coverage', color: '#7c3aed' },
  { code: 'DAY_12H', name: 'Full Day Extended Duty (8am–8pm)', role: 'ALL', startTime: '08:00', endTime: '20:00', description: 'Full day weekend and holiday duty', color: '#059669' },
  
  // Medical Officers & Doctors
  { code: 'DOCTOR_CALL_24H', name: 'Doctor 24-Hour Call Duty (8am–8am)', role: 'Doctor', startTime: '08:00', endTime: '08:00', description: 'Continuous 24-hour medical on-call & emergency coverage', color: '#dc2626' },
  { code: 'DOCTOR_CLINICAL_8H', name: 'Consultant Morning Clinic (8am–4pm)', role: 'Doctor', startTime: '08:00', endTime: '16:00', description: 'Outpatient consultations and ward clinical rounds', color: '#1e3a8a' },
  { code: 'DOCTOR_THEATRE_CALL', name: 'Surgical Theatre Call (8am–8pm)', role: 'Doctor', startTime: '08:00', endTime: '20:00', description: 'Elective surgeries and emergency trauma surgical cover', color: '#4338ca' },
  { code: 'DOCTOR_OPD_EVENING', name: 'Evening OPD Specialist Clinic (2pm–9pm)', role: 'Doctor', startTime: '14:00', endTime: '21:00', description: 'Afternoon & evening specialist consultations', color: '#b91c1c' },

  // Nursing Services
  { code: 'NURSE_MORNING_8H', name: 'Nurse Morning Ward Roster (7am–3pm)', role: 'Nurse', startTime: '07:00', endTime: '15:00', description: 'Inpatient ward rounds, medications & vital signs monitoring', color: '#0284c7' },
  { code: 'NURSE_AFTERNOON_8H', name: 'Nurse Afternoon Rota (2pm–10pm)', role: 'Nurse', startTime: '14:00', endTime: '22:00', description: 'Afternoon nursing handover, admissions & patient care', color: '#ea580c' },
  { code: 'NURSE_NIGHT_12H', name: 'Nurse Night Shift (8pm–8am)', role: 'Nurse', startTime: '20:00', endTime: '08:00', description: 'Overnight intensive patient care & emergency admissions', color: '#8b5cf6' },
  { code: 'NURSE_LABOUR_12H', name: 'Labour & Delivery Ward Shift (8am–8pm)', role: 'Nurse', startTime: '08:00', endTime: '20:00', description: 'Maternity, delivery room & neonatal monitoring', color: '#e11d48' },

  // Cashiers & Revenue
  { code: 'CASHIER_MORNING_8H', name: 'Cashier Morning Till (7am–3pm)', role: 'Cashier', startTime: '07:00', endTime: '15:00', description: 'Main OPD cashier till & payment collections', color: '#2563eb' },
  { code: 'CASHIER_AFTERNOON_8H', name: 'Cashier Afternoon Till (2pm–10pm)', role: 'Cashier', startTime: '14:00', endTime: '22:00', description: 'Afternoon clinic, pharmacy & discharge billing', color: '#d97706' },
  { code: 'CASHIER_NIGHT_12H', name: 'Cashier Night Till (8pm–8am)', role: 'Cashier', startTime: '20:00', endTime: '08:00', description: 'Emergency & IPD 24/7 revenue collection', color: '#7c3aed' },
  { code: 'CASHIER_FULLDAY_12H', name: 'Weekend Cashier Full Day (8am–8pm)', role: 'Cashier', startTime: '08:00', endTime: '20:00', description: 'Weekend full day billing & till reconciliation', color: '#0d9488' },

  // Pharmacy & Therapeutics
  { code: 'PHARM_DAY_8H', name: 'Pharmacy Dispensing Day (8am–4pm)', role: 'Pharmacist', startTime: '08:00', endTime: '16:00', description: 'Main pharmacy prescription verification & dispensing', color: '#16a34a' },
  { code: 'PHARM_EVENING_8H', name: 'Pharmacy Evening Coverage (2pm–10pm)', role: 'Pharmacist', startTime: '14:00', endTime: '22:00', description: 'Evening pharmacy dispensary & inpatient dose unit supply', color: '#ca8a04' },
  { code: 'PHARM_NIGHT_ONCALL', name: 'Pharmacy Overnight On-Call (8pm–8am)', role: 'Pharmacist', startTime: '20:00', endTime: '08:00', description: 'Emergency drug dispensing & critical care pharmacy support', color: '#c026d3' },

  // Laboratory & Diagnostics
  { code: 'LAB_MORNING_8H', name: 'Laboratory Morning Bench (8am–4pm)', role: 'Laboratory', startTime: '08:00', endTime: '16:00', description: 'Routine diagnostic testing, sample accessioning & analysis', color: '#0891b2' },
  { code: 'LAB_AFTERNOON_8H', name: 'Laboratory Afternoon Roster (2pm–10pm)', role: 'Laboratory', startTime: '14:00', endTime: '22:00', description: 'Emergency lab testing, cross-matching & chemistry', color: '#b45309' },
  { code: 'LAB_WEEKEND_24H', name: 'Blood Bank & Stat Lab 24H Call', role: 'Laboratory', startTime: '08:00', endTime: '08:00', description: 'Emergency blood transfusion services & stat laboratory tests', color: '#b91c1c' },

  // Radiology & Diagnostic Imaging
  { code: 'RAD_MORNING_8H', name: 'Radiology Morning Imaging (7am–3pm)', role: 'Radiologist', startTime: '07:00', endTime: '15:00', description: 'Routine X-Ray, Ultrasound, CT & MRI imaging suite operations', color: '#0284c7' },
  { code: 'RAD_AFTERNOON_8H', name: 'Radiology Evening Imaging (2pm–10pm)', role: 'Radiologist', startTime: '14:00', endTime: '22:00', description: 'Afternoon & evening diagnostic scans and reporting', color: '#ea580c' },
  { code: 'RAD_NIGHT_12H', name: 'Radiology Night On-Call (8pm–8am)', role: 'Radiologist', startTime: '20:00', endTime: '08:00', description: 'Emergency trauma X-Ray, CT & urgent overnight imaging coverage', color: '#7c3aed' },

  // Front Desk & Reception
  { code: 'FRONTDESK_MORNING_8H', name: 'Reception Morning Desk (7am–3pm)', role: 'FrontDesk', startTime: '07:00', endTime: '15:00', description: 'Patient registration, appointment scheduling & triage intake', color: '#3b82f6' },
  { code: 'FRONTDESK_AFTERNOON_8H', name: 'Reception Evening Triage (2pm–10pm)', role: 'FrontDesk', startTime: '14:00', endTime: '22:00', description: 'Evening patient intake, visitor passes & bed tracking', color: '#f97316' },
  { code: 'FRONTDESK_NIGHT_9H', name: 'Reception & Records Night Desk (10pm–7am)', role: 'FrontDesk', startTime: '22:00', endTime: '07:00', description: 'Overnight emergency registration, admissions & records desk', color: '#6366f1' },
  { code: 'FRONTDESK_NIGHT_12H', name: 'Reception & Records Night Shift (8pm–8am)', role: 'FrontDesk', startTime: '20:00', endTime: '08:00', description: '12-hour overnight front desk, A&E registration & records coverage', color: '#7c3aed' },

  // Administration & Support
  { code: 'ADMIN_DAY_9H', name: 'Executive Administration (8am–5pm)', role: 'Admin', startTime: '08:00', endTime: '17:00', description: 'Hospital administrative oversight & operations management', color: '#475569' },
  { code: 'AMBULANCE_24H_CALL', name: 'Emergency Ambulance Standby (24H)', role: 'Admin', startTime: '08:00', endTime: '08:00', description: '24/7 paramedic & emergency ambulance transport standby', color: '#991b1b' },
];

// GET /hr/roster/shifts — Get all centralized duty roster shifts
router.get('/roster/shifts', (req: Request, res: Response) => {
  try {
    ensureShiftsInitialized();
    leaveRequests.filter(l => l.status === 'APPROVED' || l.status === 'Approved').forEach(l => {
      reallocateLeaveShiftsToReliever(l);
    });

    // Auto-correct any morning shifts where fallback 08:00–16:00 was assigned instead of 07:00–15:00
    cashierShifts.forEach(s => {
      if ((s.shiftType === 'CASHIER_MORNING_8H' || s.shiftType === 'MORNING_8H' || s.shiftType === 'NURSE_MORNING_8H' || s.shiftType === 'FRONTDESK_MORNING_8H') && s.startTime === '08:00' && s.endTime === '16:00') {
        s.startTime = '07:00';
        s.endTime = '15:00';
      }
    });
    rosterShifts.forEach(s => {
      if ((s.shiftType === 'CASHIER_MORNING_8H' || s.shiftType === 'MORNING_8H' || s.shiftType === 'NURSE_MORNING_8H' || s.shiftType === 'FRONTDESK_MORNING_8H') && s.start === '08:00' && s.end === '16:00') {
        s.start = '07:00';
        s.end = '15:00';
      }
    });

    syncShiftBalances();
    res.json({ success: true, data: cashierShifts, total: cashierShifts.length });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch duty roster shifts' });
  }
});

// GET /hr/designations — Dynamic Role → Designations / Portfolios registry (persisted across restarts, Electron builds & Hard Reset)
router.get('/designations', async (_req: Request, res: Response) => {
  await hydrateHRStateFromDb();
  res.json({ success: true, data: configuredRolePortfolios });
});

// POST /hr/designations — Add a single custom designation inline during onboarding
router.post('/designations', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    const roleKey = String(req.body?.role || 'General / Clinical Staff').trim() || 'General / Clinical Staff';
    const designation = String(req.body?.designation || '').trim();
    if (!designation || designation.length < 2) {
      return res.status(400).json({ success: false, message: 'Designation name must be at least 2 characters.' });
    }
    const existingList: string[] = Array.isArray(configuredRolePortfolios[roleKey])
      ? configuredRolePortfolios[roleKey]
      : [];
    const alreadyExists = existingList.some(d => d.toLowerCase() === designation.toLowerCase());
    if (!alreadyExists) {
      configuredRolePortfolios = {
        ...configuredRolePortfolios,
        [roleKey]: [...existingList, designation],
      };
      persistRolePortfolios();
      await logAudit({
        userId: (req as any).user?.id || (req as any).user?.userId,
        action: 'ADD_CUSTOM_DESIGNATION',
        resourceType: 'HRDesignations',
        resourceId: roleKey,
        changes: { role: roleKey, designation },
      }).catch(() => {});
    }
    res.status(201).json({
      success: true,
      message: alreadyExists
        ? `Designation "${designation}" already exists under ${roleKey}.`
        : `Custom designation "${designation}" added to ${roleKey} and saved.`,
      data: configuredRolePortfolios,
      added: !alreadyExists,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to add custom designation: ' + (err?.message || 'Unknown error') });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// 2-STEP STAFF ROTATION / POSTING TRANSFER WORKFLOW
// (Deputy Unit Lead / Ward Head Request -> Matron / DNS / Admin Final Approval -> Auto-Supervisor Re-Mapping)
// ═══════════════════════════════════════════════════════════════════════════════
let rotationTableReady = false;
async function ensureStaffRotationTable() {
  if (rotationTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS staff_rotation_requests (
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
      rejection_reason TEXT,
      new_supervisor_id TEXT,
      new_supervisor_name TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  rotationTableReady = true;
}

async function applyApprovedStaffRotation(params: {
  employeeId: string;
  userId?: string | null;
  staffName: string;
  fromDepartmentName: string;
  toDepartmentId?: string | null;
  toDepartmentName: string;
  effectiveDate: string;
  requestedByName: string;
  approvedByName: string;
  reason?: string;
}) {
  const { employeeId, userId, staffName, fromDepartmentName, toDepartmentId, toDepartmentName, effectiveDate, requestedByName, approvedByName, reason } = params;

  // 1. Resolve target department in PostgreSQL
  const targetDept = toDepartmentId
    ? await prisma.department.findUnique({ where: { id: toDepartmentId } }).catch(() => null)
    : await prisma.department.findFirst({ where: { name: { equals: toDepartmentName, mode: 'insensitive' } } }).catch(() => null);

  // 2. Resolve staff user record & update Primary Department (UserDepartment) while keeping any additional secondary departments
  const staffRecord = await prisma.staff.findFirst({
    where: {
      OR: [
        { employeeId: employeeId },
        ...(userId ? [{ userId }] : []),
        { id: employeeId },
      ],
    },
    include: { user: { include: { departments: { include: { department: true } } } } },
  }).catch(() => null);

  const resolvedUserId = staffRecord?.userId || userId || null;
  if (resolvedUserId && targetDept) {
    const existingDepts = staffRecord?.user?.departments || [];
    const oldPrimaryId = existingDepts[0]?.departmentId || null;
    const secondaryIds = existingDepts.slice(1).map(d => d.departmentId).filter(dId => dId !== targetDept.id);
    const nextDeptIds = [targetDept.id, ...secondaryIds];

    await prisma.userDepartment.deleteMany({ where: { userId: resolvedUserId } }).catch(() => {});
    for (const dId of nextDeptIds) {
      await prisma.userDepartment.create({ data: { userId: resolvedUserId, departmentId: dId } }).catch(() => {});
    }
    if (oldPrimaryId !== targetDept.id) {
      await prisma.departmentHistory.create({
        data: {
          userId: resolvedUserId,
          oldDepartmentId: oldPrimaryId,
          newDepartmentId: targetDept.id,
          justification: `Staff Rotation (${fromDepartmentName || 'Previous Unit'} → ${targetDept.name}) approved by ${approvedByName}${reason ? `: ${reason}` : ''}`,
        },
      }).catch(() => {});
    }
  }

  // 3. Auto-resolve target unit's Unit Head / Deputy Unit Lead to re-map Primary Supervisor
  const meta = loadEmployeeMetadata();
  const targetDeptLower = (targetDept?.name || toDepartmentName || '').toLowerCase();
  const allMetaEntries = Object.values(meta) as any[];
  const unitLeadCandidate =
    allMetaEntries.find((m: any) => {
      const mDept = String(m.department || '').toLowerCase();
      const lead = String(m.unitLeadershipRole || '').toUpperCase();
      return mDept && targetDeptLower && (mDept.includes(targetDeptLower) || targetDeptLower.includes(mDept)) && (lead === 'UNIT_LEAD' || lead === 'DEPUTY_LEAD');
    }) ||
    employees.find((e: any) => {
      const eDept = String(e.department || '').toLowerCase();
      const eDesig = String(e.designation || e.role || '').toLowerCase();
      return eDept && targetDeptLower && (eDept.includes(targetDeptLower) || targetDeptLower.includes(eDept)) &&
        (eDesig.includes('unit lead') || eDesig.includes('head') || eDesig.includes('matron') || eDesig.includes('in-charge'));
    });

  const newSupervisorId = unitLeadCandidate?.id || '';
  const newSupervisorName = unitLeadCandidate
    ? (unitLeadCandidate.firstName ? `${unitLeadCandidate.firstName} ${unitLeadCandidate.lastName || ''}`.trim() : (unitLeadCandidate.name || ''))
    : '';

  // 4. Update employee metadata (Primary department + Auto-mapped Supervisor + Posting History)
  const metaKey = staffRecord?.employeeId || employeeId;
  const existingMeta = meta[metaKey] || {};
  const prevHistory = Array.isArray(existingMeta.postingHistory) ? existingMeta.postingHistory : [];
  meta[metaKey] = {
    ...existingMeta,
    id: metaKey,
    department: targetDept?.name || toDepartmentName,
    ...(newSupervisorId ? { supervisorId: newSupervisorId } : {}),
    ...(newSupervisorName ? { supervisorName: newSupervisorName } : {}),
    postingHistory: [
      {
        id: `POST-${Date.now()}`,
        fromUnit: fromDepartmentName || existingMeta.department || 'Previous Unit',
        toUnit: targetDept?.name || toDepartmentName,
        effectiveDate,
        requestedBy: requestedByName,
        approvedBy: approvedByName,
        newSupervisorName: newSupervisorName || existingMeta.supervisorName || '',
        reason: reason || '',
        recordedAt: new Date().toISOString(),
      },
      ...prevHistory,
    ],
  };
  saveEmployeeMetadata(meta);

  // Sync in-memory employees cache too
  const memEmp = employees.find((e: any) => e.id === metaKey || e.id === employeeId || (resolvedUserId && e.userId === resolvedUserId));
  if (memEmp) {
    memEmp.department = targetDept?.name || toDepartmentName;
    if (newSupervisorId) (memEmp as any).supervisorId = newSupervisorId;
    if (newSupervisorName) (memEmp as any).supervisorName = newSupervisorName;
  }

  return { newSupervisorId, newSupervisorName, resolvedDepartmentName: targetDept?.name || toDepartmentName };
}

router.get('/rotations', async (_req: Request, res: Response) => {
  try {
    await ensureStaffRotationTable();
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT * FROM staff_rotation_requests ORDER BY created_at DESC LIMIT 100`
    )) as any[];
    const mapped = rows.map(r => ({
      id: r.id,
      employeeId: r.employee_id,
      userId: r.user_id,
      staffName: r.staff_name,
      staffRole: r.staff_role,
      fromDepartmentId: r.from_department_id,
      fromDepartmentName: r.from_department_name,
      toDepartmentId: r.to_department_id,
      toDepartmentName: r.to_department_name,
      effectiveDate: r.effective_date,
      reason: r.reason,
      status: r.status,
      requestedById: r.requested_by_id,
      requestedByName: r.requested_by_name,
      requestedByRole: r.requested_by_role,
      approvedById: r.approved_by_id,
      approvedByName: r.approved_by_name,
      rejectionReason: r.rejection_reason,
      newSupervisorId: r.new_supervisor_id,
      newSupervisorName: r.new_supervisor_name,
      createdAt: r.created_at,
    }));
    res.json({
      success: true,
      data: mapped,
      pendingCount: mapped.filter(m => m.status === 'PENDING_MATRON_APPROVAL').length,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to load staff rotations' });
  }
});

router.post('/rotations/request', async (req: Request, res: Response) => {
  try {
    await ensureStaffRotationTable();
    const reqUser = (req as any).user || {};
    const {
      employeeId,
      userId,
      staffName,
      staffRole,
      fromDepartmentId,
      fromDepartmentName,
      toDepartmentId,
      toDepartmentName,
      effectiveDate,
      reason,
    } = req.body || {};

    if (!employeeId || !staffName || !toDepartmentName) {
      return res.status(400).json({ success: false, message: 'employeeId, staffName, and target unit (toDepartmentName) are required.' });
    }

    const requesterName = `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Unit Lead';
    const requesterId = reqUser.userId || reqUser.id || '';
    const requesterRole = reqUser.designation || reqUser.role || 'Supervisor';

    const canAutoApprove = await isMatronOrNursingHead(reqUser);
    const id = `ROT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const effDate = effectiveDate || new Date().toISOString().slice(0, 10);

    let status = 'PENDING_MATRON_APPROVAL';
    let approvedById: string | null = null;
    let approvedByName: string | null = null;
    let newSupervisorId: string | null = null;
    let newSupervisorName: string | null = null;

    if (canAutoApprove) {
      status = 'APPROVED';
      approvedById = requesterId;
      approvedByName = requesterName;
      const applied = await applyApprovedStaffRotation({
        employeeId: String(employeeId),
        userId: userId || null,
        staffName: String(staffName),
        fromDepartmentName: String(fromDepartmentName || ''),
        toDepartmentId: toDepartmentId || null,
        toDepartmentName: String(toDepartmentName),
        effectiveDate: effDate,
        requestedByName: requesterName,
        approvedByName: requesterName,
        reason: reason || '',
      });
      newSupervisorId = applied.newSupervisorId || null;
      newSupervisorName = applied.newSupervisorName || null;
    }

    await prisma.$executeRawUnsafe(
      `INSERT INTO staff_rotation_requests (
        id, employee_id, user_id, staff_name, staff_role,
        from_department_id, from_department_name, to_department_id, to_department_name,
        effective_date, reason, status,
        requested_by_id, requested_by_name, requested_by_role,
        approved_by_id, approved_by_name, new_supervisor_id, new_supervisor_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      id,
      String(employeeId),
      userId || null,
      String(staffName),
      String(staffRole || ''),
      fromDepartmentId || null,
      String(fromDepartmentName || ''),
      toDepartmentId || null,
      String(toDepartmentName),
      effDate,
      String(reason || ''),
      status,
      requesterId,
      requesterName,
      requesterRole,
      approvedById,
      approvedByName,
      newSupervisorId,
      newSupervisorName
    );

    res.status(201).json({
      success: true,
      status,
      message: canAutoApprove
        ? `${staffName} rotated to ${toDepartmentName} immediately${newSupervisorName ? ` (Primary Supervisor auto-mapped to ${newSupervisorName})` : ''}.`
        : `Rotation request for ${staffName} (${fromDepartmentName || 'Current Unit'} → ${toDepartmentName}) submitted for Matron / Unit Lead final approval.`,
      data: { id, status, newSupervisorName },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to submit rotation request' });
  }
});

router.post('/rotations/:id/approve', async (req: Request, res: Response) => {
  try {
    await ensureStaffRotationTable();
    const reqUser = (req as any).user || {};
    const allowed = await isMatronOrNursingHead(reqUser);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Only the Nursing Unit Lead (Matron / Director of Nursing), Hospital Administrator, or Super Admin can approve staff rotations.' });
    }
    const rows = (await prisma.$queryRawUnsafe(`SELECT * FROM staff_rotation_requests WHERE id = $1 LIMIT 1`, req.params.id)) as any[];
    const rot = rows[0];
    if (!rot) return res.status(404).json({ success: false, message: 'Rotation request not found.' });
    if (rot.status === 'APPROVED') return res.json({ success: true, message: 'Rotation already approved.' });

    const approverName = `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Matron / Admin';
    const approverId = reqUser.userId || reqUser.id || '';

    const applied = await applyApprovedStaffRotation({
      employeeId: rot.employee_id,
      userId: rot.user_id,
      staffName: rot.staff_name,
      fromDepartmentName: rot.from_department_name || '',
      toDepartmentId: rot.to_department_id,
      toDepartmentName: rot.to_department_name,
      effectiveDate: rot.effective_date,
      requestedByName: rot.requested_by_name || 'Unit Head',
      approvedByName: approverName,
      reason: rot.reason || '',
    });

    await prisma.$executeRawUnsafe(
      `UPDATE staff_rotation_requests SET status = 'APPROVED', approved_by_id = $1, approved_by_name = $2, new_supervisor_id = $3, new_supervisor_name = $4, updated_at = NOW() WHERE id = $5`,
      approverId,
      approverName,
      applied.newSupervisorId || null,
      applied.newSupervisorName || null,
      rot.id
    );

    res.json({
      success: true,
      message: `Approved! ${rot.staff_name} moved to ${applied.resolvedDepartmentName}${applied.newSupervisorName ? ` · Primary Supervisor auto-mapped to ${applied.newSupervisorName}` : ''}.`,
      data: applied,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to approve staff rotation' });
  }
});

router.post('/rotations/:id/reject', async (req: Request, res: Response) => {
  try {
    await ensureStaffRotationTable();
    const reqUser = (req as any).user || {};
    const allowed = await isMatronOrNursingHead(reqUser);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Only the Nursing Unit Lead (Matron / Director of Nursing), Hospital Administrator, or Super Admin can reject staff rotations.' });
    }
    const approverName = `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Matron / Admin';
    const rejectionReason = String(req.body?.reason || 'Not approved at this time').trim();
    await prisma.$executeRawUnsafe(
      `UPDATE staff_rotation_requests SET status = 'REJECTED', approved_by_name = $1, rejection_reason = $2, updated_at = NOW() WHERE id = $3`,
      approverName,
      rejectionReason,
      req.params.id
    );
    res.json({ success: true, message: 'Staff rotation request rejected.' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to reject staff rotation' });
  }
});

// PUT /hr/designations — Update dynamic designations (restricted to Super Admin, Admin, or settings:read + settings:write)
router.put('/designations', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    const user = (req as any).user;
    const roleUpper = String(user?.role || '').toUpperCase();
    const rolesUpper = (Array.isArray(user?.roles) ? user.roles : []).map((r: any) => String(r).toUpperCase());
    const perms: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    const isAllowed =
      roleUpper === 'SUPER_ADMIN' ||
      roleUpper === 'ADMIN' ||
      rolesUpper.includes('SUPER_ADMIN') ||
      rolesUpper.includes('ADMIN') ||
      (perms.includes('settings:read') && perms.includes('settings:write'));

    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only Super Admin, Admin, or users granted Settings Read & Write permissions can edit designations.',
      });
    }

    const { portfolios, rename } = req.body || {};
    if (!portfolios || typeof portfolios !== 'object' || Array.isArray(portfolios)) {
      return res.status(400).json({ success: false, message: 'Valid portfolios map is required.' });
    }

    const sanitized: Record<string, string[]> = {};
    for (const [roleKey, list] of Object.entries(portfolios)) {
      if (Array.isArray(list)) {
        sanitized[roleKey] = Array.from(
          new Set(list.map((v: any) => String(v || '').trim()).filter(Boolean))
        );
      }
    }

    configuredRolePortfolios = sanitized;
    persistRolePortfolios();

    // Optionally propagate a renamed designation across existing staff rows in PostgreSQL
    let propagatedStaffCount = 0;
    if (rename && rename.oldName && rename.newName && rename.oldName !== rename.newName) {
      const upd = await prisma.staff.updateMany({
        where: { designation: String(rename.oldName) },
        data: { designation: String(rename.newName).trim() },
      }).catch(() => ({ count: 0 }));
      propagatedStaffCount = upd.count || 0;
      for (const emp of employees) {
        if (emp.designation === rename.oldName) {
          emp.designation = String(rename.newName).trim();
        }
      }
    }

    await logAudit({
      userId: user?.id || user?.userId,
      action: 'UPDATE_ROLE_DESIGNATIONS',
      resourceType: 'HRDesignations',
      resourceId: 'HR_ROLE_PORTFOLIOS',
      changes: { rolesCount: Object.keys(sanitized).length, rename: rename || null, propagatedStaffCount },
    }).catch(() => {});

    res.json({
      success: true,
      message: propagatedStaffCount > 0
        ? `Designations updated and synced to ${propagatedStaffCount} existing staff record(s).`
        : 'Designations updated and persisted successfully.',
      data: configuredRolePortfolios,
      propagatedStaffCount,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to update designations: ' + (err?.message || 'Unknown error') });
  }
});

// GET /hr/roster/config — Get configured shift definitions (hydrated from DB or bundled Electron config)
router.get('/roster/config', async (_req: Request, res: Response) => {
  await hydrateHRStateFromDb();
  res.json({ success: true, data: configuredRosterShifts });
});

// POST /hr/roster/config — Add/update a shift definition (persisted to PostgreSQL + Electron JSON config)
router.post('/roster/config', async (req: Request, res: Response) => {
  await hydrateHRStateFromDb();
  const { code, name, role, startTime, endTime, description, color } = req.body;
  if (!code || !name) {
    return res.status(400).json({ success: false, message: 'Code and Name are required' });
  }

  const cleanCode = code.toUpperCase().replace(/\s+/g, '_');
  const newShift = {
    code: cleanCode,
    name,
    role: role || 'ALL',
    startTime: startTime || '07:00',
    endTime: endTime || '15:00',
    description: description || '',
    color: color || '#2563eb',
  };

  const existingIndex = configuredRosterShifts.findIndex(s => s.code === cleanCode);
  if (existingIndex >= 0) {
    configuredRosterShifts[existingIndex] = newShift;
  } else {
    configuredRosterShifts.push(newShift);
  }

  persistConfiguredShiftDefinitions();
  res.status(201).json({ success: true, data: configuredRosterShifts });
});

// DELETE /hr/roster/config/:code — Remove a shift definition (persisted to PostgreSQL + Electron JSON config)
router.delete('/roster/config/:code', async (req: Request, res: Response) => {
  await hydrateHRStateFromDb();
  const filtered = configuredRosterShifts.filter(s => s.code !== req.params.code);
  configuredRosterShifts.splice(0, configuredRosterShifts.length, ...filtered);
  persistConfiguredShiftDefinitions();
  res.json({ success: true, message: 'Shift definition removed', data: configuredRosterShifts });
});

// Helper: Is the authenticated user the Nursing Role Unit Lead (or Hospital Admin / Super Admin / Bishop)?
// Strictly governed by Role = Nurse AND unitLeadershipRole = UNIT_LEAD (independent of portfolio title).
async function isMatronOrNursingHead(reqUser: any): Promise<boolean> {
  if (!reqUser) return false;
  const roleUpper = String(reqUser.role || '').toUpperCase();
  const rolesUpper = (Array.isArray(reqUser.roles) ? reqUser.roles : []).map((r: any) => String(r).toUpperCase());
  if (
    ['SUPER_ADMIN', 'ADMIN', 'BISHOP'].includes(roleUpper) ||
    rolesUpper.some((r: string) => ['SUPER_ADMIN', 'ADMIN', 'BISHOP'].includes(r))
  ) {
    return true;
  }

  const uid = reqUser.userId || reqUser.id;
  const dbStaff = uid
    ? await prisma.staff.findFirst({
        where: { OR: [{ userId: String(uid) }, { employeeId: String(uid) }] },
        include: { user: true },
      }).catch(() => null)
    : null;

  const meta = loadEmployeeMetadata();
  const empCode = dbStaff?.employeeId || reqUser.staffId || reqUser.username || '';
  const empRecord = employees.find(
    (e) =>
      (empCode && String(e.id) === String(empCode)) ||
      (uid && (String(e.id) === String(uid) || String(e.userId) === String(uid)))
  );
  const empMeta = (empCode && meta[empCode]) || (empRecord?.id && meta[empRecord.id]) || undefined;

  const leadership = normalizeUnitLeadershipRole(
    reqUser.unitLeadershipRole || empMeta?.unitLeadershipRole || empRecord?.unitLeadershipRole
  );
  const roleGroup = normalizeRoleGroupForLeadership(
    reqUser.role || dbStaff?.user?.role || empMeta?.role || empRecord?.role,
    reqUser.designation || empMeta?.designation || dbStaff?.designation || empRecord?.designation
  );
  return roleGroup === 'Nurse' && leadership === 'UNIT_LEAD';
}

// POST /hr/roster/schedule — Centralized Staff Duty Roster Assignment (All Roles)
router.post('/roster/schedule', async (req: Request, res: Response) => {
  try {
    const { 
      staffId, 
      staffName, 
      role, 
      shiftType, 
      shift,
      location, 
      startDate, 
      endDate, 
      cashDrawer, 
      openingBalance, 
      isPrimary,
      onCallLead,
      startTime,
      endTime,
      shiftName,
      autoMapUnitLead,
      unitLeadSupervisorId
    } = req.body;

    const emp = employees.find(e => e.id === staffId || e.email === staffId);
    const assignedStaffName = staffName || (emp ? `${emp.firstName} ${emp.lastName}` : 'Hospital Staff Member');
    const assignedStaffId = staffId || emp?.id || 'EMP-001';
    const assignedRole = role || emp?.role || 'Staff Member';
    const configuredBy = (req as any).user?.name || (req as any).user?.username || 'Admin (Workforce HR)';
    
    const resolvedShiftCode = shiftType || shift || 'MORNING_8H';

    // Find template to resolve times
    const tmpl = configuredRosterShifts.find(s => s.code === resolvedShiftCode) || {
      name: shiftName || resolvedShiftCode,
      startTime: startTime || (resolvedShiftCode.includes('NIGHT') ? '20:00' : resolvedShiftCode.includes('AFTERNOON') ? '14:00' : '07:00'),
      endTime: endTime || (resolvedShiftCode.includes('NIGHT') ? '08:00' : resolvedShiftCode.includes('AFTERNOON') ? '22:00' : '15:00'),
      color: '#2563eb'
    };

    const sDate = startDate || new Date().toISOString().slice(0, 10);
    const eDate = endDate || sDate;
    const startD = new Date(sDate);
    const endD = new Date(eDate);

    const resolvedStartTime = startTime || tmpl.startTime || '07:00';
    const resolvedEndTime = endTime || tmpl.endTime || '15:00';
    const resolvedShiftName = shiftName || tmpl.name || resolvedShiftCode;

    const createdShifts: any[] = [];
    let updatedActiveCount = 0;
    const opBal = Number(openingBalance) || 0;
    const isCashierRole = assignedRole.toLowerCase().includes('cashier') || assignedRole.toLowerCase().includes('revenue') || (resolvedShiftCode || '').startsWith('CASHIER_');
    const isNursingRoster =
      assignedRole.toLowerCase().includes('nurse') ||
      assignedRole.toLowerCase().includes('midwif') ||
      String(resolvedShiftCode || '').toUpperCase().startsWith('NURSE_') ||
      String(emp?.role || '').toLowerCase().includes('nurse') ||
      String(emp?.role || '').toLowerCase().includes('midwif') ||
      String(emp?.designation || '').toLowerCase().includes('nurse') ||
      String(emp?.designation || '').toLowerCase().includes('midwif') ||
      String(emp?.department || '').toLowerCase().includes('nursing') ||
      String(emp?.department || '').toLowerCase().includes('maternity') ||
      String(emp?.department || '').toLowerCase().includes('labour');
    const approverIsMatronOrAdmin = await isMatronOrNursingHead((req as any).user);
    const creatorRolesArr: string[] = [
      String((req as any).user?.role || ''),
      ...(Array.isArray((req as any).user?.roles) ? (req as any).user.roles.map((r: any) => String(r?.name || r || '')) : []),
    ].map(r => r.toUpperCase());
    const creatorIsExecutiveAdmin = creatorRolesArr.some(r =>
      r.includes('SUPER_ADMIN') || r === 'ADMIN' || r.includes('HOSPITAL_ADMIN') || r.includes('BISHOP') || r.includes('DIRECTOR')
    );
    // Option A (Executive Auto-Approve): Super Admin / Hospital Admin & Nursing Unit Lead shifts activate immediately;
    // Ward / Unit Head submissions require Nursing Unit Lead approval before clock-in unlocks.
    const requiresMatronApproval = isNursingRoster && !approverIsMatronOrAdmin && !creatorIsExecutiveAdmin;
    const resolvedLocation = location || (isCashierRole ? 'Main Outpatient Cash Desk #01' : 'Clinical Ward / OPD');
    const resolvedCashDrawer = isCashierRole ? (cashDrawer || 'Drawer-01') : '—';

    const matchesAssignedStaff = (idVal: any, userIdVal: any, nameVal: any): boolean => {
      const idMatch =
        (idVal && String(idVal) === String(assignedStaffId)) ||
        (userIdVal && String(userIdVal) === String(assignedStaffId)) ||
        (emp?.userId && (String(idVal) === String(emp.userId) || String(userIdVal) === String(emp.userId)));
      const nameLower = String(nameVal || '').trim().toLowerCase();
      const targetLower = assignedStaffName.trim().toLowerCase();
      const nameMatch = Boolean(targetLower && nameLower && (nameLower === targetLower || nameLower.startsWith(`${targetLower} (`)));
      return Boolean(idMatch || nameMatch);
    };

    // Generate or update for each day in range
    for (let cur = new Date(startD); cur <= endD; cur.setDate(cur.getDate() + 1)) {
      const curDateStr = cur.toISOString().slice(0, 10);

      // Remove any stale SCHEDULED duplicates for this staff member on this exact date
      for (let i = cashierShifts.length - 1; i >= 0; i--) {
        const existing = cashierShifts[i];
        if (
          matchesAssignedStaff(existing.cashierId, existing.userId, existing.cashierName) &&
          existing.scheduledDate === curDateStr &&
          existing.status === 'SCHEDULED'
        ) {
          cashierShifts.splice(i, 1);
        }
      }
      for (let i = rosterShifts.length - 1; i >= 0; i--) {
        const existing = rosterShifts[i];
        if (
          matchesAssignedStaff(existing.empId, null, existing.name) &&
          existing.date === curDateStr
        ) {
          rosterShifts.splice(i, 1);
        }
      }

      // Only push to active rosterShifts immediately if it does NOT require Matron in-Charge approval
      if (!requiresMatronApproval) {
        rosterShifts.unshift({
          id: `SHF-${Date.now()}-${createdShifts.length + 1}`,
          empId: assignedStaffId,
          name: assignedStaffName,
          role: assignedRole,
          date: curDateStr,
          shiftType: resolvedShiftCode,
          start: resolvedStartTime,
          end: resolvedEndTime,
          location: resolvedLocation,
          cashDrawer: resolvedCashDrawer,
          openingBalance: opBal,
          configuredBy,
        });
      }

      // ── In-Place Active Shift Update (with Audit Trail) ──
      // If the staff member is ALREADY ON DUTY (OPEN) on this date, update their running shift
      // & open attendance punch in-place while preserving their real clock-in timestamp & collections.
      const activeOpenShift = cashierShifts.find(
        (existing) =>
          matchesAssignedStaff(existing.cashierId, existing.userId, existing.cashierName) &&
          existing.status === 'OPEN' &&
          (existing.scheduledDate === curDateStr || (!existing.closedAt && curDateStr === new Date().toISOString().slice(0, 10)))
      );

      if (activeOpenShift) {
        const prevShiftType = activeOpenShift.shiftType;
        const prevLocation = activeOpenShift.location;
        const changeTimestamp = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const auditNote = `Shift updated in-place from ${prevShiftType} to ${resolvedShiftCode} by ${configuredBy} at ${changeTimestamp}`;

        activeOpenShift.location = resolvedLocation;
        activeOpenShift.cashDrawer = resolvedCashDrawer;
        activeOpenShift.cashierName = `${assignedStaffName} (${assignedRole})`;
        activeOpenShift.staffRole = assignedRole;
        activeOpenShift.shiftType = resolvedShiftCode;
        activeOpenShift.shiftName = resolvedShiftName;
        activeOpenShift.startTime = resolvedStartTime;
        activeOpenShift.endTime = resolvedEndTime;
        activeOpenShift.isPrimary = Boolean(isPrimary);
        activeOpenShift.onCallLead = Boolean(onCallLead);
        activeOpenShift.roleStatus = isPrimary ? 'Duty Lead / In-Charge' : 'Duty Staff';
        activeOpenShift.configuredBy = configuredBy;
        if (isCashierRole && opBal > 0 && Number(activeOpenShift.openingBalance || 0) === 0) {
          activeOpenShift.openingBalance = opBal;
          activeOpenShift.expectedClosingBalance = opBal + Number(activeOpenShift.totalInflow || 0);
        }

        // Sync the staff member's currently open biometric attendance log in-place (preserving real clockIn)
        let attendanceUpdated = false;
        for (const log of attendanceLogs) {
          const isOpenLog = !log.clockOut || log.clockOut === '—';
          if (isOpenLog && matchesAssignedStaff(log.empId, null, log.name)) {
            log.shift = resolvedShiftCode;
            log.clockInLocation = resolvedLocation;
            if (emp?.department) log.department = emp.department;
            log.notes = log.notes ? `${log.notes} | ${auditNote}` : auditNote;
            attendanceUpdated = true;
          }
        }
        if (attendanceUpdated) {
          persistAttendanceLogs();
        }

        // Write formal system Audit Log entry
        await logAudit({
          userId: (req as any).user?.id || (req as any).user?.userId,
          action: 'ROSTER_ACTIVE_SHIFT_UPDATED',
          resourceType: 'DutyRosterShift',
          resourceId: activeOpenShift.id,
          changes: {
            staffId: assignedStaffId,
            staffName: assignedStaffName,
            date: curDateStr,
            previousShiftType: prevShiftType,
            newShiftType: resolvedShiftCode,
            previousLocation: prevLocation,
            newLocation: resolvedLocation,
            updatedBy: configuredBy,
            preservedClockIn: activeOpenShift.openedAt,
          },
        }).catch(() => {});

        updatedActiveCount++;
        createdShifts.push(activeOpenShift);
        continue;
      }

      const shiftId = `shift_roster_${assignedStaffId}_${curDateStr}_${Date.now().toString().slice(-4)}`;

      const newShift = {
        id: shiftId,
        shiftNumber: `SHF-${new Date().getFullYear()}-${String(cashierShifts.length + 1).padStart(3, '0')}`,
        location: resolvedLocation,
        cashDrawer: resolvedCashDrawer,
        cashierId: assignedStaffId,
        userId: assignedStaffId,
        cashierName: `${assignedStaffName} (${assignedRole})`,
        staffRole: assignedRole,
        shiftType: resolvedShiftCode,
        shiftName: resolvedShiftName,
        scheduledDate: curDateStr,
        startTime: resolvedStartTime,
        endTime: resolvedEndTime,
        openingBalance: opBal,
        expectedClosingBalance: opBal,
        actualClosingBalance: null,
        cashCollected: 0,
        posCollected: 0,
        transferCollected: 0,
        totalInflow: 0,
        variance: 0,
        status: requiresMatronApproval ? 'PENDING_MATRON_APPROVAL' : 'SCHEDULED',
        requiresMatronApproval,
        submittedBy: configuredBy,
        submittedAt: new Date().toISOString(),
        approvedBy: requiresMatronApproval ? null : configuredBy,
        approvedAt: requiresMatronApproval ? null : new Date().toISOString(),
        openedAt: null,
        closedAt: null,
        isPrimary: Boolean(isPrimary),
        onCallLead: Boolean(onCallLead),
        roleStatus: isPrimary ? 'Duty Lead / In-Charge' : 'Duty Staff',
        transactions: [],
        configuredBy,
        isReconciled: false,
      };

      cashierShifts.unshift(newShift);
      createdShifts.push(newShift);
    }

    // ── Auto-Map Staff under the Selected Ward's Unit Lead / Deputy Unit Lead ──
    let mappedSupervisor: { id: string; name: string; designation: string; leadershipRole: string } | null = null;
    const shouldAutoMap = autoMapUnitLead !== false && (Boolean(unitLeadSupervisorId) || (isNursingRoster && Boolean(resolvedLocation)));
    if (shouldAutoMap) {
      const meta = loadEmployeeMetadata();
      const targetMetaKey = emp?.id || assignedStaffId;

      const buildCandidate = (e: any) => {
        const m = meta[e.id] || {};
        const fullName = `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.name || e.id;
        return {
          id: e.id,
          name: fullName,
          designation: m.designation || e.designation || e.role || '',
          department: m.department || e.department || '',
          additionalDepartments: Array.isArray(m.additionalDepartments) ? m.additionalDepartments : [],
          leadershipRole: String(m.unitLeadershipRole || e.unitLeadershipRole || 'NONE').toUpperCase(),
        };
      };

      const allCandidates = employees
        .filter((e: any) => e.id !== targetMetaKey && e.id !== assignedStaffId && (e.status || 'ACTIVE') === 'ACTIVE')
        .map(buildCandidate);

      let chosenLead: ReturnType<typeof buildCandidate> | undefined;

      if (unitLeadSupervisorId && unitLeadSupervisorId !== targetMetaKey && unitLeadSupervisorId !== assignedStaffId) {
        chosenLead = allCandidates.find((c) => c.id === unitLeadSupervisorId);
      } else if (resolvedLocation) {
        const locLower = String(resolvedLocation || '').toLowerCase();
        const WARD_KEYWORD_GROUPS: string[][] = [
          ['maternity', 'labour', 'labor', 'anc', 'antenatal', 'postnatal', 'obstetric'],
          ['medical ward', 'general medicine', 'medical'],
          ['surgical ward', 'surgery', 'surgical'],
          ['opd', 'outpatient', 'triage'],
          ['theatre', 'theater', 'operating', 'pacu'],
          ['emergency', 'a&e', 'trauma', 'resuscitation'],
          ['paediatric', 'pediatric', 'paed', 'peds'],
          ['icu', 'intensive care'],
          ['private', 'vip'],
          ['immunization', 'epi'],
          ['tb-dots', 'tb ', 'art clinic', 'hiv'],
        ];
        const activeKeywords: string[] =
          WARD_KEYWORD_GROUPS.find((grp) => grp.some((kw) => locLower.includes(kw))) ||
          locLower.split(/[\s/&()-]+/).filter((w: string) => w.length >= 3);

        const matchesWard = (c: ReturnType<typeof buildCandidate>) => {
          const hay = [c.department, c.designation, ...c.additionalDepartments].join(' ').toLowerCase();
          return activeKeywords.some((kw: string) => hay.includes(kw));
        };

        const isLeader = (c: ReturnType<typeof buildCandidate>) =>
          c.leadershipRole === 'DEPUTY_LEAD' ||
          c.leadershipRole === 'UNIT_LEAD' ||
          /unit\s*head|ward\s*head|in-charge|matron|director of nursing/i.test(c.designation);

        // Priority 1: Ward-specific DEPUTY_LEAD (e.g. Maternity Nursing Unit Head, Medical Ward Head, Theatre Head)
        chosenLead =
          allCandidates.find((c) => c.leadershipRole === 'DEPUTY_LEAD' && matchesWard(c)) ||
          // Priority 2: Ward-specific UNIT_LEAD or designated Ward Head
          allCandidates.find((c) => isLeader(c) && matchesWard(c)) ||
          // Priority 3: Fallback to overall Nursing UNIT_LEAD (Director of Nursing Services / Matron)
          allCandidates.find(
            (c) =>
              c.leadershipRole === 'UNIT_LEAD' &&
              /nurs|matron|midwif|dns/i.test(`${c.department} ${c.designation}`)
          );
      }

      if (chosenLead) {
        const existingMeta = meta[targetMetaKey] || { id: targetMetaKey };
        meta[targetMetaKey] = {
          ...existingMeta,
          id: targetMetaKey,
          supervisorId: chosenLead.id,
          supervisorName: chosenLead.name,
          dutyStation: resolvedLocation,
        };
        saveEmployeeMetadata(meta);

        if (emp) {
          (emp as any).supervisorId = chosenLead.id;
          (emp as any).supervisorName = chosenLead.name;
        }

        mappedSupervisor = {
          id: chosenLead.id,
          name: chosenLead.name,
          designation: chosenLead.designation,
          leadershipRole: chosenLead.leadershipRole,
        };
      }
    }

    syncShiftBalances();
    persistCashierShifts();
    persistRosterShifts();
    const mappedSuffix = mappedSupervisor
      ? ` Auto-mapped under Unit Lead: ${mappedSupervisor.name} (${resolvedLocation}).`
      : '';
    res.status(201).json({
      success: true,
      updatedActiveCount,
      requiresMatronApproval,
      mappedSupervisor,
      message: requiresMatronApproval
        ? `Nursing roster submitted for Matron in-Charge approval (${createdShifts.length} slot${createdShifts.length > 1 ? 's' : ''}) before becoming active.${mappedSuffix}`
        : updatedActiveCount > 0
        ? `Active on-duty shift for ${assignedStaffName} updated in-place to ${resolvedShiftCode} (original clock-in preserved & logged to audit trail).${mappedSuffix}`
        : `Duty roster schedule created for ${assignedStaffName} (${createdShifts.length} duty slot${createdShifts.length > 1 ? 's' : ''}).${mappedSuffix}`,
      data: createdShifts
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to schedule duty roster' });
  }
});

// POST /hr/roster/shift/:id/approve — Matron in-Charge / Nursing Head approves a pending ward nursing roster shift
router.post('/roster/shift/:id/approve', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    const reqUser = (req as any).user;
    if (!(await isMatronOrNursingHead(reqUser))) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the Nursing Role Unit Lead or Hospital Administrator can approve nursing duty rosters.',
      });
    }

    const shift = cashierShifts.find((s: any) => s.id === req.params.id);
    if (!shift) {
      return res.status(404).json({ success: false, message: 'Shift not found' });
    }

    const approverName = reqUser?.name || reqUser?.username || 'Matron in-Charge';
    shift.status = 'SCHEDULED';
    (shift as any).requiresMatronApproval = false;
    (shift as any).approvedBy = approverName;
    (shift as any).approvedAt = new Date().toISOString();

    // Activate in rosterShifts so biometric clock-in recognizes the shift immediately
    const cleanName = String(shift.cashierName || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || shift.cashierName;
    const alreadyInRoster = rosterShifts.some(
      (r: any) => (r.empId === shift.cashierId || r.name === cleanName) && r.date === shift.scheduledDate && r.shiftType === shift.shiftType
    );
    if (!alreadyInRoster) {
      rosterShifts.unshift({
        id: `SHF-APR-${Date.now()}`,
        empId: shift.cashierId || shift.userId,
        name: cleanName,
        role: shift.staffRole || 'Nurse',
        date: shift.scheduledDate || new Date().toISOString().slice(0, 10),
        shiftType: shift.shiftType,
        start: shift.startTime || '07:00',
        end: shift.endTime || '15:00',
        location: shift.location,
        cashDrawer: shift.cashDrawer || '—',
        openingBalance: Number(shift.openingBalance || 0),
        configuredBy: approverName,
      });
    }

    syncShiftBalances();
    persistCashierShifts();
    persistRosterShifts();

    await logAudit({
      userId: reqUser?.id || reqUser?.userId,
      action: 'ROSTER_MATRON_APPROVED',
      resourceType: 'DutyRosterShift',
      resourceId: shift.id,
      changes: {
        staff: shift.cashierName,
        date: shift.scheduledDate,
        shiftType: shift.shiftType,
        location: shift.location,
        submittedBy: (shift as any).submittedBy,
        approvedBy: approverName,
      },
    }).catch(() => {});

    res.json({ success: true, message: `Shift for ${cleanName} approved by ${approverName} and is now active.`, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to approve shift' });
  }
});

// POST /hr/roster/shift/:id/reject — Matron in-Charge rejects / returns a pending nursing shift to the Unit Head
router.post('/roster/shift/:id/reject', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    const reqUser = (req as any).user;
    if (!(await isMatronOrNursingHead(reqUser))) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the Nursing Role Unit Lead or Hospital Administrator can reject nursing duty rosters.',
      });
    }

    const idx = cashierShifts.findIndex((s: any) => s.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Shift not found' });
    }

    const shift = cashierShifts[idx];
    const approverName = reqUser?.name || reqUser?.username || 'Matron in-Charge';
    const reason = String(req.body?.reason || 'Returned by Matron in-Charge for revision').trim();
    shift.status = 'REJECTED';
    (shift as any).rejectedBy = approverName;
    (shift as any).rejectedAt = new Date().toISOString();
    (shift as any).rejectionReason = reason;

    persistCashierShifts();

    await logAudit({
      userId: reqUser?.id || reqUser?.userId,
      action: 'ROSTER_MATRON_REJECTED',
      resourceType: 'DutyRosterShift',
      resourceId: shift.id,
      changes: { staff: shift.cashierName, date: shift.scheduledDate, reason, rejectedBy: approverName },
    }).catch(() => {});

    res.json({ success: true, message: `Shift returned to unit head (${reason}).`, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to reject shift' });
  }
});

// POST /hr/roster/approve-all-pending — Matron in-Charge bulk-approves all pending nursing shifts
router.post('/roster/approve-all-pending', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    const reqUser = (req as any).user;
    if (!(await isMatronOrNursingHead(reqUser))) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the Nursing Role Unit Lead or Hospital Administrator can approve nursing duty rosters.',
      });
    }

    const approverName = reqUser?.name || reqUser?.username || 'Matron in-Charge';
    const pending = cashierShifts.filter((s: any) => s.status === 'PENDING_MATRON_APPROVAL');
    for (const shift of pending) {
      shift.status = 'SCHEDULED';
      (shift as any).requiresMatronApproval = false;
      (shift as any).approvedBy = approverName;
      (shift as any).approvedAt = new Date().toISOString();
      const cleanName = String(shift.cashierName || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || shift.cashierName;
      rosterShifts.unshift({
        id: `SHF-APR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        empId: shift.cashierId || shift.userId,
        name: cleanName,
        role: shift.staffRole || 'Nurse',
        date: shift.scheduledDate || new Date().toISOString().slice(0, 10),
        shiftType: shift.shiftType,
        start: shift.startTime || '07:00',
        end: shift.endTime || '15:00',
        location: shift.location,
        cashDrawer: shift.cashDrawer || '—',
        openingBalance: Number(shift.openingBalance || 0),
        configuredBy: approverName,
      });
    }

    syncShiftBalances();
    persistCashierShifts();
    persistRosterShifts();

    res.json({
      success: true,
      approvedCount: pending.length,
      message: `${pending.length} pending nursing shift(s) approved by ${approverName} and activated.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to bulk-approve pending shifts' });
  }
});

// POST /hr/roster/shift/:id/start — Start/Clock-In to duty shift
router.post('/roster/shift/:id/start', async (req: Request, res: Response) => {
  try {
    syncShiftBalances();
    const shift = cashierShifts.find(s => s.id === req.params.id || s.shiftNumber === req.params.id);
    if (!shift) return res.status(404).json({ success: false, message: 'Duty shift not found' });
    if (shift.status === 'OPEN') return res.status(400).json({ success: false, message: 'Duty shift is already active.' });
    
    const todayStr = new Date().toISOString().slice(0, 10);
    if (shift.scheduledDate && shift.scheduledDate > todayStr) {
      return res.status(400).json({ 
        success: false, 
        message: `Shift is locked. Clock-in is only permitted on the scheduled date (${shift.scheduledDate}).` 
      });
    }

    const { openingBalance, notes } = req.body;
    if (openingBalance !== undefined && openingBalance !== null && openingBalance !== '') {
      shift.openingBalance = Number(openingBalance) || 0;
      shift.expectedClosingBalance = shift.openingBalance;
    }
    if (notes) shift.notes = notes;

    shift.status = 'OPEN';
    shift.openedAt = new Date().toISOString();
    syncShiftBalances();

    // Log attendance
    try {
      const log = {
        id: `ATT-${Date.now()}`,
        empId: shift.cashierId || 'EMP-001',
        name: shift.cashierName?.replace(/\s*\([^)]*\)/, '') || 'Hospital Staff',
        role: shift.staffRole || 'Duty Officer',
        department: shift.location || 'Hospital Services',
        date: todayStr,
        clockIn: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        clockOut: '—',
        status: 'PRESENT',
        source: 'ROSTER_CLOCKIN',
        shift: `${shift.startTime} – ${shift.endTime} (${shift.shiftType})`
      };
      attendanceLogs.unshift(log);
      persistAttendanceLogs();
    } catch {}

    persistCashierShifts();
    res.json({ success: true, message: `Duty shift started successfully for ${shift.cashierName}.`, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to start shift' });
  }
});

// POST /hr/roster/shift/:id/close — Close/Handover duty shift
router.post('/roster/shift/:id/close', async (req: Request, res: Response) => {
  try {
    syncShiftBalances();
    const shift = cashierShifts.find(s => s.id === req.params.id || s.shiftNumber === req.params.id);
    if (!shift) return res.status(404).json({ success: false, message: 'Duty shift not found' });
    
    const { actualClosingBalance, supervisorNotes } = req.body;
    const actBal = Number(actualClosingBalance ?? shift.expectedClosingBalance ?? 0);
    shift.actualClosingBalance = actBal;
    shift.variance = actBal - (shift.expectedClosingBalance || 0);
    shift.supervisorNotes = supervisorNotes || 'Handover completed successfully';
    shift.status = 'CLOSED';
    shift.closedAt = new Date().toISOString();
    shift.isReconciled = true;

    syncShiftBalances();
    persistCashierShifts();
    res.json({ success: true, message: 'Duty shift closed and reconciled successfully.', data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to close shift' });
  }
});

// POST /api/hr/roster/shift/:id/reassign — Unit Lead / Deputy Lead Authorized Shift Cover Re-Assignment
router.post('/roster/shift/:id/reassign', async (req: Request, res: Response) => {
  try {
    syncShiftBalances();
    const shift = cashierShifts.find(s => s.id === req.params.id || s.shiftNumber === req.params.id);
    if (!shift) return res.status(404).json({ success: false, message: 'Duty shift not found' });
    if (shift.status === 'CLOSED') {
      return res.status(400).json({ success: false, message: 'Closed/completed shifts cannot be reassigned.' });
    }

    // Strict Authorization: Only Unit Lead, Deputy Lead, Hospital Admin, Super Admin, or Bishop can assign shift cover
    const reqUser: any = (req as any).user || {};
    const reqRoles: string[] = [
      String(reqUser.role || ''),
      ...(Array.isArray(reqUser.roles) ? reqUser.roles.map((r: any) => String(r?.name || r || '')) : []),
    ].map(r => r.toUpperCase());
    const isAdminOrExec = reqRoles.some(r =>
      r.includes('SUPER_ADMIN') || r === 'ADMIN' || r.includes('HOSPITAL_ADMIN') || r.includes('BISHOP') || r.includes('DIRECTOR')
    );

    let authorizerStaff: any = null;
    if (reqUser.userId) {
      authorizerStaff = await prisma.staff.findFirst({
        where: { userId: String(reqUser.userId) },
        include: { user: true },
      }).catch(() => null);
    }
    const allMeta: Record<string, any> = loadEmployeeMetadata();
    const authMeta: any = authorizerStaff?.employeeId ? (allMeta[authorizerStaff.employeeId] || {}) : {};
    const leadershipRole = String(authMeta.unitLeadershipRole || '').toUpperCase();
    const isUnitOrDeputyLead =
      leadershipRole === 'UNIT_LEAD' ||
      leadershipRole === 'DEPUTY_LEAD' ||
      Boolean(authMeta.isUnitLead || authMeta.isDeputyLead);

    if (!isAdminOrExec && !isUnitOrDeputyLead) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only a Unit Lead, Deputy Unit Lead, or Hospital Administrator can authorize and re-assign shift cover.',
      });
    }

    const authorizerName = authorizerStaff
      ? `${authorizerStaff.firstName || ''} ${authorizerStaff.lastName || ''}`.trim()
      : (reqUser.name || reqUser.username || 'Unit Lead');
    const authorizerRole = isUnitOrDeputyLead
      ? (leadershipRole === 'DEPUTY_LEAD' ? 'Deputy Unit Lead' : 'Unit Lead')
      : (reqUser.role || 'Hospital Administrator');

    const { newStaffId, newStaffName, handoverNotes } = req.body;
    if (!newStaffId && !newStaffName) {
      return res.status(400).json({ success: false, message: 'Please select a covering staff member.' });
    }

    const origStaffId = shift.coveredForStaffId || shift.cashierId || shift.empId || '';
    const origStaffName = (shift.coveredForStaffName || shift.cashierName || 'Assigned Staff').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const coveringCleanName = String(newStaffName || shift.cashierName || 'Covering Staff').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const nowIso = new Date().toISOString();

    shift.previousCashierId = origStaffId;
    shift.previousCashierName = origStaffName;
    shift.cashierId = newStaffId || shift.cashierId;
    shift.cashierName = newStaffName || shift.cashierName;
    shift.isCoverShift = true;
    shift.isReliefShift = true;
    shift.relievingFor = origStaffName;
    shift.coveredForStaffId = origStaffId;
    shift.coveredForStaffName = origStaffName;
    shift.coveredByStaffId = newStaffId || shift.cashierId;
    shift.coveredByStaffName = coveringCleanName;
    shift.coverAuthorizedBy = `${authorizerName} (${authorizerRole})`;
    shift.coverReason = handoverNotes || `Authorized shift cover for ${origStaffName}`;
    shift.reassignedBy = authorizerName;
    shift.reassignmentNotes = handoverNotes || `Shift cover for ${origStaffName} assigned to ${coveringCleanName} by ${authorizerName} (${authorizerRole})`;
    shift.lastReassignedAt = nowIso;

    // Sync rosterShifts: mark original staff's slot as REASSIGNED (blocks double clock-in) and add cover slot for covering staff
    const shiftDate = shift.scheduledDate || new Date().toISOString().split('T')[0];
    for (const rs of rosterShifts) {
      const sameDate = rs.date === shiftDate;
      const sameOrigStaff =
        (origStaffId && String(rs.empId || '').toLowerCase() === String(origStaffId).toLowerCase()) ||
        (origStaffName && String(rs.name || '').toLowerCase().includes(origStaffName.toLowerCase()));
      if (sameDate && sameOrigStaff && rs.status !== 'REASSIGNED') {
        rs.status = 'REASSIGNED';
        rs.reassignedTo = coveringCleanName;
        rs.relievedBy = coveringCleanName;
        rs.reassignedBy = `${authorizerName} (${authorizerRole})`;
        rs.reassignedAt = nowIso;
      }
    }

    const existingCoverRoster = rosterShifts.find(
      rs =>
        rs.date === shiftDate &&
        rs.isCoverShift &&
        String(rs.empId || '').toLowerCase() === String(newStaffId || shift.cashierId || '').toLowerCase() &&
        String(rs.coveredForStaffName || '').toLowerCase() === origStaffName.toLowerCase()
    );
    if (!existingCoverRoster) {
      rosterShifts.unshift({
        id: `SHF-COV-${Date.now()}`,
        empId: newStaffId || shift.cashierId,
        name: coveringCleanName,
        role: shift.staffRole || 'Staff',
        date: shiftDate,
        shiftType: shift.shiftType || 'COVER_SHIFT',
        shiftName: shift.shiftName || shift.shiftType || 'Covered Shift',
        start: shift.startTime || '08:00',
        end: shift.endTime || '16:00',
        location: shift.location || 'Hospital Duty Station',
        status: shift.status === 'OPEN' ? 'OPEN' : 'SCHEDULED',
        configuredBy: `${authorizerName} (${authorizerRole})`,
        isCoverShift: true,
        isReliefShift: true,
        coveredForStaffId: origStaffId,
        coveredForStaffName: origStaffName,
        coveredByStaffId: newStaffId || shift.cashierId,
        coveredByStaffName: coveringCleanName,
        coverAuthorizedBy: `${authorizerName} (${authorizerRole})`,
        coverReason: shift.coverReason,
      });
    }

    syncShiftBalances();
    persistCashierShifts();
    persistRosterShifts();

    // Best-effort audit log
    await prisma.auditLog.create({
      data: {
        userId: reqUser.userId || null,
        action: 'ROSTER_SHIFT_COVER_ASSIGNED',
        resourceType: 'RosterShift',
        resourceId: String(shift.id || shift.shiftNumber || ''),
        changes: {
          shiftId: shift.id,
          shiftDate,
          coveredForStaffId: origStaffId,
          coveredForStaffName: origStaffName,
          coveredByStaffId: newStaffId || shift.cashierId,
          coveredByStaffName: coveringCleanName,
          authorizedBy: `${authorizerName} (${authorizerRole})`,
          reason: shift.coverReason,
        },
      },
    }).catch(() => {});

    res.json({
      success: true,
      message: `Shift cover for ${origStaffName} assigned to ${coveringCleanName} (Authorized by ${authorizerName}).`,
      data: shift,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to reassign shift cover' });
  }
});

// DELETE /hr/roster/shift/:id — Cancel/Dismiss scheduled shift
router.delete('/roster/shift/:id', (req: Request, res: Response) => {
  try {
    syncShiftBalances();
    const idx = cashierShifts.findIndex(s => s.id === req.params.id || s.shiftNumber === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Shift not found' });
    const shift = cashierShifts[idx];
    if (shift.status === 'OPEN' && (shift.cashCollected > 0 || shift.posCollected > 0)) {
      return res.status(400).json({ success: false, message: 'Cannot delete an active shift with recorded collections.' });
    }
    cashierShifts.splice(idx, 1);
    persistCashierShifts();
    res.json({ success: true, message: 'Shift schedule removed successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete shift' });
  }
});

router.get('/roster', (req: Request, res: Response) => {
  res.json({ success: true, data: rosterShifts });
});

router.post('/roster', async (req: Request, res: Response) => {
  try {
    const emp = employees.find(e => e.id === req.body.empId);
    const configuredBy = req.body.configuredBy || (req as any).user?.name || (req as any).user?.username || 'Admin (Workforce HR)';
    const shift = { 
      id: `SHF-${Date.now()}`, 
      name: emp ? `${emp.firstName} ${emp.lastName}` : (req.body.name || 'Staff Member'),
      configuredBy,
      ...req.body 
    };
    rosterShifts.unshift(shift);

    // If this shift is assigned to a Cashier or is a Cashier Desk/Shift Type, also register it in Cashier Shifts
    const empRole = (emp?.role || '').toLowerCase();
    const isCashierRole = empRole.includes('cashier') || empRole.includes('revenue') || empRole.includes('billing') || (shift.shiftType || '').startsWith('CASHIER_') || (shift.location || '').toLowerCase().includes('cash');

    if (isCashierRole) {
      const scheduledShiftId = `shift_sched_${Date.now()}`;
      const cashierId = emp?.id === 'EMP-006' ? 'cashier' : emp?.id === 'EMP-007' ? 'cashier01' : emp?.id === 'EMP-008' ? 'cashier02' : (emp?.id || 'cashier');
      const cashierName = emp ? `${emp.firstName} ${emp.lastName}` : (shift.name || 'Hospital Cashier');
      const opBal = Number(shift.openingBalance) || 20000;
      const drawer = shift.cashDrawer || (cashierName.includes('Mary') ? 'Drawer A (Mary Okon)' : cashierName.includes('Blessing') ? 'Drawer B (Blessing Ugwu)' : 'Drawer-01');
      
      const newCashierShift = {
        id: scheduledShiftId,
        shiftNumber: `SHF-${new Date().getFullYear()}-${String(cashierShifts.length + 1).padStart(3, '0')}`,
        location: shift.location || 'Main Outpatient Cash Desk #01',
        cashDrawer: drawer,
        cashierId,
        cashierName,
        shiftType: shift.shiftType || 'CASHIER_MORNING_8H',
        scheduledDate: shift.date || new Date().toISOString().slice(0, 10),
        startTime: shift.start || '07:00',
        endTime: shift.end || '15:00',
        openingBalance: opBal,
        expectedClosingBalance: opBal,
        actualClosingBalance: null,
        cashCollected: 0,
        posCollected: 0,
        transferCollected: 0,
        totalInflow: 0,
        variance: 0,
        status: 'SCHEDULED',
        openedAt: null,
        closedAt: null,
        transactions: [],
        configuredBy,
        isReconciled: false,
      };
      cashierShifts.unshift(newCashierShift);
      syncShiftBalances();
      persistCashierShifts();
    }

    persistRosterShifts();
    res.status(201).json({ success: true, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to assign shift' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// §19.7 - LEAVE & ABSENCE MANAGEMENT (Hospital-Wide Configurable Leave Policies)
// ─────────────────────────────────────────────────────────────────────────────

export interface LeavePolicyConfig {
  code: string;
  label: string;
  defaultDays: number;
  description: string;
  genderRestriction: 'ALL' | 'FEMALE' | 'MALE';
  isPaid: boolean;
  requiresDocument: boolean;
  enabled: boolean;
  color: string;
}

const DEFAULT_LEAVE_POLICIES: LeavePolicyConfig[] = [
  { code: 'ANNUAL', label: 'Annual Leave', defaultDays: 20, description: 'Scheduled annual holiday & personal welfare recess', genderRestriction: 'ALL', isPaid: true, requiresDocument: false, enabled: true, color: '#f59e0b' },
  { code: 'SICK', label: 'Sick / Medical Leave', defaultDays: 12, description: 'Medical treatment or physician-recommended bed rest', genderRestriction: 'ALL', isPaid: true, requiresDocument: true, enabled: true, color: '#ef4444' },
  { code: 'MATERNITY', label: 'Maternity Leave', defaultDays: 90, description: 'Maternity leave for eligible female staff', genderRestriction: 'FEMALE', isPaid: true, requiresDocument: true, enabled: true, color: '#ec4899' },
  { code: 'PATERNITY', label: 'Paternity Leave', defaultDays: 14, description: 'Paternity leave for married male staff', genderRestriction: 'MALE', isPaid: true, requiresDocument: false, enabled: true, color: '#3b82f6' },
  { code: 'HOLIDAY', label: 'Holiday / Comp Leave', defaultDays: 5, description: 'Off-in-lieu for public holidays or overtime duties worked', genderRestriction: 'ALL', isPaid: true, requiresDocument: false, enabled: true, color: '#8b5cf6' },
  { code: 'CASUAL', label: 'Casual / Out-of-Office', defaultDays: 7, description: 'Short duration out-of-office absence or emergency', genderRestriction: 'ALL', isPaid: true, requiresDocument: false, enabled: true, color: '#06b6d4' },
  { code: 'COMPASSIONATE', label: 'Compassionate / Bereavement', defaultDays: 5, description: 'Bereavement or urgent family crisis support', genderRestriction: 'ALL', isPaid: true, requiresDocument: false, enabled: true, color: '#64748b' },
  { code: 'STUDY', label: 'Study & Examination Leave', defaultDays: 10, description: 'CPD, certification courses, or professional licensing exams', genderRestriction: 'ALL', isPaid: true, requiresDocument: true, enabled: true, color: '#10b981' },
];

let configuredLeavePolicies: LeavePolicyConfig[] = DEFAULT_LEAVE_POLICIES.map(p => ({ ...p }));
let leavePoliciesHydrated = false;

async function ensureLeavePoliciesLoaded(): Promise<LeavePolicyConfig[]> {
  if (leavePoliciesHydrated) return configuredLeavePolicies;
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key: 'hr_leave_policies_config' } });
    if (row?.value) {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed) && parsed.length > 0) {
        configuredLeavePolicies = parsed;
      }
    }
    leavePoliciesHydrated = true;
  } catch {
    // Non-fatal fallback to defaults
  }
  return configuredLeavePolicies;
}

const getPolicyAllowance = (code: string, empGender: string): number => {
  const pol = configuredLeavePolicies.find(p => p.code.toUpperCase() === code.toUpperCase());
  if (!pol || pol.enabled === false) return 0;
  const gUpper = String(empGender || '').toUpperCase();
  if (pol.genderRestriction === 'FEMALE' && gUpper !== 'FEMALE') return 0;
  if (pol.genderRestriction === 'MALE' && gUpper !== 'MALE') return 0;
  return Math.max(0, Number(pol.defaultDays) || 0);
};

// Helper to calculate leave balance per employee using live hospital-wide configured policies
export const getEmployeeLeaveBalances = (empId: string, userName?: string) => {
  let emp = employees.find(e => 
    e.id === empId || 
    (empId && (e.email?.toLowerCase().includes(empId.toLowerCase()) || e.role?.toLowerCase().includes(empId.toLowerCase())))
  );

  if (!emp && (empId === 'cashier' || empId === 'cashier01' || empId?.toLowerCase().includes('mary') || (userName && userName.toLowerCase().includes('mary')))) {
    emp = employees.find(e => e.id === 'EMP-006');
  }

  const effectiveEmpId = emp?.id || (empId?.startsWith('EMP-') ? empId : 'EMP-006');
  const isMary = effectiveEmpId === 'EMP-006' || emp?.firstName?.toLowerCase() === 'mary' || (userName && userName.toLowerCase().includes('mary'));
  const empGender = emp?.gender || (isMary ? 'Female' : 'Male');
  
  const totalAnnual = getPolicyAllowance('ANNUAL', empGender);
  const totalMaternity = getPolicyAllowance('MATERNITY', empGender);
  const totalPaternity = getPolicyAllowance('PATERNITY', empGender);
  const totalHoliday = getPolicyAllowance('HOLIDAY', empGender);
  const totalSick = getPolicyAllowance('SICK', empGender);
  const totalCasual = getPolicyAllowance('CASUAL', empGender);
  const totalCompassionate = getPolicyAllowance('COMPASSIONATE', empGender);
  const totalStudy = getPolicyAllowance('STUDY', empGender);

  const empApprovedLeaves = leaveRequests.filter(l => {
    const isEmpMatch = 
      l.empId === empId || 
      l.empId === effectiveEmpId || 
      (emp && `${emp.firstName} ${emp.lastName}`.toLowerCase().trim() === l.name?.toLowerCase().trim()) ||
      (isMary && (l.empId === 'EMP-006' || l.name?.toLowerCase().includes('mary okon')));
    
    return isEmpMatch && (l.status === 'APPROVED' || l.status === 'Approved');
  });
  
  const usedAnnual = empApprovedLeaves.filter(l => l.type === 'ANNUAL').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedMaternity = empApprovedLeaves.filter(l => l.type === 'MATERNITY').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedPaternity = empApprovedLeaves.filter(l => l.type === 'PATERNITY').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedHoliday = empApprovedLeaves.filter(l => l.type === 'HOLIDAY').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedSick = empApprovedLeaves.filter(l => l.type === 'SICK').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedCasual = empApprovedLeaves.filter(l => l.type === 'CASUAL').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedCompassionate = empApprovedLeaves.filter(l => l.type === 'COMPASSIONATE').reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const usedStudy = empApprovedLeaves.filter(l => l.type === 'STUDY').reduce((acc, l) => acc + (Number(l.days) || 0), 0);

  const pendingCount = leaveRequests.filter(l => {
    const isEmpMatch = 
      l.empId === empId || 
      l.empId === effectiveEmpId || 
      (emp && `${emp.firstName} ${emp.lastName}`.toLowerCase().trim() === l.name?.toLowerCase().trim()) ||
      (isMary && (l.empId === 'EMP-006' || l.name?.toLowerCase().includes('mary okon')));
    
    return isEmpMatch && (l.status === 'PENDING_SUPERVISOR' || l.status === 'PENDING_ADMIN' || l.status === 'PENDING_APPROVAL' || l.status === 'Pending');
  }).length;

  const dynamicBalances: Record<string, { total: number; used: number; remaining: number }> = {};
  for (const pol of configuredLeavePolicies) {
    const k = pol.code.toLowerCase();
    const total = getPolicyAllowance(pol.code, empGender);
    const used = empApprovedLeaves
      .filter(l => String(l.type || '').toUpperCase() === pol.code.toUpperCase())
      .reduce((acc, l) => acc + (Number(l.days) || 0), 0);
    dynamicBalances[k] = { total, used, remaining: Math.max(0, total - used) };
  }

  return {
    ...dynamicBalances,
    empId: effectiveEmpId,
    name: emp ? `${emp.firstName} ${emp.lastName}` : (isMary ? 'Mary Okon' : 'Hospital Staff'),
    gender: empGender,
    department: emp?.department || 'Finance & Revenue',
    annual: { total: totalAnnual, used: usedAnnual, remaining: Math.max(0, totalAnnual - usedAnnual) },
    maternity: { total: totalMaternity, used: usedMaternity, remaining: Math.max(0, totalMaternity - usedMaternity) },
    paternity: { total: totalPaternity, used: usedPaternity, remaining: Math.max(0, totalPaternity - usedPaternity) },
    holiday: { total: totalHoliday, used: usedHoliday, remaining: Math.max(0, totalHoliday - usedHoliday) },
    sick: { total: totalSick, used: usedSick, remaining: Math.max(0, totalSick - usedSick) },
    casual: { total: totalCasual, used: usedCasual, remaining: Math.max(0, totalCasual - usedCasual) },
    compassionate: { total: totalCompassionate, used: usedCompassionate, remaining: Math.max(0, totalCompassionate - usedCompassionate) },
    study: { total: totalStudy, used: usedStudy, remaining: Math.max(0, totalStudy - usedStudy) },
    pendingRequestsCount: pendingCount
  };
};

// GET /api/hr/leave/policies — Returns hospital-wide configured leave types & entitlements (visible to all staff)
router.get(['/leave/policies', '/leaves/policies'], async (_req: Request, res: Response) => {
  const policies = await ensureLeavePoliciesLoaded();
  res.json({ success: true, data: policies });
});

// PUT /api/hr/leave/policies — Super Admin / Admin configures hospital-wide leave types & day entitlements
router.put(['/leave/policies', '/leaves/policies'], async (req: Request, res: Response) => {
  try {
    const reqUser = (req as any).user || {};
    const rolesArr: string[] = [
      String(reqUser.role || ''),
      ...(Array.isArray(reqUser.roles) ? reqUser.roles.map((r: any) => String(r?.name || r || '')) : []),
    ].map(r => r.toUpperCase());
    const uname = String(reqUser.username || '').toLowerCase();
    const isAdminOrSuper =
      rolesArr.some(r => r.includes('SUPER_ADMIN') || r === 'ADMIN' || r.includes('HOSPITAL_ADMIN')) ||
      uname === 'superadmin' ||
      uname === 'faithfoundation';

    if (!isAdminOrSuper) {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin or Hospital Administrator can configure hospital-wide leave policies.',
      });
    }

    const incoming = Array.isArray(req.body?.policies) ? req.body.policies : [];
    if (incoming.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one leave type policy is required.' });
    }

    const sanitized: LeavePolicyConfig[] = incoming
      .map((p: any) => {
        const cleanCode = String(p.code || p.label || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, '_')
          .replace(/_+/g, '_');
        if (!cleanCode) return null;
        const gender = String(p.genderRestriction || 'ALL').toUpperCase();
        return {
          code: cleanCode,
          label: String(p.label || cleanCode).trim(),
          defaultDays: Math.max(0, Math.min(365, Number(p.defaultDays) || 0)),
          description: String(p.description || '').trim(),
          genderRestriction: (gender === 'FEMALE' || gender === 'MALE' ? gender : 'ALL') as 'ALL' | 'FEMALE' | 'MALE',
          isPaid: p.isPaid !== false,
          requiresDocument: Boolean(p.requiresDocument),
          enabled: p.enabled !== false,
          color: String(p.color || '#2563eb'),
        };
      })
      .filter(Boolean) as LeavePolicyConfig[];

    // Deduplicate by code
    const seen = new Set<string>();
    const deduped = sanitized.filter((p) => {
      if (seen.has(p.code)) return false;
      seen.add(p.code);
      return true;
    });

    configuredLeavePolicies = deduped;
    leavePoliciesHydrated = true;

    await prisma.systemConfig.upsert({
      where: { key: 'hr_leave_policies_config' },
      update: { value: JSON.stringify(deduped) },
      create: { key: 'hr_leave_policies_config', value: JSON.stringify(deduped) },
    });

    await logAudit({
      userId: reqUser.id || reqUser.userId,
      action: 'UPDATE_LEAVE_POLICIES',
      resourceType: 'LeavePolicyConfig',
      resourceId: 'HOSPITAL_WIDE',
      changes: { count: deduped.length },
    }).catch(() => {});

    res.json({
      success: true,
      message: `Saved ${deduped.length} hospital leave policy type(s) — now active for all staff!`,
      data: deduped,
    });
  } catch (err: any) {
    console.error('[HR] Update leave policies error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to save leave policies.' });
  }
});

router.get(['/leave', '/leaves', '/leave/requests', '/leaves/requests'], (req: Request, res: Response) => {
  const { empId, status, type } = req.query;
  let list = [...leaveRequests];
  if (empId) {
    list = list.filter(l => l.empId === empId);
  }
  if (status) {
    list = list.filter(l => l.status === status);
  }
  if (type) {
    list = list.filter(l => l.type === type);
  }
  res.json({ success: true, data: list, total: list.length });
});

router.get(['/leave/balances', '/leaves/balances'], async (req: Request, res: Response) => {
  await ensureLeavePoliciesLoaded();
  const empId = (req.query.empId as string) || (req as any).user?.staffId || (req as any).user?.id || 'EMP-006';
  const userName = (req.query.userName as string) || (req as any).user?.username || `${(req as any).user?.firstName || ''} ${(req as any).user?.lastName || ''}`;
  const balance = getEmployeeLeaveBalances(empId, userName);
  res.json({ success: true, data: balance });
});

router.post(['/leave', '/leaves', '/leave/requests', '/leaves/requests'], async (req: Request, res: Response) => {
  try {
    await ensureLeavePoliciesLoaded();
    const emp = employees.find(e => e.id === req.body.empId);
    const staffName = emp ? `${emp.firstName} ${emp.lastName}` : (req.body.name || 'Mary Okon');
    
    // Balance check
    const currentBalances = getEmployeeLeaveBalances(req.body.empId || 'EMP-006', staffName);
    const leaveCategoryKey = (req.body.type || 'ANNUAL').toLowerCase() as keyof typeof currentBalances;
    const catBal = (currentBalances as any)[leaveCategoryKey] || { total: 20, used: 0, remaining: 20 };
    const requestedDays = Number(req.body.days) || 1;
    if (requestedDays > catBal.remaining) {
      return res.status(400).json({
        success: false,
        message: `Requested duration (${requestedDays} working days) exceeds available balance for ${req.body.type} (${catBal.remaining} days remaining of ${catBal.total} allocated).`
      });
    }

    const request = {
      id: `LEV-${String(leaveRequests.length + 1).padStart(3, '0')}`,
      empId: req.body.empId || 'EMP-006',
      name: staffName,
      department: req.body.department || emp?.department || 'Finance & Revenue',
      designation: req.body.designation || emp?.role || 'Staff Officer',
      type: req.body.type || 'ANNUAL',
      startDate: req.body.startDate,
      endDate: req.body.endDate,
      days: requestedDays,
      reason: req.body.reason || 'Personal / Medical recess',
      selectedSupervisor: req.body.selectedSupervisor || 'Chinedu Okafor',
      selectedSupervisorEmail: req.body.selectedSupervisorEmail || 'supervisor@faithfoundation.org',
      reliefOfficer: req.body.reliefOfficer || 'Ngozi Adeyemi',
      emergencyPhone: req.body.emergencyPhone || '080-0000-0000',
      documentUrl: req.body.documentUrl || null,
      status: req.body.status || 'PENDING_SUPERVISOR',
      approvedBy: req.body.status === 'APPROVED' ? ((req as any).user?.username || 'Hospital Admin') : null,
      supervisorRecommended: req.body.status === 'APPROVED' ? 'Unit Supervisor' : null,
      rejectionReason: null,
      createdAt: new Date().toISOString()
    };
    leaveRequests.unshift(request);
    await logAudit({ userId: (req as any).user?.id, action: 'CREATE_LEAVE', resourceType: 'LeaveRequest', resourceId: request.id });
    res.status(201).json({ success: true, data: request });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to request leave' });
  }
});

router.patch(['/leave/:id/supervisor-recommend', '/leaves/:id/supervisor-recommend', '/leave/requests/:id/supervisor-recommend'], async (req: Request, res: Response) => {
  try {
    const request = leaveRequests.find(l => l.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Leave request not found' });
    request.status = 'PENDING_ADMIN';
    request.supervisorRecommended = req.body.supervisorName || (req as any).user?.username || 'Unit Supervisor';
    if (req.body.comments) request.supervisorComments = req.body.comments;
    await logAudit({ userId: (req as any).user?.id, action: 'RECOMMEND_LEAVE', resourceType: 'LeaveRequest', resourceId: request.id });
    res.json({ success: true, data: request });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to recommend leave' });
  }
});

// Helper to transfer duty shifts from employee on approved leave to their designated relief officer
export const reallocateLeaveShiftsToReliever = (request: any) => {
  if (!request || (request.status !== 'APPROVED' && request.status !== 'Approved')) return;

  const emp = employees.find(e => e.id === request.empId || `${e.firstName} ${e.lastName}`.toLowerCase().includes(String(request.name || '').toLowerCase()));
  const applicantName = request.name || (emp ? `${emp.firstName} ${emp.lastName}` : 'Staff Member');
  const applicantId = request.empId || emp?.id || 'EMP-006';

  // Find the relief officer in the employees list
  const reliefName = request.reliefOfficer || 'Blessing Ugwu';
  const reliefEmp = employees.find(e => 
    (e.id && e.id.toLowerCase() === reliefName.toLowerCase()) ||
    `${e.firstName} ${e.lastName}`.toLowerCase().includes(reliefName.toLowerCase()) ||
    reliefName.toLowerCase().includes(e.firstName.toLowerCase()) ||
    reliefName.toLowerCase().includes(e.lastName.toLowerCase())
  ) || (applicantId === 'EMP-006' ? employees.find(e => e.id === 'EMP-007') : employees.find(e => e.id === 'EMP-002')) || employees[1];

  const reliefStaffName = reliefEmp ? `${reliefEmp.firstName} ${reliefEmp.lastName}` : reliefName;
  const reliefStaffId = reliefEmp ? reliefEmp.id : 'EMP-007';

  // Generate date list between startDate and endDate
  const dates: string[] = [];
  try {
    const [sy, sm, sd] = request.startDate.split('T')[0].split('-').map(Number);
    const [ey, em, ed] = (request.endDate || request.startDate).split('T')[0].split('-').map(Number);
    const start = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
    }
  } catch {
    if (request.startDate) dates.push(request.startDate.split('T')[0]);
  }

  const isApplicantCashier = (emp?.role || '').toLowerCase().includes('cashier') || (emp?.role || '').toLowerCase().includes('revenue') || applicantId === 'EMP-006' || applicantName.toLowerCase().includes('mary');

  dates.forEach(dateStr => {
    // 1. Update/Add in rosterShifts for applicant
    const existingApplicantShift = rosterShifts.find(s => 
      s.date === dateStr && (s.empId === applicantId || s.name?.toLowerCase().includes(applicantName.toLowerCase()))
    );

    const shiftStart = existingApplicantShift?.start || '07:00';
    const shiftEnd = existingApplicantShift?.end || '15:00';
    const shiftLoc = existingApplicantShift?.location || (isApplicantCashier ? 'Main Outpatient Cash Desk #01' : 'Clinical Care Ward');

    if (existingApplicantShift) {
      existingApplicantShift.status = 'ON_LEAVE';
      existingApplicantShift.shiftType = 'ON_LEAVE';
      existingApplicantShift.shiftLabel = `On Approved ${request.type} Leave`;
      existingApplicantShift.relievedBy = `${reliefStaffName} (${reliefStaffId})`;
      existingApplicantShift.notes = `Covered by relief officer ${reliefStaffName} (${request.id})`;
    } else {
      rosterShifts.unshift({
        id: `SHF-LEAVE-${request.id}-${dateStr}`,
        empId: applicantId,
        name: applicantName,
        date: dateStr,
        shiftType: 'ON_LEAVE',
        shiftLabel: `On Approved ${request.type} Leave`,
        start: '—',
        end: '—',
        location: shiftLoc,
        relievedBy: `${reliefStaffName} (${reliefStaffId})`,
        status: 'ON_LEAVE',
        leaveRequestId: request.id,
        configuredBy: `Auto-Assigned on Leave Approval (${request.id})`
      });
    }

    // 1b. Update applicant shift in cashierShifts to ON_LEAVE
    const existingApplicantCashier = cashierShifts.find(s =>
      (s.scheduledDate === dateStr || s.date === dateStr || s.openedAt?.startsWith(dateStr)) &&
      (s.cashierId === 'cashier' || s.cashierId === applicantId || s.cashierName?.toLowerCase().includes(applicantName.toLowerCase())) &&
      !s.isReliefShift
    );
    if (existingApplicantCashier) {
      existingApplicantCashier.status = 'ON_LEAVE';
      existingApplicantCashier.shiftType = 'ON_LEAVE';
      existingApplicantCashier.cashierName = `${applicantName} (On Approved ${request.type} Leave)`;
      existingApplicantCashier.relievedBy = `${reliefStaffName} (${reliefStaffId})`;
      existingApplicantCashier.isReliefCovered = true;
      existingApplicantCashier.notes = `Covered by relief officer ${reliefStaffName} (${request.id})`;
    }

    // 2. Add / Update Relief Shift for Reliever in rosterShifts
    const reliefRosterShiftId = `SHF-RELIEF-${request.id}-${dateStr}`;
    const existingReliefRoster = rosterShifts.find(s => 
      s.id === reliefRosterShiftId || 
      (s.date === dateStr && s.empId === reliefStaffId && s.isReliefShift && s.relievingFor === applicantName)
    );

    if (!existingReliefRoster) {
      rosterShifts.unshift({
        id: reliefRosterShiftId,
        empId: reliefStaffId,
        name: reliefStaffName,
        date: dateStr,
        shiftType: isApplicantCashier ? 'CASHIER_MORNING_8H' : 'STANDARD_DAY_8H',
        start: shiftStart,
        end: shiftEnd,
        location: shiftLoc,
        cashDrawer: reliefStaffName.includes('Blessing') ? 'Drawer B (Blessing Ugwu)' : 'Drawer A (Relief Till)',
        openingBalance: 20000,
        isReliefShift: true,
        relievingFor: applicantName,
        relievingEmpId: applicantId,
        leaveRequestId: request.id,
        notes: `Relief cover for ${applicantName} on Approved ${request.type} Leave`,
        configuredBy: `Leave System Relief Auto-Reassignment (${request.id})`
      });
    }

    // 3. If Cashier, add / update scheduled cashierShift for Reliever
    if (isApplicantCashier) {
      const reliefCashierId = reliefStaffId === 'EMP-007' ? 'cashier01' : reliefStaffId === 'EMP-006' ? 'cashier' : reliefStaffId === 'EMP-008' ? 'cashier02' : reliefStaffId;
      const reliefCashierShiftId = `shift_relief_${request.id}_${dateStr}`;
      
      const existingReliefCashier = cashierShifts.find(s => 
        s.id === reliefCashierShiftId ||
        ((s.scheduledDate === dateStr || s.date === dateStr) && s.cashierId === reliefCashierId && s.isReliefShift)
      );

      if (!existingReliefCashier) {
        const isToday = dateStr === new Date().toISOString().slice(0, 10);
        const isPast = dateStr < new Date().toISOString().slice(0, 10);
        cashierShifts.unshift({
          id: reliefCashierShiftId,
          shiftNumber: `SHF-${new Date().getFullYear()}-RELIEF-${dateStr.slice(-2)}`,
          location: shiftLoc,
          cashDrawer: reliefStaffName.includes('Blessing') ? 'Drawer A (Mary Okon - Relieved by Blessing Ugwu)' : 'Drawer A (Relief Till)',
          cashierId: reliefCashierId,
          userId: 'staff_blessing',
          cashierName: `${reliefStaffName} (Relief for ${applicantName})`,
          staffRole: 'Front Desk Cashier',
          shiftType: 'CASHIER_MORNING_8H',
          scheduledDate: dateStr,
          startTime: shiftStart,
          endTime: shiftEnd,
          openingBalance: 20000,
          expectedClosingBalance: 20000,
          actualClosingBalance: isPast ? 20000 : null,
          cashCollected: 0,
          posCollected: 0,
          transferCollected: 0,
          totalInflow: 0,
          variance: 0,
          status: isPast ? 'CLOSED' : 'SCHEDULED',
          openedAt: isPast ? `${dateStr}T${shiftStart}:00.000Z` : null,
          closedAt: isPast ? `${dateStr}T${shiftEnd}:00.000Z` : null,
          transactions: [],
          configuredBy: `Leave System Relief Auto-Reassignment (${request.id})`,
          isReconciled: isPast,
          isReliefShift: true,
          relievingFor: applicantName,
          relievingEmpId: applicantId,
          leaveRequestId: request.id,
        });
      }
    }
  });

  syncShiftBalances();
};

router.patch(['/leave/:id/approve', '/leaves/:id/approve', '/leave/requests/:id/approve'], async (req: Request, res: Response) => {
  try {
    const request = leaveRequests.find(l => l.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Leave request not found' });
    request.status = 'APPROVED';
    request.approvedBy = req.body.adminName || (req as any).user?.username || 'Hospital Administrator / Bishop';
    if (req.body.comments) request.adminComments = req.body.comments;
    
    // Auto-update employee status to ON_LEAVE
    const emp = employees.find(e => e.id === request.empId);
    if (emp) emp.status = 'ON_LEAVE';

    // Auto-reallocate duty roster shifts to designated relief officer
    reallocateLeaveShiftsToReliever(request);

    // Synchronize matching timesheets with new leave grid
    timesheets.forEach(ts => {
      if (ts.empId === request.empId || (request.empId === 'EMP-006' && ts.empId === 'EMP-006')) {
        const isCashier = ts.designation?.toLowerCase().includes('cashier') || ts.projectName?.includes('Revenue');
        ts.grid = generateMonthlyTimesheetGrid(ts.month || 'September', Number(ts.year) || 2026, ts.projectName, [], isCashier ? 'cashier' : 'clinical', ts.empId);
        ts.hoursWorked = ts.grid.totalHoursWorked;
        ts.expectedHours = ts.grid.totalExpectedHours;
        ts.compliancePercentage = ts.grid.compliancePercentage;
      }
    });

    await logAudit({ userId: (req as any).user?.id, action: 'APPROVE_LEAVE', resourceType: 'LeaveRequest', resourceId: request.id });
    res.json({ 
      success: true, 
      data: request,
      message: `Leave approved! Shifts between ${request.startDate} and ${request.endDate} have been automatically reassigned to relief officer (${request.reliefOfficer || 'Reliever'}).`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to approve leave' });
  }
});

router.patch(['/leave/:id', '/leaves/:id', '/leave/requests/:id'], async (req: Request, res: Response) => {
  try {
    const request = leaveRequests.find(l => l.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Leave request not found' });

    if (req.body.type) request.type = req.body.type;
    if (req.body.startDate) request.startDate = req.body.startDate;
    if (req.body.endDate) request.endDate = req.body.endDate;
    if (req.body.days !== undefined) request.days = Number(req.body.days) || request.days;
    if (req.body.reason !== undefined) request.reason = req.body.reason;
    if (req.body.selectedSupervisor) request.selectedSupervisor = req.body.selectedSupervisor;
    if (req.body.selectedSupervisorEmail) request.selectedSupervisorEmail = req.body.selectedSupervisorEmail;
    if (req.body.reliefOfficer) request.reliefOfficer = req.body.reliefOfficer;
    if (req.body.emergencyPhone) request.emergencyPhone = req.body.emergencyPhone;
    if (req.body.documentUrl !== undefined) request.documentUrl = req.body.documentUrl;

    // Reset status to PENDING_SUPERVISOR and clear rejection details on re-apply
    request.status = req.body.status || 'PENDING_SUPERVISOR';
    request.rejectionReason = null;
    request.rejectedBy = null;
    request.rejectedAt = null;
    request.resubmittedAt = new Date().toISOString();

    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_LEAVE', resourceType: 'LeaveRequest', resourceId: request.id });
    res.json({ success: true, data: request });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update leave request' });
  }
});

router.patch(['/leave/:id/reject', '/leaves/:id/reject', '/leave/requests/:id/reject'], async (req: Request, res: Response) => {
  try {
    const request = leaveRequests.find(l => l.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Leave request not found' });
    request.status = 'REJECTED';
    request.rejectionReason = req.body.reason || 'Leave request returned for operational scheduling adjustment';
    request.rejectedBy = req.body.rejectedBy || (req as any).user?.username || 'Reviewer';
    request.rejectedAt = new Date().toISOString();
    await logAudit({ userId: (req as any).user?.id, action: 'REJECT_LEAVE', resourceType: 'LeaveRequest', resourceId: request.id });
    res.json({ success: true, data: request });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to reject leave' });
  }
});

router.delete(['/leave/:id', '/leaves/:id', '/leave/requests/:id'], async (req: Request, res: Response) => {
  try {
    const idx = leaveRequests.findIndex(l => l.id === req.params.id);
    if (idx < 0) return res.status(404).json({ success: false, message: 'Leave request not found' });
    const removed = leaveRequests.splice(idx, 1)[0];
    res.json({ success: true, data: removed });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete leave request' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// §19.8 - GAZETTED & PUBLIC HOLIDAYS STORE & API
// ─────────────────────────────────────────────────────────────────────────────

// Hospital runs a 24/7 shift system — do NOT seed default public holidays automatically.
// Holidays only appear on timesheets if explicitly configured by Hospital Admin or approved via Leave Management.
export let publicHolidays: any[] = [];

router.get('/holidays', (req: Request, res: Response) => {
  res.json({ success: true, data: publicHolidays, total: publicHolidays.length });
});

router.post('/holidays', async (req: Request, res: Response) => {
  try {
    const { title, date, scope, targetDepartment, targetStaffIds, notes } = req.body;
    if (!title || !date) {
      return res.status(400).json({ success: false, message: 'Title and date are required' });
    }
    const newHol = {
      id: `HOL-${String(publicHolidays.length + 1).padStart(3, '0')}`,
      title,
      date,
      scope: scope || 'ALL_STAFF',
      targetDepartment: targetDepartment || null,
      targetStaffIds: Array.isArray(targetStaffIds) ? targetStaffIds : [],
      notes: notes || 'Hospital Gazetted Holiday',
      createdBy: (req as any).user?.username || 'Admin'
    };
    publicHolidays.unshift(newHol);
    await logAudit({ userId: (req as any).user?.id, action: 'CREATE_HOLIDAY', resourceType: 'Holiday', resourceId: newHol.id });
    res.status(201).json({ success: true, data: newHol });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to create holiday' });
  }
});

router.delete('/holidays/:id', async (req: Request, res: Response) => {
  try {
    const idx = publicHolidays.findIndex(h => h.id === req.params.id);
    if (idx < 0) return res.status(404).json({ success: false, message: 'Holiday not found' });
    const removed = publicHolidays.splice(idx, 1)[0];
    await logAudit({ userId: (req as any).user?.id, action: 'DELETE_HOLIDAY', resourceType: 'Holiday', resourceId: removed.id });
    res.json({ success: true, data: removed });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete holiday' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// STAFF ROSTER SCHEDULES & FULL CALENDAR MONTH TIMESHEET GENERATOR
// ─────────────────────────────────────────────────────────────────────────────

export const STAFF_ROSTER_SCHEDULES: Record<string, { days: number[]; shiftHours: number; shiftStart: string; shiftEnd: string; shiftName: string }> = {
  'EMP-006': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '07:00',
    shiftEnd: '15:00',
    shiftName: 'Morning Cashier Shift (07:00 – 15:00)'
  },
  'cashier': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '07:00',
    shiftEnd: '15:00',
    shiftName: 'Morning Cashier Shift (07:00 – 15:00)'
  },
  'EMP-007': {
    days: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 28, 29, 30],
    shiftHours: 8,
    shiftStart: '14:00',
    shiftEnd: '22:00',
    shiftName: 'Afternoon Cashier Shift (14:00 – 22:00)'
  },
  'cashier01': {
    days: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 28, 29, 30],
    shiftHours: 8,
    shiftStart: '14:00',
    shiftEnd: '22:00',
    shiftName: 'Afternoon Cashier Shift (14:00 – 22:00)'
  },
  'EMP-008': {
    days: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
    shiftHours: 12,
    shiftStart: '20:00',
    shiftEnd: '08:00',
    shiftName: 'Emergency Night Shift (20:00 – 08:00)'
  },
  'cashier02': {
    days: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
    shiftHours: 12,
    shiftStart: '20:00',
    shiftEnd: '08:00',
    shiftName: 'Emergency Night Shift (20:00 – 08:00)'
  },
  'EMP-003': {
    days: [6, 7, 13, 14, 20, 21, 27, 28],
    shiftHours: 12,
    shiftStart: '08:00',
    shiftEnd: '20:00',
    shiftName: 'Pharmacy Weekend / Relief Duty (08:00 – 20:00)'
  },
  'EMP-001': {
    days: [2, 5, 9, 12, 16, 19, 23, 26, 30],
    shiftHours: 24,
    shiftStart: '08:00',
    shiftEnd: '08:00',
    shiftName: 'Doctor Call Duty (24H Call)'
  },
  'EMP-002': {
    days: [1, 3, 6, 8, 10, 13, 15, 17, 20, 22, 24, 27, 29],
    shiftHours: 12,
    shiftStart: '20:00',
    shiftEnd: '08:00',
    shiftName: 'Nurse Inpatient Night Shift (20:00 – 08:00)'
  },
  'EMP-004': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Diagnostic & Lab Shift (08:00 – 16:00)'
  },
  'EMP-005': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '17:00',
    shiftName: 'Executive Admin Shift (08:00 – 17:00)'
  },
  'EMP-009': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Revenue Unit Lead & Accountant Shift (08:00 – 16:00)'
  },
  'EMP-010': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'SI Assistant Shift (08:00 – 16:00)'
  },
  'EMP-012': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Financial Accounting & Audit Shift (08:00 – 16:00)'
  },
  'accountant': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Financial Accounting & Audit Shift (08:00 – 16:00)'
  },
  'finance': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Revenue & Financial Control Shift (08:00 – 16:00)'
  },
  'EMP-013': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Tracking Assistant & Lab Duty (08:00 – 16:00)'
  },
  'lab': {
    days: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
    shiftHours: 8,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    shiftName: 'Medical Laboratory & Diagnostic Duty (08:00 – 16:00)'
  }
};

export function generateMonthlyTimesheetGrid(
  monthName = 'September',
  year = 2026,
  projectName = 'Revenue & Cash Desk Operations',
  holidayDays: number[] = [],
  empRole = 'cashier',
  empId = 'EMP-006'
) {
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthIdx = monthNames.indexOf(monthName) >= 0 ? monthNames.indexOf(monthName) : 8;

  // Hospital Payroll Cut-Off Cycle: 26th of previous month -> 25th of selected month (payday = 26th)
  const periodStartDate = new Date(year, monthIdx - 1, 26);
  const periodEndDate = new Date(year, monthIdx, 25);
  const cycleDates: Date[] = [];
  for (let cur = new Date(periodStartDate); cur <= periodEndDate; cur.setDate(cur.getDate() + 1)) {
    cycleDates.push(new Date(cur));
  }
  const totalDays = cycleDates.length;
  const fmtPeriod = (dt: Date) => dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const payPeriodLabel = `${fmtPeriod(periodStartDate)} – ${fmtPeriod(periodEndDate)}`;
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentDayOfMonth = new Date().getDate();

  const emp = employees.find(e => e.id === empId);
  const empDept = emp?.department || 'Revenue & Billing';

  const staffSchedule = STAFF_ROSTER_SCHEDULES[empId] || STAFF_ROSTER_SCHEDULES[empRole] || STAFF_ROSTER_SCHEDULES['EMP-006'];
  const configuredDays = staffSchedule?.days || [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29, 30];
  const shiftHours = staffSchedule?.shiftHours || 8;
  const shiftStart = staffSchedule?.shiftStart || '07:00';
  const shiftEnd = staffSchedule?.shiftEnd || '15:00';
  const shiftName = staffSchedule?.shiftName || (empRole.includes('cashier') ? '07:00 – 15:00 Morning Cashier Shift' : '08:00 – 16:00 Duty Shift');

  const days = [];
  let totalScheduledShifts = 0;
  let scheduledShiftsToDate = 0;
  let completedShiftsToDate = 0;
  let totalExpectedHours = 0;
  let totalActualProjectHours = 0;
  let totalActualHolidayHours = 0;
  let totalActualAnnualLeaveHours = 0;
  let totalActualSickLeaveHours = 0;
  let totalActualMaternityHours = 0;
  let totalActualPaternityHours = 0;
  let totalActualCasualLeaveHours = 0;
  let totalActualCompassionateLeaveHours = 0;
  let totalActualStudyLeaveHours = 0;
  let totalActualTrainingHours = 0;
  let totalOffDutyDays = 0;

  for (const dateObj of cycleDates) {
    const d = dateObj.getDate();
    const dayOfWeekIdx = dateObj.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
    const isSunday = dayOfWeekIdx === 0;
    const isSaturday = dayOfWeekIdx === 6;
    const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const monthShort = dateObj.toLocaleDateString('en-US', { month: 'short' });

    // Dynamic Public Holiday Check (respects scope: ALL_STAFF, DEPARTMENT, CUSTOM_STAFF)
    const matchingHoliday = publicHolidays.find(h => {
      if (h.date !== dateStr) return false;
      if (h.scope === 'ALL_STAFF' || !h.scope) return true;
      if (h.scope === 'DEPARTMENT' && h.targetDepartment === empDept) return true;
      if (h.scope === 'CUSTOM_STAFF' && Array.isArray(h.targetStaffIds) && h.targetStaffIds.includes(empId)) return true;
      return false;
    });
    const isHoliday = Boolean(matchingHoliday) || (holidayDays && holidayDays.includes(d));
    const holidayTitle = matchingHoliday ? matchingHoliday.title : 'Public Holiday';

    // Dynamic Approved Leave Check for this specific staff member
    const matchingLeave = leaveRequests.find(l => {
      const isApproved = l.status === 'APPROVED' || l.status === 'Approved' || l.status === 'Approved & Synced';
      if (!isApproved) return false;
      const isMatch =
        l.empId === empId ||
        l.staffId === empId ||
        (empId === 'EMP-006' && (l.name?.toLowerCase().includes('mary okon') || l.empId === 'EMP-006' || l.empId === 'cashier')) ||
        (empId === 'cashier' && (l.name?.toLowerCase().includes('mary okon') || l.empId === 'EMP-006' || l.empId === 'cashier'));
      if (!isMatch) return false;
      return dateStr >= l.startDate && dateStr <= l.endDate;
    });

    const isPastOrToday = dateStr <= todayIso;
    const isToday = dateStr === todayIso;
    const isFuture = dateStr > todayIso;

    const isConfiguredShiftDay = configuredDays.includes(d);

    let expectedH = 0;
    let actualProjH = 0;
    let holH = 0;
    let annH = 0;
    let sickH = 0;
    let matH = 0;
    let patH = 0;
    let casH = 0;
    let compH = 0;
    let studyH = 0;
    let trainH = 0;
    let isScheduled = false;
    let isCompleted = false;
    let isOffDuty = false;
    let shiftType = 'OFF_DUTY';
    let shiftLabel = isSunday ? 'Roster Assigned Sunday Rest Day' : 'Roster Assigned Rotational Off-Duty Day';
    let shiftTime = 'OFF';
    let clockIn = '—';
    let clockOut = '—';
    let handoverTo = '—';
    let handoverMemoId = '—';
    let shiftStatus = 'OFF_DUTY';

    if (matchingLeave) {
      // Staff is on approved leave (Annual, Sick, Maternity, Paternity, Casual, Compassionate, Study)
      isScheduled = true;
      expectedH = shiftHours;
      totalScheduledShifts++;
      totalExpectedHours += shiftHours;

      const lType = (matchingLeave.type || 'ANNUAL').toUpperCase();
      shiftType = lType;
      shiftLabel = `Approved ${matchingLeave.type || lType} Leave`;
      shiftTime = `${lType} LEAVE`;

      if (lType === 'ANNUAL') {
        annH = shiftHours;
        totalActualAnnualLeaveHours += shiftHours;
      } else if (lType === 'SICK') {
        sickH = shiftHours;
        totalActualSickLeaveHours += shiftHours;
      } else if (lType === 'MATERNITY') {
        matH = shiftHours;
        totalActualMaternityHours += shiftHours;
      } else if (lType === 'PATERNITY') {
        patH = shiftHours;
        totalActualPaternityHours += shiftHours;
      } else if (lType === 'HOLIDAY') {
        holH = shiftHours;
        totalActualHolidayHours += shiftHours;
      } else if (lType === 'CASUAL') {
        casH = shiftHours;
        totalActualCasualLeaveHours += shiftHours;
      } else if (lType === 'COMPASSIONATE') {
        compH = shiftHours;
        totalActualCompassionateLeaveHours += shiftHours;
      } else if (lType === 'STUDY') {
        studyH = shiftHours;
        totalActualStudyLeaveHours += shiftHours;
      } else {
        trainH = shiftHours;
        totalActualTrainingHours += shiftHours;
      }

      if (isPastOrToday) {
        scheduledShiftsToDate++;
        completedShiftsToDate++;
        isCompleted = true;
        shiftStatus = 'LEAVE_CREDIT';
        clockIn = 'LEAVE';
        clockOut = 'LEAVE';
      } else {
        shiftStatus = 'UPCOMING_LEAVE';
        clockIn = 'LEAVE';
        clockOut = 'LEAVE';
      }
    } else if (isHoliday) {
      // Gazetted Public Holiday (100% Inflow Credit)
      expectedH = shiftHours;
      totalScheduledShifts++;
      totalExpectedHours += shiftHours;
      shiftType = 'HOLIDAY';
      shiftLabel = `${holidayTitle} (8H Inflow Credit)`;
      shiftTime = `${shiftStart} – ${shiftEnd} (HOLIDAY)`;

      if (isPastOrToday) {
        holH = shiftHours;
        scheduledShiftsToDate++;
        completedShiftsToDate++;
        totalActualHolidayHours += shiftHours;
        isCompleted = true;
        shiftStatus = 'HOLIDAY_CREDIT';
        clockIn = `${shiftStart} AM`;
        clockOut = `${shiftEnd} PM`;
      } else {
        shiftStatus = 'UPCOMING_HOLIDAY';
      }
    } else if (!isConfiguredShiftDay) {
      // Not configured in approved roster calendar -> Off-Duty (e.g. Sundays 6, 13, 20, 27 and Off Mondays 7, 21, 28 for Mary Okon)
      isOffDuty = true;
      totalOffDutyDays++;
      shiftType = 'OFF_DUTY';
      shiftLabel = isSunday ? 'Roster Assigned Sunday Rest Day' : 'Roster Assigned Rotational Off-Duty Day';
      shiftTime = 'OFF';
      shiftStatus = 'OFF_DUTY';
    } else {
      // Regular Scheduled Approved Duty Shift
      isScheduled = true;
      expectedH = shiftHours;
      totalScheduledShifts++;
      totalExpectedHours += shiftHours;
      shiftType = empRole.includes('cashier') ? 'CASHIER_MORNING_8H' : 'DUTY_SHIFT_8H';
      shiftLabel = shiftName;
      shiftTime = `${shiftStart} – ${shiftEnd}`;

      if (isPastOrToday) {
        scheduledShiftsToDate++;
        completedShiftsToDate++;
        actualProjH = shiftHours;
        totalActualProjectHours += shiftHours;
        isCompleted = true;
        clockIn = `${shiftStart} AM`;
        clockOut = `${shiftEnd} PM`;
        handoverTo = isSaturday ? 'Ibrahim Danladi (Weekend Till #02)' : 'Blessing Ugwu (Afternoon Till #02)';
        handoverMemoId = `HM-2026-09-${String(d).padStart(2, '0')}`;
        shiftStatus = isToday ? 'HANDOVER_COMPLETED' : 'CLOSED_HANDOVER';
      } else {
        actualProjH = 0;
        isCompleted = false;
        shiftStatus = 'UPCOMING_SCHEDULED';
        clockIn = '—';
        clockOut = '—';
        handoverTo = 'Pending Next Shift Officer';
        handoverMemoId = 'Pending Shift Clock-in';
      }
    }

    const totalDailyActual = actualProjH + holH + annH + sickH + matH + patH + casH + compH + studyH + trainH;

    days.push({
      day: d,
      monthShort,
      date: dateStr,
      dayOfWeek: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayOfWeekIdx],
      isWeekend: isSunday,
      isSunday,
      isSaturday,
      isOffDuty,
      isHoliday,
      isLeave: Boolean(matchingLeave),
      isPastOrToday,
      isToday,
      isFuture,
      expectedHours: expectedH,
      actualProjectHours: actualProjH,
      projectHours: actualProjH,
      annualLeave: annH,
      sickLeave: sickH,
      maternity: matH,
      maternityLeave: matH,
      paternityLeave: patH,
      holiday: holH,
      casualLeave: casH,
      compassionateLeave: compH,
      studyLeave: studyH,
      training: trainH,
      shiftType,
      shiftLabel,
      shiftTime,
      clockIn,
      clockOut,
      handoverTo,
      handoverMemoId,
      shiftStatus,
      isScheduledShift: isScheduled,
      isCompletedShift: isCompleted,
      deductionStatus: 'Normal',
      deductionHours: 0,
      totalDaily: totalDailyActual
    });
  }

  const totalHoursWorkedToDate = totalActualProjectHours + totalActualHolidayHours + totalActualAnnualLeaveHours + totalActualSickLeaveHours + totalActualMaternityHours + totalActualPaternityHours + totalActualCasualLeaveHours + totalActualCompassionateLeaveHours + totalActualStudyLeaveHours + totalActualTrainingHours;
  const remainingShifts = totalScheduledShifts - completedShiftsToDate;
  const compliancePercentage = scheduledShiftsToDate > 0 && completedShiftsToDate >= scheduledShiftsToDate ? 100 : (scheduledShiftsToDate > 0 ? Math.round((completedShiftsToDate / scheduledShiftsToDate) * 100) : 100);

  return {
    totalDays,
    payPeriodLabel,
    periodStart: periodStartDate.toISOString().slice(0, 10),
    periodEnd: periodEndDate.toISOString().slice(0, 10),
    currentDayOfMonth,
    totalScheduledShifts,
    scheduledShiftsToDate,
    completedShiftsToDate,
    remainingShifts,
    expectedShiftHours: totalExpectedHours,
    totalExpectedHours,
    totalProjectHours: totalActualProjectHours,
    totalHolidayHours: totalActualHolidayHours,
    totalAnnualLeaveHours: totalActualAnnualLeaveHours,
    totalSickLeaveHours: totalActualSickLeaveHours,
    totalMaternityHours: totalActualMaternityHours,
    totalPaternityHours: totalActualPaternityHours,
    totalCasualLeaveHours: totalActualCasualLeaveHours,
    totalCompassionateLeaveHours: totalActualCompassionateLeaveHours,
    totalStudyLeaveHours: totalActualStudyLeaveHours,
    totalTrainingHours: totalActualTrainingHours,
    totalOffDutyDays,
    totalHoursWorked: totalHoursWorkedToDate,
    compliancePercentage,
    days
  };
}

let timesheets: any[] = [];

const TS_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function getTimesheetPeriodBounds(monthName?: string, yearVal?: string | number) {
  const mIdx = Math.max(0, TS_MONTHS.findIndex(m => m.toLowerCase() === String(monthName || '').toLowerCase()));
  const yNum = Number(yearVal) || new Date().getFullYear();
  // 26th of previous month -> 25th of current month payroll cut-off cycle
  const start = new Date(yNum, mIdx - 1, 26, 0, 0, 0, 0);
  const end = new Date(yNum, mIdx, 25, 23, 59, 59, 999);
  return { start, end };
}

// Enforce strict daily hours cap (actualProjectHours <= expectedHours) on any saved timesheet grid
function enforceTimesheetDailyHoursCap(grid: any): any {
  if (!grid || !Array.isArray(grid.days)) return grid;
  let totalProject = 0;
  let totalExpected = 0;
  let totalHoliday = 0;
  let totalAnnual = 0;
  let totalSick = 0;
  let totalMaternity = 0;
  let totalPaternity = 0;
  let totalCasual = 0;
  let totalCompassionate = 0;
  let totalStudy = 0;
  let totalTraining = 0;

  const cappedDays = grid.days.map((d: any) => {
    const exp = Math.min(24, Math.max(0, Number(d.expectedHours || 0)));
    const rawActual = Math.max(0, Number(d.actualProjectHours ?? d.projectHours ?? 0));
    const cappedActual = exp > 0 ? Math.min(rawActual, exp) : Math.min(rawActual, 24);
    const roundedActual = Math.round(cappedActual * 10) / 10;

    const hol = Number(d.holiday || 0);
    const ann = Number(d.annualLeave || 0);
    const sick = Number(d.sickLeave || 0);
    const mat = Number(d.maternityLeave ?? d.maternity ?? 0);
    const pat = Number(d.paternityLeave || 0);
    const cas = Number(d.casualLeave || 0);
    const comp = Number(d.compassionateLeave || 0);
    const study = Number(d.studyLeave || 0);
    const train = Number(d.training || 0);

    totalExpected += exp;
    totalProject += roundedActual;
    totalHoliday += hol;
    totalAnnual += ann;
    totalSick += sick;
    totalMaternity += mat;
    totalPaternity += pat;
    totalCasual += cas;
    totalCompassionate += comp;
    totalStudy += study;
    totalTraining += train;

    return {
      ...d,
      expectedHours: exp,
      rawWorkedHours: d.rawWorkedHours ?? rawActual,
      actualProjectHours: roundedActual,
      projectHours: roundedActual,
      totalDaily: Math.round((roundedActual + hol + ann + sick + mat + pat + cas + comp + study + train) * 10) / 10,
    };
  });

  const totalWorked = Math.round((totalProject + totalHoliday + totalAnnual + totalSick + totalMaternity + totalPaternity + totalCasual + totalCompassionate + totalStudy + totalTraining) * 10) / 10;
  const roundedExpected = Math.round(totalExpected * 10) / 10;
  return {
    ...grid,
    days: cappedDays,
    expectedShiftHours: roundedExpected,
    totalExpectedHours: roundedExpected,
    totalProjectHours: Math.round(totalProject * 10) / 10,
    totalHoursWorked: totalWorked,
  };
}

// Option A Auto-Reconciliation: When a staff member clocks out (especially after submitting early on the 25th cut-off day),
// reconcile any unsealed timesheet containing that date so early clock-outs adjust down to actual hours (capped to shift hours).
function reconcileSubmittedTimesheetOnClockOut(attLog: any): void {
  if (!attLog || !attLog.date) return;
  let actualDecimal = 0;
  if (attLog.clockInIso && attLog.clockOutIso) {
    const tIn = new Date(attLog.clockInIso).getTime();
    const tOut = new Date(attLog.clockOutIso).getTime();
    if (!isNaN(tIn) && !isNaN(tOut) && tOut > tIn) {
      actualDecimal = Math.min(24, Math.round(((tOut - tIn) / 3600000) * 10) / 10);
    }
  } else if (typeof attLog.hours === 'string') {
    const hm = attLog.hours.match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/i);
    if (hm) {
      actualDecimal = Math.min(24, Math.round((parseInt(hm[1], 10) + (parseInt(hm[2] || '0', 10) / 60)) * 10) / 10);
    }
  }

  const logEmpId = String(attLog.empId || '').toLowerCase();
  const logUserId = String(attLog.userId || '').toLowerCase();
  const logName = String(attLog.name || '').trim().toLowerCase();
  let changed = false;

  for (const ts of timesheets) {
    if (String(ts.status || '').toUpperCase() === 'APPROVED') continue;
    if (!ts.grid || !Array.isArray(ts.grid.days)) continue;

    const tsEmpId = String(ts.empId || '').toLowerCase();
    const tsStaffCode = String(ts.staffCode || '').toLowerCase();
    const tsName = String(ts.name || '').trim().toLowerCase();
    const isMatch =
      (logEmpId && (logEmpId === tsEmpId || logEmpId === tsStaffCode)) ||
      (logUserId && (logUserId === tsEmpId || logUserId === tsStaffCode)) ||
      (logName && tsName && logName === tsName);
    if (!isMatch) continue;

    const dayEntry = ts.grid.days.find((d: any) => d.date === attLog.date);
    if (!dayEntry) continue;

    const exp = Math.max(0, Number(dayEntry.expectedHours || 0));
    const reconciled = exp > 0 ? Math.min(actualDecimal, exp) : Math.min(actualDecimal, 24);
    dayEntry.actualProjectHours = Math.round(reconciled * 10) / 10;
    dayEntry.projectHours = dayEntry.actualProjectHours;
    dayEntry.rawWorkedHours = actualDecimal;
    dayEntry.clockOut = attLog.clockOut || dayEntry.clockOut;
    dayEntry.shiftStatus = 'CLOSED_HANDOVER';
    dayEntry.isCompletedShift = true;

    ts.grid = enforceTimesheetDailyHoursCap(ts.grid);
    ts.hoursWorked = ts.grid.totalHoursWorked;
    ts.expectedHours = ts.grid.expectedShiftHours || ts.grid.totalExpectedHours;
    ts.compliancePercentage = ts.expectedHours > 0
      ? Math.min(100, Math.round((ts.hoursWorked / ts.expectedHours) * 100))
      : 0;
    changed = true;
  }

  if (changed) {
    persistTimesheets();
  }
}

router.get('/timesheets', async (req: Request, res: Response) => {
  const liveStaff = await getLiveEmployeesList().catch(() => employees);
  const byId = new Map<string, any>();
  const byUserId = new Map<string, any>();
  const byName = new Map<string, any>();
  for (const e of liveStaff) {
    if (e.id) byId.set(String(e.id).toLowerCase(), e);
    if (e.userId) byUserId.set(String(e.userId).toLowerCase(), e);
    const full = `${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase();
    if (full) byName.set(full, e);
  }

  timesheets.forEach(ts => {
    const matchedEmp =
      (ts.empId && (byId.get(String(ts.empId).toLowerCase()) || byUserId.get(String(ts.empId).toLowerCase()))) ||
      (ts.name && byName.get(String(ts.name).trim().toLowerCase()));
    if (matchedEmp) {
      ts.staffCode = matchedEmp.id;
      if (matchedEmp.department) ts.department = matchedEmp.department;
      if (matchedEmp.designation || matchedEmp.role) ts.designation = matchedEmp.designation || matchedEmp.role;
    }

    const isFrozen = Boolean(ts.grid?.frozenSnapshot) || (
      ['SUBMITTED', 'PENDING_ADMIN_APPROVAL', 'APPROVED'].includes(String(ts.status || '').toUpperCase()) &&
      Array.isArray(ts.grid?.days) &&
      ts.grid.days.length > 0
    );
    if (!isFrozen) {
      const isCashier = ts.designation?.toLowerCase().includes('cashier') || ts.projectName?.includes('Revenue');
      ts.grid = generateMonthlyTimesheetGrid(ts.month || 'September', Number(ts.year) || 2026, ts.projectName, [], isCashier ? 'cashier' : 'clinical', ts.empId);
    }
    if (ts.grid) {
      ts.grid = enforceTimesheetDailyHoursCap(ts.grid);
      ts.hoursWorked = ts.grid.totalHoursWorked;
      ts.expectedHours = ts.grid.expectedShiftHours || ts.grid.totalExpectedHours;
      ts.compliancePercentage = ts.expectedHours > 0
        ? Math.min(100, Math.round((ts.hoursWorked / ts.expectedHours) * 100))
        : 0;
    }
  });
  res.json({ success: true, data: timesheets, total: timesheets.length });
});

// Archived & Certified Timesheets query (accessible by Finance/Accountant, HR, and Admin for any date range)
router.get('/timesheets/archive', (req: Request, res: Response) => {
  const { startDate, endDate, department, search, empId } = req.query as Record<string, string | undefined>;
  const startBound = startDate ? new Date(`${startDate}T00:00:00`) : null;
  const endBound = endDate ? new Date(`${endDate}T23:59:59.999`) : null;

  const archived = timesheets
    .filter(ts => ts.status === 'APPROVED' || ts.archived === true)
    .filter(ts => {
      if (empId && String(ts.empId || '').toLowerCase() !== empId.toLowerCase()) return false;
      if (department && department !== 'ALL' && String(ts.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${ts.name || ''} ${ts.empId || ''} ${ts.designation || ''} ${ts.department || ''} ${ts.archiveRef || ''} ${ts.month || ''} ${ts.year || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (startBound || endBound) {
        const { start, end } = getTimesheetPeriodBounds(ts.month, ts.year);
        if (startBound && !isNaN(startBound.getTime()) && end < startBound) return false;
        if (endBound && !isNaN(endBound.getTime()) && start > endBound) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.archivedAt || b.submittedAt || 0).getTime() - new Date(a.archivedAt || a.submittedAt || 0).getTime());

  res.json({ success: true, data: archived, total: archived.length });
});

router.get('/timesheets/:id', (req: Request, res: Response) => {
  const ts = timesheets.find(t => t.id === req.params.id);
  if (!ts) return res.status(404).json({ success: false, message: 'Timesheet not found' });
  res.json({ success: true, data: ts });
});

router.post('/timesheets', async (req: Request, res: Response) => {
  try {
    const { empId, month, year, projectName, department, designation, location, state, supervisorName } = req.body;
    const emp = employees.find(e => e.id === empId);
    const mName = month || 'September';
    const yNum = Number(year) || 2026;
    const pName = projectName || 'AYP HUB (Prevention)';
    const staffName = emp ? `${emp.firstName} ${emp.lastName}` : (req.body.name || 'Hospital Staff');
    const isCashier = designation?.toLowerCase().includes('cashier') || emp?.role?.toLowerCase().includes('cashier');
    const grid = generateMonthlyTimesheetGrid(mName, yNum, pName, [1], isCashier ? 'cashier' : 'clinical', empId || emp?.id);

    const timesheet = {
      id: `TSH-${String(timesheets.length + 1).padStart(3, '0')}`,
      empId: empId || emp?.id || `EMP-${Date.now()}`,
      name: staffName,
      department: department || emp?.department || 'Clinical & Revenue',
      designation: designation || emp?.role || 'Staff Officer',
      location: location || 'Faith Foundation Mission Hospital',
      state: state || 'Enugu',
      projectName: pName,
      month: mName,
      year: String(yNum),
      monthStr: `${mName} ${yNum}`,
      periodType: grid.totalDays === 31 ? 'FULL_MONTH_1_TO_31' : 'FULL_MONTH_1_TO_30',
      grid,
      hoursWorked: grid.totalHoursWorked,
      expectedHours: grid.expectedShiftHours,
      compliancePercentage: grid.compliancePercentage,
      submittedAt: new Date().toISOString().slice(0, 10),
      status: 'SUBMITTED',
      staffSignature: {
        signed: true,
        name: staffName,
        date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        signatureData: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><path d="M15 35 C30 10, 45 40, 60 15 C75 35, 90 20, 110 30 C125 15, 140 35, 150 25" stroke="%231e3a8a" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M20 40 L140 38" stroke="%231e3a8a" stroke-width="1.2" fill="none"/></svg>'
      },
      supervisorSignature: {
        signed: false,
        name: supervisorName || 'Ekwedike Dennis',
        role: 'Project Coordinator',
        date: null,
        signatureData: null
      },
      adminSignature: {
        signed: false,
        name: 'Amedu Alapa',
        role: 'Hospital Administrator',
        date: null,
        signatureData: null
      },
      comments: 'Submitted timesheet for full calendar month duty cycle.'
    };
    timesheets.unshift(timesheet);
    persistTimesheets();
    res.status(201).json({ success: true, data: timesheet });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to create timesheet' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// User Digital Signatures Store & Endpoints (Strictly Per-Account Mapping)
// ─────────────────────────────────────────────────────────────────────────────
const userSignatures: Record<string, { signatureData: string; signatureType: string; signatureName: string; updatedAt: string }> = {};

// ─── Digital Signatures Store & PostgreSQL Table ─────────────────────────────
async function initSignatureTable() {
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS user_digital_signatures (
        id VARCHAR(255) PRIMARY KEY,
        user_id VARCHAR(255),
        username VARCHAR(255),
        email VARCHAR(255),
        employee_id VARCHAR(255),
        signature_name VARCHAR(255),
        signature_type VARCHAR(100) DEFAULT 'draw',
        signature_data TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_user_digital_signatures_user_id ON user_digital_signatures(user_id)`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_user_digital_signatures_username ON user_digital_signatures(username)`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_user_digital_signatures_email ON user_digital_signatures(email)`);
  } catch (err) {
    console.error('[DB] Note on user_digital_signatures table init:', err);
  }
}
initSignatureTable().catch(() => {});

router.get('/signatures/me', async (req: Request, res: Response) => {
  const authUser = (req as any).user;
  const userId = authUser?.id || authUser?.userId || req.query.userId;
  let username = authUser?.username || '';
  let email = authUser?.email || '';
  let employeeId = authUser?.employeeId || '';
  let fullName = `${authUser?.firstName || ''} ${authUser?.lastName || ''}`.trim() || authUser?.name || '';

  // Look up full user details from PostgreSQL DB if only userId was in token
  if (userId) {
    try {
      const dbUser: any = await prisma.user.findUnique({
        where: { id: String(userId) },
        include: { staff: true }
      });
      if (dbUser) {
        if (!username) username = dbUser.username || '';
        if (!email) email = dbUser.email || '';
        if (!fullName) fullName = `${dbUser.staff?.firstName || dbUser.firstName || ''} ${dbUser.staff?.lastName || dbUser.lastName || ''}`.trim();
        if (!employeeId && dbUser.staff?.employeeId) employeeId = dbUser.staff.employeeId;
      }
    } catch (e) {}
  }

  let sig: any = null;

  // 1. Query PostgreSQL database strictly for THIS authenticated user's own signature
  try {
    await initSignatureTable();
    const uId = userId ? String(userId) : '';
    const uName = (username || '').toLowerCase();
    const uEmail = (email || '').toLowerCase();
    const uEmp = (employeeId || '').toLowerCase();

    const rows: any[] = await prisma.$queryRawUnsafe(`
      SELECT id, user_id, username, email, employee_id, signature_name, signature_type, signature_data, updated_at
      FROM user_digital_signatures
      WHERE ($1 != '' AND (user_id = $1 OR id = $1))
         OR ($2 != '' AND LOWER(username) = $2)
         OR ($3 != '' AND LOWER(email) = $3)
         OR ($4 != '' AND LOWER(employee_id) = $4)
      ORDER BY updated_at DESC
      LIMIT 1;
    `, uId, uName, uEmail, uEmp);

    if (rows && rows.length > 0) {
      const row = rows[0];
      sig = {
        signatureName: row.signature_name,
        signatureType: row.signature_type,
        signatureData: row.signature_data,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString()
      };
      if (userId) userSignatures[String(userId)] = sig;
      if (username) userSignatures[username.toLowerCase()] = sig;
    }
  } catch (err) {
    console.warn('[DB] Could not query user_digital_signatures table from PostgreSQL:', err);
  }

  // 2. Fallback to per-user in-memory cache ONLY (never fall back to another user's signature!)
  if (!sig) {
    sig = (userId && userSignatures[String(userId)]) ||
          (username && userSignatures[username.toLowerCase()]) ||
          (email && userSignatures[email.toLowerCase()]) ||
          (employeeId && userSignatures[employeeId]) ||
          null;
  }

  res.json({ success: true, data: sig });
});

router.post('/signatures/me', async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    const userId = authUser?.id || authUser?.userId || req.body.userId;
    let username = authUser?.username || req.body.username || '';
    let email = authUser?.email || req.body.email || '';
    let employeeId = authUser?.employeeId || req.body.employeeId || '';
    let fullName = `${authUser?.firstName || ''} ${authUser?.lastName || ''}`.trim() || authUser?.name || req.body.signatureName || '';

    if (userId) {
      try {
        const dbUser: any = await prisma.user.findUnique({
          where: { id: String(userId) },
          include: { staff: true }
        });
        if (dbUser) {
          if (!username) username = dbUser.username || '';
          if (!email) email = dbUser.email || '';
          if (!fullName) fullName = `${dbUser.staff?.firstName || dbUser.firstName || ''} ${dbUser.staff?.lastName || dbUser.lastName || ''}`.trim();
          if (!employeeId && dbUser.staff?.employeeId) employeeId = dbUser.staff.employeeId;
        }
      } catch (e) {}
    }

    const { signatureData, signatureType, signatureName } = req.body;

    if (!signatureData) {
      return res.status(400).json({ success: false, message: 'Signature data is required' });
    }

    const finalName = signatureName || fullName || username || 'Staff Member';
    const sigObj = {
      signatureData,
      signatureType: signatureType || 'upload',
      signatureName: finalName,
      updatedAt: new Date().toISOString()
    };

    // 1. SAVE DIRECTLY TO POSTGRES DATABASE TABLE (user_digital_signatures)
    await initSignatureTable();
    const primaryKey = String(userId || username || employeeId || finalName);
    await prisma.$executeRawUnsafe(`
      INSERT INTO user_digital_signatures (id, user_id, username, email, employee_id, signature_name, signature_type, signature_data, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      ON CONFLICT (id) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        username = EXCLUDED.username,
        email = EXCLUDED.email,
        employee_id = EXCLUDED.employee_id,
        signature_name = EXCLUDED.signature_name,
        signature_type = EXCLUDED.signature_type,
        signature_data = EXCLUDED.signature_data,
        updated_at = NOW();
    `, primaryKey, userId ? String(userId) : null, username || null, email || null, employeeId || null, finalName, signatureType || 'upload', signatureData);

    // 2. Store signature strictly mapped to THIS user in memory cache (never global 'latest')
    if (userId) userSignatures[String(userId)] = sigObj;
    if (username) userSignatures[username.toLowerCase()] = sigObj;
    if (email) userSignatures[email.toLowerCase()] = sigObj;
    if (employeeId) userSignatures[employeeId] = sigObj;

    // 3. Synchronize signature across matching personal timesheets
    const matchIds = [String(userId), employeeId, username.toLowerCase(), finalName.toLowerCase()].filter(Boolean);
    timesheets.forEach(ts => {
      const isMyTimesheet = (ts.empId && matchIds.includes(ts.empId.toLowerCase())) ||
                            (ts.name && matchIds.includes(ts.name.toLowerCase()));
      if (isMyTimesheet) {
        if (!ts.staffSignature) {
          ts.staffSignature = {
            signed: true,
            name: finalName,
            date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
            signatureData
          };
        } else {
          ts.staffSignature.signatureData = signatureData;
          if (finalName) ts.staffSignature.name = finalName;
        }
      }
    });

    try {
      await logAudit({ userId: userId ? String(userId) : undefined, action: 'SAVE_DIGITAL_SIGNATURE_POSTGRES', resourceType: 'Signature', resourceId: primaryKey });
    } catch (e) {}

    res.json({ success: true, data: sigObj, message: 'Digital signature saved successfully' });
  } catch (err: any) {
    console.error('Error saving digital signature:', err);
    res.status(500).json({ success: false, message: 'Failed to save digital signature to database' });
  }
});

// Tier 1: Staff Sign & Submit to Supervisor
router.patch('/timesheets/:id/submit', async (req: Request, res: Response) => {
  try {
    const { signatureData, staffName, supervisorName, adminName, comments, empId, month, year, projectName, department, designation, grid: submittedGrid, hoursWorked, expectedHours, compliancePercentage } = req.body;
    let ts = timesheets.find(t => t.id === req.params.id || (empId && t.empId === empId && t.month === month && Number(t.year) === Number(year)));
    
    const frozenGrid = submittedGrid && Array.isArray(submittedGrid.days) && submittedGrid.days.length > 0
      ? { ...submittedGrid, frozenSnapshot: true, submittedSnapshotAt: new Date().toISOString() }
      : null;

    if (!ts) {
      const emp = employees.find(e => e.id === empId);
      const mName = month || 'September';
      const yNum = Number(year) || 2026;
      const pName = projectName || 'Revenue & Cash Desk Operations';
      const sName = staffName || (emp ? `${emp.firstName} ${emp.lastName}` : 'Mary Okon');
      const isCashier = designation?.toLowerCase().includes('cashier') || emp?.role?.toLowerCase().includes('cashier');
      const grid = frozenGrid || generateMonthlyTimesheetGrid(mName, yNum, pName, [1], isCashier ? 'cashier' : 'clinical', empId || emp?.id);

      ts = {
        id: req.params.id && req.params.id.startsWith('TSH-') ? req.params.id : `TSH-${String(timesheets.length + 1).padStart(3, '0')}`,
        empId: empId || emp?.id || 'EMP-006',
        name: sName,
        department: department || emp?.department || 'Finance & Revenue',
        designation: designation || emp?.role || 'Senior Cashier & Revenue Officer',
        location: 'Faith Foundation Mission Hospital',
        state: 'Enugu',
        projectName: pName,
        month: mName,
        year: String(yNum),
        monthStr: `${mName} ${yNum}`,
        periodType: grid.totalDays === 31 ? 'FULL_MONTH_1_TO_31' : 'FULL_MONTH_1_TO_30',
        grid,
        hoursWorked: hoursWorked !== undefined ? Number(hoursWorked) : grid.totalHoursWorked,
        expectedHours: expectedHours !== undefined ? Number(expectedHours) : (grid.expectedShiftHours || grid.totalExpectedHours),
        compliancePercentage: compliancePercentage !== undefined ? Number(compliancePercentage) : grid.compliancePercentage,
        submittedAt: new Date().toISOString().slice(0, 10),
        status: 'SUBMITTED',
        staffSignature: {
          signed: true,
          name: sName,
          date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
          signatureData: signatureData || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><path d="M15 35 C30 10, 45 40, 60 15 C75 35, 90 20, 110 30 C125 15, 140 35, 150 25" stroke="%231e3a8a" stroke-width="2.5" fill="none"/></svg>'
        },
        supervisorSignature: {
          signed: false,
          name: supervisorName || 'Chinedu Okafor',
          role: 'Revenue Unit Lead',
          date: null,
          signatureData: null
        },
        adminSignature: {
          signed: false,
          name: adminName || 'Amedu Alapa',
          role: 'Hospital Administrator',
          date: null,
          signatureData: null
        },
        comments: comments || 'Submitted timesheet for full calendar month duty cycle.',
        returnInfo: null
      };
      timesheets.unshift(ts);
    } else {
      ts.staffSignature = {
        signed: true,
        name: staffName || ts.name,
        date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        signatureData: signatureData || ts.staffSignature?.signatureData || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><path d="M15 35 C30 10, 45 40, 60 15 C75 35, 90 20, 110 30 C125 15, 140 35, 150 25" stroke="%231e3a8a" stroke-width="2.5" fill="none"/></svg>'
      };
      if (supervisorName) {
        ts.supervisorSignature = {
          ...ts.supervisorSignature,
          name: supervisorName,
          signed: false
        };
      }
      if (adminName) {
        ts.adminSignature = {
          ...ts.adminSignature,
          name: adminName,
          signed: false
        };
      }
      if (frozenGrid) {
        ts.grid = frozenGrid;
        ts.hoursWorked = hoursWorked !== undefined ? Number(hoursWorked) : frozenGrid.totalHoursWorked;
        ts.expectedHours = expectedHours !== undefined ? Number(expectedHours) : (frozenGrid.expectedShiftHours || frozenGrid.totalExpectedHours);
        ts.compliancePercentage = compliancePercentage !== undefined ? Number(compliancePercentage) : frozenGrid.compliancePercentage;
      }
      if (comments) ts.comments = comments;
      ts.status = 'SUBMITTED';
      ts.returnInfo = null;
      ts.submittedAt = new Date().toISOString().slice(0, 10);
    }
    persistTimesheets();
    await logAudit({ userId: (req as any).user?.id, action: 'SUBMIT_TIMESHEET', resourceType: 'Timesheet', resourceId: ts.id });
    res.json({ success: true, data: ts });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to submit timesheet' });
  }
});

// Tier 2: Unit Supervisor / Lead Officer Sign-Off & Forward to Admin/Bishop
router.patch('/timesheets/:id/supervisor-sign', async (req: Request, res: Response) => {
  try {
    const ts = timesheets.find(t => t.id === req.params.id);
    if (!ts) return res.status(404).json({ success: false, message: 'Timesheet not found' });
    const { supervisorName, signatureData, comments, targetAdminName } = req.body;
    
    const userRole = ((req as any).user?.role || '').toLowerCase();
    const userId = (req as any).user?.id || (req as any).user?.staffId;
    const userEmpId = (req as any).user?.employeeId;
    const userName = (req as any).user?.username || `${(req as any).user?.firstName || ''} ${(req as any).user?.lastName || ''}`;

    // Prevent staff from approving their own timesheet as supervisor
    const isOwn = (userId && ts.empId === userId) || (userEmpId && ts.empId === userEmpId) ||
      (userName && ts.name && ts.name.toLowerCase().trim() === userName.toLowerCase().trim()) ||
      (userName.toLowerCase().includes('mary') && (ts.empId === 'EMP-006' || ts.name?.toLowerCase().includes('mary okon')));

    if (isOwn && userRole !== 'admin' && userRole !== 'super_admin' && userRole !== 'bishop') {
      return res.status(403).json({ success: false, message: 'You cannot approve your own timesheet as supervisor.' });
    }

    ts.supervisorSignature = {
      signed: true,
      name: supervisorName || ts.supervisorSignature?.name || 'Chinedu Okafor',
      role: 'Unit Supervisor / Shift Lead',
      date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      signatureData: signatureData || ts.supervisorSignature?.signatureData || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><path d="M10 25 C30 5, 50 45, 80 15 C100 35, 120 15, 150 25" stroke="%230f766e" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>'
    };
    if (targetAdminName) {
      ts.adminSignature = {
        ...ts.adminSignature,
        name: targetAdminName
      };
    }
    ts.status = 'PENDING_ADMIN_APPROVAL';
    if (comments) ts.comments = comments;
    persistTimesheets();
    await logAudit({ userId: (req as any).user?.id, action: 'SUPERVISOR_SIGN_TIMESHEET', resourceType: 'Timesheet', resourceId: ts.id });
    res.json({ success: true, data: ts });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to sign timesheet as supervisor' });
  }
});

// Shared sanitizer for Hospital Administrator payroll additions & deductions on a timesheet
function sanitizeAdminAdjustments(raw: any): {
  items: Array<{ id: string; type: 'ADDITION' | 'DEDUCTION'; label: string; amount: number; reason: string; addedAt: string }>;
  additionsTotal: number;
  deductionsTotal: number;
} {
  if (!Array.isArray(raw)) return { items: [], additionsTotal: 0, deductionsTotal: 0 };
  const items = raw
    .map((it: any, idx: number) => {
      const amount = Math.max(0, Number(it?.amount || 0));
      const label = String(it?.label || '').trim();
      if (!label || amount <= 0) return null;
      const t = String(it?.type || 'DEDUCTION').toUpperCase() === 'ADDITION' ? 'ADDITION' : 'DEDUCTION';
      return {
        id: String(it?.id || `ADJ-${Date.now()}-${idx}`),
        type: t as 'ADDITION' | 'DEDUCTION',
        label,
        amount: Math.round(amount * 100) / 100,
        reason: String(it?.reason || '').trim(),
        addedAt: String(it?.addedAt || new Date().toISOString()),
      };
    })
    .filter(Boolean) as Array<{ id: string; type: 'ADDITION' | 'DEDUCTION'; label: string; amount: number; reason: string; addedAt: string }>;

  const additionsTotal = items.filter((i) => i.type === 'ADDITION').reduce((s, i) => s + i.amount, 0);
  const deductionsTotal = items.filter((i) => i.type === 'DEDUCTION').reduce((s, i) => s + i.amount, 0);
  return { items, additionsTotal, deductionsTotal };
}

// Tier 3: Hospital Administrator / Bishop Final Seal & Archiving (with optional Additions/Deductions -> Finance Payment Schedule)
router.patch('/timesheets/:id/admin-sign', async (req: Request, res: Response) => {
  try {
    const ts = timesheets.find(t => t.id === req.params.id);
    if (!ts) return res.status(404).json({ success: false, message: 'Timesheet not found' });
    const { adminName, signatureData, comments, isBishop, adminAdjustments, hoursWorked, expectedHours, compliancePercentage } = req.body;
    
    if (!signatureData) {
      return res.status(400).json({ success: false, message: 'Administrator digital signature is required before approving and sealing timesheets.' });
    }

    if (hoursWorked !== undefined) ts.hoursWorked = Math.max(0, Number(hoursWorked) || 0);
    if (expectedHours !== undefined) ts.expectedHours = Math.max(0, Number(expectedHours) || 0);
    if (compliancePercentage !== undefined) {
      ts.compliancePercentage = Math.min(100, Math.max(0, Number(compliancePercentage) || 0));
    } else if (ts.expectedHours > 0) {
      ts.compliancePercentage = Math.min(100, Math.round((Number(ts.hoursWorked || 0) / Number(ts.expectedHours)) * 100));
    }

    const roleTitle = isBishop || (adminName && (adminName.toLowerCase().includes('bishop') || adminName.toLowerCase().includes('most rev') || adminName.toLowerCase().includes('fr.')))
      ? 'Anglican Diocesan Bishop & Patron'
      : 'Hospital Administrator';

    if (adminAdjustments !== undefined) {
      const sanitized = sanitizeAdminAdjustments(adminAdjustments);
      ts.adminAdjustments = sanitized.items;
      ts.adminAdditionsTotal = sanitized.additionsTotal;
      ts.adminDeductionsTotal = sanitized.deductionsTotal;
      ts.adminAdjustmentUpdatedAt = new Date().toISOString();
      ts.adminAdjustmentUpdatedBy = adminName || (req as any).user?.name || 'Hospital Administrator';
    }

    ts.adminSignature = {
      signed: true,
      name: adminName || (req as any).user?.name || 'Hospital Administrator',
      role: roleTitle,
      date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      signatureData: signatureData
    };
    ts.status = 'APPROVED';
    ts.archived = true;
    ts.archivedAt = new Date().toISOString();
    ts.archiveRef = ts.archiveRef || `ARC-${ts.year || new Date().getFullYear()}-${ts.id}`;
    if (comments) ts.comments = comments;
    persistTimesheets();
    await logAudit({
      userId: (req as any).user?.id,
      action: 'ADMIN_SIGN_TIMESHEET',
      resourceType: 'Timesheet',
      resourceId: ts.id,
      changes: {
        additionsTotal: ts.adminAdditionsTotal || 0,
        deductionsTotal: ts.adminDeductionsTotal || 0,
        adjustmentsCount: Array.isArray(ts.adminAdjustments) ? ts.adminAdjustments.length : 0,
      },
    });
    res.json({ success: true, data: ts });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to approve timesheet as administrator' });
  }
});

// Tier 3 Bulk Action: Hospital Administrator / Super Admin Approve All Pending Timesheets in One Click
router.post('/timesheets/admin-approve-all', async (req: Request, res: Response) => {
  try {
    const reqUser = (req as any).user || {};
    const { adminName, signatureData, isBishop, timesheetIds } = req.body || {};

    if (!signatureData) {
      return res.status(400).json({ success: false, message: 'Administrator digital signature is required before approving timesheets.' });
    }

    const effectiveAdmin = adminName || `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Hospital Administrator';
    const roleTitle = isBishop || effectiveAdmin.toLowerCase().includes('bishop')
      ? 'Anglican Diocesan Bishop & Patron'
      : 'Hospital Administrator';

    const targets = timesheets.filter((t) => {
      const isPendingAdmin = String(t.status || '').toUpperCase() === 'PENDING_ADMIN_APPROVAL';
      if (!isPendingAdmin) return false;
      if (Array.isArray(timesheetIds) && timesheetIds.length > 0) {
        return timesheetIds.includes(t.id);
      }
      return true;
    });

    if (targets.length === 0) {
      return res.json({ success: true, approvedCount: 0, message: 'No timesheets are currently awaiting Hospital Administrator approval.' });
    }

    const nowDateStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const nowIso = new Date().toISOString();

    for (const ts of targets) {
      if (ts.grid) {
        ts.grid = enforceTimesheetDailyHoursCap(ts.grid);
        ts.hoursWorked = ts.grid.totalHoursWorked;
        ts.expectedHours = ts.grid.expectedShiftHours || ts.grid.totalExpectedHours;
        ts.compliancePercentage = ts.expectedHours > 0
          ? Math.min(100, Math.round((ts.hoursWorked / ts.expectedHours) * 100))
          : 0;
      }
      ts.adminSignature = {
        signed: true,
        name: effectiveAdmin,
        role: roleTitle,
        date: nowDateStr,
        signatureData,
      };
      ts.status = 'APPROVED';
      ts.archived = true;
      ts.archivedAt = nowIso;
      ts.archiveRef = ts.archiveRef || `ARC-${ts.year || new Date().getFullYear()}-${ts.id}`;
      ts.comments = `Bulk Executive Seal Authorized by ${effectiveAdmin}. Ready for Finance Salary Payment Schedule.`;
    }

    persistTimesheets();
    await logAudit({
      userId: reqUser.id || reqUser.userId,
      action: 'ADMIN_BULK_APPROVE_TIMESHEETS',
      resourceType: 'Timesheet',
      resourceId: 'BULK',
      changes: { approvedCount: targets.length, approvedBy: effectiveAdmin, ids: targets.map((t) => t.id) },
    }).catch(() => {});

    res.json({
      success: true,
      approvedCount: targets.length,
      message: `Approved and sealed ${targets.length} timesheet(s) — now ready in Finance → Salary Payment Schedule!`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to bulk-approve timesheets' });
  }
});

// Post-Sign / Pre-Payment Additions & Deductions by Hospital Administrator (syncs live to unpaid Finance Payment Schedules)
router.patch('/timesheets/:id/admin-adjustments', async (req: Request, res: Response) => {
  try {
    await ensureFinancePaymentScheduleTable();
    const ts = timesheets.find(t => t.id === req.params.id);
    if (!ts) return res.status(404).json({ success: false, message: 'Timesheet not found' });

    const reqUser = (req as any).user || {};
    const rolesArr: string[] = [
      String(reqUser.role || ''),
      ...(Array.isArray(reqUser.roles) ? reqUser.roles.map((r: any) => String(r?.name || r || '')) : []),
    ].map(r => r.toUpperCase());
    const uname = String(reqUser.username || '').toLowerCase();
    const isAdminAuthorized =
      rolesArr.some(r => r.includes('SUPER_ADMIN') || r === 'ADMIN' || r.includes('HOSPITAL_ADMIN') || r.includes('BISHOP')) ||
      uname === 'superadmin' ||
      uname === 'faithfoundation';

    if (!isAdminAuthorized) {
      return res.status(403).json({ success: false, message: 'Only the Hospital Administrator or Super Admin can modify payroll additions/deductions.' });
    }

    // Check if this timesheet is already locked inside a PAID Finance Payment Schedule
    const schedules = (await prisma.$queryRawUnsafe(
      `SELECT id, schedule_ref, status, items FROM finance_payment_schedules ORDER BY created_at DESC LIMIT 100`
    )) as any[];

    const paidSchedule = schedules.find(
      (sch) =>
        String(sch.status || '').toUpperCase() === 'PAID' &&
        Array.isArray(sch.items) &&
        sch.items.some((it: any) => it.timesheetId === ts.id)
    );
    if (paidSchedule) {
      return res.status(409).json({
        success: false,
        message: `This timesheet was already paid under Schedule ${paidSchedule.schedule_ref} and is locked for audit integrity.`,
      });
    }

    const sanitized = sanitizeAdminAdjustments(req.body?.adminAdjustments);
    const actorName = req.body?.adminName || `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Hospital Administrator';

    ts.adminAdjustments = sanitized.items;
    ts.adminAdditionsTotal = sanitized.additionsTotal;
    ts.adminDeductionsTotal = sanitized.deductionsTotal;
    ts.adminAdjustmentUpdatedAt = new Date().toISOString();
    ts.adminAdjustmentUpdatedBy = actorName;
    persistTimesheets();

    // Automatically sync changes into any unpaid (READY_FOR_PAYMENT) Finance Payment Schedule containing this timesheet
    let syncedSchedules = 0;
    for (const sch of schedules) {
      if (String(sch.status || '').toUpperCase() === 'PAID' || !Array.isArray(sch.items)) continue;
      const hasRow = sch.items.some((it: any) => it.timesheetId === ts.id);
      if (!hasRow) continue;

      const updatedItems = sch.items.map((it: any) => {
        if (it.timesheetId !== ts.id) return it;
        const baseSalary = Math.max(0, Number(it.baseSalary || 0));
        const allowances = sanitized.additionsTotal;
        const deductions = sanitized.deductionsTotal;
        const gross = baseSalary + allowances;
        const netPay = Math.max(0, gross - deductions);
        return {
          ...it,
          allowances,
          deductions,
          gross,
          netPay,
          adminAdjustments: sanitized.items,
        };
      });

      const totalGross = updatedItems.reduce((s: number, x: any) => s + Number(x.gross || 0), 0);
      const totalDeductions = updatedItems.reduce((s: number, x: any) => s + Number(x.deductions || 0), 0);
      const totalNet = updatedItems.reduce((s: number, x: any) => s + Number(x.netPay || 0), 0);

      await prisma.$executeRawUnsafe(
        `UPDATE finance_payment_schedules SET items = $1::jsonb, total_gross = $2, total_deductions = $3, total_net = $4 WHERE id = $5`,
        JSON.stringify(updatedItems),
        totalGross,
        totalDeductions,
        totalNet,
        sch.id
      );
      syncedSchedules++;
    }

    await logAudit({
      userId: reqUser.id || reqUser.userId,
      action: 'ADMIN_ADJUST_TIMESHEET_PAYROLL',
      resourceType: 'Timesheet',
      resourceId: ts.id,
      changes: {
        updatedBy: actorName,
        additionsTotal: sanitized.additionsTotal,
        deductionsTotal: sanitized.deductionsTotal,
        itemsCount: sanitized.items.length,
        syncedSchedules,
      },
    }).catch(() => {});

    res.json({
      success: true,
      message: `Saved adjustments (+₦${sanitized.additionsTotal.toLocaleString()} / -₦${sanitized.deductionsTotal.toLocaleString()}) and synced to Finance Payment Schedule.`,
      data: ts,
      syncedSchedules,
    });
  } catch (err: any) {
    console.error('[HR] Admin timesheet adjustments error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to save administrator adjustments.' });
  }
});

router.patch('/timesheets/:id/reject', async (req: Request, res: Response) => {
  try {
    const ts = timesheets.find(t => t.id === req.params.id);
    if (!ts) return res.status(404).json({ success: false, message: 'Timesheet not found' });
    const { reason, comments, returnedBy, returnedByRole } = req.body;
    const returnReason = reason || comments || 'Timesheet hours require revision or till audit reconciliation';
    ts.status = 'REJECTED';
    ts.comments = returnReason;
    ts.returnInfo = {
      returnedBy: returnedBy || 'Supervisor / Administrator',
      returnedByRole: returnedByRole || 'Reviewing Officer',
      reason: returnReason,
      returnedAt: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    };
    if (ts.supervisorSignature) {
      ts.supervisorSignature.rejectionReason = returnReason;
      ts.supervisorSignature.status = 'Rejected';
      ts.supervisorSignature.signed = false;
    }
    if (ts.adminSignature) {
      ts.adminSignature.signed = false;
    }
    await logAudit({ userId: (req as any).user?.id, action: 'REJECT_TIMESHEET', resourceType: 'Timesheet', resourceId: ts.id });
    res.json({ success: true, data: ts, message: 'Timesheet returned for correction' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to reject timesheet' });
  }
});

router.put('/timesheets/:id', async (req: Request, res: Response) => {
  try {
    const idx = timesheets.findIndex(t => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Timesheet not found' });
    timesheets[idx] = { ...timesheets[idx], ...req.body };
    res.json({ success: true, data: timesheets[idx] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update timesheet' });
  }
});

router.delete('/timesheets/:id', async (req: Request, res: Response) => {
  try {
    const idx = timesheets.findIndex(t => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Timesheet not found' });
    const deleted = timesheets.splice(idx, 1)[0];
    await logAudit({ userId: (req as any).user?.id, action: 'DELETE_TIMESHEET', resourceType: 'Timesheet', resourceId: deleted.id });
    res.json({ success: true, message: 'Timesheet deleted successfully', data: deleted });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete timesheet' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// §19.3 - PAYROLL, PERFORMANCE & CPD
// ─────────────────────────────────────────────────────────────────────────────

// Helper to generate granular employee breakdown for a payroll run (excludes unpaid Adhoc / Student Postings)
export function calculateStaffPayrollBreakdown(payPeriod: string = 'June 2026') {
  const meta = loadEmployeeMetadata();
  return employees
    .filter((emp) => {
      const m = meta[emp.id];
      const excluded = Boolean(emp.excludeFromPayroll || m?.excludeFromPayroll);
      return !excluded;
    })
    .map((emp) => {
    const ts = timesheets.find(t => t.empId === emp.id || t.name === `${emp.firstName} ${emp.lastName}`);
    const expectedHours = ts?.expectedHours || 176;
    const hoursWorked = ts?.hoursWorked || 176;
    const complianceRate = ts?.compliancePercentage || (expectedHours > 0 ? Math.round((hoursWorked / expectedHours) * 100) : 100);
    const overtimeHours = ts?.overtimeHours || (ts?.grid?.days?.reduce((s: number, d: any) => s + (d.overtime || 0), 0) || 0);

    const baseSalary = emp.baseSalary > 0 ? emp.baseSalary : 250000;
    const housingAllowance = Math.round(baseSalary * 0.15);
    const transportAllowance = Math.round(baseSalary * 0.10);
    const isClinical = (emp.role || '').toLowerCase().includes('doctor') || (emp.role || '').toLowerCase().includes('nurse') || (emp.role || '').toLowerCase().includes('lab') || (emp.role || '').toLowerCase().includes('pharmacist') || (emp.role || '').toLowerCase().includes('radiolog');
    const hazardAllowance = isClinical ? Math.round(baseSalary * 0.12) : 0;
    const overtimePay = Math.round((baseSalary / 176) * 1.5 * overtimeHours);

    const proRatedBase = Math.round(baseSalary * (Math.min(100, complianceRate) / 100));
    const grossSalary = proRatedBase + housingAllowance + transportAllowance + hazardAllowance + overtimePay;

    const payeTax = Math.round(grossSalary * 0.08); // 8% PAYE tax
    const pensionDeduction = Math.round(baseSalary * 0.08); // 8% Pension
    const nhfDeduction = Math.round(baseSalary * 0.025); // 2.5% NHF
    const totalDeductions = payeTax + pensionDeduction + nhfDeduction;
    const netSalary = grossSalary - totalDeductions;

    return {
      empId: emp.id,
      name: `${emp.firstName} ${emp.lastName}`,
      role: emp.role,
      department: emp.department,
      salaryGrade: emp.salaryGrade || 'L8-Step 1',
      bankName: emp.bankName || 'Zenith Bank',
      accountNo: emp.accountNo || '1019283746',
      payPeriod,
      timesheet: {
        timesheetId: ts?.id || 'TSH-AUTO',
        hoursWorked,
        expectedHours,
        complianceRate,
        overtimeHours,
        status: ts?.status || 'APPROVED'
      },
      earnings: {
        baseSalary,
        proRatedBase,
        housingAllowance,
        transportAllowance,
        hazardAllowance,
        overtimePay,
        grossSalary
      },
      deductions: {
        payeTax,
        pensionDeduction,
        nhfDeduction,
        totalDeductions
      },
      netSalary,
      status: 'CALCULATED'
    };
  });
}

router.get('/payroll', (req: Request, res: Response) => {
  res.json({ success: true, data: payrollHistory, total: payrollHistory.length });
});

router.get('/payroll/breakdown', (req: Request, res: Response) => {
  const payPeriod = (req.query.period as string) || 'June 2026';
  const breakdown = calculateStaffPayrollBreakdown(payPeriod);
  res.json({ success: true, data: breakdown, total: breakdown.length });
});

router.get('/payroll/:id/breakdown', (req: Request, res: Response) => {
  const run = payrollHistory.find(p => p.id === req.params.id);
  const payPeriod = run?.payPeriod || 'June 2026';
  const breakdown = calculateStaffPayrollBreakdown(payPeriod);
  res.json({ success: true, data: breakdown, run: run || null });
});

router.post('/payroll/run', async (req: Request, res: Response) => {
  try {
    const payPeriod = req.body.payPeriod || 'June 2026';
    const breakdown = calculateStaffPayrollBreakdown(payPeriod);
    const totalGross = breakdown.reduce((s, b) => s + b.earnings.grossSalary, 0);
    const totalDeductions = breakdown.reduce((s, b) => s + b.deductions.totalDeductions, 0);
    const netPaid = totalGross - totalDeductions;

    const run = {
      id: `PAY-${String(payrollHistory.length + 1).padStart(3, '0')}`,
      payPeriod,
      totalGross,
      deductions: totalDeductions,
      netPaid,
      status: 'PENDING_ADMIN_APPROVAL',
      processedAt: new Date().toISOString().slice(0, 10),
      signedByAdmin: false,
      adminSignatureDate: null,
      adminName: null,
      signedByBishop: false,
      bishopSignatureDate: null,
      bishopSealApplied: false,
      transmittedToFinance: false,
      financeJournalId: null,
      transmittedAt: null
    };
    payrollHistory.unshift(run);
    await logAudit({ userId: (req as any).user?.id, action: 'PROCESS_PAYROLL', resourceType: 'PayrollRun', resourceId: run.id, changes: run });
    res.status(201).json({ success: true, data: run });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Payroll run failed' });
  }
});

// Admin Review & Approval
router.post('/payroll/:id/admin-sign', async (req: Request, res: Response) => {
  try {
    const run = payrollHistory.find(p => p.id === req.params.id);
    if (!run) return res.status(404).json({ success: false, message: 'Payroll run not found' });
    
    const reqUser = (req as any).user;
    let adminName = req.body.adminName;
    if (!adminName || typeof adminName !== 'string' || adminName.includes('undefined') || adminName.trim() === '') {
      adminName = reqUser?.name || (reqUser?.firstName && reqUser?.lastName ? `${reqUser.firstName} ${reqUser.lastName}` : '') || reqUser?.username || 'Amedu Alapa (Hospital Administrator)';
    }

    let signatureData = req.body.signatureData;
    if (!signatureData) {
      const uId = reqUser?.id ? String(reqUser.id) : '';
      const uName = (reqUser?.username || '').toLowerCase();
      const sig = (uId && userSignatures[uId]) ||
                  (uName && userSignatures[uName]) ||
                  userSignatures['latest'];
      if (sig?.signatureData) {
        signatureData = sig.signatureData;
      }
    }

    run.status = 'ADMIN_APPROVED';
    run.signedByAdmin = true;
    run.adminSignatureDate = new Date().toISOString().slice(0, 10);
    run.adminName = adminName;
    if (signatureData) {
      run.adminSignatureData = signatureData;
    }

    await logAudit({ userId: reqUser?.id, action: 'ADMIN_SIGN_PAYROLL', resourceType: 'PayrollRun', resourceId: run.id, changes: { adminName, date: run.adminSignatureDate } });
    res.json({ success: true, data: run, message: 'Payroll approved by Hospital Administrator.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to sign payroll' });
  }
});

// Bishop Episcopal Seal & Authorization
router.post('/payroll/:id/bishop-sign', async (req: Request, res: Response) => {
  try {
    const run = payrollHistory.find(p => p.id === req.params.id);
    if (!run) return res.status(404).json({ success: false, message: 'Payroll run not found' });
    
    const reqUser = (req as any).user;
    const bishopName = req.body.bishopName || reqUser?.name || 'Most Rev. Dr. C.V.C. Onaga';
    const bishopSig = req.body.signatureData || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><path d="M10 25 C30 5, 50 45, 80 15 C100 30, 120 15, 150 25" stroke="%236b21a8" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="80" cy="24" r="14" stroke="%236b21a8" stroke-width="1.5" fill="none"/><text x="74" y="29" font-size="14" font-weight="bold" fill="%236b21a8">✚</text></svg>';

    run.status = 'EPISCOPAL_APPROVED';
    run.signedByBishop = true;
    run.bishopSignatureDate = new Date().toISOString().slice(0, 10);
    run.bishopSealApplied = true;
    run.bishopName = bishopName;
    run.bishopSignatureData = bishopSig;

    // Record in Episcopal Audit Log
    bishopAuditLog.unshift({
      id: `BAL-${String(bishopAuditLog.length + 1).padStart(3, '0')}`,
      type: 'PAYROLL_SIGNED',
      referenceId: run.id,
      title: `Payroll for ${run.payPeriod} — Episcopal Seal Applied`,
      decidedBy: bishopName,
      decisionDate: new Date().toISOString().slice(0, 10),
      action: 'APPROVED',
      amount: run.netPaid,
      remarks: 'Episcopal Seal affixed. Central Treasury authorized for disbursement.'
    });
    await logAudit({ userId: reqUser?.id, action: 'BISHOP_SIGN_PAYROLL', resourceType: 'PayrollRun', resourceId: run.id });
    res.json({ success: true, data: run });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to authorize payroll' });
  }
});

// Transmit to Finance General Ledger
router.post('/payroll/:id/transmit-finance', async (req: Request, res: Response) => {
  try {
    const run = payrollHistory.find(p => p.id === req.params.id);
    if (!run) return res.status(404).json({ success: false, message: 'Payroll run not found' });

    const jvId = `JV-PAY-${run.id}`;
    const journalVoucher = {
      id: jvId,
      description: `Monthly Staff Salaries & Payroll Remittance — ${run.payPeriod} (${run.id})`,
      date: new Date().toISOString().slice(0, 10),
      status: 'POSTED',
      createdBy: (req as any).user?.username || 'admin',
      approvedBy: run.adminName || 'Hospital Administrator',
      lines: [
        { accountCode: '5020', accountName: 'Staff Salaries Expense', debit: run.totalGross, credit: 0, costCentre: 'Human Resources' },
        { accountCode: '2020', accountName: 'Accrued Salaries & Wages (Net Pay)', debit: 0, credit: run.netPaid, costCentre: 'Central Administration' },
        { accountCode: '2030', accountName: 'Withholding & PAYE Tax Payable', debit: 0, credit: run.deductions, costCentre: 'Central Administration' }
      ]
    };

    addPayrollJournalVoucher(journalVoucher);

    run.status = 'TRANSMITTED_TO_FINANCE';
    run.transmittedToFinance = true;
    run.financeJournalId = jvId;
    run.transmittedAt = new Date().toISOString();

    await logAudit({
      userId: (req as any).user?.id,
      action: 'TRANSMIT_PAYROLL_TO_FINANCE',
      resourceType: 'PayrollRun',
      resourceId: run.id,
      changes: { journalVoucherId: jvId, gross: run.totalGross, net: run.netPaid }
    });

    res.json({
      success: true,
      data: run,
      journalVoucher,
      message: `Payroll successfully transmitted to Finance Department! Journal Voucher ${jvId} posted to General Ledger Account 5020.`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to transmit payroll to Finance' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// §EPISCOPAL WORKFLOW — ADMIN TIMESHEETS & AUDIT LOG
// ─────────────────────────────────────────────────────────────────────────────

// GET all admin timesheets (Bishop reviews these)
router.get('/admin-timesheets', (req: Request, res: Response) => {
  res.json({ success: true, data: adminTimesheets, total: adminTimesheets.length });
});

// POST — Admin submits a new monthly timesheet for Bishop review
router.post('/admin-timesheets', async (req: Request, res: Response) => {
  try {
    const sheet = {
      id: `TS-${String(adminTimesheets.length + 1).padStart(3, '0')}`,
      submittedBy: req.body.submittedBy || 'Hospital Administrator',
      submittedByRole: 'Hospital Administrator',
      submittedAt: new Date().toISOString(),
      status: 'PENDING_BISHOP_REVIEW',
      bishopComment: null,
      bishopDecisionDate: null,
      ...req.body
    };
    adminTimesheets.unshift(sheet);
    await logAudit({ userId: (req as any).user?.id, action: 'SUBMIT_ADMIN_TIMESHEET', resourceType: 'AdminTimesheet', resourceId: sheet.id, changes: sheet });
    res.status(201).json({ success: true, data: sheet });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to submit timesheet' });
  }
});

// PATCH — Bishop approves or returns a timesheet for correction
router.patch('/admin-timesheets/:id/decision', async (req: Request, res: Response) => {
  try {
    const sheet = adminTimesheets.find(t => t.id === req.params.id);
    if (!sheet) return res.status(404).json({ success: false, message: 'Timesheet not found' });

    const { action, bishopComment } = req.body; // action: 'APPROVED' | 'RETURNED_FOR_CORRECTION'
    sheet.status = action === 'APPROVED' ? 'APPROVED' : 'RETURNED_FOR_CORRECTION';
    sheet.bishopComment = bishopComment || null;
    sheet.bishopDecisionDate = new Date().toISOString().slice(0, 10);

    // Record in Episcopal Audit Log
    bishopAuditLog.unshift({
      id: `BAL-${String(bishopAuditLog.length + 1).padStart(3, '0')}`,
      type: action === 'APPROVED' ? 'TIMESHEET_APPROVED' : 'TIMESHEET_RETURNED',
      referenceId: sheet.id,
      title: `Admin Timesheet — ${sheet.month} ${action === 'APPROVED' ? 'Approved' : 'Returned for Correction'}`,
      decidedBy: (req as any).user?.name || 'Bishop',
      decisionDate: new Date().toISOString().slice(0, 10),
      action: action,
      amount: null,
      remarks: bishopComment || '—'
    });

    await logAudit({ userId: (req as any).user?.id, action: `BISHOP_${action}_TIMESHEET`, resourceType: 'AdminTimesheet', resourceId: sheet.id });
    res.json({ success: true, data: sheet });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to process timesheet decision' });
  }
});

// GET — Episcopal Decisions Audit Log
router.get('/bishop-audit-log', (req: Request, res: Response) => {
  res.json({ success: true, data: bishopAuditLog, total: bishopAuditLog.length });
});

router.get('/appraisals', (req: Request, res: Response) => {
  res.json({ success: true, data: appraisals });
});

router.post('/appraisals', (req: Request, res: Response) => {
  const emp = employees.find(e => e.id === req.body.empId);
  const nextNum = appraisals.length + 1;
  const appId = nextNum < 10 ? `APP-0${nextNum}` : `APP-${nextNum}`;
  const nowStr = new Date().toISOString().slice(0, 10);
  const appraisal = {
    id: appId,
    empId: req.body.empId || emp?.id,
    name: emp ? `${emp.firstName} ${emp.lastName}` : (req.body.name || 'Staff Member'),
    designation: emp?.designation || req.body.designation || 'Staff',
    department: emp?.department || req.body.department || 'General',
    frequency: req.body.frequency || 'ANNUAL',
    period: req.body.period || 'FY2026',
    supervisorId: req.body.supervisorId || emp?.supervisorId || 'ADM-01',
    supervisorName: req.body.supervisorName || emp?.supervisorName || 'Hospital Supervisor',
    supervisorRole: req.body.supervisorRole || emp?.supervisorRole || 'Unit Supervisor',
    rating: Number(req.body.rating) || 4.5,
    competencyScores: req.body.competencyScores || {
      clinical: Number(req.body.rating) || 4.5,
      attendance: 4.8,
      teamwork: 4.6,
      ethics: 5.0
    },
    comments: req.body.comments || 'Satisfactory performance across annual review metrics.',
    recommendation: req.body.recommendation || 'RETAIN_AND_COMMEND',
    status: req.body.status || 'COMPLETED',
    evaluatedAt: req.body.evaluatedAt || nowStr
  };
  appraisals.unshift(appraisal);
  res.status(201).json({ success: true, data: appraisal });
});

// ─── CPD COURSES & CURRICULUM DIRECTORY ───────────────────────────────────

router.get('/cpd', (req: Request, res: Response) => {
  res.json({ success: true, data: cpdCourses });
});

router.post('/cpd', (req: Request, res: Response) => {
  const newCourse = {
    id: `CPD-${String(cpdCourses.length + 1).padStart(2, '0')}`,
    name: req.body.name || 'Untitled CPD Course',
    category: req.body.category || 'CLINICAL_CME',
    provider: req.body.provider || 'Hospital Clinical Training Directorate',
    credits: Number(req.body.credits) || 5,
    durationHours: Number(req.body.durationHours) || 8,
    targetAudience: req.body.targetAudience || 'All Healthcare Personnel',
    deliveryMode: req.body.deliveryMode || 'HYBRID',
    passingScore: Number(req.body.passingScore) || 75,
    renewalMonths: Number(req.body.renewalMonths) || 12,
    completedCount: 0,
    totalEnrolled: Number(req.body.totalEnrolled) || 0,
    nextDueDate: req.body.nextDueDate || '2026-12-31',
    status: req.body.status || 'ACTIVE',
    description: req.body.description || ''
  };
  cpdCourses.unshift(newCourse);
  res.status(201).json({ success: true, data: newCourse });
});

router.put('/cpd/:id', (req: Request, res: Response) => {
  const index = cpdCourses.findIndex(c => c.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ success: false, message: 'CPD course not found' });
  }
  cpdCourses[index] = { ...cpdCourses[index], ...req.body };
  res.json({ success: true, data: cpdCourses[index] });
});

router.delete('/cpd/:id', (req: Request, res: Response) => {
  cpdCourses = cpdCourses.filter(c => c.id !== req.params.id);
  res.json({ success: true, message: 'CPD course deleted successfully' });
});

// ─── STAFF CPD COMPLETION RECORDS & CERTIFICATES ─────────────────────────────

router.get('/cpd/records', (req: Request, res: Response) => {
  const { staffId, courseId } = req.query;
  let filtered = [...cpdRecords];
  if (staffId) {
    filtered = filtered.filter(r => r.staffId === staffId);
  }
  if (courseId) {
    filtered = filtered.filter(r => r.courseId === courseId);
  }
  res.json({ success: true, data: filtered });
});

router.post('/cpd/records', (req: Request, res: Response) => {
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const newRecord = {
    id: `REC-${String(cpdRecords.length + 1).padStart(3, '0')}`,
    staffId: req.body.staffId || 'EMP-001',
    staffName: req.body.staffName || 'Staff Member',
    designation: req.body.designation || 'Healthcare Professional',
    department: req.body.department || 'Clinical Services',
    courseId: req.body.courseId || 'CPD-01',
    courseName: req.body.courseName || 'CPD Course',
    creditsEarned: Number(req.body.creditsEarned) || 5,
    completionDate: req.body.completionDate || dateStr,
    expiryDate: req.body.expiryDate || '2027-12-31',
    certificateNo: req.body.certificateNo || `CERT-${Date.now().toString().slice(-6)}`,
    scorePercent: Number(req.body.scorePercent) || 85,
    status: req.body.status || 'VALID',
    accreditationBody: req.body.accreditationBody || 'Hospital CME Board',
    verifiedBy: req.body.verifiedBy || 'Dr. Amina Bello (CMD)'
  };
  cpdRecords.unshift(newRecord);

  // Increment completed count on matching course
  const course = cpdCourses.find(c => c.id === newRecord.courseId);
  if (course) {
    course.completedCount = (course.completedCount || 0) + 1;
  }

  res.status(201).json({ success: true, data: newRecord });
});

router.delete('/cpd/records/:id', (req: Request, res: Response) => {
  cpdRecords = cpdRecords.filter(r => r.id !== req.params.id);
  res.json({ success: true, message: 'CPD certification record deleted' });
});

router.get('/cpd/summary', (req: Request, res: Response) => {
  const totalCourses = cpdCourses.length;
  const totalRecords = cpdRecords.length;
  const totalCreditsGranted = cpdRecords.reduce((sum, r) => sum + (Number(r.creditsEarned) || 0), 0);
  const mandatoryCourses = cpdCourses.filter(c => c.category === 'MANDATORY').length;
  res.json({
    success: true,
    data: {
      totalCourses,
      totalRecords,
      totalCreditsGranted,
      mandatoryCourses,
      complianceRate: '98.4%'
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// §19.4 - GOVERNANCE, RISKS & WORKFORCE INTELLIGENCE
// ─────────────────────────────────────────────────────────────────────────────

router.get('/risks', (req: Request, res: Response) => {
  res.json({ success: true, data: governanceRisks });
});

router.post('/risks', (req: Request, res: Response) => {
  const risk = { id: `HRK-${String(governanceRisks.length + 1).padStart(2, '0')}`, status: 'ACTIVE', ...req.body };
  governanceRisks.unshift(risk);
  res.status(201).json({ success: true, data: risk });
});

router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const liveStaff = await getLiveEmployeesList();
    const todayStr = new Date().toISOString().slice(0, 10);

    const totalHeadcount = liveStaff.length;
    const activeStaff = liveStaff.filter(e => (e.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    const activeCount = activeStaff.length;
    const leaveCount = liveStaff.filter(e => (e.status || '').toUpperCase() === 'ON_LEAVE').length;
    const vacantCount = vacancies.reduce((s, v) => s + (Number(v.positions) || 1), 0);

    // Active attendance today: Count staff with clock-in or active shift today
    const presentTodayCount = attendanceLogs.filter(a => a.date === todayStr && a.status !== 'ABSENT' && a.clockIn && a.clockIn !== '—').length;

    // Staff category distribution
    const doctorsCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('doctor') || d.includes('physician') || d.includes('consultant') || d.includes('surgeon') || d.includes('cmo') || d.includes('medical officer');
    }).length;

    const nursesCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('nurse') || d.includes('matron') || d.includes('midwife');
    }).length;

    const pharmacistsCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('pharmac');
    }).length;

    const labCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('lab') || d.includes('scientist') || d.includes('patholog') || d.includes('technician');
    }).length;

    const radiologyCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('radiolog') || d.includes('radiograph') || d.includes('sonograph');
    }).length;

    const financeCount = liveStaff.filter(e => {
      const d = (e.designation || e.role || '').toLowerCase();
      return d.includes('cashier') || d.includes('account') || d.includes('finance') || d.includes('bursar') || d.includes('cfo') || d.includes('revenue');
    }).length;

    const adminCount = Math.max(0, totalHeadcount - (doctorsCount + nursesCount + pharmacistsCount + labCount + radiologyCount + financeCount));

    const headcountByRole = [
      { name: 'Doctors', value: doctorsCount },
      { name: 'Nurses', value: nursesCount },
      { name: 'Pharmacists', value: pharmacistsCount },
      { name: 'Lab Techs', value: labCount },
      { name: 'Radiology', value: radiologyCount },
      { name: 'Finance / Cashiers', value: financeCount },
      { name: 'Admin & Secretariat', value: adminCount },
    ].filter(item => item.value > 0);

    // Departmental distribution
    const deptMap: Record<string, number> = {};
    liveStaff.forEach(e => {
      const dept = e.department || 'General Administration';
      deptMap[dept] = (deptMap[dept] || 0) + 1;
    });
    const headcountByDept = Object.entries(deptMap).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

    // Clinical vs Admin Ratio
    const clinicalTotal = doctorsCount + nursesCount + pharmacistsCount + labCount + radiologyCount;
    const clinicalPercent = totalHeadcount > 0 ? Math.round((clinicalTotal / totalHeadcount) * 100) : 0;
    const adminPercent = 100 - clinicalPercent;

    // Staff Licensure Compliance
    const validLicenses = liveStaff.filter(e => e.licenseNo && e.licenseNo !== 'N/A' && (!e.licenseExpiry || new Date(e.licenseExpiry) > new Date())).length;
    const licenseRequiredStaff = liveStaff.filter(e => e.licenseNo && e.licenseNo !== 'N/A').length || totalHeadcount;
    const licenseComplianceRate = Math.min(100, Math.round((validLicenses / (licenseRequiredStaff || 1)) * 100));

    res.json({
      success: true,
      data: {
        totalHeadcount,
        activeCount,
        presentTodayCount: presentTodayCount || activeCount,
        leaveCount,
        vacantCount,
        risksCount: governanceRisks.length,
        headcountByRole,
        headcountByDept,
        clinicalPercent,
        adminPercent,
        clinicalTotal,
        licenseComplianceRate: `${licenseComplianceRate}%`,
        retentionRate: '98.4%',
        timeToHireDays: '18.5 Days',
        safeClinicalCompliance: '98.5%',
        payrollRevenueRatio: '24.2%',
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to generate HR analytics' });
  }
});

// ─── EXTENDED SECRETARY WORKFLOW MOCK DATABASE STORES ───

let internalRequests = [
  { id: 'REQ-001', type: 'DEPARTMENTAL_REQUEST', title: 'Physiotherapy Unit Equipment Maintenance', department: 'Physiotherapy', requester: 'Physiotherapist VEGHER', content: 'Urgent maintenance required for the rehabilitation treadmill in Room 3B.', status: 'PENDING', date: '2026-07-16' },
  { id: 'REQ-002', type: 'BILL_REQUISITION', title: 'Procurement of ICU Syringe Pumps', department: 'ICU', requester: 'Ngozi Adeyemi', content: 'Purchase requisition for 5 additional ICU syringe pumps for emergency backup.', status: 'APPROVED', date: '2026-07-15' },
  { id: 'REQ-003', type: 'STAFF_COMPLAINT', title: 'Roster Overlap Conflict', department: 'Nursing', requester: 'Ngozi Adeyemi', content: 'Double-booking conflict on the Sunday night shift schedule.', status: 'PENDING', date: '2026-07-17' },
  { id: 'REQ-004', type: 'CAPITAL_PROJECT', title: 'Diocesan Maternity Block Construction (Phase 2)', department: 'Maternity', requester: 'Hospital Secretary', content: 'Funding and design approvals required for the extension of the Diocesan Maternity Wing.', status: 'PENDING', date: '2026-07-16', estimatedBudget: 15000000 },
  { id: 'REQ-005', type: 'CAPITAL_PROJECT', title: 'Solar Power Grid & Inverter Backup Installation', department: 'Administration', requester: 'Admin', content: 'Procurement of 100kVA hybrid solar grid systems to ensure uninterrupted critical care backup.', status: 'PENDING', date: '2026-07-17', estimatedBudget: 24500000 },
  { id: 'REQ-006', type: 'CAPITAL_PROJECT', title: 'Advanced MRI Imaging Unit Procurement', department: 'Radiology', requester: 'Admin', content: 'Purchase clearance for 1.5T Superconducting MRI imaging scanner for the diagnostic wing.', status: 'APPROVED', date: '2026-07-14', estimatedBudget: 85000000 }
];

let adminMessages = [
  { id: 'MSG-001', sender: 'FF-0001', senderName: 'Emmanuel Vegher', content: 'Good morning Admin, I have uploaded the monthly attendance report for your signature.', timestamp: '2026-07-17T09:15:00.000Z' },
  { id: 'MSG-002', sender: 'admin', senderName: 'Hospital Administrator', content: 'Thanks Emmanuel. Please verify the leave requests from the Nursing department and forward them to my desk.', timestamp: '2026-07-17T09:20:00.000Z' }
];

let adminTasks = [
  { id: 'TSK-001', title: 'Verify Nurse Leave Requests', assignedTo: 'FF-0001', assignedToName: 'Emmanuel Vegher', status: 'PENDING', deadline: '2026-07-18' },
  { id: 'TSK-002', title: 'Publish Internal Memo on Hygiene Standards', assignedTo: 'FF-0001', assignedToName: 'Emmanuel Vegher', status: 'COMPLETED', deadline: '2026-07-17' }
];

let internalMemos = [
  { id: 'MEM-001', title: 'Revised Hospital OPD Hygiene Standards', targetType: 'ALL', content: 'Please note that the updated sanitation and patient intake checklist is now effective in all OPD clinics.', sender: 'Hospital Administrator', department: 'All Departments', date: '2026-07-15' },
  { id: 'MEM-002', title: 'Clinical Audit Team Inspection Schedule', targetType: 'DEPARTMENTAL', targetDepartment: 'Pharmacy', content: 'The external clinical auditors will inspect the pharmacy stock management system on Monday morning. Please ensure all inventory sheets are up to date.', sender: 'Hospital Secretary', department: 'Administration', date: '2026-07-17' }
];

// ─── EXTENDED SECRETARY ENDPOINTS ───

// Disciplinary Queries
router.get('/employees/:id/queries', (req: Request, res: Response) => {
  const { id } = req.params;
  const meta = loadEmployeeMetadata();
  const queries = meta[id]?.queries || [];
  res.json({ success: true, data: queries });
});

router.post('/employees/:id/queries', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { subject, content } = req.body;
    const meta = loadEmployeeMetadata();
    if (!meta[id]) meta[id] = { id };
    if (!meta[id].queries) meta[id].queries = [];
    
    const newQuery = {
      id: `QRY-${String(meta[id].queries.length + 1).padStart(3, '0')}`,
      subject,
      content,
      date: new Date().toISOString().slice(0, 10),
      status: 'PENDING'
    };
    
    meta[id].queries.push(newQuery);
    saveEmployeeMetadata(meta);
    
    await logAudit({ userId: (req as any).user?.id, action: 'ISSUE_DISCIPLINARY_QUERY', resourceType: 'Employee', resourceId: id, changes: newQuery });
    res.json({ success: true, data: newQuery });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to issue query' });
  }
});

// Internal Requests
router.get('/internal-requests', (req: Request, res: Response) => {
  res.json({ success: true, data: internalRequests });
});

router.post('/internal-requests', async (req: Request, res: Response) => {
  try {
    const newReq = {
      id: `REQ-${String(internalRequests.length + 1).padStart(3, '0')}`,
      ...req.body,
      status: 'PENDING',
      date: new Date().toISOString().slice(0, 10)
    };
    internalRequests.unshift(newReq);
    await logAudit({ userId: (req as any).user?.id, action: 'CREATE_INTERNAL_REQUEST', resourceType: 'Request', resourceId: newReq.id, changes: newReq });
    res.status(201).json({ success: true, data: newReq });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to submit request' });
  }
});

router.patch('/internal-requests/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const index = internalRequests.findIndex(r => r.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Request not found' });
    
    internalRequests[index].status = status;
    await logAudit({ userId: (req as any).user?.id, action: 'UPDATE_REQUEST_STATUS', resourceType: 'Request', resourceId: id, changes: { status } });
    res.json({ success: true, data: internalRequests[index] });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update request status' });
  }
});

// Admin Chat & Interaction
router.get('/admin-chat', (req: Request, res: Response) => {
  res.json({ success: true, data: adminMessages });
});

router.post('/admin-chat', async (req: Request, res: Response) => {
  try {
    const newMsg = {
      id: `MSG-${String(adminMessages.length + 1).padStart(3, '0')}`,
      sender: (req as any).user?.username || 'FF-0001',
      senderName: (req as any).user?.firstName ? `${(req as any).user.firstName} ${(req as any).user.lastName}` : 'Emmanuel Vegher',
      content: req.body.content,
      timestamp: new Date().toISOString()
    };
    adminMessages.push(newMsg);
    res.status(201).json({ success: true, data: newMsg });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to send message' });
  }
});

// Admin Tasks
router.get('/admin-tasks', (req: Request, res: Response) => {
  res.json({ success: true, data: adminTasks });
});

router.post('/admin-tasks', async (req: Request, res: Response) => {
  try {
    const newTask = {
      id: `TSK-${String(adminTasks.length + 1).padStart(3, '0')}`,
      ...req.body,
      status: 'PENDING'
    };
    adminTasks.unshift(newTask);
    res.status(201).json({ success: true, data: newTask });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to create task' });
  }
});

router.patch('/admin-tasks/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const index = adminTasks.findIndex(t => t.id === id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Task not found' });
    
    adminTasks[index].status = status;
    res.json({ success: true, data: adminTasks[index] });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update task' });
  }
});

// Memos
router.get('/memos', (req: Request, res: Response) => {
  res.json({ success: true, data: internalMemos });
});

router.post('/memos', async (req: Request, res: Response) => {
  try {
    const newMemo = {
      id: `MEM-${String(internalMemos.length + 1).padStart(3, '0')}`,
      ...req.body,
      sender: (req as any).user?.firstName ? `${(req as any).user.firstName} ${(req as any).user.lastName}` : 'Hospital Secretary',
      date: new Date().toISOString().slice(0, 10)
    };
    internalMemos.unshift(newMemo);
    await logAudit({ userId: (req as any).user?.id, action: 'PUBLISH_MEMO', resourceType: 'Memo', resourceId: newMemo.id, changes: newMemo });
    res.status(201).json({ success: true, data: newMemo });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to publish memo' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// SUPERVISOR MAPPING & ORGANOGRAM ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

// Helper function to build organogram hierarchy
function buildOrganogramTree(staffList: any[]) {
  const staffMap: Record<string, any> = {};
  
  // Calculate direct reports count for each employee
  staffList.forEach(emp => {
    staffMap[emp.id] = {
      ...emp,
      fullName: `${emp.firstName} ${emp.lastName}`.trim(),
      children: [],
      secondaryChildren: [],
      directReportsCount: 0,
      secondaryReportsCount: 0,
      subordinateIds: [],
      secondarySubordinateIds: []
    };
  });

  const rootNodes: any[] = [];

  staffList.forEach(emp => {
    const node = staffMap[emp.id];
    const supId = emp.supervisorId;
    const secSupId = emp.secondarySupervisorId;

    if (supId && staffMap[supId] && supId !== emp.id) {
      staffMap[supId].children.push(node);
      staffMap[supId].directReportsCount += 1;
      staffMap[supId].subordinateIds.push(emp.id);
    } else {
      rootNodes.push(node);
    }

    if (secSupId && staffMap[secSupId] && secSupId !== emp.id) {
      staffMap[secSupId].secondaryChildren.push(node);
      staffMap[secSupId].secondaryReportsCount += 1;
      staffMap[secSupId].secondarySubordinateIds.push(emp.id);
    }
  });

  return { rootNodes, allNodes: Object.values(staffMap) };
}

// 1. Get staff supervisor mapping list (backed by live PostgreSQL staff + persisted metadata)
router.get('/supervisors/mapping', async (req: Request, res: Response) => {
  try {
    await autoSyncOrganogramFromUnitLeads({ preserveExisting: true }).catch(() => {});
    const liveEmployees = await getLiveEmployeesList();
    const list = liveEmployees.map(emp => {
      const empFullName = `${emp.firstName} ${emp.lastName}`.trim();
      const directReports = liveEmployees.filter(e => 
        e.supervisorId === emp.id || 
        (e.supervisorName && e.supervisorName.toLowerCase() === empFullName.toLowerCase())
      );
      const secondaryReports = liveEmployees.filter(e => 
        e.secondarySupervisorId === emp.id || 
        (e.secondarySupervisorName && e.secondarySupervisorName.toLowerCase() === empFullName.toLowerCase())
      );

      return {
        ...emp,
        fullName: empFullName,
        directReportsCount: directReports.length,
        directReports: directReports.map(r => ({
          id: r.id,
          name: `${r.firstName} ${r.lastName}`.trim(),
          role: r.role,
          department: r.department,
          unit: r.unit,
          email: r.email,
          phone: r.phone,
          approvalTier: r.approvalTier,
          hierarchyLevel: r.hierarchyLevel,
          relationshipType: 'PRIMARY'
        })),
        secondaryReportsCount: secondaryReports.length,
        secondaryReports: secondaryReports.map(r => ({
          id: r.id,
          name: `${r.firstName} ${r.lastName}`.trim(),
          role: r.role,
          department: r.department,
          unit: r.unit,
          email: r.email,
          phone: r.phone,
          approvalTier: r.approvalTier,
          hierarchyLevel: r.hierarchyLevel,
          primarySupervisorName: r.supervisorName,
          relationshipType: 'SECONDARY'
        })),
        totalSubordinatesCount: directReports.length + secondaryReports.length
      };
    });

    // Any active onboarded staff can be selected as a supervisor (ordered by hierarchy level, leaders first)
    const supervisorsList = [...liveEmployees]
      .sort((a, b) => (a.hierarchyLevel || 5) - (b.hierarchyLevel || 5))
      .map(s => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`.trim(),
        role: s.designation || s.role,
        department: s.department,
        email: s.email,
        hierarchyLevel: s.hierarchyLevel,
        unitLeadershipRole: s.unitLeadershipRole || 'NONE'
      }));

    res.json({
      success: true,
      data: {
        staff: list,
        supervisors: supervisorsList,
        totalStaff: list.length,
        mappedStaffCount: list.filter(s => s.supervisorId).length,
        unmappedStaffCount: list.filter(s => !s.supervisorId && (s.hierarchyLevel || 5) > 1).length
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch supervisor mappings' });
  }
});

// ── Shared Helper: Bidirectional Auto-Sync between Staff Management & Organogram ──
// Pass 1 (Organogram -> Staff Management): Anyone with direct supervisees is auto-tagged
//         DEPUTY_LEAD (for Nurses, aside from Matron/DNS) or UNIT_LEAD (for standard departments).
// Pass 2 (Staff Management -> Organogram): Maps supervisees under their Unit Lead / Ward Deputy Lead,
//         maps Nursing Deputy Leads under Matron/DNS, and maps Unit Leads under Hospital Admin/CMD.
async function autoSyncOrganogramFromUnitLeads(options: {
  onlyDepartment?: string;
  onlyEmployeeId?: string;
  includeNursing?: boolean;
  preserveExisting?: boolean;
} = {}) {
  const liveList = await getLiveEmployeesList();
  const meta = loadEmployeeMetadata();

  const inactiveSet = new Set(['INACTIVE', 'RESIGNED', 'TERMINATED', 'DECEASED', 'TRANSFERRED', 'SUSPENDED']);
  const activeList = liveList.filter((e: any) => !inactiveSet.has(String(e.status || 'ACTIVE').toUpperCase()));

  const isExecutive = (e: any): boolean => {
    const id = String(e.id || '').toUpperCase();
    const roleDesig = `${e.role || ''} ${e.designation || ''}`.toLowerCase();
    return (
      id.includes('SUPERADMIN') ||
      roleDesig.includes('superadmin') ||
      roleDesig.includes('super admin') ||
      roleDesig.includes('bishop') ||
      roleDesig.includes('hospital administrator') ||
      roleDesig.includes('chief medical director') ||
      roleDesig.includes('medical director')
    );
  };

  const isNursing = (e: any): boolean => {
    const hay = `${e.role || ''} ${e.designation || ''} ${e.department || ''}`.toLowerCase();
    return /nurs|midwif|matron|director of nursing|dns|maternity|labour|labor/.test(hay);
  };

  const isMatronOrDns = (e: any): boolean => {
    const hay = `${e.role || ''} ${e.designation || ''}`.toLowerCase();
    return /matron|director of nursing|dns/.test(hay);
  };

  let promotedLeadersCount = 0;
  let dirty = false;

  // ── PASS 1: Reverse Sync (Organogram supervisees -> Staff Management leadership badge) ──
  const superviseeCountBySupId = new Map<string, number>();
  for (const e of activeList) {
    if (e.supervisorId && e.supervisorId !== e.id) {
      superviseeCountBySupId.set(e.supervisorId, (superviseeCountBySupId.get(e.supervisorId) || 0) + 1);
    }
  }

  for (const sup of activeList) {
    if (isExecutive(sup)) continue;
    const count = superviseeCountBySupId.get(sup.id) || 0;
    if (count === 0) continue;

    const sMeta = meta[sup.id] || {};
    const curLr = String(sMeta.unitLeadershipRole || sup.unitLeadershipRole || 'NONE').toUpperCase();

    if (isNursing(sup)) {
      // For Nurses (aside from Matron / Director of Nursing Services), a supervisor is DEPUTY_LEAD
      if (!isMatronOrDns(sup) && curLr !== 'UNIT_LEAD' && curLr !== 'DEPUTY_LEAD') {
        meta[sup.id] = { ...sMeta, id: sup.id, unitLeadershipRole: 'DEPUTY_LEAD' };
        (sup as any).unitLeadershipRole = 'DEPUTY_LEAD';
        const memIdx = employees.findIndex((x: any) => x.id === sup.id);
        if (memIdx !== -1) (employees[memIdx] as any).unitLeadershipRole = 'DEPUTY_LEAD';
        promotedLeadersCount++;
        dirty = true;
      }
    } else {
      // Standard departments: a supervisor with direct reports is promoted to UNIT_LEAD if untagged
      if (curLr === 'NONE') {
        meta[sup.id] = { ...sMeta, id: sup.id, unitLeadershipRole: 'UNIT_LEAD' };
        (sup as any).unitLeadershipRole = 'UNIT_LEAD';
        const memIdx = employees.findIndex((x: any) => x.id === sup.id);
        if (memIdx !== -1) (employees[memIdx] as any).unitLeadershipRole = 'UNIT_LEAD';
        promotedLeadersCount++;
        dirty = true;
      }
    }
  }

  const getWardKey = (text: string): string => {
    const hay = text.toLowerCase();
    const groups: Array<[string, string[]]> = [
      ['maternity', ['maternity', 'labour', 'labor', 'anc', 'antenatal', 'postnatal', 'obstetric']],
      ['medical_ward', ['medical ward', 'general medicine', 'medical']],
      ['surgical_ward', ['surgical ward', 'surgery', 'surgical']],
      ['opd', ['opd', 'outpatient', 'triage']],
      ['theatre', ['theatre', 'theater', 'operating', 'pacu']],
      ['emergency', ['emergency', 'a&e', 'trauma', 'resuscitation']],
      ['paediatric', ['paediatric', 'pediatric', 'paed', 'peds']],
      ['icu', ['icu', 'intensive care']],
      ['private', ['private', 'vip']],
      ['immunization', ['immunization', 'epi']],
      ['tb_art', ['tb-dots', 'art clinic', 'hiv']],
    ];
    for (const [key, kws] of groups) {
      if (kws.some((kw) => hay.includes(kw))) return key;
    }
    return '';
  };

  const normDept = (d?: string) => String(d || '').trim().toLowerCase();

  // Executive anchors
  const hospitalAdmin =
    activeList.find((e: any) => /hospital administrator/i.test(`${e.designation || ''} ${e.role || ''}`)) ||
    activeList.find((e: any) => String(e.id || '') === 'FF-0002');
  const cmdLead = activeList.find((e: any) => /chief medical director|medical director/i.test(`${e.designation || ''} ${e.role || ''}`));

  // Nursing overall Unit Lead (Matron in-Charge / DNS)
  const nursingUnitLead = activeList.find((e: any) => {
    const lr = String(meta[e.id]?.unitLeadershipRole || e.unitLeadershipRole || 'NONE').toUpperCase();
    return lr === 'UNIT_LEAD' && isNursing(e);
  });

  // Nursing Ward / Sub-Unit Heads (DEPUTY_LEADs)
  const nursingDeputyLeads = activeList
    .filter((e: any) => {
      const lr = String(meta[e.id]?.unitLeadershipRole || e.unitLeadershipRole || 'NONE').toUpperCase();
      return lr === 'DEPUTY_LEAD' && isNursing(e);
    })
    .map((e: any) => ({
      emp: e,
      wardKey: getWardKey(`${e.department || ''} ${e.designation || ''} ${(meta[e.id]?.additionalDepartmentNames || []).join(' ')}`),
    }));

  // Standard Department Unit Leads (map normalized dept -> UNIT_LEAD employee)
  const deptUnitLeads = new Map<string, any>();
  for (const e of activeList) {
    const lr = String(meta[e.id]?.unitLeadershipRole || e.unitLeadershipRole || 'NONE').toUpperCase();
    if (lr === 'UNIT_LEAD' && !isNursing(e)) {
      const d = normDept(e.department);
      if (d && !deptUnitLeads.has(d)) deptUnitLeads.set(d, e);
    }
  }

  const onlyDeptNorm = options.onlyDepartment ? normDept(options.onlyDepartment) : '';
  const mappings: Array<{ staffId: string; staffName: string; department: string; supervisorId: string; supervisorName: string }> = [];
  let updatedCount = 0;

  // ── PASS 2: Forward Sync (Staff Management leadership -> Organogram reporting lines) ──
  for (const s of activeList) {
    if (isExecutive(s)) continue;
    if (options.onlyEmployeeId && s.id !== options.onlyEmployeeId) continue;
    if (onlyDeptNorm && !options.onlyEmployeeId) {
      const sameDept = normDept(s.department) === onlyDeptNorm;
      const nursingMatch = Boolean(options.includeNursing && isNursing(s) && /nurs|maternity|labour|opd|ipd|ward|theatre|icu|peds|paed/i.test(onlyDeptNorm));
      if (!sameDept && !nursingMatch) continue;
    }

    // In passive/reconcile mode, never overwrite an already-valid manual supervisor assignment
    if (options.preserveExisting && s.supervisorId && s.supervisorId !== s.id) {
      continue;
    }

    const sMeta = meta[s.id] || {};
    const lr = String(sMeta.unitLeadershipRole || s.unitLeadershipRole || 'NONE').toUpperCase();
    let chosenSup: any = null;

    if (isNursing(s)) {
      if (lr === 'UNIT_LEAD') {
        if (!s.supervisorId) chosenSup = hospitalAdmin || cmdLead || null;
      } else if (lr === 'DEPUTY_LEAD') {
        chosenSup = (nursingUnitLead && nursingUnitLead.id !== s.id) ? nursingUnitLead : (hospitalAdmin || null);
      } else {
        const staffWardKey = getWardKey(
          `${sMeta.dutyStation || ''} ${s.department || ''} ${s.designation || ''} ${(sMeta.additionalDepartmentNames || []).join(' ')}`
        );
        const matchedWardHead = staffWardKey
          ? nursingDeputyLeads.find((d) => d.wardKey === staffWardKey && d.emp.id !== s.id)?.emp
          : null;
        chosenSup =
          matchedWardHead ||
          (nursingUnitLead && nursingUnitLead.id !== s.id ? nursingUnitLead : null);
      }
    } else {
      if (lr === 'UNIT_LEAD') {
        if (!s.supervisorId) {
          const isDoctor = /doctor|medical officer|consultant|surgeon|registrar/i.test(`${s.role || ''} ${s.designation || ''}`);
          chosenSup = (isDoctor && cmdLead && cmdLead.id !== s.id) ? cmdLead : (hospitalAdmin || cmdLead || null);
        }
      } else {
        const dKey = normDept(s.department);
        const lead = dKey ? deptUnitLeads.get(dKey) : null;
        if (lead && lead.id !== s.id) {
          chosenSup = lead;
        }
      }
    }

    if (chosenSup && chosenSup.id !== s.id && chosenSup.id !== s.supervisorId) {
      const supName = `${chosenSup.firstName || ''} ${chosenSup.lastName || ''}`.trim() || chosenSup.name || chosenSup.id;
      const supRole = chosenSup.designation || chosenSup.role || 'Unit Lead';
      const supEmail = chosenSup.email || null;

      meta[s.id] = {
        ...sMeta,
        id: s.id,
        supervisorId: chosenSup.id,
        supervisorName: supName,
        supervisorRole: supRole,
        supervisorEmail: supEmail,
      };

      const memIdx = employees.findIndex((e: any) => e.id === s.id);
      if (memIdx !== -1) {
        (employees[memIdx] as any).supervisorId = chosenSup.id;
        (employees[memIdx] as any).supervisorName = supName;
        (employees[memIdx] as any).supervisorRole = supRole;
        (employees[memIdx] as any).supervisorEmail = supEmail;
      }

      updatedCount++;
      dirty = true;
      mappings.push({
        staffId: s.id,
        staffName: `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.id,
        department: s.department || 'General',
        supervisorId: chosenSup.id,
        supervisorName: supName,
      });
    }
  }

  if (dirty) {
    saveEmployeeMetadata(meta);
  }

  return { updatedCount, promotedLeadersCount, mappings };
}

// 1b. One-click Auto-Sync Organogram from Department Unit Leads & Nursing Ward Heads
router.post('/supervisors/auto-sync', async (req: Request, res: Response) => {
  try {
    const result = await autoSyncOrganogramFromUnitLeads({ preserveExisting: false });
    await logAudit({
      userId: (req as any).user?.id,
      action: 'AUTO_SYNC_ORGANOGRAM_FROM_UNIT_LEADS',
      resourceType: 'Organogram',
      resourceId: 'HOSPITAL_WIDE',
      changes: { updatedCount: result.updatedCount, promotedLeadersCount: result.promotedLeadersCount },
    }).catch(() => {});

    const parts: string[] = [];
    if (result.promotedLeadersCount > 0) parts.push(`updated ${result.promotedLeadersCount} Unit Lead / Deputy Lead badge(s) in Staff Management`);
    if (result.updatedCount > 0) parts.push(`mapped ${result.updatedCount} staff reporting line(s)`);

    res.json({
      success: true,
      message:
        parts.length > 0
          ? `Two-way sync complete! Automatically ${parts.join(' and ')}.`
          : 'Staff Management and Organogram are already 100% in sync.',
      data: result,
    });
  } catch (err: any) {
    console.error('[HR] Auto-sync organogram error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to auto-sync organogram from unit leads.' });
  }
});

// 2. Update individual staff supervisor mapping (persisted to employees_metadata.json + in-memory sync)
router.put('/supervisors/mapping/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      supervisorId,
      secondarySupervisorId,
      unit,
      approvalTier,
      hierarchyLevel
    } = req.body;

    const liveEmployees = await getLiveEmployeesList();
    const targetEmp = liveEmployees.find(e => e.id === id);
    if (!targetEmp) {
      return res.status(404).json({ success: false, message: `Staff with ID ${id} not found` });
    }

    let supervisorName = targetEmp.supervisorName ?? null;
    let supervisorRole = targetEmp.supervisorRole ?? null;
    let supervisorEmail = targetEmp.supervisorEmail ?? null;

    if (supervisorId) {
      const sup = liveEmployees.find(e => e.id === supervisorId);
      if (sup) {
        supervisorName = `${sup.firstName} ${sup.lastName}`.trim();
        supervisorRole = sup.designation || sup.role;
        supervisorEmail = sup.email;
      }
    } else if (supervisorId === null || supervisorId === '') {
      supervisorName = null;
      supervisorRole = null;
      supervisorEmail = null;
    }

    let secondarySupervisorName = targetEmp.secondarySupervisorName ?? null;
    if (secondarySupervisorId) {
      const secSup = liveEmployees.find(e => e.id === secondarySupervisorId);
      if (secSup) {
        secondarySupervisorName = `${secSup.firstName} ${secSup.lastName}`.trim();
      }
    } else if (secondarySupervisorId === null || secondarySupervisorId === '') {
      secondarySupervisorName = null;
    }

    const updatedEmp = {
      ...targetEmp,
      supervisorId: supervisorId !== undefined ? (supervisorId || null) : targetEmp.supervisorId,
      supervisorName,
      supervisorRole,
      supervisorEmail,
      secondarySupervisorId: secondarySupervisorId !== undefined ? (secondarySupervisorId || null) : targetEmp.secondarySupervisorId,
      secondarySupervisorName,
      unit: unit !== undefined ? unit : targetEmp.unit,
      approvalTier: approvalTier !== undefined ? approvalTier : targetEmp.approvalTier,
      hierarchyLevel: hierarchyLevel !== undefined ? Number(hierarchyLevel) : targetEmp.hierarchyLevel,
      updatedAt: new Date().toISOString()
    };

    // Persist mapping to metadata store so it survives backend restarts
    const meta = loadEmployeeMetadata();
    meta[id] = {
      ...(meta[id] || {}),
      id,
      supervisorId: updatedEmp.supervisorId,
      supervisorName: updatedEmp.supervisorName,
      supervisorRole: updatedEmp.supervisorRole,
      supervisorEmail: updatedEmp.supervisorEmail,
      secondarySupervisorId: updatedEmp.secondarySupervisorId,
      secondarySupervisorName: updatedEmp.secondarySupervisorName,
      unit: updatedEmp.unit,
      approvalTier: updatedEmp.approvalTier,
      hierarchyLevel: updatedEmp.hierarchyLevel,
    };
    saveEmployeeMetadata(meta);

    const inMemIdx = employees.findIndex(e => e.id === id);
    if (inMemIdx !== -1) {
      employees[inMemIdx] = updatedEmp;
    }

    // Two-way reverse sync: auto-promote assigned supervisor to DEPUTY_LEAD (Nursing) or UNIT_LEAD (standard dept)
    await autoSyncOrganogramFromUnitLeads({ preserveExisting: true }).catch(() => {});

    await logAudit({
      userId: (req as any).user?.id,
      action: 'UPDATE_STAFF_SUPERVISOR_MAPPING',
      resourceType: 'StaffHierarchy',
      resourceId: id,
      changes: {
        staffId: id,
        staffName: `${updatedEmp.firstName} ${updatedEmp.lastName}`,
        newSupervisorId: updatedEmp.supervisorId,
        newSupervisorName: supervisorName
      }
    });

    res.json({
      success: true,
      message: `Supervisor mapping updated for ${updatedEmp.firstName} ${updatedEmp.lastName}`,
      data: updatedEmp
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update supervisor mapping' });
  }
});

// 3. Bulk map staff or departments to a supervisor (persisted)
router.post('/supervisors/bulk-map', async (req: Request, res: Response) => {
  try {
    const { employeeIds, department, supervisorId, approvalTier } = req.body;

    if (!supervisorId) {
      return res.status(400).json({ success: false, message: 'Supervisor ID is required for mapping' });
    }

    const liveEmployees = await getLiveEmployeesList();
    const sup = liveEmployees.find(e => e.id === supervisorId);
    if (!sup) {
      return res.status(404).json({ success: false, message: 'Selected supervisor not found' });
    }

    const supName = `${sup.firstName} ${sup.lastName}`.trim();
    let targetIds: string[] = [];

    if (Array.isArray(employeeIds) && employeeIds.length > 0) {
      targetIds = employeeIds;
    } else if (department) {
      targetIds = liveEmployees.filter(e => e.department === department && e.id !== supervisorId).map(e => e.id);
    } else {
      return res.status(400).json({ success: false, message: 'Must provide either employeeIds array or department name' });
    }

    const meta = loadEmployeeMetadata();
    let updatedCount = 0;
    liveEmployees.forEach((emp) => {
      if (targetIds.includes(emp.id) && emp.id !== supervisorId) {
        meta[emp.id] = {
          ...(meta[emp.id] || {}),
          id: emp.id,
          supervisorId: sup.id,
          supervisorName: supName,
          supervisorRole: sup.designation || sup.role,
          supervisorEmail: sup.email,
          approvalTier: approvalTier || emp.approvalTier,
        };
        const inMemIdx = employees.findIndex(e => e.id === emp.id);
        if (inMemIdx !== -1) {
          employees[inMemIdx] = {
            ...employees[inMemIdx],
            supervisorId: sup.id,
            supervisorName: supName,
            supervisorRole: sup.designation || sup.role,
            supervisorEmail: sup.email,
            approvalTier: approvalTier || employees[inMemIdx].approvalTier,
            updatedAt: new Date().toISOString()
          };
        }
        updatedCount++;
      }
    });
    saveEmployeeMetadata(meta);
    // Two-way reverse sync: auto-promote bulk-mapped supervisor in Staff Management & link their upward supervisor
    await autoSyncOrganogramFromUnitLeads({ preserveExisting: true }).catch(() => {});

    await logAudit({
      userId: (req as any).user?.id,
      action: 'BULK_MAP_SUPERVISOR',
      resourceType: 'StaffHierarchy',
      resourceId: supervisorId,
      changes: { targetIds, supervisorId, supervisorName: supName, updatedCount }
    });

    res.json({
      success: true,
      message: `Successfully mapped ${updatedCount} staff members to supervisor ${supName}`,
      updatedCount
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to execute bulk supervisor mapping' });
  }
});

// 4. Get full Organogram hierarchy tree (backed by live PostgreSQL staff + persisted metadata)
router.get('/organogram', async (req: Request, res: Response) => {
  try {
    const liveEmployees = await getLiveEmployeesList();
    const { rootNodes, allNodes } = buildOrganogramTree(liveEmployees);

    // Summary statistics
    const departments = Array.from(new Set(liveEmployees.map(e => e.department))).filter(Boolean);
    const totalStaff = liveEmployees.length;
    const directSupervisorsCount = allNodes.filter(n => n.directReportsCount > 0).length;

    res.json({
      success: true,
      data: {
        hospitalName: 'Faith Foundation Specialist Hospital',
        diocese: 'Catholic Diocese of Enugu',
        patron: 'Most Rev. Dr. C.V.C. Onaga',
        rootNodes,
        allNodes,
        departments,
        stats: {
          totalStaff,
          directSupervisorsCount,
          hierarchyTiers: 5,
          topLevelExecutiveCount: employees.filter(e => e.hierarchyLevel <= 2).length,
          directorateHeadCount: employees.filter(e => e.hierarchyLevel === 3).length,
          unitLeadCount: employees.filter(e => e.hierarchyLevel === 4).length,
          operationalStaffCount: employees.filter(e => e.hierarchyLevel === 5).length
        }
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to generate organogram' });
  }
});

// Auto-synchronize all initial approved leave shifts to designated relief officers (skip when Hard Reset is active)
if (!isHardResetActive()) {
  try {
    leaveRequests.filter(l => l.status === 'APPROVED' || l.status === 'Approved').forEach(l => {
      reallocateLeaveShiftsToReliever(l);
    });
  } catch (e) {
    console.error('Error synchronizing initial leave shifts to relievers:', e);
  }
}

export function resetHRMemoryState(options?: { clearPersisted?: boolean; preserveStaffMetadata?: boolean }) {
  employees.length = 0;
  vacancies.length = 0;
  rosterShifts.length = 0;
  attendanceLogs.length = 0;
  leaveRequests.length = 0;
  appraisals.length = 0;
  cpdCourses.length = 0;
  cpdRecords.length = 0;
  payrollHistory.length = 0;
  adminTimesheets.length = 0;
  bishopAuditLog.length = 0;
  governanceRisks.length = 0;
  timesheets.length = 0;
  internalRequests.length = 0;
  adminMessages.length = 0;
  adminTasks.length = 0;
  internalMemos.length = 0;
  for (const key of Object.keys(userSignatures)) {
    delete userSignatures[key];
  }
  for (const key of Object.keys(STAFF_ROSTER_SCHEDULES)) {
    delete STAFF_ROSTER_SCHEDULES[key];
  }
  if (options?.clearPersisted) {
    hrStateHydrated = false;
    clearPersistedKey(HR_STATE_KEYS.ATTENDANCE_LOGS).catch(() => {});
    clearPersistedKey(HR_STATE_KEYS.ROSTER_SHIFTS).catch(() => {});
    clearPersistedKey(HR_STATE_KEYS.TIMESHEETS).catch(() => {});
    clearPersistedKey(HR_STATE_KEYS.LEAVE_REQUESTS).catch(() => {});
    clearPersistedKey(HR_STATE_KEYS.APPRAISALS).catch(() => {});
    if (!options?.preserveStaffMetadata) {
      clearPersistedKey(HR_STATE_KEYS.EMPLOYEES_METADATA).catch(() => {});
      try {
        saveEmployeeMetadata({});
      } catch (e) {
        // ignore metadata write errors
      }
    }
  }
}

if (isHardResetActive()) {
  resetHRMemoryState({ clearPersisted: false });
}

/**
 * Returns ONLY staff who are actively clocked in right now (clockOut is empty)
 * and belong to the same department/unit as the caller (or all clocked-in staff for Super Admin/Admin).
 * Used by the Shared-Workstation 1-Click User Switcher in the top header.
 */
export async function getActiveClockedInColleaguesForSwitch(params: {
  currentUserId: string;
  currentRole: string;
  currentRoles: string[];
  currentDeptNames: string[];
  currentStaffDept?: string;
}) {
  await hydrateHRStateFromDb();

  const currentRoleUpper = String(params.currentRole || '').toUpperCase();
  const isAdmin =
    currentRoleUpper === 'SUPER_ADMIN' ||
    currentRoleUpper === 'ADMIN' ||
    (params.currentRoles || []).some((r) => ['SUPER_ADMIN', 'ADMIN'].includes(String(r || '').toUpperCase()));

  // Collect all active clock-ins from HR attendanceLogs
  const activeLogs = attendanceLogs.filter(
    (log) =>
      log &&
      log.status !== 'ABSENT' &&
      log.clockIn &&
      log.clockIn !== '—' &&
      (!log.clockOut || log.clockOut === '—' || log.clockOut === '')
  );

  // Also check Prisma AttendanceRecord for any active clock-ins in the last 24h
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const dbActiveAttendance = await prisma.attendanceRecord
    .findMany({
      where: {
        clockOut: null,
        clockIn: { gte: since24h },
      },
      orderBy: { clockIn: 'desc' },
    })
    .catch(() => [] as any[]);

  // Load all active users with staff + department mappings once for fast, accurate resolution
  const activeUsers = await prisma.user.findMany({
    where: { isActive: true },
    include: {
      staff: true,
      departments: { include: { department: true } },
    },
  });

  const userById = new Map<string, any>();
  const userByStaffId = new Map<string, any>();
  const userByEmpId = new Map<string, any>();
  const userByFullName = new Map<string, any>();

  for (const u of activeUsers) {
    userById.set(u.id, u);
    if (u.staff?.id) userByStaffId.set(u.staff.id, u);
    if (u.staff?.employeeId) userByEmpId.set(String(u.staff.employeeId).toLowerCase(), u);
    const fullName = `${u.staff?.firstName || ''} ${u.staff?.lastName || ''}`.trim().toLowerCase();
    if (fullName) userByFullName.set(fullName, u);
    if (u.username) userByFullName.set(u.username.toLowerCase(), u);
  }

  const genericDeptSet = new Set([
    'clinical operations',
    'hospital operations',
    'general',
    'hospital',
    'all',
    'staff',
    'assigned duty station',
  ]);

  const getRoleFamily = (roleVal?: string, desigVal?: string, deptVal?: string): string => {
    const s = `${roleVal || ''} ${desigVal || ''}`.toLowerCase();
    if (/record|recept|front\s*desk|\bhim\b/.test(s)) return 'records';
    if (/nurs|matron|midwi/.test(s)) return 'nurse';
    if (/pharm/.test(s)) return 'pharmacy';
    if (/lab|scientist|pathol|cytotech|histotech/.test(s)) return 'lab';
    if (/cashier|billing|revenue|bursar/.test(s)) return 'cashier';
    if (/radio|scan|imag|sonograph/.test(s)) return 'radiology';
    if (/insur|hmo/.test(s)) return 'insurance';
    if (/finance|account|cfo/.test(s)) return 'finance';
    if (/doctor|physician|consultant|surgeon|medical\s*officer/.test(s)) return 'doctor';
    const d = (deptVal || '').toLowerCase();
    if (/record|recept|\bhim\b/.test(d)) return 'records';
    if (/pharm/.test(d)) return 'pharmacy';
    if (/lab|pathol/.test(d)) return 'lab';
    if (/nurs|ward|matern|icu/.test(d)) return 'nurse';
    if (/cashier|billing/.test(d)) return 'cashier';
    return '';
  };

  // Determine the caller's own department tokens (excluding generic catch-alls like "Clinical Operations")
  const callerDeptTokens = new Set<string>();
  const addRealDept = (val?: string) => {
    const clean = String(val || '').trim().toLowerCase();
    if (clean && !genericDeptSet.has(clean)) callerDeptTokens.add(clean);
  };
  for (const d of params.currentDeptNames || []) addRealDept(d);
  addRealDept(params.currentStaffDept);

  const callerUser = userById.get(params.currentUserId);
  const callerFullName = `${callerUser?.staff?.firstName || ''} ${callerUser?.staff?.lastName || ''}`.trim().toLowerCase();
  const callerLog = activeLogs.find(
    (l) =>
      String(l.empId || '') === params.currentUserId ||
      (callerUser?.staff?.employeeId && String(l.empId || '').toLowerCase() === String(callerUser.staff.employeeId).toLowerCase()) ||
      (callerFullName && String(l.name || '').trim().toLowerCase() === callerFullName)
  );
  addRealDept(callerLog?.department);

  const callerRoleFamily = getRoleFamily(
    params.currentRole,
    callerUser?.staff?.designation || callerLog?.role,
    params.currentStaffDept || callerLog?.department
  );

  const deptMatches = (candidateDepts: string[]): boolean => {
    if (isAdmin) return true;
    if (callerDeptTokens.size === 0) return false;
    for (const cd of candidateDepts) {
      const c = cd.trim().toLowerCase();
      if (!c || genericDeptSet.has(c)) continue;
      for (const my of callerDeptTokens) {
        if (c === my || c.includes(my) || my.includes(c)) return true;
      }
    }
    return false;
  };

  const resultsByUserId = new Map<
    string,
    {
      userId: string;
      staffId: string;
      empId: string;
      name: string;
      username: string;
      role: string;
      designation: string;
      department: string;
      shift: string;
      clockIn: string;
      profilePicture: string | null;
    }
  >();

  const considerCandidate = (
    u: any,
    clockInLabel: string,
    shiftLabel: string,
    logDept?: string,
    logRole?: string
  ) => {
    if (!u || !u.isActive) return;
    if (u.id === params.currentUserId) return; // Skip currently active user

    // Never allow non-admin staff to escalate into SUPER_ADMIN / ADMIN accounts
    const targetRoleUpper = String(u.role || '').toUpperCase();
    if (!isAdmin && ['SUPER_ADMIN', 'ADMIN'].includes(targetRoleUpper)) return;

    // Enforce strict role-family isolation for non-admins (e.g. Records only sees Records, never Doctors/Nurses/etc.)
    const candidateRoleFamily = getRoleFamily(
      u.role,
      u.staff?.designation || logRole,
      u.staff?.department || logDept
    );
    if (!isAdmin && callerRoleFamily) {
      if (candidateRoleFamily !== callerRoleFamily) return;
    }

    const uDepts: string[] = [
      ...(u.departments || []).map((ud: any) => ud.department?.name || '').filter(Boolean),
      u.staff?.department || '',
      logDept || '',
    ].filter(Boolean);

    // If caller has a specific role family (e.g. records, pharmacy, lab, nurse), same role family OR same real unit matches;
    // otherwise require matching a non-generic department
    const sameUnit = deptMatches(uDepts);
    if (!isAdmin && !sameUnit && (!callerRoleFamily || candidateRoleFamily !== callerRoleFamily)) return;

    if (!resultsByUserId.has(u.id)) {
      const displayName =
        `${u.staff?.firstName || ''} ${u.staff?.lastName || ''}`.trim() || u.username;
      resultsByUserId.set(u.id, {
        userId: u.id,
        staffId: u.staff?.id || '',
        empId: u.staff?.employeeId || '',
        name: displayName,
        username: u.username,
        role: u.role,
        designation: u.staff?.designation || logRole || u.role,
        department: logDept || u.staff?.department || uDepts[0] || 'Hospital Unit',
        shift: shiftLabel || 'Active Shift',
        clockIn: clockInLabel || 'On Duty',
        profilePicture: u.profilePicture || null,
      });
    }
  };

  for (const log of activeLogs) {
    const rawEmp = String(log.empId || '').trim();
    const rawName = String(log.name || '').trim().toLowerCase();
    const matchedUser =
      userById.get(rawEmp) ||
      userByStaffId.get(rawEmp) ||
      userByEmpId.get(rawEmp.toLowerCase()) ||
      (rawName ? userByFullName.get(rawName) : null);

    if (matchedUser) {
      considerCandidate(
        matchedUser,
        String(log.clockIn || ''),
        String(log.shift || 'Active Shift'),
        String(log.department || ''),
        String(log.role || '')
      );
    }
  }

  for (const rec of dbActiveAttendance) {
    const matchedUser =
      userByStaffId.get(rec.staffId) ||
      userById.get(rec.staffId) ||
      userByEmpId.get(String(rec.staffId || '').toLowerCase());
    if (matchedUser) {
      const clockInStr = rec.clockIn
        ? new Date(rec.clockIn).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
        : 'On Duty';
      considerCandidate(matchedUser, clockInStr, 'Active Shift');
    }
  }

  return {
    colleagues: Array.from(resultsByUserId.values()).sort((a, b) => a.name.localeCompare(b.name)),
    currentDepartment: Array.from(callerDeptTokens)[0] || params.currentStaffDept || (isAdmin ? 'All Units (Admin)' : ''),
    isAdmin,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// FINANCE MANAGEMENT — SALARY PAYMENT SCHEDULE (FROM ADMIN-APPROVED TIMESHEETS)
// ═══════════════════════════════════════════════════════════════════════════════
let financePaymentScheduleTableReady = false;
async function ensureFinancePaymentScheduleTable() {
  if (financePaymentScheduleTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS finance_payment_schedules (
      id TEXT PRIMARY KEY,
      schedule_ref TEXT NOT NULL UNIQUE,
      month TEXT NOT NULL,
      year INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'READY_FOR_PAYMENT',
      total_staff INTEGER NOT NULL DEFAULT 0,
      total_gross NUMERIC(14,2) NOT NULL DEFAULT 0,
      total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0,
      total_net NUMERIC(14,2) NOT NULL DEFAULT 0,
      prepared_by TEXT,
      approved_by TEXT,
      notes TEXT,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      paid_at TIMESTAMP,
      paid_by TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  financePaymentScheduleTableReady = true;
}

// GET /api/hr/finance/payment-schedules/approved-timesheets?month=January&year=2027
router.get('/finance/payment-schedules/approved-timesheets', async (req: Request, res: Response) => {
  try {
    await hydrateHRStateFromDb();
    await ensureFinancePaymentScheduleTable();
    const month = String(req.query.month || '').trim();
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();

    const meta = loadEmployeeMetadata();
    const dbStaff = await prisma.staff.findMany({ include: { user: { include: { departments: { include: { department: true } } } } } }).catch(() => []);
    const staffByEmpId = new Map<string, any>();
    for (const st of dbStaff) {
      if (st.employeeId) staffByEmpId.set(String(st.employeeId), st);
      staffByEmpId.set(st.id, st);
    }

    const matchingAll = timesheets.filter((ts: any) => {
      const mOk = !month || month === 'ALL' || String(ts.month || '').toLowerCase() === month.toLowerCase();
      const yOk = !year || Number(ts.year) === year;
      return mOk && yOk;
    });

    const approvedList = matchingAll.filter(
      (ts: any) => String(ts.status || '').toUpperCase() === 'APPROVED' || Boolean(ts.adminSignature?.signed)
    );

    const paidTimesheetIds = new Set<string>();
    const scheduledRefByTsId = new Map<string, { scheduleRef: string; status: string }>();
    const existingSchedules = (await prisma.$queryRawUnsafe(
      `SELECT schedule_ref, status, items FROM finance_payment_schedules ORDER BY created_at DESC LIMIT 100`
    ).catch(() => [])) as any[];
    for (const sch of existingSchedules) {
      if (Array.isArray(sch.items)) {
        for (const it of sch.items) {
          if (it?.timesheetId) {
            const key = String(it.timesheetId);
            if (!scheduledRefByTsId.has(key)) {
              scheduledRefByTsId.set(key, { scheduleRef: sch.schedule_ref, status: String(sch.status || 'READY_FOR_PAYMENT') });
            }
            if (String(sch.status || '').toUpperCase() === 'PAID') {
              paidTimesheetIds.add(key);
            }
          }
        }
      }
    }

    const rows = approvedList.map((ts: any) => {
      if (ts.grid) {
        ts.grid = enforceTimesheetDailyHoursCap(ts.grid);
      }
      const st =
        staffByEmpId.get(String(ts.staffCode || '')) ||
        staffByEmpId.get(String(ts.empId || '')) ||
        dbStaff.find((s: any) => s.userId === ts.empId);
      const resolvedCode = ts.staffCode || st?.employeeId || ts.empId;
      const empMeta = meta[resolvedCode] || meta[ts.empId] || {};
      const baseSalary = Number(empMeta.baseSalary ?? 0);
      const excludeFromPayroll = Boolean(empMeta.excludeFromPayroll);
      const netBase = excludeFromPayroll ? 0 : baseSalary;
      const adjList = Array.isArray(ts.adminAdjustments) ? ts.adminAdjustments : [];
      const allowances = excludeFromPayroll
        ? 0
        : Number(ts.adminAdditionsTotal ?? adjList.filter((a: any) => a.type === 'ADDITION').reduce((s: number, a: any) => s + Number(a.amount || 0), 0));
      const deductions = excludeFromPayroll
        ? 0
        : Number(ts.adminDeductionsTotal ?? adjList.filter((a: any) => a.type === 'DEDUCTION').reduce((s: number, a: any) => s + Number(a.amount || 0), 0));
      const liveHours = Number(ts.hoursWorked ?? ts.grid?.totalHoursWorked ?? 0);
      const liveExpected = Number(ts.expectedHours ?? ts.grid?.expectedShiftHours ?? ts.grid?.totalExpectedHours ?? 0);
      const liveCompliance = liveExpected > 0
        ? Math.min(100, Math.round((liveHours / liveExpected) * 100))
        : Number(ts.compliancePercentage || 0);
      // Automatic Hours-Worked Proration: if staff worked fewer hours than expected, prorate earned pay automatically
      const prorationRatio = liveExpected > 0 ? Math.min(1, Math.max(0, liveHours / liveExpected)) : 1;
      const earnedBase = excludeFromPayroll ? 0 : Math.round(netBase * prorationRatio);
      const shortfallDeduction = Math.max(0, netBase - earnedBase);
      const netPay = Math.max(0, earnedBase + allowances - deductions);
      const schedInfo = scheduledRefByTsId.get(String(ts.id));
      return {
        timesheetId: ts.id,
        empId: resolvedCode,
        name: ts.name || (st ? `${st.firstName} ${st.lastName}`.trim() : 'Staff Officer'),
        department: ts.department || empMeta.department || st?.user?.departments?.[0]?.department?.name || 'Hospital Services',
        designation: ts.designation || empMeta.designation || st?.designation || 'Staff',
        month: ts.month,
        year: Number(ts.year || year),
        hoursWorked: liveHours,
        expectedHours: liveExpected,
        compliancePercentage: liveCompliance,
        bankName: empMeta.bankName || 'Not Configured',
        accountNo: empMeta.accountNo || '—',
        salaryGrade: empMeta.salaryGrade || '—',
        baseSalary: netBase,
        earnedBase,
        shortfallDeduction,
        allowances,
        deductions,
        totalDeductions: shortfallDeduction + deductions,
        adminAdjustments: adjList,
        netPay,
        excludeFromPayroll,
        alreadyScheduled: Boolean(schedInfo),
        scheduleRef: schedInfo?.scheduleRef || null,
        scheduleStatus: schedInfo?.status || null,
        paidLocked: paidTimesheetIds.has(String(ts.id)),
        adminApprovedBy: ts.adminSignature?.name || 'Hospital Administrator',
        adminApprovedDate: ts.adminSignature?.date || ts.updatedAt || null,
      };
    });

    res.json({
      success: true,
      month: month || 'ALL',
      year,
      totalTimesheetsInPeriod: matchingAll.length,
      approvedCount: rows.length,
      pendingCount: Math.max(0, matchingAll.length - approvedList.length),
      data: rows,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to load approved timesheets' });
  }
});

// GET /api/hr/finance/payment-schedules
router.get('/finance/payment-schedules', async (_req: Request, res: Response) => {
  try {
    await ensureFinancePaymentScheduleTable();
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT * FROM finance_payment_schedules ORDER BY created_at DESC LIMIT 100`
    )) as any[];
    res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        scheduleRef: r.schedule_ref,
        month: r.month,
        year: Number(r.year),
        status: r.status,
        totalStaff: Number(r.total_staff || 0),
        totalGross: Number(r.total_gross || 0),
        totalDeductions: Number(r.total_deductions || 0),
        totalNet: Number(r.total_net || 0),
        preparedBy: r.prepared_by || 'Finance Officer',
        approvedBy: r.approved_by || '',
        notes: r.notes || '',
        items: Array.isArray(r.items) ? r.items : [],
        paidAt: r.paid_at,
        paidBy: r.paid_by || '',
        createdAt: r.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to load payment schedules' });
  }
});

// POST /api/hr/finance/payment-schedules — Prepare official Salary Payment Schedule from Admin-Approved Timesheets
router.post('/finance/payment-schedules', async (req: Request, res: Response) => {
  try {
    await ensureFinancePaymentScheduleTable();
    const reqUser = (req as any).user || {};
    const { month, year, items = [], notes = '' } = req.body || {};
    if (!month || !year || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Month, year, and at least one approved timesheet staff row are required.' });
    }

    // Duplicate-Payment Prevention + Authoritative Server-Side Salary/Adjustments Enforcement
    const existingSchedules = (await prisma.$queryRawUnsafe(
      `SELECT schedule_ref, items FROM finance_payment_schedules ORDER BY created_at DESC LIMIT 100`
    ).catch(() => [])) as any[];
    const alreadyScheduledIds = new Set<string>();
    for (const sch of existingSchedules) {
      if (Array.isArray(sch.items)) {
        for (const it of sch.items) {
          if (it?.timesheetId) alreadyScheduledIds.add(String(it.timesheetId));
        }
      }
    }

    const duplicates = items.filter((it: any) => it?.timesheetId && alreadyScheduledIds.has(String(it.timesheetId)));
    if (duplicates.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Duplicate payment blocked: ${duplicates.map((d: any) => d.name || d.empId).join(', ')} already included in a prepared payment schedule.`,
      });
    }

    const meta = loadEmployeeMetadata();
    const sanitizedItems = items.map((it: any) => {
      const ts = timesheets.find((t: any) => t.id === it.timesheetId);
      const resolvedCode = ts?.staffCode || it.empId || ts?.empId || '';
      const empMeta = meta[resolvedCode] || meta[ts?.empId] || {};
      const excludeFromPayroll = Boolean(empMeta.excludeFromPayroll);
      // Authoritative Base Salary from Staff Management (never overridable by Finance)
      const baseSalary = excludeFromPayroll ? 0 : Math.max(0, Number(empMeta.baseSalary ?? it.baseSalary ?? 0));
      // Authoritative Additions & Deductions from Hospital Administrator's approved timesheet
      const adjList = Array.isArray(ts?.adminAdjustments) ? ts.adminAdjustments : [];
      const allowances = excludeFromPayroll
        ? 0
        : Math.max(0, Number(ts?.adminAdditionsTotal ?? adjList.filter((a: any) => a.type === 'ADDITION').reduce((s: number, a: any) => s + Number(a.amount || 0), 0)));
      const deductions = excludeFromPayroll
        ? 0
        : Math.max(0, Number(ts?.adminDeductionsTotal ?? adjList.filter((a: any) => a.type === 'DEDUCTION').reduce((s: number, a: any) => s + Number(a.amount || 0), 0)));
      const hoursWorked = Number(ts?.hoursWorked ?? it.hoursWorked ?? 0);
      const expectedHours = Number(ts?.expectedHours ?? it.expectedHours ?? 0);
      const prorationRatio = expectedHours > 0 ? Math.min(1, Math.max(0, hoursWorked / expectedHours)) : 1;
      const earnedBase = excludeFromPayroll ? 0 : Math.round(baseSalary * prorationRatio);
      const shortfallDeduction = Math.max(0, baseSalary - earnedBase);
      const totalDeductionsRow = shortfallDeduction + deductions;
      const gross = baseSalary + allowances;
      const netPay = Math.max(0, earnedBase + allowances - deductions);
      return {
        timesheetId: it.timesheetId || '',
        empId: resolvedCode,
        name: ts?.name || it.name || 'Staff',
        department: ts?.department || empMeta.department || it.department || '',
        designation: ts?.designation || empMeta.designation || it.designation || '',
        bankName: empMeta.bankName || it.bankName || '',
        accountNo: empMeta.accountNo || it.accountNo || '',
        hoursWorked,
        expectedHours,
        compliancePercentage: expectedHours > 0 ? Math.min(100, Math.round((hoursWorked / expectedHours) * 100)) : Number(ts?.compliancePercentage ?? it.compliancePercentage ?? 0),
        baseSalary,
        earnedBase,
        shortfallDeduction,
        allowances,
        deductions: totalDeductionsRow,
        adminDeductions: deductions,
        adminAdjustments: adjList,
        gross,
        netPay,
        adminApprovedBy: ts?.adminSignature?.name || it.adminApprovedBy || 'Hospital Administrator',
      };
    });

    const totalGross = sanitizedItems.reduce((s, x) => s + x.gross, 0);
    const totalDeductions = sanitizedItems.reduce((s, x) => s + x.deductions, 0);
    const totalNet = sanitizedItems.reduce((s, x) => s + x.netPay, 0);

    const preparedBy = `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Finance Officer';
    const id = `fps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const scheduleRef = `PAY-SCH-${year}-${String(month).slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;

    await prisma.$executeRawUnsafe(
      `INSERT INTO finance_payment_schedules (
        id, schedule_ref, month, year, status, total_staff, total_gross, total_deductions, total_net,
        prepared_by, notes, items
      ) VALUES ($1,$2,$3,$4,'READY_FOR_PAYMENT',$5,$6,$7,$8,$9,$10,$11::jsonb)`,
      id,
      scheduleRef,
      String(month),
      Number(year),
      sanitizedItems.length,
      totalGross,
      totalDeductions,
      totalNet,
      preparedBy,
      String(notes || ''),
      JSON.stringify(sanitizedItems)
    );

    await logAudit({
      userId: reqUser.userId || reqUser.id,
      action: 'CREATE_PAYMENT_SCHEDULE',
      resourceType: 'FinancePaymentSchedule',
      resourceId: id,
      changes: { scheduleRef, month, year, totalStaff: sanitizedItems.length, totalNet },
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Payment Schedule ${scheduleRef} prepared for ${sanitizedItems.length} staff (Net: ₦${totalNet.toLocaleString()}).`,
      data: { id, scheduleRef, totalStaff: sanitizedItems.length, totalGross, totalDeductions, totalNet },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to prepare payment schedule' });
  }
});

// DELETE /api/hr/finance/payment-schedules/:id — Delete an unpaid (READY_FOR_PAYMENT) draft schedule so Finance can re-prepare cleanly
router.delete('/finance/payment-schedules/:id', async (req: Request, res: Response) => {
  try {
    await ensureFinancePaymentScheduleTable();
    const { id } = req.params;
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT id, schedule_ref, status FROM finance_payment_schedules WHERE id = $1`,
      id
    )) as any[];
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Payment schedule not found.' });
    }
    if (String(rows[0].status || '').toUpperCase() === 'PAID') {
      return res.status(409).json({ success: false, message: 'Paid payment schedules cannot be deleted for audit integrity.' });
    }
    await prisma.$executeRawUnsafe(`DELETE FROM finance_payment_schedules WHERE id = $1`, id);
    res.json({ success: true, message: `Draft schedule ${rows[0].schedule_ref} deleted — staff are now available to re-schedule.` });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to delete payment schedule.' });
  }
});

// POST /api/hr/finance/payment-schedules/:id/mark-paid
router.post('/finance/payment-schedules/:id/mark-paid', async (req: Request, res: Response) => {
  try {
    await ensureFinancePaymentScheduleTable();
    const reqUser = (req as any).user || {};
    const paidBy = `${reqUser.firstName || ''} ${reqUser.lastName || ''}`.trim() || reqUser.username || 'Finance Officer';
    await prisma.$executeRawUnsafe(
      `UPDATE finance_payment_schedules SET status = 'PAID', paid_at = NOW(), paid_by = $1, updated_at = NOW() WHERE id = $2`,
      paidBy,
      req.params.id
    );
    await logAudit({
      userId: reqUser.userId || reqUser.id,
      action: 'MARK_PAYMENT_SCHEDULE_PAID',
      resourceType: 'FinancePaymentSchedule',
      resourceId: req.params.id,
      changes: { paidBy },
    }).catch(() => {});
    res.json({ success: true, message: `Payment schedule marked as PAID by ${paidBy}.` });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Failed to mark payment schedule as paid' });
  }
});

export default router;
