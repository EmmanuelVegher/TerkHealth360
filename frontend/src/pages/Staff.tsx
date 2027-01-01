import { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Button, TextField, Grid,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, Avatar, IconButton, Dialog, DialogTitle, DialogContent,
  DialogActions, MenuItem, InputAdornment, Stack, Alert,
  FormControlLabel, Checkbox, Switch, Tooltip, CircularProgress, Paper,
  Tabs, Tab, Autocomplete,
} from '@mui/material';
import {
  Search, Edit, Delete, Phone, Email, Badge as BadgeIcon,
  Lock, CheckCircle, PersonAdd, AdminPanelSettings, Refresh,
  Visibility, VisibilityOff, Group, Assignment, SwapHoriz, Add,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

// ── Role → UserRole enum mapping ─────────────────────────────────────────
const ROLE_ENUM_MAP: Record<string, string> = {
  'Doctor':              'DOCTOR',
  'Nurse':               'NURSE',
  'Pharmacist':          'PHARMACIST',
  'Pharmacy Technician': 'PHARMACIST',
  'Pharmacy Technicians':'PHARMACIST',
  'Lab Technician':      'LAB_TECHNICIAN',
  'Lab Scientist':       'LAB_SCIENTIST',
  'Pathologist':         'PATHOLOGIST',
  'Hospital Administrator':'ADMIN',
  'Admin':               'ADMIN',
  'Receptionist':        'RECEPTIONIST',
  'Accountant':          'STAFF',
  'Cashier':             'STAFF',
  'Auditor':             'STAFF',
  'Insurance Officer':   'STAFF',
  'Secretary':           'STAFF',
  'Super Admin':         'SUPER_ADMIN',
};

// ── Role → default module access ─────────────────────────────────────────
const ROLE_MODULES: Record<string, string[]> = {
  'Doctor':              ['OPD', 'IPD', 'EMR', 'Appointments', 'Pharmacy', 'Lab', 'Radiology', 'Telemedicine'],
  'Nurse':               ['Nursing', 'IPD', 'EMR', 'Appointments', 'EMAR', 'ICU'],
  'Pharmacist':          ['Pharmacy', 'Inventory'],
  'Pharmacy Technician': ['Pharmacy', 'Inventory'],
  'Pharmacy Technicians':['Pharmacy', 'Inventory'],
  'Lab Technician':      ['LIMS', 'Lab', 'Pathology', 'Inventory'],
  'Lab Scientist':       ['LIMS', 'Lab', 'Pathology', 'Inventory'],
  'Pathologist':         ['Pathology', 'LIMS', 'Lab', 'Inventory'],
  'Hospital Administrator':['Dashboard', 'Staff', 'Timesheets', 'Reports', 'Analytics'],
  'Admin':               ['Dashboard', 'Staff', 'Timesheets', 'Reports', 'Analytics'],
  'Receptionist':        ['OPD', 'Appointments', 'Queue', 'Patients'],
  'Accountant':          ['Finance', 'Billing', 'Reports'],
  'Cashier':             ['Billing', 'Finance', 'Reports'],
  'Auditor':             ['Audit', 'Reports'],
  'Insurance Officer':   ['Billing', 'Finance', 'Reports', 'Documents'],
  'Mortician':           ['Mortuary'],
  'Physiotherapist':     ['Rehabilitation'],
  'Radiologist':         ['Radiology'],
  'Radiographer':        ['Radiology'],
  'Radiology Technician':['Radiology'],
  'Secretary':           ['Appointments', 'Queue', 'Patients'],
  'Super Admin':         ['Dashboard', 'OPD', 'IPD', 'EMR', 'Appointments', 'Pharmacy', 'Lab', 'Radiology',
                          'Nursing', 'ICU', 'Theatre', 'LIMS', 'Billing', 'Finance', 'Inventory', 'HR',
                          'Reports', 'Settings', 'Users', 'Staff', 'Audit', 'Departments', 'Telemedicine',
                          'EMAR', 'Emergency', 'Queue', 'Patients', 'Documents', 'Analytics'],
};

const ALL_MODULES = Array.from(new Set(Object.values(ROLE_MODULES).flat())).sort();

export const normalizeStaffRole = (role?: string, designation?: string, department?: string): string => {
  const combined = `${role || ''} ${designation || ''} ${department || ''}`.toLowerCase();
  
  if (combined.includes('bishop') || combined.includes('patron')) return 'Bishop';
  if (
    combined.includes('cmd') ||
    combined.includes('chief medical director') ||
    combined.includes('medical director') ||
    combined.includes('clinical services director') ||
    combined.includes('doctor') ||
    combined.includes('physician') ||
    combined.includes('surgeon') ||
    combined.includes('paediatrician') ||
    combined.includes('anaesthetist') ||
    combined.includes('gynaecologist') ||
    combined.includes('medical officer') ||
    combined.includes('registrar') ||
    combined.includes('resident') ||
    combined.includes('house officer') ||
    combined.includes('mdcn')
  ) return 'Doctor';
  if (combined.includes('nurse') || combined.includes('nursing') || combined.includes('midwife') || combined.includes('matron') || combined.includes('cno') || combined.includes('dns') || combined.includes('nmcn')) return 'Nurse';
  if (combined.includes('pharmacy tech') || combined.includes('dispensary tech')) return 'Pharmacy Technician';
  if (combined.includes('pharmacist') || combined.includes('pharmacy') || combined.includes('pcn')) return 'Pharmacist';
  if (combined.includes('lab tech') || combined.includes('laboratory tech') || combined.includes('medical laboratory tech')) return 'Lab Technician';
  if (combined.includes('lab scientist') || combined.includes('laboratory') || combined.includes('lims') || combined.includes('mlscn') || combined.includes('medical lab')) return 'Lab Scientist';
  if (combined.includes('radiologist') || combined.includes('radiology') || combined.includes('radiograph') || combined.includes('sonograph') || combined.includes('rrbn') || combined.includes('x-ray') || combined.includes('ct/mri')) return 'Radiologist';
  if (combined.includes('pathologist') || combined.includes('pathology') || combined.includes('histopath')) return 'Pathologist';
  if (combined.includes('physiotherap') || combined.includes('mrtbn') || combined.includes('rehab')) return 'Physiotherapist';
  if (combined.includes('mortician') || combined.includes('mortuary') || combined.includes('funeral')) return 'Mortician';
  if (combined.includes('record') || combined.includes('him') || combined.includes('health info') || combined.includes('emr/records') || combined.includes('archivist')) return 'Record Officer';
  if (combined.includes('insurance') || combined.includes('hmo') || combined.includes('nhis') || combined.includes('claims')) return 'Insurance Officer';
  if (combined.includes('cashier') || combined.includes('billing officer') || combined.includes('revenue & reconciliation') || combined.includes('cash desk') || combined.includes('teller')) return 'Cashier';
  if (combined.includes('accountant') || combined.includes('accounting') || combined.includes('accounts') || combined.includes('finance') || combined.includes('bursar') || combined.includes('ican') || combined.includes('anand')) return 'Accountant';
  if (combined.includes('auditor') || combined.includes('audit') || combined.includes('compliance officer')) return 'Auditor';
  if (combined.includes('secretary') || combined.includes('clerk') || combined.includes('assistant') || combined.includes('front desk') || combined.includes('receptionist')) return 'Secretary';
  if (combined.includes('admin') || combined.includes('ceo') || combined.includes('coordinator') || combined.includes('executive') || combined.includes('operations')) return 'Hospital Administrator';
  
  return 'Doctor';
};

// ── Role → Portfolio / Rank / Sub-Specialty Level Hierarchical Mapping ────────
export const PORTFOLIO_MAP: Record<string, string[]> = {
  'Doctor': [
    'Chief Medical Director / Board Chair',
    'Chief Medical Director (CMD)',
    'Medical Director (MD)',
    'Clinical Services Director & Consultant',
    'Director of Medical Services',
    'Chief Consultant Physician',
    'Chief Consultant Surgeon',
    'Senior Consultant Specialist',
    'Visiting Consultant',
    'Consultant Physician',
    'Consultant Surgeon',
    'Consultant Obstetrician & Gynaecologist',
    'Consultant Paediatrician',
    'Consultant Anaesthetist',
    'Consultant Radiologist',
    'Consultant Pathologist',
    'Consultant Psychiatrist',
    'Senior Registrar',
    'Registrar',
    'Principal Medical Officer (PMO)',
    'Senior Medical Officer (SMO)',
    'Medical Officer (MO)',
    'Locum Medical Officer',
    'NYSC Medical Officer',
    'House Officer (Junior Resident)',
    'Medical Student (Clinical Posting)',
  ],
  'Nurse': [
    'Director of Nursing Services (DNS)',
    'Chief Nursing Officer / Directorate Head',
    'Chief Nursing Officer (CNO)',
    'Chief Matron',
    'Assistant Chief Nursing Officer (ACNO)',
    'Matron',
    'Principal Nursing Officer (PNO)',
    'Matron / Ward Sister',
    'Senior Nursing Officer (SNO)',
    'Perioperative Specialist Nurse',
    'Intensive Care (ICU) Specialist Nurse',
    'Emergency & Critical Care Specialist Nurse',
    'Nursing Officer I (NO I)',
    'Nursing Officer II (NO II)',
    'Registered Nurse (RN)',
    'Registered Midwife (RM)',
    'Locum / Adhoc Nurse',
    'NYSC Nurse',
    'Intern Nurse (NMCN)',
    'Student Nurse (Clinical Posting)',
    'Student Midwife (Clinical Posting)',
  ],
  'Pharmacist': [
    'Director of Pharmacy Services (DPS)',
    'Chief Pharmacist (CP)',
    'Assistant Chief Pharmacist (ACP)',
    'Principal Pharmacist (PP)',
    'Senior Pharmacist (SP)',
    'Clinical Pharmacist Specialist',
    'Pharmacist Grade I',
    'Pharmacist Grade II',
    'Locum Pharmacist',
    'NYSC Pharmacist',
    'Intern Pharmacist',
    'SIWES / Pharmacy Student',
  ],
  'Pharmacy Technician': [
    'Chief Pharmacy Technician',
    'Senior Pharmacy Technician',
    'Pharmacy Technician',
  ],
  'Pharmacy Technicians': [
    'Chief Pharmacy Technician',
    'Senior Pharmacy Technician',
    'Pharmacy Technician',
  ],
  'Lab Scientist': [
    'Director of Medical Laboratory Services',
    'Chief Medical Laboratory Scientist (CMLS)',
    'Assistant Chief Medical Laboratory Scientist',
    'Principal Medical Laboratory Scientist (PMLS)',
    'Senior Medical Laboratory Scientist (SMLS)',
    'Medical Laboratory Scientist I',
    'Medical Laboratory Scientist II',
    'Locum Lab Scientist',
    'NYSC Medical Laboratory Scientist',
    'Intern Medical Laboratory Scientist',
    'SIWES / Medical Lab Student',
  ],
  'Lab Technician': [
    'Chief Medical Laboratory Technician',
    'Senior Medical Laboratory Technician',
    'Medical Laboratory Technician',
  ],
  'Hospital Administrator': [
    'Hospital Administrator (HA)',
    'Director of Administration',
    'Head of Human Resources',
    'Principal Administrative Officer',
    'Senior Administrative Officer',
    'Administrative Officer I',
    'Administrative Officer II',
  ],
  'Admin': [
    'Hospital Administrator (HA)',
    'Director of Administration',
    'Head of Human Resources',
    'Principal Administrative Officer',
    'Senior Administrative Officer',
    'Administrative Officer I',
    'Administrative Officer II',
  ],
  'Accountant': [
    'Chief Financial Officer (CFO)',
    'Chief Accountant',
    'Principal Accountant',
    'Senior Accountant',
    'Payroll & Tax Accountant',
    'Accountant I',
    'Accountant II',
  ],
  'Cashier': [
    'Head of Treasury & Billing',
    'Senior Cashier & Shift Lead',
    'Revenue & Reconciliation Officer',
    'Cashier / Billing Officer',
    'Front Desk Cashier',
    'POS & E-Payment Cashier',
    'Pharmacy / Lab Point-of-Sale Cashier',
  ],
  'Auditor': [
    'Chief Internal Auditor',
    'Senior Internal Auditor',
    'Clinical / Financial Auditor',
    'Internal Auditor',
  ],
  'Radiologist': [
    'Consultant Radiologist',
    'Senior Radiologist',
    'Chief Radiographer',
    'Senior Radiographer',
    'Sonographer / Ultrasound Specialist',
    'MRI / CT Scan Technologist',
    'Radiographer I',
    'Radiographer II',
    'X-Ray Technician',
  ],
  'Pathologist': [
    'Chief Consultant Histopathologist',
    'Consultant Pathologist',
    'Clinical Pathologist',
    'Haematopathologist',
    'Forensic Pathologist',
  ],
  'Physiotherapist': [
    'Director of Physiotherapy & Rehabilitation',
    'Chief Physiotherapist',
    'Senior Physiotherapist',
    'Orthopaedic Physiotherapist',
    'Neuro-Physiotherapist',
    'Cardiopulmonary Physiotherapist',
    'Physiotherapist I',
    'Physiotherapist II',
  ],
  'Mortician': [
    'Chief Mortuary Superintendent',
    'Senior Mortician / Embalmer',
    'Funeral Services Coordinator',
    'Mortuary Technician',
  ],
  'Record Officer': [
    'Head of Health Information Management (HIM)',
    'Principal Health Records Officer',
    'Senior Health Records Officer',
    'Health Records Officer / EMR Specialist',
    'Front Desk / Patient Registration Officer',
  ],
  'Insurance Officer': [
    'Head of NHIA & Managed Care',
    'Senior HMO Claims Officer',
    'HMO Desk Officer / Pre-Authorization Specialist',
    'Insurance Reconciliation Officer',
  ],
  'Secretary': [
    'Executive Assistant to CMD/MD',
    'Principal Confidential Secretary',
    'Senior Confidential Secretary',
    'Departmental Secretary',
  ],
  'Bishop': [
    'Most Rev. Diocesan Bishop',
    'Vicar General / Health Commission Chairman',
    'Diocesan Health Coordinator',
    'Episcopal Hospital Chaplain',
  ],
  'Receptionist': [
    'Lead Front Desk Executive',
    'Senior Medical Receptionist',
    'Patient Records / Front Desk Officer',
  ],
  'Super Admin': [
    'System Administrator / Chief Technology Officer',
    'IT System Administrator',
  ],
};

// ── Role display colors ───────────────────────────────────────────────────
const roleColor: Record<string, string> = {
  Doctor: '#3b5bdb', Nurse: '#0ca678', Pharmacist: '#f59f00',
  'Pharmacy Technician': '#f59f00', 'Pharmacy Technicians': '#f59f00',
  'Lab Technician': '#1c7ed6', 'Lab Scientist': '#1c7ed6', Admin: '#6741d9', Receptionist: '#f03e3e',
  Accountant: '#2f9e44', Cashier: '#0d9488', 'Super Admin': '#c2410c', STAFF: '#64748b',
  Auditor: '#0891b2', 'Insurance Officer': '#e64980', Secretary: '#7048e8',
};

const STAFF_ROLES = Object.keys(ROLE_ENUM_MAP);
const STATUS_OPTIONS = ['Active', 'On Leave', 'Resigned', 'Suspended'];

const emptyForm = {
  employeeId: '',
  firstName: '', lastName: '', phone: '', email: '',
  role: '', roleId: '', departmentId: '',
  additionalDepartmentIds: [] as string[],
  isRotational: false,
  salary: '', joinDate: new Date().toISOString().split('T')[0],
  status: 'Active',
  licenseNumber: '', designation: '', specialization: '',
  modules: [] as string[],
};

interface StaffRecord {
  id: string;
  username: string;
  email: string;
  role: string;
  isActive: boolean;
  firstName: string;
  lastName: string;
  designation?: string;
  employeeId: string | null;
  roles: { id: string; name: string }[];
  departments: { id: string; name: string; code: string }[];
  isRotational?: boolean;
  unitLeadershipRole?: string;
  profilePicture?: string | null;
  createdAt: string;
}

const Staff = () => {
  const { enqueueSnackbar } = useSnackbar();
  const { user: authUser } = useAuth();

  // ── State ─────────────────────────────────────────────────────────────
  const [open, setOpen]           = useState(false);
  const [dynamicPortfolioMap, setDynamicPortfolioMap] = useState<Record<string, string[]>>(() => ({ ...PORTFOLIO_MAP }));

  useEffect(() => {
    api.get('/hr/designations')
      .then(res => {
        const saved = res.data?.data;
        if (saved && typeof saved === 'object' && Object.keys(saved).length > 0) {
          setDynamicPortfolioMap({ ...PORTFOLIO_MAP, ...saved });
        }
      })
      .catch(() => {});
  }, []);
  const [tabIdx, setTabIdx]       = useState(0);
  const [search, setSearch]       = useState('');
  const [form, setForm]           = useState({ ...emptyForm });
  const [editId, setEditId]       = useState<string | null>(null);
  const [loading, setLoading]     = useState(false);
  const [saving, setSaving]       = useState(false);
  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [roles, setRoles]         = useState<{ id: string; name: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string; code: string }[]>([]);
  const [rotations, setRotations] = useState<any[]>([]);
  const [rotateTarget, setRotateTarget] = useState<StaffRecord | null>(null);
  const [rotateDeptId, setRotateDeptId] = useState('');
  const [rotateEffectiveDate, setRotateEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [rotateReason, setRotateReason] = useState('');
  const [submittingRotation, setSubmittingRotation] = useState(false);

  const canApproveRotations = (() => {
    const r = String(authUser?.role || '').toUpperCase();
    const rs: string[] = Array.isArray(authUser?.roles) ? authUser.roles.map((x: any) => String(x).toUpperCase()) : [];
    const lead = String((authUser as any)?.unitLeadershipRole || '').toUpperCase();
    return (
      r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'BISHOP' ||
      rs.includes('SUPER_ADMIN') || rs.includes('ADMIN') || rs.includes('BISHOP') ||
      lead === 'UNIT_LEAD'
    );
  })();

  const loadRotations = useCallback(async () => {
    try {
      const res = await api.get('/hr/rotations');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setRotations(res.data.data);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadRotations();
  }, [loadRotations]);

  const handleAddCustomDesignation = async (customTitle: string, roleName?: string) => {
    const cleaned = customTitle.trim();
    const targetRole = roleName || form.role || 'General / Clinical Staff';
    if (cleaned.length < 2) return;
    try {
      const res = await api.post('/hr/designations', { role: targetRole, designation: cleaned });
      if (res.data?.data) {
        setDynamicPortfolioMap(prev => ({ ...prev, ...res.data.data }));
      } else {
        setDynamicPortfolioMap(prev => ({
          ...prev,
          [targetRole]: Array.from(new Set([...(prev[targetRole] || []), cleaned])),
        }));
      }
      enqueueSnackbar(`Custom designation "${cleaned}" saved to ${targetRole} list`, { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save custom designation', { variant: 'error' });
    }
  };

  const handleSubmitRotation = async () => {
    if (!rotateTarget || !rotateDeptId) {
      enqueueSnackbar('Please select a target ward / department.', { variant: 'warning' });
      return;
    }
    const targetDept = departments.find(d => d.id === rotateDeptId);
    if (!targetDept) return;
    setSubmittingRotation(true);
    try {
      const res = await api.post('/hr/rotations/request', {
        employeeId: rotateTarget.employeeId || rotateTarget.id,
        userId: rotateTarget.id,
        staffName: `${rotateTarget.firstName} ${rotateTarget.lastName}`.trim(),
        staffRole: rotateTarget.roles[0]?.name || rotateTarget.role,
        fromDepartmentId: rotateTarget.departments[0]?.id || '',
        fromDepartmentName: rotateTarget.departments[0]?.name || 'Unassigned',
        toDepartmentId: targetDept.id,
        toDepartmentName: targetDept.name,
        effectiveDate: rotateEffectiveDate,
        reason: rotateReason,
      });
      enqueueSnackbar(res.data?.message || 'Rotation submitted', { variant: 'success' });
      setRotateTarget(null);
      setRotateDeptId('');
      setRotateReason('');
      await Promise.all([loadStaff(), loadRotations()]);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to submit rotation', { variant: 'error' });
    } finally {
      setSubmittingRotation(false);
    }
  };

  const handleApproveRotation = async (rotId: string) => {
    try {
      const res = await api.post(`/hr/rotations/${rotId}/approve`);
      enqueueSnackbar(res.data?.message || 'Rotation approved!', { variant: 'success' });
      await Promise.all([loadStaff(), loadRotations()]);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to approve rotation', { variant: 'error' });
    }
  };

  const handleRejectRotation = async (rotId: string) => {
    const reason = window.prompt('Reason for rejecting this rotation request:') || 'Not approved at this time';
    try {
      await api.post(`/hr/rotations/${rotId}/reject`, { reason });
      enqueueSnackbar('Rotation request rejected.', { variant: 'info' });
      await loadRotations();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to reject rotation', { variant: 'error' });
    }
  };
  const [nextId, setNextId]       = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // ── Load staff, roles, departments ────────────────────────────────────
  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/users', { params: { limit: 100 } });
      // filter to non-patient accounts
      const all: StaffRecord[] = (res.data.data || []).filter((u: any) =>
        u.role !== 'PATIENT'
      );
      setStaffList(all);
    } catch (err: any) {
      enqueueSnackbar('Failed to load staff list', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  const loadRoles = useCallback(async () => {
    try {
      const res = await api.get('/roles');
      setRoles(res.data || []);
    } catch { /* non-fatal */ }
  }, []);

  const loadDepartments = useCallback(async () => {
    try {
      const res = await api.get('/departments');
      setDepartments(res.data || []);
    } catch { /* non-fatal */ }
  }, []);

  const fetchNextId = useCallback(async () => {
    try {
      const res = await api.get('/system/staff/next-id');
      if (res.data?.ok) setNextId(res.data.nextId);
    } catch {
      // Fall back to localStorage format
      const saved = localStorage.getItem('staff_id_format');
      const fmt = saved ? JSON.parse(saved) : { prefix: 'FF', separator: '-', digits: 4, startFrom: 1 };
      setNextId(`${fmt.prefix}${fmt.separator}${String(fmt.startFrom).padStart(fmt.digits, '0')}`);
    }
  }, []);

  useEffect(() => {
    loadStaff();
    loadRoles();
    loadDepartments();
  }, [loadStaff, loadRoles, loadDepartments]);

  // ── Filter ────────────────────────────────────────────────────────────
  const filtered = staffList.filter(s => {
    const q = search.toLowerCase();
    const name = `${s.firstName} ${s.lastName}`.toLowerCase();
    return name.includes(q) || s.email.toLowerCase().includes(q) ||
      s.role.toLowerCase().includes(q) || (s.employeeId || '').toLowerCase().includes(q);
  });

  // ── Summary stats ─────────────────────────────────────────────────────
  const summaryStats = [
    { label: 'Total Staff', value: staffList.length, color: '#3b5bdb' },
    { label: 'Doctors', value: staffList.filter(s => s.role === 'DOCTOR').length, color: '#0ca678' },
    { label: 'Nurses', value: staffList.filter(s => s.role === 'NURSE').length, color: '#f59f00' },
    { label: 'Active', value: staffList.filter(s => s.isActive).length, color: '#2f9e44' },
  ];

  // ── Role display label ────────────────────────────────────────────────
  const roleLabel = (r: string) => {
    const map: Record<string, string> = {
      DOCTOR: 'Doctor', NURSE: 'Nurse', PHARMACIST: 'Pharmacist',
      LAB_TECHNICIAN: 'Lab Technician', ADMIN: 'Hospital Administrator', RECEPTIONIST: 'Receptionist',
      STAFF: 'Staff', SUPER_ADMIN: 'Super Admin',
      AUDITOR: 'Auditor', INSURANCE_OFFICER: 'Insurance Officer',
      SECRETARY: 'Secretary',
      LAB_SCIENTIST: 'Lab Scientist',
      PHARMACY_TECHNICIAN: 'Pharmacy Technician',
      PHARMACY_TECHNICIANS: 'Pharmacy Technicians',
    };
    return map[r] || r;
  };

  const roleColorFor = (r: string) => roleColor[roleLabel(r)] || '#64748b';

  // ── Open dialog ───────────────────────────────────────────────────────
  const handleOpen = async (item?: StaffRecord) => {
    setTabIdx(0);
    if (item) {
      setEditId(item.id);
      const displayRole = item.roles[0]?.name ? roleLabel(item.roles[0].name) : roleLabel(item.role);
      setForm({
        employeeId:  item.employeeId || '',
        firstName:   item.firstName,
        lastName:    item.lastName,
        phone:       '',
        email:       item.email,
        role:        displayRole,
        roleId:      item.roles[0]?.id || '',
        departmentId: item.departments[0]?.id || '',
        additionalDepartmentIds: item.departments.slice(1).map(d => d.id),
        isRotational: Boolean(item.isRotational),
        salary:      '',
        joinDate:    new Date().toISOString().split('T')[0],
        status:      item.isActive ? 'Active' : 'Resigned',
        licenseNumber: '',
        designation:  item.designation || '',
        specialization: '',
        modules:     ROLE_MODULES[displayRole] || [],
      });
    } else {
      setEditId(null);
      await fetchNextId();
      setForm({ ...emptyForm, employeeId: nextId, modules: [] });
    }
    setOpen(true);
  };

  // When role changes, update modules to defaults
  const handleRoleChange = (roleName: string) => {
    const defaults = ROLE_MODULES[roleName] || [];
    const normalize = (s: string) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');
    const roleId = roles.find(r => normalize(r.name) === normalize(roleName))?.id || '';
    setForm(prev => ({ ...prev, role: roleName, roleId, modules: defaults }));
  };

  // ── Save staff ────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!form.firstName || !form.lastName || !form.role || !form.email) {
      enqueueSnackbar('Please fill in all required fields', { variant: 'warning' });
      return;
    }
    if (!form.employeeId) {
      enqueueSnackbar('Staff ID is required', { variant: 'warning' });
      return;
    }

    setSaving(true);
    try {
      // Auto-persist custom designation if not in the current role's list
      const trimmedDesig = (form.designation || '').trim();
      if (trimmedDesig.length >= 2) {
        const existingList = dynamicPortfolioMap[form.role] || PORTFOLIO_MAP[form.role] || [];
        if (!existingList.some(d => d.toLowerCase() === trimmedDesig.toLowerCase())) {
          await api.post('/hr/designations', { role: form.role || 'General / Clinical Staff', designation: trimmedDesig }).catch(() => {});
        }
      }

      if (editId) {
        // Build ordered unique departments array: [Primary Home Unit, ...Additional Cross-Posted Units]
        const combinedDeptIds = form.departmentId
          ? Array.from(new Set([form.departmentId, ...form.additionalDepartmentIds.filter(id => id && id !== form.departmentId)]))
          : undefined;
        // Update existing
        await api.put(`/users/${editId}`, {
          email:         form.email,
          firstName:     form.firstName,
          lastName:      form.lastName,
          designation:   form.designation,
          specialization: form.specialization,
          licenseNumber: form.licenseNumber,
          isActive:      form.status === 'Active',
          roles:         form.roleId ? [form.roleId] : undefined,
          departments:   combinedDeptIds,
          isRotational:  Boolean(form.isRotational),
          employeeId:    form.employeeId,
        });
        enqueueSnackbar('Staff record updated successfully', { variant: 'success' });
      } else {
        // Create new user + staff + account
        const userRole = ROLE_ENUM_MAP[form.role] || 'STAFF';
        const normalize = (s: string) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');

        // Resolve roleId from roles list
        let resolvedRoleId = form.roleId;
        if (!resolvedRoleId && roles.length > 0) {
          const matched = roles.find(r => normalize(r.name) === normalize(form.role));
          resolvedRoleId = matched?.id || roles[0].id;
        }

        // Resolve departmentId + additional cross-posted units
        let resolvedDeptId = form.departmentId;
        if (!resolvedDeptId && departments.length > 0) {
          resolvedDeptId = departments[0].id;
        }
        const combinedDeptIds = Array.from(
          new Set([resolvedDeptId, ...form.additionalDepartmentIds.filter(id => id && id !== resolvedDeptId)].filter(Boolean))
        );

        await api.post('/users', {
          username:    form.employeeId,        // Staff ID = username
          email:       form.email,
          password:    form.employeeId,        // Staff ID = temporary password
          role:        userRole,
          roles:       [resolvedRoleId],
          departments: combinedDeptIds,
          isRotational: Boolean(form.isRotational),
          firstName:   form.firstName,
          lastName:    form.lastName,
          employeeId:  form.employeeId,
        });

        enqueueSnackbar(
          `✅ Staff registered! Username: ${form.employeeId} | Temp Password: ${form.employeeId}`,
          { variant: 'success', autoHideDuration: 7000 }
        );
      }

      setOpen(false);
      await loadStaff();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to save staff';
      enqueueSnackbar(msg, { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // ── Delete / deactivate ───────────────────────────────────────────────
  const handleDelete = async (id: string) => {
    try {
      await api.put(`/users/${id}`, { isActive: false, email: staffList.find(s => s.id === id)?.email || '' });
      enqueueSnackbar('Staff account deactivated', { variant: 'warning' });
      setDeleteConfirm(null);
      await loadStaff();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to deactivate', { variant: 'error' });
    }
  };

  // Super-admin check via auth context
  const isSuperAdmin = authUser?.role === 'SUPER_ADMIN' || authUser?.roles?.includes('SUPER_ADMIN');

  return (
    <Box>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={800}>Staff Management</Typography>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            Onboard staff, assign roles &amp; automatically create login accounts
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Tooltip title="Refresh staff list">
            <IconButton onClick={loadStaff} disabled={loading}>
              <Refresh />
            </IconButton>
          </Tooltip>
          <Button variant="contained" startIcon={<PersonAdd />} onClick={() => handleOpen()}
            sx={{ background: 'linear-gradient(135deg, #3b5bdb 0%, #6741d9 100%)' }}>
            Onboard &amp; Register Staff
          </Button>
        </Stack>
      </Box>

      {/* Summary cards */}
      <Grid container spacing={2} mb={3}>
        {summaryStats.map(s => (
          <Grid item xs={6} sm={3} key={s.label}>
            <Card sx={{ boxShadow: '0 4px 20px rgba(0,0,0,0.06)', border: 'none' }}>
              <CardContent sx={{ p: 2, textAlign: 'center' }}>
                <Typography variant="h4" fontWeight={800} color={s.color}>{s.value}</Typography>
                <Typography variant="caption" color="text.secondary" fontWeight={500}>{s.label}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Pending Staff Rotations (Deputy/Unit Head Requests Awaiting Matron / Unit Lead Approval) */}
      {rotations.filter(r => r.status === 'PENDING_MATRON_APPROVAL').length > 0 && (
        <Card sx={{ mb: 3, border: '1px solid #f59e0b', bgcolor: '#fffbeb', borderRadius: 2.5 }}>
          <CardContent sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.25} flexWrap="wrap" gap={1}>
              <Stack direction="row" spacing={1} alignItems="center">
                <SwapHoriz sx={{ color: '#b45309' }} />
                <Typography variant="subtitle1" fontWeight={800} color="#92400e">
                  Pending Staff Ward Rotations Awaiting Matron / Unit Lead Approval ({rotations.filter(r => r.status === 'PENDING_MATRON_APPROVAL').length})
                </Typography>
              </Stack>
              <Chip label="2-Step Approval Active" size="small" color="warning" sx={{ fontWeight: 700 }} />
            </Stack>
            <Stack spacing={1}>
              {rotations.filter(r => r.status === 'PENDING_MATRON_APPROVAL').map(rot => (
                <Paper key={rot.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', borderColor: '#fde68a' }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
                    <Box>
                      <Typography variant="body2" fontWeight={800}>
                        {rot.staffName} <Chip label={rot.staffRole || 'Staff'} size="small" sx={{ ml: 0.5, height: 18, fontSize: '0.64rem' }} />
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        <strong>{rot.fromDepartmentName || 'Current Unit'}</strong> → <strong>{rot.toDepartmentName}</strong> · Effective: <strong>{rot.effectiveDate}</strong> · Requested by {rot.requestedByName}
                        {rot.reason ? ` · "${rot.reason}"` : ''}
                      </Typography>
                    </Box>
                    {canApproveRotations ? (
                      <Stack direction="row" spacing={1}>
                        <Button size="small" variant="contained" color="success" onClick={() => handleApproveRotation(rot.id)} sx={{ textTransform: 'none', fontWeight: 700 }}>
                          Approve &amp; Auto-Map Supervisor
                        </Button>
                        <Button size="small" variant="outlined" color="error" onClick={() => handleRejectRotation(rot.id)} sx={{ textTransform: 'none', fontWeight: 700 }}>
                          Reject
                        </Button>
                      </Stack>
                    ) : (
                      <Chip label="Awaiting Matron / Unit Lead" size="small" color="warning" variant="outlined" sx={{ fontWeight: 700 }} />
                    )}
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Table */}
      <Card sx={{ boxShadow: '0 4px 24px rgba(0,0,0,0.07)', border: 'none' }}>
        <CardContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="h6" fontWeight={700}>All Staff Accounts</Typography>
            <TextField
              placeholder="Search by name, role, ID…"
              size="small"
              value={search}
              onChange={e => setSearch(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><Search sx={{ fontSize: 18 }} /></InputAdornment> }}
              sx={{ width: 280 }}
            />
          </Box>

          {loading ? (
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <CircularProgress size={40} />
              <Typography variant="body2" color="text.secondary" mt={2}>Loading staff…</Typography>
            </Box>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow sx={{ '& th': { fontWeight: 700, fontSize: '0.78rem', textTransform: 'uppercase', color: 'text.secondary' } }}>
                    <TableCell>Staff</TableCell>
                    <TableCell>Staff ID</TableCell>
                    <TableCell>Role</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell>Contact</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                        No staff records found
                      </TableCell>
                    </TableRow>
                  ) : filtered.map(s => (
                    <TableRow key={s.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                          <Avatar
                            sx={{
                              width: 38, height: 38, fontSize: '0.8rem', fontWeight: 700,
                              bgcolor: alpha(roleColorFor(s.roles[0]?.name || s.role), 0.15),
                              color: roleColorFor(s.roles[0]?.name || s.role),
                            }}
                          >
                            {`${s.firstName[0] || ''}${s.lastName[0] || ''}`}
                          </Avatar>
                          <Box>
                            <Typography variant="body2" fontWeight={600}>{s.firstName} {s.lastName}</Typography>
                            <Typography variant="caption" color="text.secondary">{s.email}</Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={s.employeeId || '—'}
                          size="small"
                          icon={<BadgeIcon sx={{ fontSize: '14px !important' }} />}
                          sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.72rem', bgcolor: 'action.hover' }}
                        />
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={s.roles[0]?.name ? roleLabel(s.roles[0].name) : roleLabel(s.role)}
                          size="small"
                          sx={{ 
                            bgcolor: alpha(roleColorFor(s.roles[0]?.name || s.role), 0.12), 
                            color: roleColorFor(s.roles[0]?.name || s.role), 
                            fontWeight: 600 
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Stack spacing={0.5} alignItems="flex-start">
                          <Typography variant="body2" fontWeight={600}>{s.departments[0]?.name || '—'}</Typography>
                          {(s.departments.length > 1 || s.isRotational) && (
                            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                              {s.departments.slice(1).map(d => (
                                <Chip key={d.id} label={`+ ${d.name}`} size="small" variant="outlined" color="primary" sx={{ height: 19, fontSize: '0.64rem', fontWeight: 700 }} />
                              ))}
                              {s.isRotational && (
                                <Chip label="Rotational (All Wards)" size="small" sx={{ height: 19, fontSize: '0.64rem', fontWeight: 800, bgcolor: '#ccfbf1', color: '#0f766e' }} />
                              )}
                            </Stack>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Stack spacing={0.3}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Email sx={{ fontSize: 13, color: 'text.secondary' }} />
                            <Typography variant="caption">{s.email}</Typography>
                          </Box>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={s.isActive ? 'Active' : 'Inactive'}
                          size="small"
                          color={s.isActive ? 'success' : 'default'}
                          sx={{ fontWeight: 600 }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Rotate / Transfer Posting (Auto-updates Supervisor on Matron approval)">
                          <IconButton
                            size="small"
                            onClick={() => {
                              setRotateTarget(s);
                              setRotateDeptId('');
                              setRotateEffectiveDate(new Date().toISOString().split('T')[0]);
                              setRotateReason('');
                            }}
                            sx={{ color: '#0f766e' }}
                          >
                            <SwapHoriz fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Edit staff">
                          <IconButton size="small" onClick={() => handleOpen(s)} sx={{ color: 'primary.main' }}>
                            <Edit fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Deactivate account">
                          <IconButton size="small" onClick={() => setDeleteConfirm(s.id)} sx={{ color: 'error.main' }}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* ─── Onboard / Edit Dialog ─────────────────────────────────────────── */}
      <Dialog
        open={open}
        onClose={() => !saving && setOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}
      >
        {/* Dialog Header */}
        <Box sx={{
          background: 'linear-gradient(135deg, #3b5bdb 0%, #6741d9 100%)',
          px: 3, py: 2.5,
          display: 'flex', alignItems: 'center', gap: 2,
        }}>
          {editId ? <Edit sx={{ color: '#fff' }} /> : <PersonAdd sx={{ color: '#fff' }} />}
          <Box>
            <Typography variant="h6" fontWeight={700} color="#fff">
              {editId ? 'Edit Staff Member' : 'Onboard & Register Staff'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
              {editId ? 'Update staff record and account settings' : 'Create staff record + system login account automatically'}
            </Typography>
          </Box>
        </Box>

        {/* Tabs */}
        <Tabs
          value={tabIdx}
          onChange={(_, v) => setTabIdx(v)}
          sx={{ px: 3, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
        >
          <Tab icon={<BadgeIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Identity" />
          <Tab icon={<Assignment sx={{ fontSize: 18 }} />} iconPosition="start" label="Role & Access" />
          {!editId && <Tab icon={<Lock sx={{ fontSize: 18 }} />} iconPosition="start" label="Account" />}
        </Tabs>

        <DialogContent sx={{ pt: 3 }}>
          {/* ── TAB 0: Identity ─────────────────────────────────────────── */}
          {tabIdx === 0 && (
            <Grid container spacing={2.5}>
              {/* Staff ID */}
              <Grid item xs={12}>
                <Alert
                  severity="info"
                  icon={<BadgeIcon />}
                  sx={{ mb: 0.5, '& .MuiAlert-message': { width: '100%' } }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                    <Box>
                      <Typography variant="body2" fontWeight={700}>
                        Staff ID (auto-generated from Settings format)
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {editId ? 'You can edit this ID if no clinical records are linked.' : 'This ID will also be the login username and temporary password.'}
                      </Typography>
                    </Box>
                    {!editId && (
                      <Button size="small" variant="outlined" startIcon={<Refresh />}
                        onClick={async () => { await fetchNextId(); setForm(p => ({ ...p, employeeId: nextId })); }}>
                        Refresh ID
                      </Button>
                    )}
                  </Box>
                </Alert>
                <TextField
                  label="Staff ID / Employee ID"
                  fullWidth
                  value={form.employeeId}
                  onChange={e => setForm(p => ({ ...p, employeeId: e.target.value.toUpperCase() }))}
                  InputProps={{
                    readOnly: !editId && !!nextId,
                    startAdornment: <InputAdornment position="start"><BadgeIcon color="primary" /></InputAdornment>,
                    sx: { fontFamily: 'monospace', fontWeight: 700, fontSize: '1.1rem' },
                  }}
                  sx={{ mt: 1 }}
                  helperText={editId ? 'Editing the Staff ID updates only the identifier (ensure no active clinical data references it)' : `Auto-generated — configure format in Settings → Staff ID Format`}
                />
              </Grid>

              {/* Name */}
              <Grid item xs={12} sm={6}>
                <TextField
                  label="First Name *"
                  fullWidth
                  value={form.firstName}
                  onChange={e => setForm(p => ({ ...p, firstName: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Last Name *"
                  fullWidth
                  value={form.lastName}
                  onChange={e => setForm(p => ({ ...p, lastName: e.target.value }))}
                />
              </Grid>

              {/* Contact */}
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Email Address *"
                  type="email"
                  fullWidth
                  value={form.email}
                  onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Email sx={{ fontSize: 18 }} /></InputAdornment> }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Phone Number"
                  fullWidth
                  value={form.phone}
                  onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Phone sx={{ fontSize: 18 }} /></InputAdornment> }}
                />
              </Grid>

              {/* Professional */}
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  freeSolo
                  options={dynamicPortfolioMap[form.role] || PORTFOLIO_MAP[form.role] || [
                    'Senior Consultant',
                    'Consultant Specialist',
                    'Senior Medical Officer',
                    'Medical Officer',
                    'Chief Specialist',
                    'Senior Specialist',
                    'Specialist',
                  ]}
                  value={form.designation}
                  onInputChange={(_, val) => setForm(p => ({ ...p, designation: val }))}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={`Portfolio / Rank (${form.role || 'Staff'})`}
                      placeholder="Choose or type a new designation..."
                      helperText="Type any missing designation — it can be saved inline to the master list"
                      fullWidth
                    />
                  )}
                />
                {form.designation.trim().length >= 2 &&
                  !(dynamicPortfolioMap[form.role] || PORTFOLIO_MAP[form.role] || []).some(
                    d => d.toLowerCase() === form.designation.trim().toLowerCase()
                  ) && (
                    <Button
                      size="small"
                      startIcon={<Add />}
                      onClick={() => handleAddCustomDesignation(form.designation, form.role)}
                      sx={{ mt: 0.5, textTransform: 'none', fontWeight: 700, fontSize: '0.75rem' }}
                    >
                      Save "{form.designation.trim()}" to {form.role || 'Staff'} Designations
                    </Button>
                  )}
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Specialization"
                  fullWidth
                  placeholder="e.g. Cardiology"
                  value={form.specialization}
                  onChange={e => setForm(p => ({ ...p, specialization: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="License Number"
                  fullWidth
                  placeholder="e.g. MDCN-L-44910"
                  value={form.licenseNumber}
                  onChange={e => setForm(p => ({ ...p, licenseNumber: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Salary (₦)"
                  fullWidth
                  type="number"
                  value={form.salary}
                  onChange={e => setForm(p => ({ ...p, salary: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Join Date"
                  type="date"
                  fullWidth
                  value={form.joinDate}
                  onChange={e => setForm(p => ({ ...p, joinDate: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select label="Status" fullWidth value={form.status}
                  onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
                  {STATUS_OPTIONS.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
              </Grid>
            </Grid>
          )}

          {/* ── TAB 1: Role & Module Access ──────────────────────────────── */}
          {tabIdx === 1 && (
            <Grid container spacing={2.5}>
              {/* Role selection */}
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Job Role *"
                  fullWidth
                  value={form.role}
                  onChange={e => handleRoleChange(e.target.value)}
                >
                  {STAFF_ROLES.map(r => (
                    <MenuItem key={r} value={r}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: roleColor[r] || '#64748b' }} />
                        {r}
                      </Box>
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>

              {/* Primary Home Department */}
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Primary Home Unit / Department *"
                  fullWidth
                  value={form.departmentId}
                  onChange={e => setForm(p => ({ ...p, departmentId: e.target.value }))}
                  helperText="Determines primary HR / Timesheet / Leave supervisor"
                >
                  {departments.map(d => (
                    <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>

              {/* Additional / Cross-Posted Units (Multi-Unit Coverage) */}
              <Grid item xs={12}>
                <Autocomplete
                  multiple
                  options={departments.filter(d => d.id !== form.departmentId)}
                  getOptionLabel={(opt) => opt.name}
                  value={departments.filter(d => form.additionalDepartmentIds.includes(d.id))}
                  onChange={(_, selected) =>
                    setForm(p => ({ ...p, additionalDepartmentIds: selected.map(d => d.id) }))
                  }
                  renderTags={(value, getTagProps) =>
                    value.map((opt, idx) => (
                      <Chip
                        {...getTagProps({ index: idx })}
                        key={opt.id}
                        label={opt.name}
                        size="small"
                        color="primary"
                        variant="outlined"
                        sx={{ fontWeight: 700 }}
                      />
                    ))
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Additional / Cross-Posted Units (Optional Multi-Unit Coverage)"
                      placeholder="e.g. TB-DOTS, Blood Bank, Accident & Emergency..."
                      helperText="Unlocks these extra clinical units in the staff member's sidebar while preserving their primary role and supervisor."
                    />
                  )}
                />
              </Grid>

              {/* Rotational / Float Pool Toggle */}
              <Grid item xs={12}>
                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: form.isRotational ? '#f0fdfa' : '#f8fafc', borderColor: form.isRotational ? '#0f766e' : '#e2e8f0' }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={form.isRotational}
                        onChange={e => setForm(p => ({ ...p, isRotational: e.target.checked }))}
                        color="primary"
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body2" fontWeight={700}>
                          Rotational / Float Pool Staff (All Inpatient Wards)
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          For rotating nurses/clinicians who move across Medical, Surgical, Paediatric, Private &amp; Emergency wards — keeps all IPD wards unlocked while Duty Roster tracks their active shift station.
                        </Typography>
                      </Box>
                    }
                  />
                </Paper>
              </Grid>

              {/* System role */}
              <Grid item xs={12}>
                <TextField
                  select
                  label="System Role (from Roles DB)"
                  fullWidth
                  value={form.roleId}
                  onChange={e => setForm(p => ({ ...p, roleId: e.target.value }))}
                  helperText="The actual RBAC role assigned in the system. Defaults to job role match."
                >
                  {roles.map(r => (
                    <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>

              {/* Module access */}
              <Grid item xs={12}>
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Group color="primary" sx={{ fontSize: 20 }} />
                      <Typography variant="subtitle2" fontWeight={700}>Module Access</Typography>
                      <Chip label={`${form.modules.length} / ${ALL_MODULES.length}`} size="small" color="primary" />
                    </Box>
                    {(isSuperAdmin || !editId) && (
                      <Stack direction="row" spacing={1}>
                        <Button size="small" onClick={() => setForm(p => ({ ...p, modules: ALL_MODULES }))}>
                          Select All
                        </Button>
                        <Button size="small" color="inherit" onClick={() => setForm(p => ({ ...p, modules: [] }))}>
                          Clear
                        </Button>
                        {form.role && (
                          <Button size="small" color="primary" variant="outlined"
                            onClick={() => setForm(p => ({ ...p, modules: ROLE_MODULES[p.role] || [] }))}>
                            Reset to Role Defaults
                          </Button>
                        )}
                      </Stack>
                    )}
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                    {form.role
                      ? `Default modules for ${form.role} are pre-selected. ${isSuperAdmin ? 'As Super Admin, you can modify any module access.' : 'Contact Super Admin to adjust module access.'}`
                      : 'Select a job role to auto-populate default module access.'}
                  </Typography>
                  <Grid container spacing={0.5}>
                    {ALL_MODULES.map(mod => {
                      const isDefault = form.role ? (ROLE_MODULES[form.role] || []).includes(mod) : false;
                      const checked = form.modules.includes(mod);
                      return (
                        <Grid item xs={6} sm={4} md={3} key={mod}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                size="small"
                                checked={checked}
                                disabled={!isSuperAdmin && !isDefault && editId != null}
                                onChange={e => {
                                  setForm(p => ({
                                    ...p,
                                    modules: e.target.checked
                                      ? [...p.modules, mod]
                                      : p.modules.filter(m => m !== mod),
                                  }));
                                }}
                                sx={{ p: 0.5 }}
                              />
                            }
                            label={
                              <Typography variant="caption" sx={{
                                fontWeight: isDefault ? 600 : 400,
                                color: isDefault ? 'text.primary' : 'text.secondary',
                              }}>
                                {mod}
                              </Typography>
                            }
                            sx={{ m: 0, p: 0.5, borderRadius: 1,
                              bgcolor: checked ? alpha('#3b5bdb', 0.06) : 'transparent',
                              '&:hover': { bgcolor: 'action.hover' },
                            }}
                          />
                        </Grid>
                      );
                    })}
                  </Grid>
                </Paper>
              </Grid>
            </Grid>
          )}

          {/* ── TAB 2: Account (create only) ──────────────────────────── */}
          {tabIdx === 2 && !editId && (
            <Stack spacing={3}>
              <Alert severity="success" icon={<CheckCircle />}>
                <Typography variant="body2" fontWeight={700}>Account will be created automatically</Typography>
                <Typography variant="caption">
                  A system login account will be created simultaneously with the staff record.
                  The staff member will be prompted to change their password on first login.
                </Typography>
              </Alert>

              <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, bgcolor: 'action.hover' }}>
                <Typography variant="subtitle2" fontWeight={700} mb={2} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Lock color="primary" sx={{ fontSize: 18 }} />
                  Auto-Generated Login Credentials
                </Typography>

                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <TextField
                      label="Username"
                      fullWidth
                      value={form.employeeId}
                      InputProps={{
                        readOnly: true,
                        startAdornment: <InputAdornment position="start"><BadgeIcon color="primary" /></InputAdornment>,
                        sx: { fontFamily: 'monospace', fontWeight: 700 },
                      }}
                    />
                  </Grid>
                  <Grid item xs={12}>
                    <TextField
                      label="Temporary Password"
                      fullWidth
                      type={showPassword ? 'text' : 'password'}
                      value={form.employeeId}
                      InputProps={{
                        readOnly: true,
                        startAdornment: <InputAdornment position="start"><Lock color="warning" /></InputAdornment>,
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton size="small" onClick={() => setShowPassword(p => !p)}>
                              {showPassword ? <VisibilityOff /> : <Visibility />}
                            </IconButton>
                          </InputAdornment>
                        ),
                        sx: { fontFamily: 'monospace', fontWeight: 700 },
                      }}
                    />
                  </Grid>
                </Grid>

                <Alert severity="warning" sx={{ mt: 2 }}>
                  <Typography variant="caption">
                    Both the <strong>username</strong> and <strong>temporary password</strong> are set to the Staff ID:{' '}
                    <strong style={{ fontFamily: 'monospace' }}>{form.employeeId}</strong>.
                    The staff member <strong>must</strong> change their password on first login.
                  </Typography>
                </Alert>
              </Paper>

              <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2 }}>
                <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <AdminPanelSettings color="primary" sx={{ fontSize: 18 }} />
                  Account Summary
                </Typography>
                <Stack spacing={1}>
                  {[
                    { label: 'Full Name', value: `${form.firstName} ${form.lastName}` },
                    { label: 'Role', value: form.role },
                    { label: 'Username', value: form.employeeId, mono: true },
                    { label: 'Temp Password', value: form.employeeId, mono: true },
                    { label: 'Modules', value: `${form.modules.length} modules assigned` },
                    { label: 'First Login', value: 'Password change required ✓' },
                  ].map(row => (
                    <Box key={row.label} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="caption" color="text.secondary">{row.label}</Typography>
                      <Typography variant="caption" fontWeight={600}
                        sx={row.mono ? { fontFamily: 'monospace', bgcolor: 'action.selected', px: 1, borderRadius: 0.5 } : {}}>
                        {row.value}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Paper>
            </Stack>
          )}
        </DialogContent>

        {/* Tab navigation footer */}
        <Box sx={{ px: 3, py: 1.5, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Button
              onClick={() => !saving && setOpen(false)}
              color="inherit"
              disabled={saving}
            >
              Cancel
            </Button>
            <Stack direction="row" spacing={1}>
              {tabIdx > 0 && (
                <Button variant="outlined" onClick={() => setTabIdx(t => t - 1)}>← Back</Button>
              )}
              {tabIdx < (editId ? 1 : 2) ? (
                <Button
                  variant="contained"
                  onClick={() => setTabIdx(t => t + 1)}
                  disabled={tabIdx === 0 && (!form.firstName || !form.lastName || !form.email || !form.employeeId)}
                  sx={{ background: 'linear-gradient(135deg, #3b5bdb 0%, #6741d9 100%)' }}
                >
                  Next →
                </Button>
              ) : (
                <Button
                  variant="contained"
                  onClick={handleSave}
                  disabled={saving || !form.firstName || !form.lastName || !form.role || !form.email || !form.employeeId}
                  startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
                  sx={{ background: 'linear-gradient(135deg, #2f9e44 0%, #0ca678 100%)' }}
                >
                  {saving ? 'Saving…' : editId ? 'Update Staff' : 'Register Staff & Create Account'}
                </Button>
              )}
            </Stack>
          </Box>
        </Box>
      </Dialog>

      {/* Rotate / Transfer Posting Dialog */}
      <Dialog open={!!rotateTarget} onClose={() => !submittingRotation && setRotateTarget(null)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <SwapHoriz color="primary" />
          Rotate / Transfer Staff Posting — {rotateTarget ? `${rotateTarget.firstName} ${rotateTarget.lastName}` : ''}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} mt={0.5}>
            <Alert severity={canApproveRotations ? 'success' : 'info'} sx={{ borderRadius: 2 }}>
              {canApproveRotations
                ? 'As Matron / Nursing Unit Lead / Admin, this rotation will take effect immediately, update the Primary Unit, record Posting History, and auto-map the Primary Supervisor to the new unit head.'
                : 'As Deputy Unit Lead / Ward Head, this rotation will be submitted to the Matron / Nursing Unit Lead for final approval before taking effect.'}
            </Alert>
            <TextField
              label="Current Primary Unit"
              size="small"
              fullWidth
              value={rotateTarget?.departments?.[0]?.name || 'Unassigned'}
              InputProps={{ readOnly: true }}
            />
            <TextField
              select
              label="Target Unit / Ward *"
              size="small"
              fullWidth
              value={rotateDeptId}
              onChange={e => setRotateDeptId(e.target.value)}
            >
              {departments
                .filter(d => d.id !== rotateTarget?.departments?.[0]?.id)
                .map(d => (
                  <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                ))}
            </TextField>
            <TextField
              label="Effective Date *"
              type="date"
              size="small"
              fullWidth
              value={rotateEffectiveDate}
              onChange={e => setRotateEffectiveDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="Reason / Rotation Notes"
              size="small"
              fullWidth
              multiline
              rows={2}
              placeholder="e.g. Monthly nursing ward rotation from Maternity to Medical Ward..."
              value={rotateReason}
              onChange={e => setRotateReason(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setRotateTarget(null)} disabled={submittingRotation}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSubmitRotation}
            disabled={submittingRotation || !rotateDeptId}
            sx={{ fontWeight: 800, textTransform: 'none' }}
          >
            {submittingRotation
              ? 'Processing…'
              : canApproveRotations
              ? 'Approve & Rotate Now'
              : 'Submit for Matron Approval'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Deactivate confirm dialog */}
      <Dialog open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={700}>Deactivate Staff Account?</DialogTitle>
        <DialogContent>
          <Typography>
            This will deactivate the staff member's system account. They will no longer be able to log in.
            Their records and data will be preserved.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDeleteConfirm(null)} color="inherit">Cancel</Button>
          <Button onClick={() => deleteConfirm && handleDelete(deleteConfirm)} color="error" variant="contained">
            Deactivate
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Staff;
