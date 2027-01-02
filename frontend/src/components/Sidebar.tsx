import { useState, useEffect, useRef } from 'react';
import { assetUrl } from '../utils/assetUrl';
import { api } from '../services/api';
import {
  Box, List, ListItemButton, ListItemIcon, ListItemText,
  Typography, Divider, Avatar, Collapse, Drawer, IconButton, Button,
  useTheme, useMediaQuery, Tooltip,
} from '@mui/material';
import {
  Dashboard, People, CalendarToday, LocalHospital, LocalPharmacy,
  Receipt, Settings, Science, Bloodtype, DirectionsCar, Work,
  Assessment, ExpandLess, ExpandMore, MedicalServices,
  Biotech, CameraAlt, HowToReg, BeachAccess, Event,
  Extension, AccountBalanceWallet, AccountBalance, Bed, Mail, Shield, Business, HistoryEdu, Portrait,
  VideoCall, ChildCare, Inventory, Handyman, ContactPhone, FolderZip, SevereCold, AccessibilityNew, Policy, Timeline, PregnantWoman, VolunteerActivism, Assignment, Queue, MenuBook,
  Warehouse, LocalShipping, RequestQuote, Payment, CreditCard, Analytics,
  SettingsInputComponent, LocalGasStation, BarChart, AccessTime, LocalAtm, PlusOne, AutoGraph, NotificationsActive, TrendingUp, BabyChangingStation, CalendarMonth, DateRange, Description, PersonalVideo, Speed,
  Healing, AutoAwesome, MonitorHeart, Person, CallMade, Close, RateReview, Hotel, Sensors, AccountTree,
  Gavel, WorkHistory, RemoveRedEye, Palette, CloudSync, SyncAlt, CloudDownload,
  HealthAndSafety, Vaccines, Coronavirus, Masks, BugReport, SwapHoriz, Storage, Logout,
} from '@mui/icons-material';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { alpha } from '@mui/material/styles';
import { useAuth } from '../contexts/AuthContext';
import ActiveDutySessionCard from './ActiveDutySessionCard';
import TerkAgeFooter from './TerkAgeFooter';
import {
  isUserLabStaff, LAB_DESIGNATIONS,
  isUserPharmacyStaff, PHARMACY_DESIGNATIONS,
  isUserMorticianStaff, MORTICIAN_DESIGNATIONS,
  isUserRadiologyStaff, RADIOLOGY_DESIGNATIONS,
  isUserPhysioStaff, PHYSIOTHERAPY_DESIGNATIONS,
  isUserCashierStaff, CASHIER_DESIGNATIONS,
  isUserFinanceStaff, FINANCE_DESIGNATIONS,
  isUserInsuranceStaff, INSURANCE_DESIGNATIONS,
  isUserAuditorStaff, AUDITOR_DESIGNATIONS,
} from '../utils/roleUtils';

const PRIMARY = '#3b5bdb';

interface SubSubNavItem {
  text: string;
  path: string;
  adminOnly?: boolean;
}

interface SubNavItem {
  text: string;
  icon: JSX.Element;
  path: string;
  moduleKey?: string;
  children?: SubSubNavItem[];
}

interface NavItem {
  text: string;
  icon: JSX.Element;
  path: string;
  permission?: string;
  badge?: number | string;
  allowedDesignations?: string[];
  moduleKey?: string; // Links NavItem to HospitalConfig
  children?: SubNavItem[];
}

interface NavSection {
  label: string;
  items: NavItem[];
}
type NavGroup = NavSection;

export const SIDEBAR_W = 275;

export interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  collapsed?: boolean;
  onAllowedPathsChange?: (paths: string[]) => void;
}

export function Sidebar({ mobileOpen = false, onMobileClose, collapsed = false, onAllowedPathsChange }: SidebarProps) {
  const theme = useTheme();
  const lastReportedPathsKeyRef = useRef<string>('');
  const latestPathsRef = useRef<string[]>([]);
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { pathname } = useLocation();
  const { user, checkPermission, logout } = useAuth();
  const userDesignation = user?.designation || '';
  const userRole = user?.role || '';
  const isSuperAdmin = userRole === 'SUPER_ADMIN' || user?.roles?.includes('SUPER_ADMIN') || userRole?.toUpperCase() === 'SUPER_ADMIN';
  const isHospitalAdmin = !isSuperAdmin && (userRole === 'ADMIN' || user?.roles?.includes('ADMIN') || (userDesignation || '').toLowerCase().includes('admin'));
  const isPharmacist = isSuperAdmin || isUserPharmacyStaff(user);
  const isPurePharmacyStaff = !isSuperAdmin && !isHospitalAdmin && isUserPharmacyStaff(user);
  const isLabStaff = isSuperAdmin || isUserLabStaff(user);
  const isMortician = isSuperAdmin || isUserMorticianStaff(user);
  const isPureMorticianStaff = !isSuperAdmin && !isHospitalAdmin && isUserMorticianStaff(user);
  const isRadiologist = isSuperAdmin || isUserRadiologyStaff(user);
  const isPureRadiologyStaff = !isSuperAdmin && !isHospitalAdmin && isUserRadiologyStaff(user);
  const isPhysio = isSuperAdmin || isUserPhysioStaff(user);
  const isPurePhysioStaff = !isSuperAdmin && !isHospitalAdmin && isUserPhysioStaff(user);
  const isCashier = isSuperAdmin || isUserCashierStaff(user);
  const isPureCashierStaff = !isSuperAdmin && !isHospitalAdmin && isUserCashierStaff(user);
  const isAuditorStaff = isSuperAdmin || isUserAuditorStaff(user);
  const isPureAuditorStaff = !isSuperAdmin && !isHospitalAdmin && isUserAuditorStaff(user);
  // Auditors are NOT included in isFinanceStaff so the operational finance block doesn't grant them broad access
  const isFinanceStaff = isSuperAdmin || (isUserFinanceStaff(user) && !isPureAuditorStaff);
  const isPureFinanceStaff = !isSuperAdmin && !isHospitalAdmin && isUserFinanceStaff(user) && !isPureAuditorStaff;
  const isInsuranceStaff = isSuperAdmin || isUserInsuranceStaff(user);
  const isPureInsuranceStaff = !isSuperAdmin && !isHospitalAdmin && isUserInsuranceStaff(user);

  const [hospitalName, setHospitalName] = useState(() => localStorage.getItem('app_hospital_name') || 'Faith Foundation');
  const [hospitalSubtitle, setHospitalSubtitle] = useState(() => localStorage.getItem('app_hospital_subtitle') || 'Mission Hospital');

  useEffect(() => {
    const loadHospitalInfo = async () => {
      try {
        const res = await api.get('/config/public-info');
        if (res.data?.success) {
          if (res.data.hospitalName) {
            setHospitalName(res.data.hospitalName);
            localStorage.setItem('app_hospital_name', res.data.hospitalName);
          }
          if (res.data.hospitalSubtitle) {
            setHospitalSubtitle(res.data.hospitalSubtitle);
            localStorage.setItem('app_hospital_subtitle', res.data.hospitalSubtitle);
          }
        }
      } catch (err) {
        // Fallback to localStorage
      }
    };
    loadHospitalInfo();

    const handleUpdate = () => {
      const savedName = localStorage.getItem('app_hospital_name');
      const savedSub = localStorage.getItem('app_hospital_subtitle');
      if (savedName) setHospitalName(savedName);
      if (savedSub) setHospitalSubtitle(savedSub);
      loadHospitalInfo();
    };

    window.addEventListener('hospital-config-updated', handleUpdate);
    return () => window.removeEventListener('hospital-config-updated', handleUpdate);
  }, []);

  const [config, setConfig] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({
    Main: true, Clinical: true, 'Finance & HR': true, Admin: true, Management: true,
  });
  const [openSubItems, setOpenSubItems] = useState<Record<string, boolean>>({
    'Specialty Disease Clinics': true,
    'Pharmacy Inventory': true,
    'Inventory & Warehouse Master': true,
    'Sourcing & Procurement': false,
    'Logistics & Replenishment': false,
    'Governance, Risk & BI': false,
    'Internal Banking': true,
    'Billing': true,
    'Billing & Internal Banking': true,
    'Charge Master Catalogue': true,
    'Cashier Operations': false,
    'Insurance & Claims': false,
    'Revenue Analytics & BI': false,
    'Patient E-Wallet Accounts': false,
    'Assets & Biomedical': true,
    'Asset Register & Specs': true,
    'PM, Breakdowns & Calibrations': false,
    'Facilities, Power & Fleet': false,
    'Depreciation & BI Analytics': false,
    'Staff Management': true,
    'Employee Records & Credentialing': true,
    'Attendance, Roster & Leave': false,
    'Payroll, Performance & CPD': false,
    'Governance & HR Risk BI': false,
    'Pharmacy Dispensary': true,
    'Laboratory': true,
    'Nursing Workspace': true,
    'Radiology': true,
    'Blood Bank': true,
    'Operating Theatre': true,
    'Intensive Care (ICU)': true,
    'Accident & Emergency': true,
    'Maternity & Postnatal Ward': true,
    'Physiotherapy & Rehab': true,
    'Mortuary & Funeral': true,
    'Insurance HMO': true,
    'Finance Management': true,
    'Financial Ledger': true,
    'Budgets & Cost Centres': true,
    'Assets, Grants & Taxes': true,
    'Security IAM': true,
    'System Architecture': true,
    'Reports': true,
    'Enterprise Analytics': true,
    'Messages': true,
    'Workforce & Roster': true,
    'Timesheet': true,
    'Bishop Module': true,
    "Bishop's Desk": true,
  });

  const toggle = (label: string) =>
    setOpen(prev => ({ ...prev, [label]: !prev[label] }));

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const res = await api.get('/config/modules');
        const data = res.data;
        if (data?.success && Array.isArray(data.data)) {
          const cfgObj: Record<string, boolean> = {};
          data.data.forEach((mod: any) => {
            cfgObj[mod.moduleKey] = mod.isActive;
          });
          setConfig(cfgObj);
        }
      } catch (err) {
        console.error('Failed to load config', err);
      }
    };
    fetchConfig();

    const handleConfigUpdate = (e: any) => {
      if (e.detail?.moduleKey) {
        setConfig(prev => ({ ...prev, [e.detail.moduleKey]: e.detail.isActive }));
      } else {
        fetchConfig();
      }
    };
    window.addEventListener('hospital-config-updated', handleConfigUpdate);
    return () => window.removeEventListener('hospital-config-updated', handleConfigUpdate);
  }, []);

  // Check if current logged-in user is a supervisor with subordinates in /staff/hierarchy
  const [hasSubordinates, setHasSubordinates] = useState<boolean>(false);
  useEffect(() => {
    const checkSupervisor = async () => {
      if (!user) return;
      try {
        const res = await api.get('/hr/supervisors/mapping');
        if (res.data?.success && res.data.data?.staff) {
          const staff = res.data.data.staff || [];
          const currentEmpId = (user as any).employeeId || (user as any).staffId || user.id;
          const currentFullName = `${user.firstName || ''} ${user.lastName || ''}`.trim().toLowerCase();
          const hasSubs = staff.some((s: any) =>
            (s.id === currentEmpId && ((s.totalSubordinatesCount || 0) > 0 || (s.directReportsCount || 0) > 0)) ||
            s.supervisorId === currentEmpId ||
            (s.supervisorName && currentFullName && s.supervisorName.toLowerCase() === currentFullName) ||
            (s.supervisorName && user.username && s.supervisorName.toLowerCase().includes(user.username.toLowerCase()))
          );
          if (hasSubs) {
            setHasSubordinates(true);
          }
        }
      } catch (e) {
        // quiet fallback
      }
    };
    checkSupervisor();
  }, [user]);

  const navGroups: NavGroup[] = [
    {
      label: 'Main',
      items: [
        { text: 'Dashboard', icon: <Dashboard />, path: '/' },
        {
          text: "Bishop Module",
          icon: <Shield />,
          path: '/bishop-desk',
          moduleKey: 'BISHOP',
          allowedDesignations: ['Bishop', 'Admin', 'Super Admin'],
          children: [
            { text: 'Executive Overview', icon: <TrendingUp />, path: '/bishop-desk' },
            { text: 'Financial & Transactions', icon: <AccountBalanceWallet />, path: '/bishop-desk/financial-reports' },
            { text: 'Financial & Statutory Audits', icon: <Assessment />, path: '/bishop-desk/audit-reports' },
            { text: 'Staff Leave Reports', icon: <BeachAccess />, path: '/bishop-desk/leave-reports' },
            { text: 'Staffs Duty Rosters & Shifts', icon: <CalendarMonth />, path: '/bishop-desk/roster-reports' },
            { text: 'Staff Attendance Report', icon: <AccessTime />, path: '/bishop-desk/attendance-reports' },
            { text: 'Capital Projects', icon: <Assignment />, path: '/bishop-desk/projects' },
          ],
        },
        { text: 'Patients (MPI)', icon: <People />, path: '/patients', permission: 'patient:read', allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Secretary', 'Admin'] },
        { text: 'AI Paper Folder Scan', icon: <CameraAlt />, path: '/record-migration', allowedDesignations: ['Super Admin', 'Admin', 'Record Officer', 'Receptionist', 'Front Desk Officer', 'Doctor', 'Nurse'] },
        {
          text: 'Data & Record Migration',
          icon: <SyncAlt />,
          path: '/settings?section=migration',
          moduleKey: 'MIGRATION',
          allowedDesignations: ['Super Admin', 'Admin'],
          children: [
            { text: 'Migration Pathways (Hub)', icon: <SwapHoriz />, path: '/settings?section=migration' },
            { text: '📸 Paper & Folder AI Scan', icon: <CameraAlt />, path: '/record-migration' },
            { text: '📦 4-Pack Selective Export/Import', icon: <Storage />, path: '/data-packs' },
            { text: '⚡ REST / SMART on FHIR & DB', icon: <Storage />, path: '/settings?section=migration&type=smart-fhir' },
          ],
        },
        // { text: 'Record Merges', icon: <HistoryEdu />,         path: '/merge-records', permission: 'patient:write', allowedDesignations: ['Record Officer', 'Admin'] },
        { text: 'Visits & Flow', icon: <DirectionsCar />, path: '/visits', permission: 'patient:read', allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Admin'], moduleKey: 'VISITS' },
        { text: 'Patient EMR & History', icon: <Portrait />, path: '/emr-workspace', allowedDesignations: ['Doctor', 'Nurse', 'Pathologist', 'Lab Technician', 'Lab Scientist', 'Lab Scientists', 'Record Officer', 'Admin'] },
        { text: 'Appointments', icon: <CalendarToday />, path: '/appointments', allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Secretary', 'Admin'], moduleKey: 'APPOINTMENTS' },
        { text: 'Specialist Clinics', icon: <LocalHospital />, path: '/specialist-clinics', allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Secretary', 'Admin'], moduleKey: 'APPOINTMENTS' },
        { text: 'Queue Tracker', icon: <Queue />, path: '/queues', allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Admin', 'Accountant', 'Pathologist', 'Lab Technician', 'Lab Scientist', 'Lab Scientists', 'Cashier'], moduleKey: 'QUEUE' },
        {
          text: 'Workforce & Roster',
          icon: <Assignment />,
          path: '/timesheets',
          moduleKey: 'WORKFORCE',
          children: [
            { text: 'Monthly Timesheet Grid', icon: <DateRange />, path: '/timesheets' },
            { text: 'Biometric Attendance Clock', icon: <AccessTime />, path: '/staff/attendance-roster/clock-logs' },
            { text: 'Duty Roster Schedules', icon: <CalendarMonth />, path: '/staff/attendance-roster/schedules' },
            { text: 'Leave & Absence Requests', icon: <BeachAccess />, path: '/staff/attendance-roster/leave' },
          ],
        },
        // { text: 'Patient Portal',icon: <Extension />,          path: '/patient-portal', allowedDesignations: ['Admin'] },
        // { text: 'Queue TV Board',icon: <Dashboard />,          path: '/queue-board', allowedDesignations: ['Doctor', 'Record Officer', 'Admin'] },
        // { text: 'Telemedicine Desk', icon: <VideoCall />,      path: '/telemedicine', allowedDesignations: ['Doctor', 'Admin'] },
        // { text: 'Patient Care Desk', icon: <ContactPhone />,       path: '/crm',          permission: 'patient:read', allowedDesignations: ['Record Officer', 'Admin'] },
      ],
    },
    {
      label: 'Clinical',
      items: [
        {
          text: 'Nursing Workspace',
          icon: <LocalHospital />,
          path: '/nursing',
          moduleKey: 'NURSING',
          permission: 'clinical:read',
          allowedDesignations: ['Nurse', 'Admin'],
          children: [
            { text: 'Dashboard & Assignments', icon: <Assignment />, path: '/nursing/dashboard' },
            { text: 'OPD Triage & Vitals Desk', icon: <TrendingUp />, path: '/nursing/triage' },
            { text: 'eMAR Med Tracker', icon: <LocalPharmacy />, path: '/nursing/emar' },
            { text: 'Procedures & Oxygen Desk', icon: <MedicalServices />, path: '/nursing/procedures' },
            { text: 'Ward Beds Map', icon: <Bed />, path: '/nursing/beds' },
            // { text: 'Maternity & Delivery', icon: <BabyChangingStation />, path: '/nursing/maternity' },
            // { text: 'Ward Nurse Roster', icon: <CalendarMonth />, path: '/nursing/roster' },
            // { text: 'Patient Scans & Imaging (X-Ray, Ultrasound)', icon: <PersonalVideo />, path: '/radiology/pacs' },
          ],
        },
        { text: 'Outpatient Care (OPD)', icon: <LocalHospital />, path: '/opd', permission: 'clinical:read', allowedDesignations: ['Doctor', 'Nurse', 'Admin'], moduleKey: 'OPD' },
        {
          text: 'Specialist Clinics (MOPD / SOPD)',
          icon: <MedicalServices />,
          path: '/specialist-clinics',
          moduleKey: 'APPOINTMENTS',
          allowedDesignations: ['Doctor', 'Nurse', 'Record Officer', 'Secretary', 'Admin', 'Super Admin'],
          children: [
            { text: 'All Specialist Clinics', icon: <LocalHospital />, path: '/specialist-clinics' },
            { text: 'Medical Clinic (MOPD)', icon: <HealthAndSafety />, path: '/specialist-clinics?dept=INTERNAL_MEDICINE' },
            { text: 'Surgical Clinic (SOPD)', icon: <MedicalServices />, path: '/specialist-clinics?dept=SURGERY' },
          ],
        },
        {
          text: 'Specialty Disease Clinics',
          icon: <HealthAndSafety />,
          path: '/clinics',
          moduleKey: 'CLINICS',
          allowedDesignations: [
            'Doctor', 'Nurse', /* 'Hospital Administrator', 'Admin', */ 'Super Admin', 'Clinician', 'Medical Officer',
            'Consultant', 'Physician', 'Surgeon', /* 'Record Officer', */ /* 'Secretary', */
            /* 'Staff', 'Health Information Management', 'HIM', */ 'Public Health Officer' /* , 'Auditor' */
          ],
          children: [
            { text: 'ART Clinic', icon: <Coronavirus />, path: '/clinics/hiv-art' },
            { text: 'TB & Chest Clinic (DOTS)', icon: <Masks />, path: '/clinics/tb-dots' },
            { text: 'Malaria Clinic (NMEP)', icon: <BugReport />, path: '/clinics/malaria' },
            { text: 'Immunization (EPI)', icon: <Vaccines />, path: '/clinics/immunization' },
            { text: 'Polio / AFP Surveillance', icon: <Vaccines />, path: '/clinics/polio-afp' },
            { text: 'Maternal & Child Health', icon: <PregnantWoman />, path: '/clinics/mch' },
          ],
        },
        {
          text: 'Inpatient Care (IPD)',
          icon: <Bed />,
          path: '/ipd',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin'],
          moduleKey: 'IPD',
          children: [
            { text: 'All Wards Hub', icon: <Bed />, path: '/ipd' },
            {
              text: 'Emergency Ward (A&E)',
              icon: <TrendingUp />,
              path: '/ipd/emergency',
            },
            {
              text: 'Medical Ward',
              icon: <LocalHospital />,
              path: '/ipd/medical',
            },
            {
              text: 'Surgical Ward',
              icon: <Healing />,
              path: '/ipd/surgical',
            },
            {
              text: 'Private Ward (VIP)',
              icon: <AutoAwesome />,
              path: '/ipd/private',
            },
            {
              text: 'ICU Ward',
              icon: <MonitorHeart />,
              path: '/ipd/icu',
              moduleKey: 'ICU',
            },
            {
              text: 'Paediatric Ward',
              icon: <Person />,
              path: '/ipd/paediatric',
            },
          ],
        },
        {
          text: 'Patient Scans & Imaging (X-Ray, Ultrasound)',
          icon: <PersonalVideo />,
          path: '/radiology/pacs',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin', 'Super Admin'],
        },
        {
          text: 'Pathology',
          icon: <Biotech />,
          path: '/pathology',
          permission: 'clinical:read',
          allowedDesignations: [...LAB_DESIGNATIONS, 'Admin', 'Super Admin'],
          moduleKey: 'PATHOLOGY',
          children: [
            { text: 'Histology Orders', icon: <Assignment />, path: '/pathology/histology' },
            { text: 'Cytology Workspace', icon: <Biotech />, path: '/pathology/cytology' },
            { text: 'Microscopic Reporting', icon: <RateReview />, path: '/pathology/reporting' },
            { text: 'Mortuary & Autopsy Manager', icon: <Hotel />, path: '/pathology/mortuary' },
            { text: 'Slide & Block Archive', icon: <Inventory />, path: '/pathology/archive' },
            { text: 'Immunohistochemistry (IHC)', icon: <Science />, path: '/pathology/ihc' },
          ],
        },
        {
          text: 'Radiology',
          icon: <CameraAlt />,
          path: '/radiology/orders',
          permission: 'clinical:read',
          allowedDesignations: [...RADIOLOGY_DESIGNATIONS, 'Admin', 'Super Admin'],
          moduleKey: 'RADIOLOGY',
          children: [
            { text: 'RIS Order Queue', icon: <Assignment />, path: '/radiology/orders' },
            { text: 'Ultrasound Scan Suite', icon: <Sensors />, path: '/radiology/ultrasound' },
            { text: 'Digital X-Ray Suite', icon: <CameraAlt />, path: '/radiology/xray' },
            { text: 'PACS & DICOM Viewer', icon: <PersonalVideo />, path: '/radiology/pacs' },
            // { text: 'Unified Diagnostic Hub', icon: <Biotech />, path: '/radiology/hub' },
            { text: 'Modality QA & Safety', icon: <Settings />, path: '/radiology/qa' },
            { text: 'Radiation Dosimetry & BI', icon: <BarChart />, path: '/radiology/analytics' },
          ],
        },
        // { text: 'Laboratory',   icon: <Science />,             path: '/lab',          permission: 'clinical:read', allowedDesignations: ['Pathologist', 'Lab Technician', 'Admin'] },
        {
          text: 'Laboratory',
          icon: <Biotech />,
          path: '/lims',
          permission: 'clinical:read',
          allowedDesignations: [...LAB_DESIGNATIONS, 'Admin', 'Super Admin'],
          moduleKey: 'PATHOLOGY',
          children: [
            { text: 'Lab Orders', icon: <Assignment />, path: '/lims/orders' },
            // { text: 'Unified Diagnostic Hub', icon: <Biotech />, path: '/radiology/hub' },
            { text: 'External Referrals', icon: <CallMade />, path: '/lims/referrals' },
            { text: 'Test Catalog', icon: <Biotech />, path: '/lims/catalog' },
            { text: 'Inventory', icon: <Inventory />, path: '/lims/inventory' },
            { text: 'Equipment', icon: <Handyman />, path: '/lims/equipment' },
            { text: 'QC Records', icon: <AutoGraph />, path: '/lims/qc' },
            { text: 'Analytics', icon: <Analytics />, path: '/lims/analytics' },
            { text: 'Critical Alerts', icon: <NotificationsActive />, path: '/lims/alerts' },
          ],
        },
        {
          text: 'Pharmacy Dispensary',
          icon: <LocalPharmacy />,
          path: '/pharmacy',
          permission: 'clinical:read',
          allowedDesignations: [...PHARMACY_DESIGNATIONS, 'Admin', 'Super Admin'],
          moduleKey: 'PHARMACY',
          children: [
            { text: 'Prescription Queue', icon: <LocalPharmacy />, path: '/pharmacy/queue' },
            { text: 'Safety & Narcotics Log', icon: <Shield />, path: '/pharmacy/safety' },
            { text: 'Operations & Finance', icon: <BarChart />, path: '/pharmacy/operations' },
            // { text: 'External Integrations', icon: <PlusOne />, path: '/pharmacy/integrations' },
          ],
        },
        // {
        //   text: 'Blood Bank',
        //   icon: <Bloodtype />,
        //   path: '/blood-bank',
        //   permission: 'clinical:read',
        //   allowedDesignations: ['Pathologist', 'Lab Technician', 'Lab Scientist', 'Lab Scientists', 'Admin'],
        //   moduleKey: 'BLOOD_BANK',
        //   children: [
        //     { text: 'Donor Register', icon: <People />, path: '/blood-bank/donors' },
        //     { text: 'Blood Unit Stocks', icon: <Inventory />, path: '/blood-bank/stocks' },
        //     { text: 'Crossmatch & Transfusion', icon: <Science />, path: '/blood-bank/crossmatch' },
        //     { text: 'Transfusion Requests', icon: <Assignment />, path: '/blood-bank/requests' },
        //   ],
        // },
        {
          text: 'Operating Theatre',
          icon: <MedicalServices />,
          path: '/theatre',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin'],
          moduleKey: 'OPERATING_THEATRE',
          children: [
            { text: 'Surgical Schedules', icon: <CalendarToday />, path: '/theatre/schedules' },
            { text: 'Operating Rooms', icon: <LocalHospital />, path: '/theatre/rooms' },
            { text: 'Post-Op Recovery', icon: <Bed />, path: '/theatre/post-op' },
            { text: 'Anesthesia Safety Checklist', icon: <Shield />, path: '/theatre/anesthesia' },
          ],
        },


        { text: 'Family Planning', icon: <VolunteerActivism />, path: '/family-planning', permission: 'clinical:read', allowedDesignations: ['Doctor', 'Nurse', 'Admin'], moduleKey: 'FAMILY_PLANNING' },
        { text: 'Antenatal Care (ANC)', icon: <PregnantWoman />, path: '/anc', permission: 'clinical:read', allowedDesignations: ['Doctor', 'Nurse', 'Admin'], moduleKey: 'ANC' },
        { text: 'Labour & Delivery Ward', icon: <Timeline />, path: '/labour-ward', permission: 'clinical:read', allowedDesignations: ['Doctor', 'Nurse', 'Admin'], moduleKey: 'LABOUR_WARD' },
        { text: 'Birth Certificates', icon: <Receipt />, path: '/birth-certificates', permission: 'clinical:read', allowedDesignations: ['Admin', 'Record', 'Receptionist', 'Nurse', 'Doctor'], moduleKey: 'LABOUR_WARD' },
        { text: 'Death Certificates (MCCD)', icon: <Assignment />, path: '/death-certificates', permission: 'clinical:read', allowedDesignations: ['Admin', 'Record', 'Doctor', 'Mortician'], moduleKey: 'MORTUARY' },
        {
          text: 'Maternity & Postnatal Ward',
          icon: <ChildCare />,
          path: '/ipd/maternity',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin'],
          moduleKey: 'MATERNITY',
        },
        {
          text: 'Physiotherapy & Rehab',
          icon: <AccessibilityNew />,
          path: '/rehabilitation',
          permission: 'clinical:read',
          allowedDesignations: [...PHYSIOTHERAPY_DESIGNATIONS, 'Admin', 'Super Admin'],
          moduleKey: 'PHYSIO',
          children: [
            { text: 'Rehabilitation Exercise Analysis System', icon: <AutoAwesome />, path: '/rehabilitation/mirror' },
            { text: 'E-Referrals & Intake Queue', icon: <LocalHospital />, path: '/rehabilitation/referrals' },
            { text: 'Therapy Appointments & Schedule', icon: <CalendarToday />, path: '/rehabilitation/schedule' },
            { text: 'Session Logger & Treatment', icon: <Event />, path: '/rehabilitation/sessions' },
            { text: 'Patient Care Plans', icon: <Assignment />, path: '/rehabilitation/plans' },
            { text: 'Progress & ROM Assessments', icon: <TrendingUp />, path: '/rehabilitation/progress' },
            { text: 'Equipment & Modalities Registry', icon: <Handyman />, path: '/rehabilitation/equipment' },
          ],
        },
        {
          text: 'Dental Clinic',
          icon: <MedicalServices />,
          path: '/dental',
          moduleKey: 'DENTAL',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin', 'Super Admin'],
          children: [
            { text: 'Interactive Odontogram', icon: <MedicalServices />, path: '/dental/odontogram' },
            { text: 'Periodontal Chart (CAL)', icon: <Science />, path: '/dental/perio' },
            { text: 'Dental Radiology PACS', icon: <PersonalVideo />, path: '/dental/radiology' },
            { text: 'Lab Slips & Vita Shade', icon: <Biotech />, path: '/dental/lab-orders' },
            { text: 'Treatment Plan & CDT Billing', icon: <Receipt />, path: '/dental/treatment-plans' },
            { text: 'Digital Consent Form', icon: <HistoryEdu />, path: '/dental/consent' },
          ],
        },
        {
          text: 'Eye Clinic (Ophthalmology)',
          icon: <RemoveRedEye />,
          path: '/eye-clinic',
          moduleKey: 'EYE_CLINIC',
          permission: 'clinical:read',
          allowedDesignations: ['Doctor', 'Nurse', 'Admin', 'Super Admin'],
          children: [
            { text: 'OD / OS Dual-Eye Refraction', icon: <RemoveRedEye />, path: '/eye-clinic/refraction' },
            { text: 'Tonometry & Glaucoma IOP', icon: <Timeline />, path: '/eye-clinic/iop' },
            { text: 'Anatomic Fundus Drawing', icon: <Palette />, path: '/eye-clinic/drawing' },
            { text: 'Optical Shop E-Prescription', icon: <LocalPharmacy />, path: '/eye-clinic/optical-rx' },
            { text: 'OCT & Equipment Telemetry', icon: <CameraAlt />, path: '/eye-clinic/telemetry' },
          ],
        },
        {
          text: 'Mortuary & Funeral',
          icon: <SevereCold />,
          path: '/mortuary',
          permission: 'clinical:read',
          allowedDesignations: [...MORTICIAN_DESIGNATIONS, 'Doctor', 'Admin', 'Super Admin'],
          moduleKey: 'MORTUARY',
          children: [
            { text: 'Deceased Ingestion Log', icon: <Assignment />, path: '/mortuary/ingestion' },
            { text: 'Cold Vault Beds', icon: <SevereCold />, path: '/mortuary/vaults' },
            { text: 'Autopsy & Pathology', icon: <Biotech />, path: '/mortuary/autopsy' },
            { text: 'Release & Billing', icon: <Receipt />, path: '/mortuary/release' },
            { text: 'Death Certificates (MCCD)', icon: <Assignment />, path: '/death-certificates' },
          ],
        },
      ],
    },
    {
      label: 'Finance & HR',
      items: [
        {
          text: 'Billing & Internal Banking',
          icon: <Receipt />,
          path: '/billing',
          permission: 'finance:read',
          allowedDesignations: [...CASHIER_DESIGNATIONS, 'Accountant', 'Hospital Administrator', 'Admin', 'Super Admin'],
          children: [
            {
              text: 'Billing & Charge Capture',
              icon: <Receipt />,
              path: '/billing/billing',
              children: [
                { text: 'Pending Bills Queue', path: '/billing/billing' },
                { text: 'Invoice Manager', path: '/billing/billing/invoices' },
                { text: 'Refunds & Reversals', path: '/billing/billing/refunds' },
                // { text: 'Charge Capture', path: '/billing/billing/capture' },
                // { text: 'Estimates & Quotations', path: '/billing/billing/estimates' },
              ],
            },
            {
              text: 'Charge Master Catalogue',
              icon: <MenuBook />,
              path: '/billing/charge-master',
              children: [
                { text: 'All Billable Services', path: '/billing/charge-master' },
                // { text: 'Fee Schedules & Tariffs', path: '/billing/charge-master/tariffs' },
                // { text: 'NHIA / HMO Multipliers', path: '/billing/charge-master/multipliers' },
              ],
            },
            // {
            //   text: 'Cashier Operations',
            //   icon: <CreditCard />,
            //   path: '/billing/cashier',
            //   children: [
            //     { text: 'Cashier Workspace', path: '/billing/cashier/workspace' },
            //     // { text: 'Duty Roster & Till Shifts', path: '/staff/attendance-roster/schedules?role=Cashier' },
            //     { text: 'Payment Transactions', path: '/billing/cashier/payments' },
            //     // { text: 'Refunds & Reversals', path: '/billing/cashier/refunds' },
            //   ],
            // },
            // {
            //   text: 'Insurance & Claims',
            //   icon: <Shield />,
            //   path: '/billing/claims',
            //   children: [
            //     { text: 'Claims Register (NHIA/HMO)', path: '/billing/claims/register' },
            //     { text: 'Electronic Remittance (ERA)', path: '/billing/claims/era' },
            //     { text: 'Payer Directory', path: '/billing/claims/payers' },
            //   ],
            // },
            // {
            //   text: 'Revenue Analytics & BI',
            //   icon: <Analytics />,
            //   path: '/billing/analytics',
            //   children: [
            //     { text: 'Financial Overview', path: '/billing/analytics/overview' },
            //     // { text: 'AR Ageing Analysis', path: '/billing/analytics/ageing' },
            //     // { text: 'Payer Performance Matrix', path: '/billing/analytics/payers' },
            //     // { text: 'Financial Audit Log', path: '/billing/analytics/audit' },
            //   ],
            // },
            {
              text: 'Internal Hospital Wallets',
              icon: <AccountBalanceWallet />,
              path: '/billing/wallets/ledger',
              children: [
                { text: 'Wallets & Pre-Payment', path: '/billing/wallets/ledger' },
              ],
            },
            {
              text: 'Revenue KPIs',
              icon: <TrendingUp />,
              path: '/billing/billing/kpis',
            },
          ],
        },
        {
          text: 'Insurance HMO',
          icon: <Shield />,
          path: '/insurance-portal',
          permission: 'finance:read',
          allowedDesignations: [...INSURANCE_DESIGNATIONS, 'Accountant', 'Admin', 'Super Admin'],
          children: [
            { text: 'Schemes & Client Registry', icon: <Policy />, path: '/insurance-portal' },
            { text: 'Schemes Configuration & Setup', icon: <Settings />, path: '/insurance-portal/schemes-config' },
            // { text: 'Coverage Verification & HMO Desk', icon: <ContactPhone />, path: '/insurance-portal/coverage-verification' },
            // { text: 'Monthly Enrollee Register', icon: <DateRange />, path: '/insurance-portal/monthly-register' }, // Merged into /insurance-portal
            { text: 'Monthly Capitation', icon: <LocalAtm />, path: '/insurance-portal/capitation' },
            { text: 'Monthly Fee-For-Service (FFS)', icon: <Receipt />, path: '/insurance-portal/fee-for-service' },
            { text: 'Authorization Codes & Bill Chart', icon: <Assignment />, path: '/insurance-portal/authorizations' },
            // { text: 'Accredited Hospital Units', icon: <Business />, path: '/insurance-portal/accredited-units' }, // Superseded by Tariffs & Code Master
            { text: 'Insurance Audit & Receipts', icon: <Assessment />, path: '/insurance-portal/audit' },
            { text: 'Tariffs & Code Master', icon: <Description />, path: '/insurance-portal/tariffs' },
          ],
        },
        // { text: 'Financial Audit', icon: <Assessment />,       path: '/financial-audit', allowedDesignations: ['Auditor', 'Admin'] },
        {
          text: 'Pharmacy Inventory',
          icon: <Inventory />,
          path: '/inventory',
          allowedDesignations: [...PHARMACY_DESIGNATIONS, 'Admin', 'Super Admin'],
          children: [
            {
              text: 'Inventory & Warehouse Master',
              icon: <Warehouse />,
              path: '/inventory/master',
              children: [
                { text: 'Central Medication Catalogue', path: '/inventory/master/catalogue' },
                { text: 'Warehouse Locations', path: '/inventory/master/locations', adminOnly: true },
                // { text: 'Stock Balance & Adjustments', path: '/inventory/master/stock-balance' },
                { text: 'Expiry Tracker', path: '/inventory/master/expiry-tracker' },
              ],
            },
            {
              text: 'Sourcing & Procurement',
              icon: <RequestQuote />,
              path: '/inventory/procurement',
              children: [
                { text: 'Requisitions', path: '/inventory/procurement/requisitions' },
                { text: 'Supplier Directory', path: '/inventory/procurement/suppliers' },
                // { text: 'Purchase Orders', path: '/inventory/procurement/purchase-orders' },
                // { text: 'Goods Receipt (GRN)', path: '/inventory/procurement/goods-receipt' },
              ],
            },
            {
              text: 'Logistics & Replenishment',
              icon: <LocalShipping />,
              path: '/inventory/logistics',
              children: [
                { text: 'Stock Transfers', path: '/inventory/logistics/transfers' },
                { text: 'Cold Chain Monitoring', path: '/inventory/logistics/cold-chain' },
              ],
            },
            {
              text: 'Governance, Risk & BI',
              icon: <Shield />,
              path: '/inventory/governance',
              children: [
                { text: 'Supply Chain BI', path: '/inventory/governance/bi' },
                { text: 'Risk Register & Audits', path: '/inventory/governance/risk-register' },
                { text: 'Fraud Alert Monitor', path: '/inventory/governance/fraud-alerts' },
              ],
            },
          ],
        },
        {
          text: 'Finance Management',
          icon: <AccountBalance />,
          path: '/finance',
          permission: 'finance:read',
          allowedDesignations: [...FINANCE_DESIGNATIONS, 'Admin', 'Super Admin'],
          children: [
            {
              text: 'Financial Ledger',
              icon: <AccountBalanceWallet />,
              path: '/finance/ledger',
              children: [
                { text: 'Chart of Accounts', path: '/finance/ledger/coa' },
                { text: 'Hospital Bank Accounts', path: '/finance/ledger/bank-accounts' },
                { text: 'Journal Voucher Posts', path: '/finance/ledger/journals' },
                { text: 'Financial Periods', path: '/finance/ledger/periods' },
                { text: 'Statutory Financial Statements', path: '/finance/ledger/statements' },
              ],
            },
            {
              text: 'Budgets & Cost Centres',
              icon: <BarChart />,
              path: '/finance/budgets',
              children: [
                { text: 'Budget Control & Variances', path: '/finance/budgets/control' },
                { text: 'Bank Reconciliations', path: '/finance/budgets/reconciliations' },
                { text: 'Income & Expenditure Trends', path: '/finance/budgets/trends' },
                { text: 'Accounts Payable & Disbursements', path: '/finance/budgets/payables' },
                { text: 'HMO Capitation & FFS Settlements', path: '/finance/budgets/hmo-settlements' },
                { text: 'Salary Payment Schedule', path: '/finance/payment-schedules' },
              ],
            },
            {
              text: 'Assets, Grants & Taxes',
              icon: <Assignment />,
              path: '/finance/assets',
              children: [
                { text: 'Fixed Asset Register', path: '/finance/assets/register' },
                { text: 'Donor Grants & Projects', path: '/finance/assets/grants' },
                { text: 'Tax Compliance Filings', path: '/finance/assets/taxes' },
              ],
            },
          ],
        },
        /*
        {
          text: 'Assets & Biomedical',
          icon: <Handyman />,
          path: '/assets',
          permission: 'finance:read',
          allowedDesignations: [...FINANCE_DESIGNATIONS, 'Biomedical Engineer', 'Maintenance Officer', 'Admin', 'Super Admin'],
          children: [
            {
              text: 'Asset Register & Specs',
              icon: <Handyman />,
              path: '/assets/register',
              children: [
                { text: 'Enterprise Asset Registry', path: '/assets/register/registry' },
                { text: 'Biomedical Specifications', path: '/assets/register/specs' },
              ],
            },
            {
              text: 'PM, Breakdowns & Calibrations',
              icon: <SettingsInputComponent />,
              path: '/assets/maintenance',
              children: [
                { text: 'Maintenance Work Orders', path: '/assets/maintenance/workorders' },
                { text: 'Calibration & Certificates', path: '/assets/maintenance/calibrations' },
              ],
            },
            {
              text: 'Facilities, Power & Fleet',
              icon: <LocalGasStation />,
              path: '/assets/facilities',
              children: [
                { text: 'Backup Generators (Power)', path: '/assets/facilities/generators' },
                { text: 'Oxygen & Medical Gases', path: '/assets/facilities/gases' },
                { text: 'Ambulance Fleets', path: '/assets/facilities/fleet' },
                { text: 'Fire & Safety Inspections', path: '/assets/facilities/safety' },
              ],
            },
            {
              text: 'Depreciation & BI Analytics',
              icon: <BarChart />,
              path: '/assets/analytics',
              children: [
                { text: 'Fixed Asset Valuation', path: '/assets/analytics/depreciation' },
                { text: 'Downtime BI Dashboard', path: '/assets/analytics/downtime' },
              ],
            },
          ],
        },
        */
        {
          text: 'Staff Management',
          icon: <Work />,
          path: '/staff',
          permission: 'user:read',
          allowedDesignations: ['Admin', 'Super Admin', 'Bishop', 'Accountant', ...FINANCE_DESIGNATIONS],
          children: [
            {
              text: 'Employee Records & Credentialing',
              icon: <People />,
              path: '/staff/records',
              children: [
                { text: 'Employee Directory', path: '/staff/records/directory' },
                { text: 'Recruitment & Vacancies', path: '/staff/records/vacancies' },
                { text: 'Credential Verification', path: '/staff/records/credentials' },
              ],
            },
            {
              text: 'Attendance, Roster & Leave',
              icon: <AccessTime />,
              path: '/staff/attendance-roster',
              children: [
                { text: 'Biometric Clock Logs', path: '/staff/attendance-roster/clock-logs' },
                { text: 'Attendance Analysis', path: '/staff/attendance-roster/analysis' },
                { text: 'Duty Roster Schedules', path: '/staff/attendance-roster/schedules' },
                { text: 'Leave Requests Control', path: '/staff/attendance-roster/leave' },
                { text: 'Timesheet Review & Approval', path: '/staff/attendance-roster/timesheets' },
              ],
            },
            {
              text: 'Payroll, Performance & CPD',
              icon: <LocalAtm />,
              path: '/staff/payroll-performance',
              children: [
                { text: 'Payroll Administration', path: '/staff/payroll-performance/payroll' },
                { text: 'Performance Appraisals', path: '/staff/payroll-performance/appraisals' },
                { text: 'Continuing Professional Dev. (CPD)', path: '/staff/payroll-performance/cpd' },
              ],
            },
            {
              text: 'Supervisor Mapping & Organogram',
              icon: <AccountTree />,
              path: '/staff/hierarchy',
              children: [
                { text: 'Staff-Supervisor Mapping', path: '/staff/hierarchy/mapping' },
                { text: 'Hospital Organogram Tree', path: '/staff/hierarchy/organogram' },
                { text: 'Approval Tiers Matrix', path: '/staff/hierarchy/rules' },
              ],
            },
          ],
        },
        { text: 'Internal Requests', icon: <Assessment />, path: '/internal-requests', permission: 'user:read', allowedDesignations: ['Secretary', 'Admin'] },
        { text: 'Admin Collaboration', icon: <People />, path: '/admin-interactive', permission: 'user:read', allowedDesignations: ['Secretary', 'Admin'] },
        // { text: 'Internal Memos', icon: <Event />,             path: '/internal-memos', allowedDesignations: ['Secretary', 'Admin'] },
        { text: 'Leave', icon: <BeachAccess />, path: '/leave', permission: 'user:read', allowedDesignations: ['Admin'] },
      ],
    },
    {
      label: 'Management',
      items: [
        { text: 'User Accounts', icon: <People />, path: '/users', permission: 'user:read', allowedDesignations: ['Admin'] },
        { text: 'Roles & RBAC', icon: <Shield />, path: '/roles', permission: 'role:read', allowedDesignations: ['Admin'] },
        // { text: 'Departments',  icon: <Business />,            path: '/departments',  permission: 'department:read', allowedDesignations: ['Admin'] },
        { text: 'Audit Logs', icon: <HistoryEdu />, path: '/audit-logs', permission: 'audit:read', allowedDesignations: ['Admin'] },
        { text: 'Document DMS', icon: <FolderZip />, path: '/dms', moduleKey: 'DMS', permission: 'system:config', allowedDesignations: ['Super Admin'] },
        {
          text: 'Security IAM',
          icon: <Shield />,
          path: '/security-iam',
          moduleKey: 'SECURITY_IAM',
          permission: 'role:read',
          allowedDesignations: ['Admin'],
          children: [
            { text: 'User Credentials', icon: <People />, path: '/security-iam/credentials' },
            { text: 'Role Permissions', icon: <Shield />, path: '/security-iam/permissions' },
            { text: 'Security Audit Logs', icon: <HistoryEdu />, path: '/security-iam/logs' },
            { text: 'Active Sessions', icon: <AccessTime />, path: '/security-iam/sessions' },
          ],
        },
        {
          text: 'System Architecture',
          icon: <Policy />,
          path: '/architecture',
          moduleKey: 'ARCHITECTURE',
          permission: 'role:read',
          allowedDesignations: ['Admin'],
          children: [
            { text: 'System Modules & Layers', icon: <Policy />, path: '/architecture/layers' },
            { text: 'API Specifications', icon: <SettingsInputComponent />, path: '/architecture/api' },
            { text: 'Database Schemas', icon: <MenuBook />, path: '/architecture/db' },
            { text: 'Infrastructure & Security', icon: <Shield />, path: '/architecture/infra' },
          ],
        },
      ],
    },
    {
      label: 'Admin',
      items: [
        /* Reports module commented out in favor of executive dashboard metrics
        {
          text: 'Reports',
          icon: <Assessment />,
          path: '/reports',
          permission: 'reports:read',
          allowedDesignations: ['Admin', 'Bishop', 'Super Admin'],
          children: [
            { text: 'Clinical Reports', icon: <LocalHospital />, path: '/reports/clinical' },
            { text: 'Financial Balance Reports', icon: <Receipt />, path: '/reports/financial' },
            { text: 'Pharmacy & Stock Reports', icon: <LocalPharmacy />, path: '/reports/pharmacy' },
            { text: 'Executive Summaries', icon: <BarChart />, path: '/reports/executive' },
          ],
        },
        */
        /*
        {
          text: 'Enterprise Analytics',
          icon: <Assessment />,
          path: '/analytics',
          permission: 'reports:read',
          allowedDesignations: ['Admin'],
          children: [
            { text: 'Executive Overview', icon: <BarChart />, path: '/analytics/overview' },
            { text: 'Departmental KPIs', icon: <Analytics />, path: '/analytics/kpis' },
            { text: 'Patient Demographics BI', icon: <People />, path: '/analytics/demographics' },
            { text: 'Predictive Intelligence', icon: <AutoGraph />, path: '/analytics/predictive' },
          ],
        },
        */
        { text: 'Events', icon: <Event />, path: '/events', permission: 'settings:read', allowedDesignations: ['Admin'] },
        {
          text: 'Messages',
          icon: <Mail />,
          path: '/messages',
          // Sub-category pages commented out - Unified WhatsApp-style staff chat module
          /* children: [
            { text: 'Internal Chat & Channels', icon: <Mail />, path: '/messages/chat' },
            { text: 'Hospital Announcements', icon: <Event />, path: '/messages/announcements' },
            { text: 'Clinical Alert Pagers', icon: <NotificationsActive />, path: '/messages/alerts' },
            { text: 'Shift Handover Memos', icon: <Description />, path: '/messages/memos' },
          ], */
        },
        { text: 'Workflow Config', icon: <Policy />, path: '/workflow-config', permission: 'settings:read', allowedDesignations: ['Admin'] },
        { text: 'Data Dictionary', icon: <MenuBook />, path: '/data-dictionary', permission: 'settings:read', allowedDesignations: ['Doctor', 'Lab Technician', 'Pathologist', 'Admin'] },
        { text: 'Operational Manual', icon: <MenuBook />, path: '/manual', badge: 'PDF' },
        { text: 'Settings', icon: <Settings />, path: '/settings', permission: 'settings:read', allowedDesignations: ['Admin'] },
      ],
    },
  ];

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : 'U';

  const navigate = useNavigate();

  const sidebarContent = (
    <Box
      sx={{
        width: SIDEBAR_W,
        height: '100%',
        minHeight: '100vh',
        display: 'flex', flexDirection: 'column',
        background: 'linear-gradient(180deg, #1e2a78 0%, #162068 60%, #0d1550 100%)',
        boxShadow: '4px 0 24px rgba(0,0,0,0.18)',
        overflowY: 'auto', overflowX: 'hidden',
      }}
    >
      {/* Logo & Dynamic Hospital Title */}
      <Box sx={{ px: 1.5, py: 1.5, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, minWidth: 0, flex: 1 }}>
          <Box
            component="img"
            src={assetUrl('/hospital-logo.webp')}
            sx={{
              width: 32,
              height: 32,
              borderRadius: '6px',
              objectFit: 'contain',
              flexShrink: 0,
              mt: 0.15,
            }}
          />

          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Tooltip title={hospitalName} enterDelay={400} arrow placement="bottom-start">
              <Typography
                variant="h6"
                sx={{
                  color: '#fff',
                  fontWeight: 800,
                  lineHeight: 1.25,
                  fontSize: hospitalName.length > 36 ? '0.78rem' : (hospitalName.length > 22 ? '0.84rem' : '0.90rem'),
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
                  whiteSpace: 'normal',
                  wordBreak: 'normal',
                  overflowWrap: 'break-word',
                  letterSpacing: '-0.2px',
                }}
              >
                {hospitalName}
              </Typography>
            </Tooltip>
            {hospitalSubtitle && (
              <Typography
                variant="caption"
                sx={{
                  color: 'rgba(255,255,255,0.75)',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  display: 'block',
                  whiteSpace: 'normal',
                  wordBreak: 'normal',
                  overflowWrap: 'break-word',
                  lineHeight: 1.25,
                  mt: 0.35,
                }}
              >
                {hospitalSubtitle}
              </Typography>
            )}
          </Box>
        </Box>
        {isMobile && (
          <IconButton onClick={onMobileClose} sx={{ color: 'rgba(255,255,255,0.85)', p: 0.5, mt: -0.5 }}>
            <Close sx={{ fontSize: 18 }} />
          </IconButton>
        )}
      </Box>

      {/* ── Active Duty & Biometric Clock-In Session Widget (Top of Sidebar) ── */}
      <Box sx={{ px: 1.5, pb: 1.0, flexShrink: 0 }}>
        <ActiveDutySessionCard variant="sidebar" />
      </Box>

      <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', mx: 2, mb: 0.5 }} />

      {/* Nav groups */}
      <Box sx={{ flex: 1, px: 1.5, py: 0.5 }}>
        {(() => {
          const collectedPaths = new Set<string>();
          const renderedGroups = navGroups.map(group => {
            // Filter items based on permission and allowedDesignations
            // Role → allowed designations mapping (catches users whose designation string
            // differs from what's listed, e.g. "Senior Consultant" maps to Doctor)
            const ROLE_DESIGNATION_MAP: Record<string, string[]> = {
              DOCTOR: ['Doctor', 'Senior Consultant', 'Chief Consultant', 'Chief Consultant Physician', 'Consultant', 'Medical Officer', 'Physician', 'Chief Medical Officer', 'CMO', 'GP', 'General Practitioner', 'Specialist', 'Surgeon', 'Intern', 'Attending Physician', 'Resident', 'Clinician'],
              NURSE: ['Nurse', 'Senior Nurse', 'Staff Nurse', 'Nursing Officer', 'Head Nurse', 'Midwife', 'Matron', 'Student Nurse', 'Student Nurse (Clinical Posting)', 'Student Midwife', 'Student Midwife (Clinical Posting)', 'Intern Nurse (NMCN)'],
              PHARMACIST: PHARMACY_DESIGNATIONS,
              PHARMACY_TECHNICIAN: PHARMACY_DESIGNATIONS,
              PHARMACY_TECHNICIANS: PHARMACY_DESIGNATIONS,
              PHARMACY: PHARMACY_DESIGNATIONS,
              MORTICIAN: MORTICIAN_DESIGNATIONS,
              RADIOLOGIST: RADIOLOGY_DESIGNATIONS,
              RADIOGRAPHER: RADIOLOGY_DESIGNATIONS,
              RADIOLOGY: RADIOLOGY_DESIGNATIONS,
              PHYSIOTHERAPIST: PHYSIOTHERAPY_DESIGNATIONS,
              PHYSIO: PHYSIOTHERAPY_DESIGNATIONS,
              REHABILITATION: PHYSIOTHERAPY_DESIGNATIONS,
              LAB_TECHNICIAN: LAB_DESIGNATIONS,
              LAB_SCIENTIST: LAB_DESIGNATIONS,
              PATHOLOGIST: LAB_DESIGNATIONS,
              LABORATORY: LAB_DESIGNATIONS,
              LAB: LAB_DESIGNATIONS,
              MEDICAL_LABORATORY_SCIENTIST: LAB_DESIGNATIONS,
              CASHIER: CASHIER_DESIGNATIONS,
              BILLING_OFFICER: CASHIER_DESIGNATIONS,
              AUDITOR: AUDITOR_DESIGNATIONS,
              INTERNAL_AUDITOR: AUDITOR_DESIGNATIONS,
              FINANCE_OFFICER: FINANCE_DESIGNATIONS,
              ACCOUNTANT: FINANCE_DESIGNATIONS,
              FINANCE: FINANCE_DESIGNATIONS,
              INSURANCE_OFFICER: INSURANCE_DESIGNATIONS,
              HMO_OFFICER: INSURANCE_DESIGNATIONS,
              INSURANCE: INSURANCE_DESIGNATIONS,
              HMO: INSURANCE_DESIGNATIONS,
              RECEPTIONIST: ['Record Officer', 'Receptionist', 'Front Desk Officer'],
            };

            const effectiveDesignation = (userRolesList: string[], designation: string): string[] => {
              const norm = (designation ?? '').trim().toLowerCase();
              const result: string[] = [designation];

              if (isRadiologist || norm.includes('radiolog') || norm.includes('radiograph') || norm.includes('sonograph')) {
                result.push(...RADIOLOGY_DESIGNATIONS);
              }
              if (isPhysio || norm.includes('physio') || norm.includes('physical therap') || norm.includes('rehab')) {
                result.push(...PHYSIOTHERAPY_DESIGNATIONS);
              }
              if (isPharmacist || norm.includes('pharmac') || norm.includes('pharm tech')) {
                result.push(...PHARMACY_DESIGNATIONS);
              }
              if (isMortician || norm.includes('mortician') || norm.includes('mortuary') || norm.includes('embalm')) {
                result.push(...MORTICIAN_DESIGNATIONS);
              }
              if (
                isLabStaff ||
                norm.includes('patholog') ||
                norm.includes('lab') ||
                norm.includes('scientist') ||
                norm.includes('cytotech') ||
                norm.includes('histotech') ||
                norm.includes('cmls') ||
                norm.includes('smls') ||
                norm.includes('pmls') ||
                norm.includes('mls')
              ) {
                result.push(...LAB_DESIGNATIONS);
              }
              if (isCashier || norm.includes('cashier') || norm.includes('billing') || norm.includes('cash desk')) {
                result.push(...CASHIER_DESIGNATIONS);
              }
              if (isFinanceStaff || norm.includes('accountant') || norm.includes('finance') || norm.includes('cfo') || norm.includes('auditor') || norm.includes('bursar')) {
                result.push(...FINANCE_DESIGNATIONS);
              }
              if (isInsuranceStaff || norm.includes('insurance') || norm.includes('hmo') || norm.includes('nhia') || norm.includes('claims')) {
                result.push(...INSURANCE_DESIGNATIONS);
              }

              userRolesList.forEach(r => {
                const mapped = ROLE_DESIGNATION_MAP[r.toUpperCase()] || ROLE_DESIGNATION_MAP[r] || [];
                result.push(...mapped);
              });

              if (userRole === 'NURSE' || norm.includes('nurse') || norm.includes('midwif') || norm.includes('matron')) {
                result.push(...ROLE_DESIGNATION_MAP['NURSE']);
              }

              const isNonDoctorTrainee = norm.includes('nurse') || norm.includes('midwif') || norm.includes('pharmac') || norm.includes('lab') || norm.includes('siwes');
              const doctorKeywords = ['doctor', 'physician', 'consultant', 'surgeon', 'medical officer', 'clinician', 'gp', 'specialist', 'resident', 'cmo'];
              if (!isNonDoctorTrainee && (doctorKeywords.some(kw => norm.includes(kw)) || norm.includes('house officer'))) {
                result.push(...ROLE_DESIGNATION_MAP['DOCTOR']);
              }

              return Array.from(new Set(result.filter(Boolean)));
            };

            const visibleItems = group.items.filter((item: NavItem) => {
              // Check Module configuration first
              if (item.moduleKey && config[item.moduleKey] === false) {
                return false;
              }

              if (!user) return false;

              // Operational Manual is universally visible in the sidebar for EVERY staff role
              if (
                item.path === '/manual' ||
                item.path?.startsWith('/manual') ||
                item.text === 'Operational Manual'
              ) {
                return true;
              }

              // 0. Bishop Role:
              // Strictly show Dashboard, Bishop Module, Staff Management, Finance Management, and Reports (and all subpages) on his sidebar
              const isBishopUser = userRole === 'BISHOP' || user?.roles?.includes('BISHOP') || (userDesignation || '').toLowerCase().includes('bishop') || (userRole || '').toLowerCase() === 'bishop';
              if (isBishopUser) {
                if (
                  item.path === '/' ||
                  item.path === '/bishop-desk' ||
                  item.path?.startsWith('/bishop-desk') ||
                  item.text === 'Bishop Module' ||
                  item.path === '/staff' ||
                  item.path?.startsWith('/staff') ||
                  item.path === '/hr' ||
                  item.path?.startsWith('/hr') ||
                  item.text === 'Staff Management' ||
                  item.path === '/finance' ||
                  item.path?.startsWith('/finance') ||
                  item.text === 'Finance Management' ||
                  item.path === '/reports' ||
                  item.path?.startsWith('/reports') ||
                  item.text === 'Reports'
                ) {
                  return true;
                }
                return false;
              }

              // 1. Super Admin has unrestricted full access to ALL system modules, pages, and subpages
              const isSuperAdminUser = user.role === 'SUPER_ADMIN' || user.roles?.includes('SUPER_ADMIN') || user.role?.toUpperCase() === 'SUPER_ADMIN';
              if (isSuperAdminUser) return true;

              // Document DMS (/dms) is strictly restricted to Super Admin only
              if (item.path === '/dms' || item.path?.startsWith('/dms') || item.text === 'Document DMS') {
                return false;
              }

              // 2. Hospital Administrator (ADMIN) role:
              // Strictly show Dashboard, Staff Management, Finance Management, Reports & Analytics, and Messages (and all their subpages)
              const isHospitalAdminUser = user.role === 'ADMIN' || user.roles?.includes('ADMIN') || (userDesignation || '').toLowerCase().includes('admin');
              if (isHospitalAdminUser) {
                // Workforce & Roster is commented out / hidden for the admin role
                if (
                  item.path === '/' ||
                  /* Specialty Disease Clinics & sub-pages are strictly for the clinical team — commented out for Hospital Administrator
                  item.path === '/clinics' ||
                  item.path?.startsWith('/clinics') ||
                  item.text === 'Specialty Disease Clinics' || */
                  /* item.path === '/timesheets' ||
                  item.path?.startsWith('/timesheets') ||
                  item.text === 'Workforce & Roster' || */
                  item.path === '/staff' ||
                  item.path?.startsWith('/staff') ||
                  item.path === '/hr' ||
                  item.path?.startsWith('/hr') ||
                  item.text === 'Staff Management' ||
                  item.path === '/finance' ||
                  item.path?.startsWith('/finance') ||
                  item.text === 'Finance Management' ||
                  item.path === '/reports' ||
                  item.path?.startsWith('/reports') ||
                  item.text === 'Reports' ||
                  item.path === '/analytics' ||
                  item.path?.startsWith('/analytics') ||
                  item.text === 'Enterprise Analytics' ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages') ||
                  item.text === 'Messages' ||
                  item.path === '/record-migration' ||
                  item.path?.startsWith('/record-migration') ||
                  item.path === '/settings?section=migration' ||
                  item.text === 'Data & Record Migration'
                ) {
                  return true;
                }
                return false;
              }

              // Messages and Workforce & Roster (Timesheet / Attendance / Shifts / Leave) are accessible to all authenticated hospital staff across all departments & roles
              if (
                item.path === '/messages' ||
                item.path?.startsWith('/messages') ||
                item.text === 'Messages' ||
                item.path === '/timesheets' ||
                item.path?.startsWith('/timesheets') ||
                item.text === 'Timesheet' ||
                item.text === 'Workforce & Roster'
              ) {
                return true;
              }

              // Front Desk / Receptionist / Record Officer / HIM roles must NOT see Staff Management (/staff, /hr)
              const isFrontDeskOrRecordsRole =
                ['RECEPTIONIST', 'FRONT_DESK', 'FRONTDESK', 'RECORDS', 'RECORD_OFFICER', 'HIM'].includes((userRole || '').toUpperCase()) ||
                (userDesignation || '').toLowerCase().includes('record') ||
                (userDesignation || '').toLowerCase().includes('front desk') ||
                (userDesignation || '').toLowerCase().includes('frontdesk') ||
                (userDesignation || '').toLowerCase().includes('reception') ||
                (userDesignation || '').toLowerCase().includes('health information');

              if (isFrontDeskOrRecordsRole && (
                item.path === '/staff' ||
                item.path?.startsWith('/staff') ||
                item.path === '/hr' ||
                item.path?.startsWith('/hr') ||
                item.text === 'Staff Management'
              )) {
                return false;
              }

              // Strict restriction for pure Record Officer / Front Desk / Receptionist / HIM roles:
              // Only show Records & Front Desk modules (never Clinical OPD / Specialty Clinics / Doctor / Lab / Pharmacy / Finance)
              const isPureRecordsOrFrontDesk =
                !isSuperAdmin &&
                !isHospitalAdmin &&
                isFrontDeskOrRecordsRole &&
                !['DOCTOR', 'NURSE'].includes((userRole || '').toUpperCase());

              if (isPureRecordsOrFrontDesk) {
                if (
                  item.path === '/' ||
                  item.path === '/patients' ||
                  item.path?.startsWith('/patients') ||
                  item.path === '/record-migration' ||
                  item.path?.startsWith('/record-migration') ||
                  item.path === '/visits' ||
                  item.path?.startsWith('/visits') ||
                  item.path === '/emr-workspace' ||
                  item.path?.startsWith('/emr-workspace') ||
                  item.path === '/appointments' ||
                  item.path?.startsWith('/appointments') ||
                  item.path === '/queues' ||
                  item.path?.startsWith('/queues') ||
                  item.path === '/timesheets' ||
                  item.path?.startsWith('/timesheets') ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages') ||
                  item.path === '/manual' ||
                  item.path?.startsWith('/manual')
                ) {
                  return true;
                }
                return false;
              }

              // 3. Supervisors with subordinates mapped in /staff/hierarchy can access Staff Management (Appraisals & Hierarchy)
              const isSupervisorRoleOrDesignation =
                (userRole || '').toLowerCase().includes('supervisor') ||
                (userDesignation || '').toLowerCase().includes('supervisor') ||
                (userDesignation || '').toLowerCase().includes('lead') ||
                (userDesignation || '').toLowerCase().includes('head') ||
                (userDesignation || '').toLowerCase().includes('director') ||
                (userDesignation || '').toLowerCase().includes('matron') ||
                (userDesignation || '').toLowerCase().includes('coordinator') ||
                (userDesignation || '').toLowerCase().includes('chief') ||
                (userDesignation || '').toLowerCase().includes('cno') ||
                (userDesignation || '').toLowerCase().includes('cmd') ||
                (userDesignation || '').toLowerCase().includes('consultant') ||
                (userDesignation || '').toLowerCase().includes('chair');

              const isSupervisorUser = !isFrontDeskOrRecordsRole && (hasSubordinates || isSupervisorRoleOrDesignation);
              if (isSupervisorUser && (
                item.path === '/staff' ||
                item.path?.startsWith('/staff') ||
                item.path === '/hr' ||
                item.path?.startsWith('/hr') ||
                item.text === 'Staff Management'
              )) {
                return true;
              }

              const allUserRoles = [user.role, ...(user.roles || [])].filter(Boolean) as string[];
              const effective = effectiveDesignation(allUserRoles, userDesignation);

              // Strict restriction for Cashier roles: only Dashboard, Billing / Cashier Desk, Queue Tracker, and Messages allowed
              if (isPureCashierStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/billing' ||
                  item.path?.startsWith('/billing') ||
                  item.path === '/queues' ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages')
                ) {
                  return true;
                }
                return false;
              }

              // Accounts with laboratory roles can always access Laboratory and Pathology module pages
              if (isLabStaff && (item.path === '/pathology' || item.path === '/lims' || item.path === '/lab')) {
                return true;
              }

              // Strictly hide Laboratory and Pathology modules & sub-pages from pure Pharmacy roles
              if (isPharmacist && !isSuperAdmin && !isLabStaff && (
                item.path === '/pathology' || item.path?.startsWith('/pathology') ||
                item.path === '/lims' || item.path?.startsWith('/lims') ||
                item.path === '/lab' || item.path?.startsWith('/lab')
              )) {
                return false;
              }

              // Accounts with pharmacy roles can always access Pharmacy Dispensary and Pharmacy Inventory module pages
              if (isPharmacist && (
                item.path === '/pharmacy' || item.path?.startsWith('/pharmacy') ||
                item.path === '/inventory' || item.path?.startsWith('/inventory')
              )) {
                return true;
              }

              // Accounts with mortician roles can always access Mortuary & Funeral module pages
              if (isMortician && (item.path === '/mortuary' || item.path?.startsWith('/mortuary'))) {
                return true;
              }

              // Standalone Patient Scans & Imaging is strictly for Doctors and Nurses;
              // Hide from Radiology staff who already have PACS & DICOM Viewer under the Radiology department menu
              if (item.path === '/radiology/pacs' && isUserRadiologyStaff(user)) {
                return false;
              }

              // Accounts with radiology roles can always access Radiology department module
              if (isRadiologist && (item.text === 'Radiology' || ((item.path === '/radiology' || item.path === '/radiology/orders') && item.children))) {
                return true;
              }

              // Accounts with physiotherapy roles can always access Physiotherapy & Rehab module pages
              if (isPhysio && (item.path === '/rehabilitation' || item.path?.startsWith('/rehabilitation') || item.path === '/physiotherapy' || item.path?.startsWith('/physiotherapy'))) {
                return true;
              }

              // Accounts with cashier roles can always access Billing & Internal Banking module pages
              if (isCashier && (item.path === '/billing' || item.path?.startsWith('/billing'))) {
                return true;
              }

              // AI Hospital Paper Folder & Record Migration Station (Retrospective Entries) is accessible to Super Admin, Admin, Records/HIM, Insurance, Doctors & Nurses
              if (item.path === '/record-migration' || item.path?.startsWith('/record-migration')) {
                return (
                  isSuperAdmin ||
                  isHospitalAdmin ||
                  isFrontDeskOrRecordsRole ||
                  isInsuranceStaff ||
                  ['DOCTOR', 'NURSE'].includes((userRole || '').toUpperCase()) ||
                  (userDesignation || '').toLowerCase().includes('doctor') ||
                  (userDesignation || '').toLowerCase().includes('nurse')
                );
              }

              // ── Internal Auditor: MUST be checked FIRST before generic finance/staff rules ─────────────────
              // Allowed: Dashboard, Finance Management (read), Audit Logs, Timesheets (read), Leave (read), Messages
              // NOT allowed: Staff Management, Internal Requests, Reports, Assets, Billing, Pharmacy, Inventory
              if (isPureAuditorStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/financial-audit' ||
                  item.path === '/audit-logs' ||
                  item.path?.startsWith('/audit-logs') ||
                  item.path === '/finance' ||
                  item.path?.startsWith('/finance') ||
                  item.path === '/timesheets' ||
                  item.path?.startsWith('/timesheets') ||
                  item.path === '/leave' ||
                  item.path?.startsWith('/leave') ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages')
                ) {
                  return true;
                }
                return false;
              }

              // Accounts with finance/accountant roles can always access Finance Management and Staff Management
              if (isFinanceStaff && (
                item.path === '/finance' || item.path?.startsWith('/finance') ||
                item.path === '/budgets' || item.path === '/financial-audit' ||
                item.text === 'Staff Management' || item.path === '/staff' || item.path?.startsWith('/staff')
              )) {
                return true;
              }

              // Accounts with insurance / HMO roles can always access Insurance HMO module pages
              if (isInsuranceStaff && (item.path === '/insurance-portal' || item.path?.startsWith('/insurance-portal'))) {
                return true;
              }

              // Finance / Accountant roles: Dashboard, Workforce & Roster, Finance Management, Staff Management (and all sub-pages), and Messages allowed
              if (isPureFinanceStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/finance' ||
                  item.path?.startsWith('/finance') ||
                  item.path === '/budgets' ||
                  item.path === '/financial-audit' ||
                  item.text === 'Staff Management' ||
                  item.path === '/staff' ||
                  item.path?.startsWith('/staff') ||
                  item.path === '/timesheets' ||
                  item.path?.startsWith('/timesheets') ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages')
                ) {
                  return true;
                }
                return false;
              }

              // Strict restriction for Insurance / HMO roles: only Dashboard, Insurance HMO, AI Paper Folder Scan, Messages allowed
              if (isPureInsuranceStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/insurance-portal' ||
                  item.path?.startsWith('/insurance-portal') ||
                  item.path === '/record-migration' ||
                  item.path?.startsWith('/record-migration') ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages')
                ) {
                  return true;
                }
                return false;
              }

              // Strict restriction for Pharmacy roles: only Dashboard, Pharmacy Dispensary, and Pharmacy Inventory allowed
              // Audit Logs (/audit-logs) is commented out / blocked for Pharmacy roles
              if (isPurePharmacyStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/pharmacy' ||
                  item.path?.startsWith('/pharmacy') ||
                  item.path === '/inventory' ||
                  item.path?.startsWith('/inventory') ||
                  item.path === '/timesheets' ||
                  item.path?.startsWith('/timesheets') ||
                  item.path === '/messages' ||
                  item.path?.startsWith('/messages') ||
                  /* item.path === '/audit-logs' ||
                  item.path?.startsWith('/audit-logs') || */
                  item.path === '/reports' ||
                  item.path?.startsWith('/reports')
                ) {
                  return true;
                }
                return false;
              }

              // Strict restriction for Mortician roles: only Dashboard and Mortuary & Funeral allowed
              if (isPureMorticianStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/mortuary' ||
                  item.path?.startsWith('/mortuary')
                ) {
                  return true;
                }
                return false;
              }

              // Strict restriction for Radiology / Radiographer roles: only Dashboard and Radiology allowed
              if (isPureRadiologyStaff) {
                if (item.path === '/radiology/pacs') {
                  return false;
                }
                if (
                  item.path === '/' ||
                  item.text === 'Radiology' ||
                  item.path === '/radiology' ||
                  item.path === '/radiology/orders'
                ) {
                  return true;
                }
                return false;
              }

              // Strict restriction for Physiotherapy role: only Dashboard and Physiotherapy & Rehab allowed
              if (isPurePhysioStaff) {
                if (
                  item.path === '/' ||
                  item.path === '/rehabilitation' ||
                  item.path?.startsWith('/rehabilitation') ||
                  item.path === '/physiotherapy' ||
                  item.path?.startsWith('/physiotherapy')
                ) {
                  return true;
                }
                return false;
              }

              // Check if user is a Clinician / Doctor
              const doctorTitles = ['Doctor', 'Senior Consultant', 'Chief Consultant', 'Chief Consultant Physician', 'Consultant', 'Medical Officer', 'Physician', 'Chief Medical Officer', 'CMO', 'GP', 'General Practitioner', 'Specialist', 'Surgeon', 'Intern', 'Attending Physician', 'Resident', 'Clinician'];
              const isDoctorUser = effective.some(d => doctorTitles.includes(d));

              // Hide Radiology and Mortuary modules from Laboratory roles (unless they also hold Doctor/Radiologist/Mortician roles)
              if (isLabStaff && !isSuperAdmin) {
                const isRadiologyStaff = userRole === 'RADIOLOGIST' || userRole === 'RADIOGRAPHER' || user?.roles?.includes('RADIOLOGIST') || user?.roles?.includes('RADIOGRAPHER') || (userDesignation || '').toLowerCase().includes('radiolog') || (userDesignation || '').toLowerCase().includes('radiograph');
                const isMorticianStaff = userRole === 'MORTICIAN' || user?.roles?.includes('MORTICIAN') || (userDesignation || '').toLowerCase().includes('mortician');

                if ((item.path === '/radiology' || item.path?.startsWith('/radiology')) && !isRadiologyStaff && !isDoctorUser) {
                  return false;
                }
                if ((item.path === '/mortuary' || item.path?.startsWith('/mortuary')) && !isMorticianStaff && !isDoctorUser) {
                  return false;
                }
              }

              // Allow Nurses direct access to Outpatient Care (OPD) & Queue Tracker for emergency / doctor-cover consultations
              if (item.path === '/opd' || item.path === '/queues') {
                const isNurseUser = !isDoctorUser && !isSuperAdmin && (user.role?.toUpperCase() === 'NURSE' || user.roles?.includes('NURSE') || (userDesignation || '').toLowerCase().includes('nurse') || (userDesignation || '').toLowerCase().includes('matron'));
                if (isNurseUser) {
                  return true;
                }
              }

              // Multi-Unit Cross-Posting & Rotational / Float Pool Module Unlocking
              // (e.g., Nurse covering A&E + TB-DOTS, Nurse posted to Blood Bank/Lab, or Rotational Ward Nurse)
              {
                const unitNames = [
                  ...(Array.isArray(user.departments) ? user.departments.map(d => `${d.name || ''} ${d.code || ''}`) : []),
                  ...(Array.isArray(user.additionalDepartments) ? user.additionalDepartments : []),
                ].join(' ').toLowerCase();
                const p = (item.path || '').toLowerCase();

                if (user.isRotational && (p === '/ipd' || p.startsWith('/ipd/') || p === '/nursing' || p.startsWith('/nursing/'))) {
                  return true;
                }
                if (unitNames) {
                  if ((p === '/specialty-clinics' || p.startsWith('/specialty-clinics/')) && /(tb|dots|art|hiv|malaria|immunization|epi|polio|specialty)/.test(unitNames)) return true;
                  if ((p === '/lims' || p.startsWith('/lims/')) && /(lab|laboratory|blood|transfusion|hematology|haematology)/.test(unitNames)) return true;
                  if ((p === '/ipd' || p.startsWith('/ipd/')) && /(emergency|a&e|accident|casualty|ward|inpatient|ipd|icu|paediatric|pediatric|medical|surgical|private)/.test(unitNames)) return true;
                  if ((p === '/theatre' || p.startsWith('/theatre/')) && /(theatre|theater|operating|perioperative)/.test(unitNames)) return true;
                  if ((p === '/maternity' || p.startsWith('/maternity/') || p === '/labour-ward') && /(maternity|labour|labor|delivery|anc|antenatal|midwif)/.test(unitNames)) return true;
                  if ((p === '/radiology' || p.startsWith('/radiology/')) && /(radiology|imaging|x-ray|xray|ultrasound|sonography)/.test(unitNames)) return true;
                  if ((p === '/pharmacy' || p.startsWith('/pharmacy/')) && /(pharmacy|dispensary)/.test(unitNames)) return true;
                  if ((p === '/rehabilitation' || p.startsWith('/rehabilitation/')) && /(physio|rehab)/.test(unitNames)) return true;
                  if (p === '/eye-clinic' && /(eye|ophthalm)/.test(unitNames)) return true;
                  if (p === '/dental-clinic' && /(dental|dentist)/.test(unitNames)) return true;
                }
              }

              // Check allowedDesignations first if explicitly defined
              if (item.allowedDesignations) {
                const isDesignationAllowed = item.allowedDesignations.some((d: string) => effective.includes(d));
                // Explicit match (e.g. Nurse / Student Nurse for Nursing Workspace) always takes precedence
                if (isDesignationAllowed && (userRole === 'NURSE' || !isDoctorUser || item.allowedDesignations.some(d => doctorTitles.includes(d)))) {
                  return true;
                }

                const hasDoctorAllowed = item.allowedDesignations.some(d => doctorTitles.includes(d));
                // If user is strictly a Doctor/Clinician and item specifies allowedDesignations without including Doctor/Clinician,
                // hide non-doctor modules (e.g. Nursing Workspace, Document DMS)
                if (isDoctorUser && !hasDoctorAllowed) {
                  return false;
                }

                if (isDesignationAllowed) return true;

                return false;
              }

              // Check permissions if specified
              if (item.permission) {
                return checkPermission(item.permission);
              }

              return true;
            });

            if (visibleItems.length === 0) return null;

            // Collect all visible sidebar paths so Layout can enforce URL route gating
            visibleItems.forEach((vi: NavItem) => {
              if (vi.path) collectedPaths.add(vi.path.split('?')[0].toLowerCase().replace(/\/$/, '') || '/');
              vi.children?.forEach((sub: SubNavItem) => {
                if (sub.path) collectedPaths.add(sub.path.split('?')[0].toLowerCase().replace(/\/$/, '') || '/');
                sub.children?.forEach((leaf: SubSubNavItem) => {
                  if (leaf.adminOnly && !isSuperAdmin && !isHospitalAdmin) return;
                  if (leaf.path) collectedPaths.add(leaf.path.split('?')[0].toLowerCase().replace(/\/$/, '') || '/');
                });
              });
            });

            return (
              <Box key={group.label} sx={{ mb: 0.2 }}>
                <ListItemButton onClick={() => toggle(group.label)} sx={{ borderRadius: 1.5, py: 0.3, px: 1.2, '&:hover': { background: 'transparent' } }}>
                  <ListItemText
                    primary={group.label.toUpperCase()}
                    primaryTypographyProps={{ sx: { color: 'rgba(255,255,255,0.45)', fontSize: '0.66rem', fontWeight: 800, letterSpacing: '0.08em' } }}
                  />
                  {open[group.label]
                    ? <ExpandLess sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }} />
                    : <ExpandMore sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }} />}
                </ListItemButton>
                <Collapse in={open[group.label]}>
                  <List disablePadding>
                    {visibleItems.map((item: NavItem) => {
                      const active = item.path === '/'
                        ? location.pathname === '/'
                        : location.pathname.startsWith(item.path);
                      const isSubOpen = openSubItems[item.text] ?? active;

                      return (
                        <Box key={item.text}>
                          <ListItemButton
                            component={NavLink}
                            to={item.path}
                            onClick={(e) => {
                              if (item.children) {
                                setOpenSubItems(prev => ({ ...prev, [item.text]: !isSubOpen }));
                              } else if (isMobile && onMobileClose) {
                                onMobileClose();
                              }
                            }}
                            sx={{
                              borderRadius: '8px', mb: 0.15, py: 0.45, px: 1.2,
                              color: active ? '#fff' : 'rgba(255,255,255,0.85)',
                              background: active
                                ? `linear-gradient(90deg, ${alpha(PRIMARY, 0.9)} 0%, ${alpha('#4c6ef5', 0.8)} 100%)`
                                : 'transparent',
                              boxShadow: active ? '0 2px 8px rgba(59,91,219,0.3)' : 'none',
                              transition: 'all 0.15s ease',
                              '&:hover': {
                                background: active ? undefined : 'rgba(255,255,255,0.07)',
                                color: '#fff',
                              },
                            }}
                          >
                            <ListItemIcon sx={{ color: 'inherit', minWidth: 28, '& svg': { fontSize: 17 } }}>
                              {item.icon}
                            </ListItemIcon>
                            <ListItemText
                              primary={item.text}
                              primaryTypographyProps={{ sx: { fontSize: '0.84rem', fontWeight: active ? 750 : 600, lineHeight: 1.25 } }}
                            />
                            {item.children ? (
                              isSubOpen ? (
                                <ExpandLess sx={{ color: 'rgba(255,255,255,0.6)', fontSize: 15 }} />
                              ) : (
                                <ExpandMore sx={{ color: 'rgba(255,255,255,0.6)', fontSize: 15 }} />
                              )
                            ) : active ? (
                              <Box sx={{ width: 4, height: 4, borderRadius: '50%', bgcolor: '#748ffc', ml: 0.5 }} />
                            ) : null}
                          </ListItemButton>

                          {/* Sub-category items (Level 2) */}
                          {item.children && (
                            <Collapse in={isSubOpen} timeout="auto" unmountOnExit>
                              <List disablePadding sx={{ ml: 1.0, pl: 0.8, borderLeft: '1.5px solid rgba(255, 255, 255, 0.15)' }}>
                                {(item.text === 'Pharmacy Dispensary' && !isPharmacist && !isSuperAdmin
                                  ? item.children.filter((sub: SubNavItem) => sub.path === '/pharmacy/queue')
                                  : item.text === 'Laboratory' && !isLabStaff && !isSuperAdmin
                                    ? item.children.filter((sub: SubNavItem) => sub.path === '/lims/orders')
                                    : item.text === 'Radiology' && !isRadiologist && !isSuperAdmin
                                      ? item.children.filter((sub: SubNavItem) => sub.path === '/radiology/orders')
                                      : item.children.filter((sub: SubNavItem) => !sub.moduleKey || config[sub.moduleKey] !== false)
                                ).map((sub: SubNavItem) => {
                                  const isChildActive =
                                    location.pathname === sub.path ||
                                    location.pathname.startsWith(sub.path + '/') ||
                                    (sub.path === '/pharmacy/queue' && (location.pathname === '/pharmacy' || location.pathname === '/pharmacy/')) ||
                                    (sub.path === '/lims/orders' && (location.pathname === '/lims' || location.pathname === '/lims/')) ||
                                    (sub.path === '/pathology/histology' && (location.pathname === '/pathology' || location.pathname === '/pathology/')) ||
                                    (sub.path === '/nursing/dashboard' && (location.pathname === '/nursing' || location.pathname === '/nursing/')) ||
                                    (sub.path === '/radiology/orders' && (location.pathname === '/radiology' || location.pathname === '/radiology/')) ||
                                    (sub.path === '/blood-bank/donors' && (location.pathname === '/blood-bank' || location.pathname === '/blood-bank/')) ||
                                    (sub.path === '/theatre/schedules' && (location.pathname === '/theatre' || location.pathname === '/theatre/')) ||
                                    (sub.path === '/ipd/icu/beds' && (location.pathname === '/ipd/icu' || location.pathname === '/ipd/icu/' || location.pathname === '/icu')) ||
                                    (sub.path === '/ipd/emergency/triage' && (location.pathname === '/ipd/emergency' || location.pathname === '/ipd/emergency/' || location.pathname === '/emergency')) ||
                                    (sub.path === '/ipd/maternity' && (location.pathname === '/ipd/maternity' || location.pathname === '/maternity/beds')) ||
                                    (sub.path === '/maternity/anc' && (location.pathname === '/maternity' || location.pathname === '/maternity/')) ||
                                    (sub.path === '/rehabilitation/sessions' && (location.pathname === '/rehabilitation' || location.pathname === '/rehabilitation/')) ||
                                    (sub.path === '/mortuary/ingestion' && (location.pathname === '/mortuary' || location.pathname === '/mortuary/')) ||
                                    (sub.path === '/billing/billing' && (location.pathname === '/billing' || location.pathname === '/billing/')) ||
                                    (sub.path === '/insurance-portal/claims' && (location.pathname === '/insurance-portal' || location.pathname === '/insurance-portal/')) ||
                                    (sub.path === '/finance/ledger' && (location.pathname === '/finance' || location.pathname === '/finance/')) ||
                                    (sub.path === '/assets/register' && (location.pathname === '/assets' || location.pathname === '/assets/')) ||
                                    (sub.path === '/security-iam/credentials' && (location.pathname === '/security-iam' || location.pathname === '/security-iam/')) ||
                                    (sub.path === '/architecture/layers' && (location.pathname === '/architecture' || location.pathname === '/architecture/')) ||
                                    (sub.path === '/reports/clinical' && (location.pathname === '/reports' || location.pathname === '/reports/')) ||
                                    (sub.path === '/analytics/overview' && (location.pathname === '/analytics' || location.pathname === '/analytics/')) ||
                                    (sub.path === '/messages/chat' && (location.pathname === '/messages' || location.pathname === '/messages/')) ||
                                    (sub.path === '/timesheets' && (location.pathname === '/timesheets' || location.pathname === '/timesheet' || location.pathname === '/staff/attendance-roster/timesheets'));
                                  const isSubSubOpen = openSubItems[sub.text] ?? isChildActive;

                                  return (
                                    <Box key={sub.text}>
                                      <ListItemButton
                                        component={NavLink}
                                        to={sub.path}
                                        onClick={(e) => {
                                          if (sub.children) {
                                            setOpenSubItems(prev => ({ ...prev, [sub.text]: !isSubSubOpen }));
                                          } else if (isMobile && onMobileClose) {
                                            onMobileClose();
                                          }
                                        }}
                                        sx={{
                                          borderRadius: '6px',
                                          mb: 0.1,
                                          py: 0.35,
                                          px: 0.8,
                                          position: 'relative',
                                          color: isChildActive ? '#60a5fa' : 'rgba(255,255,255,0.85)',
                                          background: isChildActive ? 'rgba(96, 165, 250, 0.12)' : 'transparent',
                                          borderLeft: isChildActive ? '2.5px solid #60a5fa' : '2.5px solid transparent',
                                          transition: 'all 0.15s ease',
                                          '&:hover': {
                                            background: 'rgba(255,255,255,0.06)',
                                            color: '#fff',
                                          },
                                        }}
                                      >
                                        {/* Horizontal connecting line to level 1 parent guide */}
                                        <Box
                                          sx={{
                                            position: 'absolute',
                                            left: -8,
                                            top: '50%',
                                            width: 6,
                                            height: '1.5px',
                                            bgcolor: isChildActive ? '#60a5fa' : 'rgba(255, 255, 255, 0.2)',
                                          }}
                                        />
                                        <ListItemIcon sx={{ color: 'inherit', minWidth: 20, '& svg': { fontSize: 14 } }}>
                                          {sub.icon}
                                        </ListItemIcon>
                                        <ListItemText
                                          primary={sub.text}
                                          title={sub.text}
                                          primaryTypographyProps={{
                                            sx: {
                                              fontSize: '0.78rem',
                                              fontWeight: isChildActive ? 750 : 550,
                                              lineHeight: 1.25,
                                            },
                                          }}
                                        />
                                        {sub.children ? (
                                          isSubSubOpen ? (
                                            <ExpandLess sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }} />
                                          ) : (
                                            <ExpandMore sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }} />
                                          )
                                        ) : null}
                                      </ListItemButton>

                                      {/* Level 3 Sub-sub-category items */}
                                      {sub.children && (
                                        <Collapse in={isSubSubOpen} timeout="auto" unmountOnExit>
                                          <List disablePadding sx={{ ml: 0.8, pl: 0.8, borderLeft: '1.5px solid rgba(96, 165, 250, 0.35)' }}>
                                            {sub.children
                                              .filter((leaf: SubSubNavItem) => !leaf.adminOnly || isSuperAdmin || isHospitalAdmin)
                                              .map((leaf: SubSubNavItem) => {
                                                const isLeafActive =
                                                  location.pathname === leaf.path ||
                                                  (leaf.path === '/inventory/master/catalogue' &&
                                                    (location.pathname === '/inventory' || location.pathname === '/inventory/master')) ||
                                                  (leaf.path === '/billing/billing' &&
                                                    (location.pathname === '/billing' || location.pathname === '/billing/')) ||
                                                  (leaf.path === '/billing/billing/refunds' &&
                                                    (location.pathname === '/billing/cashier/refunds')) ||
                                                  (leaf.path === '/assets/register/registry' &&
                                                    (location.pathname === '/assets' || location.pathname === '/assets/register')) ||
                                                  (leaf.path === '/staff/records/directory' &&
                                                    (location.pathname === '/staff' || location.pathname === '/staff/records'));

                                                return (
                                                  <ListItemButton
                                                    key={leaf.text}
                                                    component={NavLink}
                                                    to={leaf.path}
                                                    onClick={() => {
                                                      if (isMobile && onMobileClose) {
                                                        onMobileClose();
                                                      }
                                                    }}
                                                    sx={{
                                                      borderRadius: '4px',
                                                      mb: 0.1,
                                                      py: 0.25,
                                                      px: 0.6,
                                                      position: 'relative',
                                                      color: isLeafActive ? '#93c5fd' : 'rgba(255,255,255,0.8)',
                                                      background: isLeafActive ? 'rgba(147, 197, 253, 0.15)' : 'transparent',
                                                      transition: 'all 0.15s ease',
                                                      '&:hover': {
                                                        background: 'rgba(255,255,255,0.05)',
                                                        color: '#fff',
                                                      },
                                                    }}
                                                  >
                                                    {/* Horizontal branch connector to level 2 parent line */}
                                                    <Box
                                                      sx={{
                                                        position: 'absolute',
                                                        left: -8,
                                                        top: '50%',
                                                        width: 6,
                                                        height: '1.5px',
                                                        bgcolor: isLeafActive ? '#60a5fa' : 'rgba(96, 165, 250, 0.35)',
                                                      }}
                                                    />
                                                    <Box
                                                      sx={{
                                                        width: 4,
                                                        height: 4,
                                                        borderRadius: '50%',
                                                        bgcolor: isLeafActive ? '#60a5fa' : 'rgba(255,255,255,0.4)',
                                                        mr: 0.8,
                                                        flexShrink: 0,
                                                      }}
                                                    />
                                                    <ListItemText
                                                      primary={leaf.text}
                                                      title={leaf.text}
                                                      primaryTypographyProps={{
                                                        sx: {
                                                          fontSize: '0.74rem',
                                                          fontWeight: isLeafActive ? 750 : 500,
                                                          lineHeight: 1.25,
                                                        },
                                                      }}
                                                    />
                                                  </ListItemButton>
                                                );
                                              })}
                                          </List>
                                        </Collapse>
                                      )}
                                    </Box>
                                  );
                                })}
                              </List>
                            </Collapse>
                          )}
                        </Box>
                      );
                    })}
                  </List>
                </Collapse>
              </Box>
            );
          });
          const sortedPaths = Array.from(collectedPaths).sort();
          latestPathsRef.current = sortedPaths;
          const nextKey = sortedPaths.join('|');
          if (onAllowedPathsChange && nextKey !== lastReportedPathsKeyRef.current) {
            lastReportedPathsKeyRef.current = nextKey;
            queueMicrotask(() => onAllowedPathsChange(sortedPaths));
          }
          return renderedGroups;
        })()}
      </Box>

      {/* Bottom user */}
      <Box sx={{ px: 2, py: 1.0, borderTop: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
          <Avatar
            src={user?.profilePicture || undefined}
            sx={{ width: 30, height: 30, bgcolor: alpha(PRIMARY, 0.8), fontSize: '0.76rem', fontWeight: 700 }}
          >
            {initials}
          </Avatar>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography sx={{ color: '#fff', fontSize: '0.80rem', fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user ? `${user.firstName} ${user.lastName}` : 'Guest User'}
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.70rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user ? (userDesignation || user.roles?.[0] || user.role) : 'Visitor'}
            </Typography>
          </Box>
        </Box>
        {user && (
          <Button
            fullWidth
            size="small"
            variant="outlined"
            onClick={() => window.dispatchEvent(new CustomEvent('hospital_request_logout'))}
            startIcon={<Logout sx={{ fontSize: 15 }} />}
            sx={{
              mt: 1.25,
              borderRadius: '10px',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.78rem',
              py: 0.6,
              color: '#fca5a5',
              borderColor: 'rgba(248, 113, 113, 0.35)',
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              '&:hover': {
                borderColor: '#f87171',
                backgroundColor: 'rgba(239, 68, 68, 0.25)',
                color: '#ffffff',
              },
            }}
          >
            Sign Out
          </Button>
        )}
        <TerkAgeFooter variant="sidebar" />
      </Box>
    </Box>
  );

  if (isMobile) {
    return (
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onMobileClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: SIDEBAR_W,
            border: 'none',
            background: 'none',
          },
        }}
      >
        {sidebarContent}
      </Drawer>
    );
  }

  return (
    <Box
      sx={{
        display: { xs: 'none', md: 'flex' },
        width: SIDEBAR_W,
        minHeight: '100vh',
        position: 'fixed',
        left: 0, top: 0, bottom: 0,
        flexDirection: 'column',
        zIndex: 1200,
        transform: collapsed ? 'translateX(-100%)' : 'translateX(0)',
        transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
      }}
    >
      {sidebarContent}
    </Box>
  );
};

export default Sidebar;
