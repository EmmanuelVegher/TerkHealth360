import { prisma } from '../prisma.js';

export type ClinicDepartment =
  | 'SURGERY'
  | 'INTERNAL_MEDICINE'
  | 'OBGYN'
  | 'PAEDIATRICS'
  | 'GENERAL';

export interface SpecialistClinicConfig {
  id: string;
  code: string;
  name: string;
  department: ClinicDepartment;
  departmentLabel: string;
  clinicDays: string[]; // e.g. ['TUESDAY', 'FRIDAY']
  startTime: string; // '09:00'
  endTime: string; // '14:00'
  defaultDoctorId?: string | null;
  defaultDoctorName?: string | null;
  consultationFeeNgn: number;
  location?: string;
  active: boolean;
}

const CONFIG_KEY = 'specialist_clinics_directory';

export const DEFAULT_SPECIALIST_CLINICS: SpecialistClinicConfig[] = [
  // ── Surgery Department (SOPD) ─────────────────────────────────────────────
  {
    id: 'clinic-gen-surgery',
    code: 'SOPD-GS',
    name: 'General Surgery Clinic',
    department: 'SURGERY',
    departmentLabel: 'Surgery Department (SOPD)',
    clinicDays: ['MONDAY', 'THURSDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant General Surgeon',
    consultationFeeNgn: 5000,
    location: 'Surgical Outpatient Suite 1',
    active: true,
  },
  {
    id: 'clinic-orthopedics',
    code: 'SOPD-ORTHO',
    name: 'Orthopedic Surgery Clinic',
    department: 'SURGERY',
    departmentLabel: 'Surgery Department (SOPD)',
    clinicDays: ['TUESDAY', 'FRIDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Orthopedic Surgeon',
    consultationFeeNgn: 6000,
    location: 'Surgical Outpatient Suite 2',
    active: true,
  },
  {
    id: 'clinic-neurosurgery',
    code: 'SOPD-NEURO',
    name: 'Neurosurgery Clinic',
    department: 'SURGERY',
    departmentLabel: 'Surgery Department (SOPD)',
    clinicDays: ['WEDNESDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Neurosurgeon',
    consultationFeeNgn: 7500,
    location: 'Surgical Outpatient Suite 3',
    active: true,
  },
  {
    id: 'clinic-urology',
    code: 'SOPD-URO',
    name: 'Urology Clinic',
    department: 'SURGERY',
    departmentLabel: 'Surgery Department (SOPD)',
    clinicDays: ['TUESDAY', 'THURSDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Urologist',
    consultationFeeNgn: 6000,
    location: 'Surgical Outpatient Suite 4',
    active: true,
  },
  {
    id: 'clinic-ent',
    code: 'SOPD-ENT',
    name: 'ENT (Ear, Nose & Throat) Clinic',
    department: 'SURGERY',
    departmentLabel: 'Surgery Department (SOPD)',
    clinicDays: ['WEDNESDAY', 'FRIDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant ENT Surgeon',
    consultationFeeNgn: 5000,
    location: 'Surgical Outpatient Suite 5',
    active: true,
  },

  // ── Internal Medicine Department (MOPD) ───────────────────────────────────
  {
    id: 'clinic-neurology',
    code: 'MOPD-NEURO',
    name: 'Neurology Clinic',
    department: 'INTERNAL_MEDICINE',
    departmentLabel: 'Internal Medicine (MOPD)',
    clinicDays: ['TUESDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Neurologist',
    consultationFeeNgn: 6500,
    location: 'Medical Outpatient Suite 1',
    active: true,
  },
  {
    id: 'clinic-endocrinology',
    code: 'MOPD-ENDO',
    name: 'Endocrinology & Diabetes Clinic',
    department: 'INTERNAL_MEDICINE',
    departmentLabel: 'Internal Medicine (MOPD)',
    clinicDays: ['WEDNESDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Endocrinologist',
    consultationFeeNgn: 6000,
    location: 'Medical Outpatient Suite 2',
    active: true,
  },
  {
    id: 'clinic-cardiology',
    code: 'MOPD-CARDIO',
    name: 'Cardiology Clinic',
    department: 'INTERNAL_MEDICINE',
    departmentLabel: 'Internal Medicine (MOPD)',
    clinicDays: ['MONDAY', 'THURSDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Cardiologist',
    consultationFeeNgn: 6500,
    location: 'Medical Outpatient Suite 3',
    active: true,
  },
  {
    id: 'clinic-internal-med',
    code: 'MOPD-PHYS',
    name: 'Internal Medicine / Physician Clinic',
    department: 'INTERNAL_MEDICINE',
    departmentLabel: 'Internal Medicine (MOPD)',
    clinicDays: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Physician',
    consultationFeeNgn: 5000,
    location: 'Medical Outpatient Suite 4',
    active: true,
  },

  // ── Other Specialist Clinics ──────────────────────────────────────────────
  {
    id: 'clinic-obgyn',
    code: 'OBGYN-SPEC',
    name: 'Obstetrics & Gynaecology Specialist Clinic',
    department: 'OBGYN',
    departmentLabel: 'Obstetrics & Gynaecology',
    clinicDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Obstetrician & Gynaecologist',
    consultationFeeNgn: 5000,
    location: 'Gynaecology Clinic Wing',
    active: true,
  },
  {
    id: 'clinic-paediatrics',
    code: 'PAED-SPEC',
    name: 'Paediatrics Specialist Clinic',
    department: 'PAEDIATRICS',
    departmentLabel: 'Paediatrics Department',
    clinicDays: ['TUESDAY', 'THURSDAY'],
    startTime: '09:00',
    endTime: '14:00',
    defaultDoctorName: 'Consultant Paediatrician',
    consultationFeeNgn: 5000,
    location: 'Paediatric Outpatient Wing',
    active: true,
  },
];

const DAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export function getNextClinicDates(clinicDays: string[], count = 6): Array<{ date: string; dayName: string; label: string }> {
  const normalized = new Set((clinicDays || []).map((d) => String(d).toUpperCase().trim()));
  if (normalized.size === 0) {
    ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'].forEach((d) => normalized.add(d));
  }

  const results: Array<{ date: string; dayName: string; label: string }> = [];
  const cursor = new Date();
  cursor.setHours(9, 0, 0, 0);

  for (let i = 0; i < 60 && results.length < count; i++) {
    const d = new Date(cursor.getTime() + i * 24 * 60 * 60 * 1000);
    const dayName = DAY_NAMES[d.getDay()];
    if (normalized.has(dayName)) {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const label = d.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      results.push({
        date: `${yyyy}-${mm}-${dd}`,
        dayName,
        label: i === 0 ? `${label} (Today)` : label,
      });
    }
  }
  return results;
}

export async function getSpecialistClinics(): Promise<SpecialistClinicConfig[]> {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key: CONFIG_KEY } });
    if (row?.value) {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[SpecialistClinics] Could not read SystemConfig, using defaults:', err);
  }
  return DEFAULT_SPECIALIST_CLINICS;
}

export async function saveSpecialistClinics(clinics: SpecialistClinicConfig[]): Promise<SpecialistClinicConfig[]> {
  const sanitized = clinics.map((c, idx) => ({
    id: c.id || `clinic-custom-${Date.now()}-${idx}`,
    code: (c.code || `SPEC-${idx + 1}`).trim().toUpperCase(),
    name: String(c.name || '').trim(),
    department: (c.department || 'GENERAL') as ClinicDepartment,
    departmentLabel: c.departmentLabel || (
      c.department === 'SURGERY' ? 'Surgery Department (SOPD)' :
      c.department === 'INTERNAL_MEDICINE' ? 'Internal Medicine (MOPD)' :
      c.department === 'OBGYN' ? 'Obstetrics & Gynaecology' :
      c.department === 'PAEDIATRICS' ? 'Paediatrics Department' : 'General Specialist Clinic'
    ),
    clinicDays: Array.isArray(c.clinicDays) && c.clinicDays.length > 0
      ? c.clinicDays.map((d) => String(d).toUpperCase().trim())
      : ['MONDAY'],
    startTime: c.startTime || '09:00',
    endTime: c.endTime || '14:00',
    defaultDoctorId: c.defaultDoctorId || null,
    defaultDoctorName: c.defaultDoctorName || null,
    consultationFeeNgn: Number(c.consultationFeeNgn || 5000),
    location: c.location || 'Specialist Outpatient Suite',
    active: c.active !== false,
  })).filter((c) => c.name.length > 0);

  await prisma.systemConfig.upsert({
    where: { key: CONFIG_KEY },
    create: { key: CONFIG_KEY, value: JSON.stringify(sanitized) },
    update: { value: JSON.stringify(sanitized) },
  });

  return sanitized;
}
