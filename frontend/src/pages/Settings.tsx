import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { alpha } from '@mui/material/styles';
import {
  Card, CardContent, Grid, Typography, TextField, Button, Box, Divider,
  Alert, Switch, FormControlLabel, Dialog, DialogTitle, DialogContent,
  DialogActions, Stack, MenuItem, Select, FormControl, InputLabel, List, ListItem, ListItemText, ListItemSecondaryAction, IconButton, Chip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, LinearProgress, CircularProgress, Tooltip, Paper, Avatar,
} from '@mui/material';
import {
  Settings as SettingsIcon, Shield, Storage, People, Add, Delete, AccountBalance, Badge as BadgeIcon,
  Visibility, VisibilityOff, MedicalServices, Edit, Bed, LocalHospital, SwapHoriz, PersonPin, Psychology,
  MemoryOutlined, SmartToy, Circle, Biotech, Download, CheckCircle, CheckCircleOutline, DeleteOutline,
  Refresh, CalendarMonth, ArrowForward, AutoAwesome, CloudQueue, CameraAlt, Key,
  CloudSync, Wifi, WifiOff, SyncAlt, CloudDownload, FolderSpecial, DeleteForever, WarningAmber
} from '@mui/icons-material';
import { NairaCircleIcon } from '../components/NairaIcon';
import { useSnackbar } from 'notistack';
import SystemHealthPanel from '../components/SystemHealthPanel';
import { api } from '../services/api';
import { WorkflowBuilder } from '../components/WorkflowBuilder';
import { NhmisScorecardManager } from '../components/NhmisScorecardManager';
import { ModuleConfig } from '../components/ModuleConfig';
import { ImmunizationClinicSettingsCard } from '../components/ImmunizationScheduleWorkspace';
import { PrintTemplateConfig } from '../components/PrintTemplateConfig';
import UniversalInteropStudio from '../components/UniversalInteropStudio';
import RecordMigration from './RecordMigration';
import SmartFhirMigrationStudio from '../components/SmartFhirMigrationStudio';
import FederalHospitalRegistrySelector from '../components/FederalHospitalRegistrySelector';
import LoginSlideshowManager from '../components/LoginSlideshowManager';

const Settings = () => {
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // ── Hospital Record & Data Migration Station State ─────────────────────────
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [activeMigrationPathway, setActiveMigrationPathway] = useState<'PAPER' | 'SMART_FHIR'>(() => {
    return searchParams.get('type') === 'paper' ? 'PAPER' : 'SMART_FHIR';
  });

  // ── Hospital Deployment Reset & Database Truncation State ──────────────────
  const [truncateStats, setTruncateStats] = useState<any>({
    patientCount: 0,
    encounterCount: 0,
    visitCount: 0,
    admissionCount: 0,
    prescriptionCount: 0,
    invoiceCount: 0,
    staffCount: 0,
    wardCount: 0,
    totalBedsCount: 0,
    totalInventoryCount: 0,
    totalRecords: 0
  });
  const [truncateModalOpen, setTruncateModalOpen] = useState(false);
  const [truncateConfirmPhrase, setTruncateConfirmPhrase] = useState('');
  const [preserveStaffAccounts, setPreserveStaffAccounts] = useState(true);
  const [newDeployHospitalName, setNewDeployHospitalName] = useState('');
  const [newDeployHospitalAddress, setNewDeployHospitalAddress] = useState('');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(false);
  const [isTruncating, setIsTruncating] = useState(false);
  const [truncateSuccessData, setTruncateSuccessData] = useState<any>(null);

  // ── Starter Catalog Onboarding (Fresh DB / Post Hard Reset) State ──────────
  const [starterModalOpen, setStarterModalOpen] = useState(false);
  const [starterOpts, setStarterOpts] = useState({ pharmacy: true, laboratory: true, billing: true });
  const [isOnboardingStarter, setIsOnboardingStarter] = useState(false);
  const [starterResult, setStarterResult] = useState<any>(null);

  const handleOnboardStarterCatalogs = async () => {
    setIsOnboardingStarter(true);
    try {
      const res = await api.post('/system/onboard-starter-catalogs', starterOpts);
      setStarterResult(res.data.data);
      enqueueSnackbar(res.data.message || 'Starter catalogs onboarded successfully!', { variant: 'success' });
      fetchTruncateStats();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to onboard starter catalogs', { variant: 'error' });
    } finally {
      setIsOnboardingStarter(false);
    }
  };

  // ── Hard Reset (Full Factory Wipe) State ───────────────────────────────────
  const [hardResetModalOpen, setHardResetModalOpen] = useState(false);
  const [hardResetConfirmPhrase, setHardResetConfirmPhrase] = useState('');
  const [isHardResetting, setIsHardResetting] = useState(false);
  const [hardResetSuccessData, setHardResetSuccessData] = useState<any>(null);
  const [hardResetPreserveStaffOrg, setHardResetPreserveStaffOrg] = useState(true);

  const fetchTruncateStats = async () => {
    try {
      const res = await api.get('/system/truncate-stats');
      if (res.data?.ok && res.data?.data) {
        setTruncateStats(res.data.data);
        if (res.data.data.hardResetActive) {
          localStorage.setItem('hard_reset_active', 'true');
        }
      }
    } catch (err) {
      console.error('Failed to fetch truncate stats:', err);
    }
  };

  useEffect(() => {
    fetchTruncateStats();
  }, []);

  const handleExecuteTruncate = async () => {
    if (truncateConfirmPhrase.trim().toUpperCase() !== 'TRUNCATE-DATA') {
      enqueueSnackbar('Please type TRUNCATE-DATA to confirm truncation', { variant: 'warning' });
      return;
    }

    setIsTruncating(true);
    try {
      const res = await api.post('/system/truncate-database', {
        confirmation: truncateConfirmPhrase.trim().toUpperCase(),
        preserveUsers: preserveStaffAccounts,
        newHospitalName: newDeployHospitalName.trim() || undefined,
        newHospitalAddress: newDeployHospitalAddress.trim() || undefined,
        autoBackup: autoBackupEnabled
      }, {
        timeout: 0, // No time limit regardless of database size
        skipOfflineQueue: true
      } as any);

      if (res.data?.ok) {
        setTruncateSuccessData(res.data);
        enqueueSnackbar('Database successfully truncated! Ready for new hospital deployment.', { variant: 'success' });
        fetchTruncateStats();
        window.dispatchEvent(new CustomEvent('hospital-config-updated'));
      }
    } catch (err: any) {
      console.error('Truncation failed:', err);
      enqueueSnackbar(err.response?.data?.message || 'Failed to truncate database', { variant: 'error' });
    } finally {
      setIsTruncating(false);
    }
  };

  const handleExecuteHardReset = async () => {
    if (hardResetConfirmPhrase.trim().toUpperCase() !== 'HARD-RESET') {
      enqueueSnackbar('Please type HARD-RESET to confirm full factory wipe', { variant: 'warning' });
      return;
    }

    setIsHardResetting(true);
    try {
      const res = await api.post('/system/hard-reset', {
        confirmation: 'HARD-RESET',
        newHospitalName: newDeployHospitalName.trim() || undefined,
        newHospitalAddress: newDeployHospitalAddress.trim() || undefined,
        autoBackup: autoBackupEnabled,
        preserveStaffAndOrg: hardResetPreserveStaffOrg,
      }, {
        timeout: 0, // No time limit regardless of database size
        skipOfflineQueue: true
      } as any);

      if (res.data?.ok) {
        localStorage.setItem('hard_reset_active', 'true');
        // Clear cached module localStorage records (Pathology, Mortuary, Archive, IHC, Deceased Queue)
        const keysToClear = [
          'smart_hospital_pathology_archive_v2',
          'smart_hospital_archive_locators_v2',
          'smart_hospital_pathology_ihc_v3',
          'faith_pathology_saved_reports_v2',
          'smart_hospital_mortuary_autopsies_v1',
          'smart_hospital_mortuary_releases_v1',
          'smart_hospital_deceased_queue_v1'
        ];
        keysToClear.forEach(k => localStorage.removeItem(k));

        setHardResetSuccessData(res.data);
        enqueueSnackbar(
          hardResetPreserveStaffOrg
            ? 'Hard Reset complete! All clinical, patient, inventory & financial data wiped — Staff Management, Roles & Organogram preserved.'
            : 'Hard Reset complete! All staff, rosters, wards, inventories, and patient records wiped (Super Admin & Data Dictionary preserved).',
          {
            variant: 'success',
            autoHideDuration: 6000
          }
        );
        fetchTruncateStats();
        fetchWards();
        fetchNurseShifts();
        window.dispatchEvent(new CustomEvent('hospital-config-updated'));
      }
    } catch (err: any) {
      console.error('Hard reset failed:', err);
      enqueueSnackbar(err.response?.data?.message || 'Failed to execute Hard Reset', { variant: 'error' });
    } finally {
      setIsHardResetting(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('modal') === 'paper') {
      setPaperModalOpen(true);
    }
    if (searchParams.get('type') === 'paper') {
      setActiveMigrationPathway('PAPER');
    } else if (searchParams.get('type') === 'smart-fhir') {
      setActiveMigrationPathway('SMART_FHIR');
    }
    if (searchParams.get('section') === 'migration') {
      const el = document.getElementById('hospital-migration-hub');
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 300);
      }
    }
  }, [searchParams]);

  // Registration Categories & Tariff Configuration
  const defaultCategories = [
    { code: 'INDIVIDUAL', name: 'Individual Account', fee: 1500 },
    { code: 'FAMILY', name: 'Family Package', fee: 3000 },
    { code: 'EMERGENCY', name: 'Emergency Triage', fee: 0 },
    { code: 'WALKIN', name: 'Walk-In Patient', fee: 1000 },
    { code: 'CORPORATE', name: 'Corporate Link', fee: 2500 },
    { code: 'INSURANCE', name: 'Insurance Managed', fee: 2000 },
    { code: 'LABOUR_DELIVERY', name: 'Labour & Delivery Fee', fee: 5000 }
  ];

  const [categories, setCategories] = useState<any[]>(() => {
    const saved = localStorage.getItem('registration_categories');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (!parsed.some((c: any) => c.code === 'LABOUR_DELIVERY')) {
        const updated = [...parsed, { code: 'LABOUR_DELIVERY', name: 'Labour & Delivery Fee', fee: 5000 }];
        localStorage.setItem('registration_categories', JSON.stringify(updated));
        return updated;
      }
      return parsed;
    }
    localStorage.setItem('registration_categories', JSON.stringify(defaultCategories));
    return defaultCategories;
  });

  const [newCatCode, setNewCatCode] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatFee, setNewCatFee] = useState('');
  const [openAddCat, setOpenAddCat] = useState(false);



  // Bank Management State
  const [banks, setBanks] = useState<any[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [openAddBank, setOpenAddBank] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [newBankCode, setNewBankCode] = useState('');
  const [newBankType, setNewBankType] = useState('COMMERCIAL');

  // ── Consultation Service Tariff ──────────────────────────────────────────
  const [consultServices, setConsultServices] = useState<any[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [openAddService, setOpenAddService] = useState(false);
  const [editingService, setEditingService] = useState<any>(null);
  const [svcForm, setSvcForm] = useState({ code: '', name: '', category: 'GENERAL', price: '', description: '', duration: '20', requiresDoctor: true });

  const fetchConsultServices = async () => {
    setLoadingServices(true);
    try {
      const res = await api.get('/workflow/consultation-services');
      setConsultServices(res.data?.data || []);
    } catch (err) { console.error(err); }
    finally { setLoadingServices(false); }
  };

  const handleSaveService = async () => {
    if (!svcForm.code || !svcForm.name || !svcForm.price) {
      enqueueSnackbar('Code, Name and Price are required', { variant: 'warning' }); return;
    }
    try {
      const payload = { ...svcForm, price: parseFloat(svcForm.price), duration: parseInt(svcForm.duration) || 20 };
      if (editingService) {
        await api.put(`/workflow/consultation-services/${editingService.id}`, payload);
        enqueueSnackbar('Service updated', { variant: 'success' });
      } else {
        await api.post('/workflow/consultation-services', payload);
        enqueueSnackbar('Service added', { variant: 'success' });
      }
      setOpenAddService(false);
      setEditingService(null);
      setSvcForm({ code: '', name: '', category: 'GENERAL', price: '', description: '', duration: '20', requiresDoctor: true });
      fetchConsultServices();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to save service', { variant: 'error' });
    }
  };

  const handleDeleteService = async (id: string) => {
    if (!window.confirm('Deactivate this service?')) return;
    try {
      await api.delete(`/workflow/consultation-services/${id}`);
      enqueueSnackbar('Service deactivated', { variant: 'info' });
      fetchConsultServices();
    } catch (err: any) {
      enqueueSnackbar('Failed to deactivate', { variant: 'error' });
    }
  };

  const fetchBanks = async () => {
    setBankLoading(true);
    try {
      const res = await api.get('/system/banks');
      if (res.data?.ok) { setBanks(res.data.data); }
    } catch (err) { console.error('Failed to load banks:', err); }
    finally { setBankLoading(false); }
  };

  // ── NMRS / OpenMRS Integration State ──────────────────────────────────────
  const [nmrsConfig, setNmrsConfig] = useState<any>({
    openmrsBaseUrl: 'http://localhost:8080/openmrs',
    openmrsUsername: 'admin',
    openmrsPassword: 'Admin123',
    facilityName: 'Faith Foundation Specialist Hospital',
    facilityDATIMCode: 'DATIM-NIG-7821',
    facilityDhprsCode: 'DHPRS-FCT-0482',
    facilityNhfrCode: 'NHFR-2489-01',
    nhtdaoRegistered: true,
    stateName: 'Benue',
    lgaName: 'Makurdi',
    autoSyncEnabled: true,
    ndrVersion: '1.6',
    mysqlHost: '',
    mysqlPort: 3306,
    mysqlUser: 'root',
    mysqlPassword: '',
    mysqlDatabase: 'openmrs'
  });
  const [nmrsStatus, setNmrsStatus] = useState<{
    tested: boolean;
    connected: boolean;
    latencyMs?: number;
    message?: string;
    checking?: boolean;
  }>({ tested: false, connected: false });
  const [pullingNmrs, setPullingNmrs] = useState(false);
  const [nmrsPullProgress, setNmrsPullProgress] = useState<any>(null);
  const [pullingNmrsForms, setPullingNmrsForms] = useState(false);
  const [savingNmrs, setSavingNmrs] = useState(false);
  const [showOpenmrsPassword, setShowOpenmrsPassword] = useState(false);
  const [showMysqlPassword, setShowMysqlPassword] = useState(false);
  const [mysqlStatus, setMysqlStatus] = useState<{ testing?: boolean; connected?: boolean; message?: string; patients?: number } | null>(null);

  const handleTestMySql = async () => {
    setMysqlStatus({ testing: true });
    try {
      const res = await api.post('/nmrs/mysql/test', {
        mysqlHost: nmrsConfig.mysqlHost,
        mysqlPort: nmrsConfig.mysqlPort,
        mysqlUser: nmrsConfig.mysqlUser,
        mysqlPassword: nmrsConfig.mysqlPassword,
        mysqlDatabase: nmrsConfig.mysqlDatabase
      }, { timeout: 20000 });
      const d = res.data?.data || {};
      setMysqlStatus({ connected: !!d.connected, message: d.message, patients: d.totalActivePatients });
      enqueueSnackbar(d.message || (d.connected ? 'MySQL connected' : 'MySQL connection failed'), { variant: d.connected ? 'success' : 'warning', autoHideDuration: 8000 });
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message;
      setMysqlStatus({ connected: false, message: msg });
      enqueueSnackbar(msg, { variant: 'error' });
    }
  };

  const fetchNmrsConfig = async () => {
    try {
      const res = await api.get('/nmrs/config');
      if (res.data?.data) {
        setNmrsConfig(res.data.data);
        setHospitalInfo(prev => ({
          ...prev,
          openmrsUrl: res.data.data.openmrsBaseUrl || prev.openmrsUrl,
          openmrsUsername: res.data.data.openmrsUsername || prev.openmrsUsername,
          openmrsPassword: res.data.data.openmrsPassword || prev.openmrsPassword
        }));
      }
    } catch (err) {
      console.warn('Failed to load NMRS config:', err);
    }
  };

  const handleTestNmrsConnection = async () => {
    setNmrsStatus(prev => ({ ...prev, checking: true }));
    try {
      const res = await api.post('/nmrs/test-connection', {
        serverUrl: nmrsConfig.openmrsBaseUrl,
        username: nmrsConfig.openmrsUsername,
        password: nmrsConfig.openmrsPassword
      });
      const data = res.data?.data || {};
      setNmrsStatus({
        tested: true,
        connected: data.connected || false,
        latencyMs: data.latencyMs,
        message: data.message,
        checking: false
      });
      if (data.connected) {
        enqueueSnackbar(`Connected to OpenMRS Server (${data.latencyMs}ms)`, { variant: 'success' });
      } else {
        enqueueSnackbar(data.message || 'Connection failed', { variant: 'warning' });
      }
    } catch (err: any) {
      setNmrsStatus({
        tested: true,
        connected: false,
        message: 'OpenMRS Host is offline on hospital LAN.',
        checking: false
      });
      enqueueSnackbar('OpenMRS Host is offline or unreachable on hospital LAN.', { variant: 'error' });
    }
  };

  const handleSaveNmrsConfig = async () => {
    setSavingNmrs(true);
    try {
      await api.post('/nmrs/config', nmrsConfig);
      setHospitalInfo(prev => ({
        ...prev,
        openmrsUrl: nmrsConfig.openmrsBaseUrl,
        openmrsUsername: nmrsConfig.openmrsUsername,
        openmrsPassword: nmrsConfig.openmrsPassword
      }));
      enqueueSnackbar('NMRS configuration saved successfully', { variant: 'success' });
      handleTestNmrsConnection();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to save configuration', { variant: 'error' });
    } finally {
      setSavingNmrs(false);
    }
  };

  const handlePullAllNmrsPatients = async () => {
    setPullingNmrs(true);
    setNmrsPullProgress(null);
    try {
      await api.post('/nmrs/pull-all-patients', {}, { timeout: 30000 });
      enqueueSnackbar('Cohort sync started in the background. Progress is shown below the button.', { variant: 'info', autoHideDuration: 4000 });

      // Poll job status every 3 seconds until finished
      // eslint-disable-next-line no-constant-condition
      while (true) {
        await new Promise((r) => setTimeout(r, 3000));
        let job: any = null;
        try {
          const statusRes = await api.get('/nmrs/pull-all-patients/status', { timeout: 15000 });
          job = statusRes.data?.data;
        } catch {
          continue; // transient poll error — keep polling
        }
        if (!job) break;
        setNmrsPullProgress(job);
        if (job.status === 'COMPLETED') {
          enqueueSnackbar(job.message || 'All NMRS patients & forms pulled and synced into TerkHealth360!', { variant: 'success', autoHideDuration: 8000 });
          break;
        }
        if (job.status === 'FAILED') {
          enqueueSnackbar(job.message || 'Cohort sync failed', { variant: 'error', autoHideDuration: 8000 });
          break;
        }
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to pull patients from OpenMRS host';
      enqueueSnackbar(msg, { variant: 'error', autoHideDuration: 8000 });
    } finally {
      setPullingNmrs(false);
    }
  };

  const handlePullAllNmrsForms = async () => {
    setPullingNmrsForms(true);
    enqueueSnackbar('Pulling official national form schemas from OpenMRS host...', { variant: 'info', autoHideDuration: 4000 });
    try {
      const res = await api.post('/nmrs/forms/pull-all', {}, { timeout: 600000 });
      enqueueSnackbar(res.data?.message || 'All official form schemas pulled from OpenMRS into TerkHealth360!', { variant: 'success', autoHideDuration: 6000 });
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to pull form schemas from OpenMRS host';
      enqueueSnackbar(msg, { variant: 'error', autoHideDuration: 8000 });
    } finally {
      setPullingNmrsForms(false);
    }
  };

  // ── Nurse Shift Configuration State ─────────────────────────────────────
  const [nurseShifts, setNurseShifts] = useState<any[]>([]);
  const [openAddShift, setOpenAddShift] = useState(false);
  const [shiftForm, setShiftForm] = useState({
    code: '',
    name: '',
    startTime: '08:00',
    endTime: '16:00',
    description: '',
    color: '#2563eb',
  });

  const fetchNurseShifts = async () => {
    try {
      const res = await api.get('/ward-roster/shifts');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setNurseShifts(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching nurse shifts:', err);
    }
  };

  const handleSaveNurseShifts = async (updatedShifts: any[]) => {
    try {
      await api.post('/ward-roster/shifts', { shifts: updatedShifts });
      setNurseShifts(updatedShifts);
      enqueueSnackbar('Nurse shift configurations saved successfully!', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to save shift config', { variant: 'error' });
    }
  };

  const handleAddShift = () => {
    if (!shiftForm.code || !shiftForm.name || !shiftForm.startTime || !shiftForm.endTime) {
      enqueueSnackbar('Code, Name, Start and End times are required', { variant: 'warning' });
      return;
    }
    const code = shiftForm.code.toUpperCase().replace(/\s+/g, '_');
    const label = `${shiftForm.name} (${shiftForm.startTime}–${shiftForm.endTime})`;
    const newShift = { ...shiftForm, code, label };
    const updated = [...nurseShifts, newShift];
    handleSaveNurseShifts(updated);
    setOpenAddShift(false);
    setShiftForm({ code: '', name: '', startTime: '08:00', endTime: '16:00', description: '', color: '#2563eb' });
  };

  const handleDeleteShift = (code: string) => {
    const updated = nurseShifts.filter(s => s.code !== code);
    handleSaveNurseShifts(updated);
  };

  useEffect(() => {
    fetchBanks();
    fetchConsultServices();
    fetchNurseShifts();
    fetchWards();
    fetchNmrsConfig();
  }, []);

  const handleAddBank = async () => {
    if (!newBankName || !newBankType) {
      enqueueSnackbar('Bank name and type are required', { variant: 'warning' });
      return;
    }
    try {
      const res = await api.post('/system/banks', {
        name: newBankName.trim(),
        code: newBankCode.trim() || null,
        type: newBankType,
      });
      if (res.data?.ok) {
        enqueueSnackbar('Bank added successfully', { variant: 'success' });
        setOpenAddBank(false);
        setNewBankName('');
        setNewBankCode('');
        fetchBanks();
      }
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to add bank', { variant: 'error' });
    }
  };

  const handleDeleteBank = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this bank?')) return;
    try {
      const res = await api.delete(`/system/banks/${id}`);
      if (res.data?.ok) {
        enqueueSnackbar('Bank deleted successfully', { variant: 'info' });
        fetchBanks();
      }
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to delete bank', { variant: 'error' });
    }
  };

  const handleAddCategory = () => {
    if (!newCatCode || !newCatName || newCatFee === '') {
      enqueueSnackbar('All fields are required', { variant: 'warning' });
      return;
    }
    const cleanCode = newCatCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (cleanCode.length === 0) {
      enqueueSnackbar('Enter a valid category code (Alphanumeric)', { variant: 'warning' });
      return;
    }
    if (categories.some(c => c.code === cleanCode)) {
      enqueueSnackbar('A category with this code already exists', { variant: 'error' });
      return;
    }
    const updated = [
      ...categories,
      { code: cleanCode, name: newCatName.trim(), fee: parseFloat(newCatFee) || 0 }
    ];
    setCategories(updated);
    localStorage.setItem('registration_categories', JSON.stringify(updated));
    enqueueSnackbar('Registration category added', { variant: 'success' });
    setOpenAddCat(false);
    setNewCatCode('');
    setNewCatName('');
    setNewCatFee('');
  };

  const handleDeleteCategory = (code: string) => {
    if (categories.length <= 1) {
      enqueueSnackbar('At least one category is required', { variant: 'error' });
      return;
    }
    const updated = categories.filter(c => c.code !== code);
    setCategories(updated);
    localStorage.setItem('registration_categories', JSON.stringify(updated));
    enqueueSnackbar('Registration category deleted', { variant: 'info' });
  };

  const handleUpdateFee = (code: string, feeStr: string) => {
    const newFee = parseFloat(feeStr) || 0;
    const updated = categories.map(c => c.code === code ? { ...c, fee: newFee } : c);
    setCategories(updated);
    localStorage.setItem('registration_categories', JSON.stringify(updated));
  };

  // ── Staff ID Format ─────────────────────────────────────────────────────
  const defaultStaffIdFormat = { prefix: 'FF', separator: '-', digits: 4, startFrom: 1 };
  const [staffIdFormat, setStaffIdFormat] = useState(() => {
    const saved = localStorage.getItem('staff_id_format');
    return saved ? JSON.parse(saved) : defaultStaffIdFormat;
  });
  const [savingFormat, setSavingFormat] = useState(false);

  const staffIdPreview = `${staffIdFormat.prefix}${staffIdFormat.separator}${String(staffIdFormat.startFrom).padStart(staffIdFormat.digits, '0')}`;

  const handleSaveStaffIdFormat = async () => {
    setSavingFormat(true);
    try {
      localStorage.setItem('staff_id_format', JSON.stringify(staffIdFormat));
      // Also push to backend so next-id endpoint uses the same format
      await api.put('/system/settings', { key: 'staffIdFormat', value: staffIdFormat });
      enqueueSnackbar('Staff ID format saved successfully', { variant: 'success' });
    } catch {
      // Saved to localStorage at least
      enqueueSnackbar('Staff ID format saved locally', { variant: 'info' });
    } finally {
      setSavingFormat(false);
    }
  };

  // State
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(
    localStorage.getItem('2fa_enabled') === 'true'
  );
  const [open2FA, setOpen2FA] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [is2FARegistered, setIs2FARegistered] = useState(
    localStorage.getItem('2fa_registered') === 'true'
  );
  const [maskCredentials, setMaskCredentials] = useState(true);

  // Hospital General Info State
  const [hospitalInfo, setHospitalInfo] = useState({
    name: 'Faith Foundation Mission Hospital, Nsukka',
    subtitle: 'Mission Hospital · Jehovah Rapha',
    mission: 'Empowering clinical excellence through integrated medical records and compassionate care.',
    email: 'admin@hospital.com',
    address: 'No. 20 Ogurugu Road Nsukka, Enugu State, Nigeria',
    phone: '',
    website: '',
    openmrsUrl: '',
    openmrsUsername: '',
    openmrsPassword: '',
  });
  const [savingHospital, setSavingHospital] = useState(false);

  // Load hospital info from backend on mount
  useEffect(() => {
    api.get('/config/modules').then(res => {
      if (res.data?.success) {
        const configs = res.data.data;
        const get = (key: string) => configs.find((c: any) => c.moduleKey === key)?.description;
        setHospitalInfo(prev => ({
          ...prev,
          name:            get('HOSPITAL_NAME')        || prev.name,
          subtitle:        get('HOSPITAL_SUBTITLE')    || prev.subtitle,
          mission:         get('HOSPITAL_MISSION')     || prev.mission,
          email:           get('HOSPITAL_EMAIL')       || prev.email,
          address:         get('HOSPITAL_ADDRESS')     || prev.address,
          phone:           get('HOSPITAL_PHONE')       || prev.phone,
          website:         get('HOSPITAL_WEBSITE')     || prev.website,
          openmrsUrl:      get('OPENMRS_BASE_URL')     || prev.openmrsUrl,
          openmrsUsername: get('OPENMRS_USERNAME')     || prev.openmrsUsername,
          openmrsPassword: get('OPENMRS_PASSWORD')     || prev.openmrsPassword,
        }));
      }
    }).catch(console.error);
  }, []);

  const saveHospitalInfo = async () => {
    setSavingHospital(true);
    try {
      await Promise.all([
        api.put('/config/modules/HOSPITAL_NAME',     { description: hospitalInfo.name,     isActive: true }),
        api.put('/config/modules/HOSPITAL_SUBTITLE', { description: hospitalInfo.subtitle, isActive: true }),
        api.put('/config/modules/HOSPITAL_MISSION',  { description: hospitalInfo.mission,  isActive: true }),
        api.put('/config/modules/HOSPITAL_EMAIL',    { description: hospitalInfo.email,    isActive: true }),
        api.put('/config/modules/HOSPITAL_ADDRESS',  { description: hospitalInfo.address,  isActive: true }),
        api.put('/config/modules/HOSPITAL_PHONE',    { description: hospitalInfo.phone,    isActive: true }),
        api.put('/config/modules/HOSPITAL_WEBSITE',  { description: hospitalInfo.website,  isActive: true }),
        api.put('/config/modules/OPENMRS_BASE_URL',  { description: hospitalInfo.openmrsUrl, isActive: true }),
        api.put('/config/modules/OPENMRS_USERNAME',  { description: hospitalInfo.openmrsUsername, isActive: true }),
        api.put('/config/modules/OPENMRS_PASSWORD',  { description: hospitalInfo.openmrsPassword, isActive: true }),
      ]);
      localStorage.setItem('app_hospital_name', hospitalInfo.name);
      localStorage.setItem('app_hospital_subtitle', hospitalInfo.subtitle);
      localStorage.setItem('app_hospital_mission', hospitalInfo.mission);
      window.dispatchEvent(new Event('hospital-config-updated'));
      if (hospitalInfo.openmrsUrl) {
        api.post('/nmrs/config', {
          ...nmrsConfig,
          openmrsBaseUrl: hospitalInfo.openmrsUrl,
          openmrsUsername: hospitalInfo.openmrsUsername || nmrsConfig.openmrsUsername,
          openmrsPassword: hospitalInfo.openmrsPassword || nmrsConfig.openmrsPassword
        }).then(() => {
          setNmrsConfig((prev: any) => ({
            ...prev,
            openmrsBaseUrl: hospitalInfo.openmrsUrl,
            openmrsUsername: hospitalInfo.openmrsUsername || prev.openmrsUsername,
            openmrsPassword: hospitalInfo.openmrsPassword || prev.openmrsPassword
          }));
        }).catch(() => {});
      }
      enqueueSnackbar('Hospital settings saved successfully!', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar('Failed to save hospital settings', { variant: 'error' });
    } finally {
      setSavingHospital(false);
    }
  };
  // Raw vs Masked configs
  const configs = {
    dbUrl: 'mysql://admin_db_user:Secr3tP@ssw0rd99!@localhost:3306/smart_hospital',
    jwtSecret: 'super_secret_jwt_sign_key_smart_hms_2026_production',
    agoraAppId: 'agora_app_id_9011_live_token_77a4a9c8d',
    smtpPass: 'smtp_auth_pass_word_xyz_smtp_server_123',
  };
  const handle2FAToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    if (checked) {
      setOpen2FA(true);
    } else {
      setTwoFactorEnabled(false);
      setIs2FARegistered(false);
      localStorage.setItem('2fa_enabled', 'false');
      localStorage.setItem('2fa_registered', 'false');
      enqueueSnackbar('Two-Factor Authentication disabled', { variant: 'info' });
    }
  };
  const handleVerify2FA = () => {
    if (verificationCode.trim().length === 6) {
      setTwoFactorEnabled(true);
      setIs2FARegistered(true);
      localStorage.setItem('2fa_enabled', 'true');
      localStorage.setItem('2fa_registered', 'true');
      enqueueSnackbar('Two-Factor Authentication configured successfully!', { variant: 'success' });
      setOpen2FA(false);
      setVerificationCode('');
    } else {
      enqueueSnackbar('Please enter a valid 6-digit verification code', { variant: 'error' });
    }
  };
  const maskValue = (val: string, show: boolean) => {
    if (show) return val;
    const urlParts = val.split('@');
    if (urlParts.length > 1) {
      return `${urlParts[0].substring(0, 15)}:******@${urlParts[1]}`;
    }
    return val.substring(0, 6) + '**********************';
  };

  // ── Ward Management State ───────────────────────────────────────────────
  const WARD_CATEGORIES = ['EMERGENCY', 'MEDICAL', 'SURGICAL', 'PRIVATE', 'ICU', 'MATERNITY', 'PAEDIATRIC', 'GENERAL'];
  const WARD_GENDERS = ['MALE', 'FEMALE', 'MIXED'];
  const WARD_COLORS_MAP: Record<string, string> = {
    EMERGENCY: '#f03e3e', MEDICAL: '#3b5bdb', SURGICAL: '#0ca678',
    PRIVATE: '#6741d9', ICU: '#e67700', MATERNITY: '#c2255c',
    PAEDIATRIC: '#f59f00', GENERAL: '#495057',
  };

  const [wards, setWards] = useState<any[]>([]);
  const [wardsLoading, setWardsLoading] = useState(false);
  const [openAddWard, setOpenAddWard] = useState(false);
  const [wardSettingsOpen, setWardSettingsOpen] = useState(false);
  const [addWardModalOpen, setAddWardModalOpen] = useState(false);
  const [editWardModalOpen, setEditWardModalOpen] = useState(false);
  const [selectedWard, setSelectedWard] = useState<any>(null);
  const [editingWard, setEditingWard] = useState<any>(null);
  const [wardForm, setWardForm] = useState({
    name: '', wardCategory: 'GENERAL', gender: 'MIXED', capacity: '10', description: '', color: '',
  });

  const handleCreateWard = async () => {
    if (!wardForm.name) {
      enqueueSnackbar('Ward Name is required', { variant: 'warning' });
      return;
    }
    try {
      await api.post('/wards', { ...wardForm, capacity: Number(wardForm.capacity) || 10 });
      enqueueSnackbar('New hospital ward created successfully', { variant: 'success' });
      setAddWardModalOpen(false);
      setWardForm({ name: '', wardCategory: 'GENERAL', gender: 'MIXED', capacity: '10', description: '', color: '#3f51b5' });
      fetchWards();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to create ward', { variant: 'error' });
    }
  };

  const handleOpenEditWard = (ward: any) => {
    setSelectedWard(ward);
    setWardForm({
      name: ward.name || '',
      wardCategory: ward.wardCategory || ward.type || 'GENERAL',
      gender: ward.gender || 'MIXED',
      capacity: String(ward.capacity || 10),
      description: ward.description || '',
      color: ward.color || '#3f51b5'
    });
    setEditWardModalOpen(true);
  };

  const handleUpdateWard = async () => {
    if (!selectedWard || !wardForm.name) return;
    try {
      await api.put(`/wards/${selectedWard.id}`, { ...wardForm, capacity: Number(wardForm.capacity) || 10 });
      enqueueSnackbar('Ward updated successfully', { variant: 'success' });
      setEditWardModalOpen(false);
      setSelectedWard(null);
      fetchWards();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to update ward', { variant: 'error' });
    }
  };

  const handleDeleteWard = async (wardId: string, wardName: string) => {
    if (!window.confirm(`Are you sure you want to delete "${wardName}"?`)) return;
    try {
      await api.delete(`/wards/${wardId}`);
      enqueueSnackbar(`Ward "${wardName}" deleted`, { variant: 'info' });
      fetchWards();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to delete ward', { variant: 'error' });
    }
  };

  const fetchWards = async () => {
    setWardsLoading(true);
    try {
      const res = await api.get('/wards');
      setWards(res.data);
    } catch (err) { console.error(err); }
    finally { setWardsLoading(false); }
  };


  const handleSaveWard = async () => {
    if (!wardForm.name || !wardForm.wardCategory) {
      enqueueSnackbar('Name and Category are required', { variant: 'warning' }); return;
    }
    try {
      const payload = { ...wardForm, color: wardForm.color || WARD_COLORS_MAP[wardForm.wardCategory] };
      if (editingWard) {
        await api.put(`/wards/${editingWard.id}`, payload);
        enqueueSnackbar('Ward updated', { variant: 'success' });
      } else {
        await api.post('/wards', payload);
        enqueueSnackbar('Ward created — beds auto-generated', { variant: 'success' });
      }
      setOpenAddWard(false);
      setEditingWard(null);
      setWardForm({ name: '', wardCategory: 'MEDICAL', gender: 'MIXED', capacity: '10', description: '', color: '' });
      fetchWards();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to save ward', { variant: 'error' });
    }
  };

  const handleDeactivateWard = async (id: string) => {
    if (!window.confirm('Deactivate this ward?')) return;
    try {
      await api.delete(`/wards/${id}`);
      enqueueSnackbar('Ward deactivated', { variant: 'info' });
      fetchWards();
    } catch { enqueueSnackbar('Failed to deactivate ward', { variant: 'error' }); }
  };




  // ── AI Engine Configuration State ───────────────────────────────────────────
  const [aiLlmEnabled, setAiLlmEnabled] = useState(false);
  const [aiOllamaModel, setAiOllamaModel] = useState('medllama2');
  const [ollamaStatus, setOllamaStatus] = useState<'running' | 'offline' | 'checking'>('checking');
  const [ollamaModels, setOllamaModels] = useState<{ name: string; sizeMB: number }[]>([]);
  const [hostPlatform, setHostPlatform] = useState<'win32' | 'darwin' | 'linux' | string>('darwin');
  const [selectedOsTab, setSelectedOsTab] = useState<'auto' | 'win32' | 'darwin' | 'linux'>('auto');
  const [startingService, setStartingService] = useState(false);
  const [savingAiConfig, setSavingAiConfig] = useState(false);

  // Gemini & Multimodal Vision Configuration
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3.6-flash');
  const [geminiModelSecondary, setGeminiModelSecondary] = useState('gemini-2.5-flash');
  const [geminiModelTertiary, setGeminiModelTertiary] = useState('gemini-2.5-pro');
  const [visionLocalModel, setVisionLocalModel] = useState('llama3.2-vision');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testingModelTarget, setTestingModelTarget] = useState<string>('');
  const [geminiTestResult, setGeminiTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Per-model download state: { [modelValue]: { progress: 0-100, status: 'idle'|'pulling'|'done'|'error', statusText: string } }
  const [pullState, setPullState] = useState<Record<string, { progress: number; status: 'idle'|'pulling'|'done'|'error'; statusText: string }>>({});

  const AVAILABLE_MODELS = [
    { value: 'medgemma:4b', label: 'MedGamma / MedGemma 4B ★ (Medical Vision AI)', desc: 'Google Health · Trained on Medical Images (X-Rays, MRI, CT, Derm, Histopath) & Clinical Text · ~3.3 GB', recommended: true },
    { value: 'medgemma:27b', label: 'MedGamma / MedGemma 27B (Medical AI)', desc: 'Google Health · High-Accuracy Clinical Reasoning & Medical Text Analysis · ~16 GB', recommended: false },
    { value: 'medgamma', label: 'MedGamma (Community Medical AI)', desc: 'Radiology Report Generation & Diagnostic Reasoning · ~4.2 GB', recommended: false },
    { value: 'llama3.2-vision:latest', label: 'Llama 3.2 Vision 11B (Latest)', desc: 'Multimodal Vision & Clinical OCR · Drug Package Recognition · ~7.9 GB', recommended: false },
    { value: 'llava', label: 'LLaVA 7B (Vision & OCR)', desc: 'Medical Image & Document OCR · ~4.5 GB', recommended: false },
    { value: 'qwen2.5:7b', label: 'Qwen 2.5 (7B)', desc: 'Advanced Clinical Reasoning & Parsing · ~4.7 GB', recommended: false },
    { value: 'medllama2', label: 'MedLlama2', desc: 'Medical-tuned · 4-bit · ~3.8 GB', recommended: false },
    { value: 'llama3:8b', label: 'Llama 3 8B', desc: 'General purpose · 4-bit · ~4.7 GB', recommended: false },
    { value: 'mistral:7b', label: 'Mistral 7B', desc: 'Fast inference · 4-bit · ~4.1 GB', recommended: false },
    { value: 'llama2:7b', label: 'Llama 2 7B', desc: 'Balanced · 4-bit · ~3.8 GB', recommended: false },
  ];

  // Load AI config from backend on mount
  useEffect(() => {
    api.get('/openmed/ai-config').then(res => {
      if (res.data?.success && res.data.data) {
        setAiLlmEnabled(res.data.data.llmEnabled ?? false);
        setAiOllamaModel(res.data.data.ollamaModel ?? 'medllama2');
        if (res.data.data.geminiApiKey) setGeminiApiKey(res.data.data.geminiApiKey);
        if (res.data.data.geminiModel) setGeminiModel(res.data.data.geminiModel);
        if (res.data.data.geminiModelSecondary) setGeminiModelSecondary(res.data.data.geminiModelSecondary);
        if (res.data.data.geminiModelTertiary) setGeminiModelTertiary(res.data.data.geminiModelTertiary);
        if (res.data.data.visionLocalModel) setVisionLocalModel(res.data.data.visionLocalModel);
      }
    }).catch(() => {});
  }, []);

  // Poll Ollama status every 10 seconds (silent background refresh, no UI flicker)
  useEffect(() => {
    let isInitial = true;
    const checkOllama = async () => {
      if (isInitial) {
        setOllamaStatus('checking');
        isInitial = false;
      }
      try {
        const res = await api.get('/openmed/ollama-status');
        setOllamaStatus(res.data?.status === 'running' ? 'running' : 'offline');
        setOllamaModels(res.data?.models || []);
        if (res.data?.platform) setHostPlatform(res.data.platform);
      } catch {
        setOllamaStatus('offline');
      }
    };
    checkOllama();
    const interval = setInterval(checkOllama, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleStartOllamaService = async () => {
    setStartingService(true);
    try {
      const res = await api.post('/openmed/ollama-start');
      if (res.data?.success) {
        enqueueSnackbar('Ollama service launch command sent successfully! Checking status...', { variant: 'info' });
        setTimeout(async () => {
          try {
            const statusRes = await api.get('/openmed/ollama-status');
            setOllamaStatus(statusRes.data?.status === 'running' ? 'running' : 'offline');
            setOllamaModels(statusRes.data?.models || []);
          } catch {}
        }, 3000);
      } else {
        enqueueSnackbar(res.data.message || 'Could not auto-start Ollama server', { variant: 'warning' });
      }
    } catch {
      enqueueSnackbar('Failed to trigger Ollama service start', { variant: 'error' });
    } finally {
      setStartingService(false);
    }
  };

  const handleTestGemini = async (modelToTest?: string | any) => {
    if (!geminiApiKey.trim()) {
      enqueueSnackbar('Please enter a Google Gemini API Key to test connection', { variant: 'warning' });
      return;
    }
    const targetModel = (typeof modelToTest === 'string' && modelToTest.trim() ? modelToTest : geminiModel || 'gemini-3.6-flash').trim();
    setTestingGemini(true);
    setTestingModelTarget(targetModel);
    setGeminiTestResult(null);
    try {
      const res = await api.post('/openmed/test-gemini', {
        apiKey: geminiApiKey.trim(),
        model: targetModel
      });
      if (res.data?.success) {
        setGeminiTestResult({ success: true, message: `✓ Connected to ${targetModel} successfully (Status 200 OK)` });
        enqueueSnackbar(`✓ Connected to ${targetModel} successfully!`, { variant: 'success' });
      } else {
        setGeminiTestResult({ success: false, message: res.data?.message || 'Connection test failed' });
        enqueueSnackbar(res.data?.message || 'Connection test failed', { variant: 'error' });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || `Failed to ping ${targetModel}`;
      setGeminiTestResult({ success: false, message: `✗ ${targetModel}: ${msg}` });
      enqueueSnackbar(msg, { variant: 'error' });
    } finally {
      setTestingGemini(false);
      setTestingModelTarget('');
    }
  };

  const handleSaveAiConfig = async () => {
    setSavingAiConfig(true);
    try {
      await api.put('/openmed/ai-config', {
        llmEnabled: aiLlmEnabled,
        ollamaModel: aiOllamaModel,
        nerEnabled: true,
        geminiApiKey: geminiApiKey.trim(),
        geminiModel: geminiModel.trim(),
        geminiModelSecondary: geminiModelSecondary.trim(),
        geminiModelTertiary: geminiModelTertiary.trim(),
        visionLocalModel: visionLocalModel.trim()
      });
      enqueueSnackbar('AI Engine, Google Gemini 3-Tier Multi-Model Failover & Vision configurations saved to database successfully!', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save AI Engine settings', { variant: 'error' });
    } finally {
      setSavingAiConfig(false);
    }
  };

  /** Stream ollama pull progress for a given model */
  const handlePullModel = async (modelValue: string) => {
    setPullState(s => ({ ...s, [modelValue]: { progress: 0, status: 'pulling', statusText: 'Connecting to Ollama...' } }));
    try {
      const token = localStorage.getItem('token') || '';
      const resp = await fetch('/api/openmed/ollama-pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ model: modelValue }),
      });
      if (!resp.ok || !resp.body) throw new Error('Pull failed — is Ollama running?');

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          let evt: any;
          try {
            evt = JSON.parse(line);
          } catch {
            // Incomplete JSON chunk, skip to next line
            continue;
          }
          if (evt.error) {
            throw new Error(evt.error);
          }
          const total = evt.total || 0;
          const completed = evt.completed || 0;
          const pct = total > 0 ? Math.min(99, Math.round((completed / total) * 100)) : 0;
          setPullState(s => ({
            ...s,
            [modelValue]: { progress: pct, status: 'pulling', statusText: evt.status || 'Downloading...' },
          }));
        }
      }
      setPullState(s => ({ ...s, [modelValue]: { progress: 100, status: 'done', statusText: 'Installed ✓' } }));
      enqueueSnackbar(`Model "${modelValue}" downloaded successfully!`, { variant: 'success' });
      // Refresh installed models list
      const statusRes = await api.get('/openmed/ollama-status');
      setOllamaModels(statusRes.data?.models || []);
    } catch (err: any) {
      setPullState(s => ({ ...s, [modelValue]: { progress: 0, status: 'error', statusText: err.message || 'Download failed' } }));
      enqueueSnackbar(err.message || 'Failed to pull model', { variant: 'error' });
    }
  };

  /** Delete an installed Ollama model */
  const handleDeleteModel = async (modelName: string) => {
    if (!window.confirm(`Delete model "${modelName}"? This frees disk space but you will need to re-download it.`)) return;
    try {
      await api.delete('/openmed/ollama-model', { data: { model: modelName } });
      enqueueSnackbar(`Model "${modelName}" deleted.`, { variant: 'info' });
      const statusRes = await api.get('/openmed/ollama-status');
      setOllamaModels(statusRes.data?.models || []);
      setPullState(s => { const n = { ...s }; delete n[modelName]; return n; });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to delete model', { variant: 'error' });
    }
  };

  return (
    <div>
      <Typography variant="h5" fontWeight={800} color="primary.main" mb={3}>
        System Settings & Configurations
      </Typography>

      <Grid container spacing={3}>
        <Grid item xs={12}>
          <ModuleConfig />
        </Grid>

        {/* ── Immunization (EPI) Clinic Days Configuration ── */}
        <Grid item xs={12}>
          <ImmunizationClinicSettingsCard />
        </Grid>

        {/* ── Hospital Deployment Reset & Database Truncation Station ── */}
        <Grid item xs={12}>
          <Card sx={{
            border: '1.5px solid #ef4444',
            boxShadow: '0 8px 32px rgba(239, 68, 68, 0.08)',
            borderRadius: 3,
            overflow: 'hidden'
          }}>
            <Box sx={{
              background: 'linear-gradient(135deg, #b91c1c 0%, #991b1b 100%)',
              p: 2.5,
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 2
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.2)', width: 46, height: 46 }}>
                  <DeleteForever sx={{ color: '#fff', fontSize: 28 }} />
                </Avatar>
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="h6" fontWeight={800} sx={{ color: '#fff' }}>
                      Hospital Deployment Reset & Database Truncation
                    </Typography>
                    <Chip
                      label="Deployment Tooling"
                      size="small"
                      sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 800, fontSize: '0.65rem' }}
                    />
                  </Box>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.9)', display: 'block' }}>
                    Truncate patient records, clinical encounters, admissions, and financial logs to prepare this system for a fresh hospital installation
                  </Typography>
                </Box>
              </Box>

              <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                <Button
                  variant="contained"
                  color="inherit"
                  startIcon={<DeleteForever sx={{ color: '#b91c1c' }} />}
                  onClick={() => {
                    setTruncateConfirmPhrase('');
                    setTruncateSuccessData(null);
                    setTruncateModalOpen(true);
                  }}
                  sx={{
                    bgcolor: '#ffffff',
                    color: '#b91c1c',
                    fontWeight: 800,
                    textTransform: 'none',
                    borderRadius: 2,
                    px: 2.5,
                    py: 1,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                    '&:hover': { bgcolor: '#fef2f2' }
                  }}
                >
                  Truncate Database for New Hospital
                </Button>

                <Button
                  variant="contained"
                  startIcon={<AutoAwesome sx={{ color: '#fff' }} />}
                  onClick={() => {
                    setStarterResult(null);
                    setStarterModalOpen(true);
                  }}
                  sx={{
                    bgcolor: '#047857',
                    color: '#ffffff',
                    border: '1.5px solid #6ee7b7',
                    fontWeight: 800,
                    textTransform: 'none',
                    borderRadius: 2,
                    px: 2.2,
                    py: 1,
                    '&:hover': { bgcolor: '#065f46', borderColor: '#ffffff' }
                  }}
                >
                  Onboard Starter Catalogs
                </Button>

                <Button
                  variant="contained"
                  startIcon={<WarningAmber sx={{ color: '#fff' }} />}
                  onClick={() => {
                    setHardResetConfirmPhrase('');
                    setHardResetSuccessData(null);
                    setHardResetModalOpen(true);
                  }}
                  sx={{
                    bgcolor: '#450a0a',
                    color: '#ffffff',
                    border: '1.5px solid #fca5a5',
                    fontWeight: 800,
                    textTransform: 'none',
                    borderRadius: 2,
                    px: 2.5,
                    py: 1,
                    boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
                    '&:hover': { bgcolor: '#1c0404', borderColor: '#ffffff' }
                  }}
                >
                  Hard Reset
                </Button>
              </Stack>
            </Box>

            <CardContent sx={{ p: 3, bgcolor: '#fff5f5' }}>
              <Grid container spacing={2.5} alignItems="center">
                <Grid item xs={12} md={8}>
                  <Typography variant="subtitle2" fontWeight={800} color="#7f1d1d" mb={0.5}>
                    Current Database Footprint Eligible for Truncation / Hard Reset:
                  </Typography>
                  <Typography variant="body2" color="#991b1b" mb={2}>
                    <strong>Standard Truncate</strong> clears clinical encounters, EMR visits, lab orders, prescriptions, and billing transactions while preserving staff, wards, and stock. <strong>Hard Reset</strong> additionally removes all staff (except Super Admin), duty rosters, ward/bed maps, external referrals, pathology, mortuary, cashier, laboratory, and pharmacy inventories—leaving only Super Admin, the Data Dictionary, and core metadata.
                  </Typography>

                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Chip
                      label={`${truncateStats.patientCount?.toLocaleString() || 0} Patients`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.encounterCount?.toLocaleString() || 0} Encounters`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.visitCount?.toLocaleString() || 0} Visits`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.admissionCount?.toLocaleString() || 0} Admissions`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.prescriptionCount?.toLocaleString() || 0} Prescriptions`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.invoiceCount?.toLocaleString() || 0} Bills/Invoices`}
                      size="small"
                      sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.staffCount?.toLocaleString() || 0} Staff & Roster`}
                      size="small"
                      sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.wardCount?.toLocaleString() || 0} Wards / ${truncateStats.totalBedsCount?.toLocaleString() || 0} Beds`}
                      size="small"
                      sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.totalInventoryCount?.toLocaleString() || 0} Pharmacy & Lab Inventory`}
                      size="small"
                      sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700 }}
                    />
                    <Chip
                      label={`${truncateStats.totalRecords?.toLocaleString() || 0} Clinical Records`}
                      size="small"
                      sx={{ bgcolor: '#b91c1c', color: '#fff', fontWeight: 800 }}
                    />
                  </Stack>
                </Grid>

                <Grid item xs={12} md={4}>
                  <Box sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: '#ffffff',
                    border: '1px solid #fecaca',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1
                  }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Shield sx={{ fontSize: 18, color: '#059669' }} />
                      <Typography variant="caption" fontWeight={800} color="#065f46">
                        AUTOMATIC PRE-RESET SNAPSHOT
                      </Typography>
                    </Box>
                    <Typography variant="caption" color="text.secondary">
                      A full PostgreSQL database dump (.dump) will be automatically created and preserved in the Disaster Recovery storage before any records are cleared.
                    </Typography>
                  </Box>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <WorkflowBuilder />
        </Grid>

        {/* ── NHMIS Form 001 & Hospital Quality Scorecard Manager ── */}
        <Grid item xs={12}>
          <NhmisScorecardManager />
        </Grid>

        {/* ── Nigeria Medical Records System (NMRS) & Public Health Integration ── */}
        <Grid item xs={12}>
          <Card sx={{
            border: '1px solid #10b981',
            boxShadow: '0 8px 32px rgba(16, 185, 129, 0.08)',
            borderRadius: 3,
            overflow: 'hidden'
          }}>
            <Box sx={{
              background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
              p: 2.5,
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 2
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.2)', width: 46, height: 46 }}>
                  <CloudSync sx={{ color: '#fff', fontSize: 28 }} />
                </Avatar>
                <Box>
                  <Typography variant="h6" fontWeight={800} sx={{ color: '#fff' }}>
                    Nigeria Medical Records System (NMRS / OpenMRS) Bridge
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.9)', display: 'block' }}>
                    Bi-directional OpenMRS FHIR/REST sync, dynamic national HIV/TB form engine, and automatic cohort ingestion
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Chip
                  icon={nmrsStatus.checking ? <CircularProgress size={14} sx={{ color: '#fff' }} /> : nmrsStatus.connected ? <Wifi sx={{ fontSize: '16px !important', color: '#fff' }} /> : <WifiOff sx={{ fontSize: '16px !important', color: '#fff' }} />}
                  label={nmrsStatus.checking ? 'Pinging Host...' : nmrsStatus.connected ? `OpenMRS Online (${nmrsStatus.latencyMs || 24}ms)` : 'OpenMRS Offline (LAN Mode)'}
                  sx={{ bgcolor: nmrsStatus.connected ? '#10b981' : '#f59e0b', color: '#fff', fontWeight: 800 }}
                />
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<Refresh />}
                  onClick={handleTestNmrsConnection}
                  sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.5)', textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
                >
                  Test Connection
                </Button>
              </Box>
            </Box>

            <CardContent sx={{ p: 3 }}>
              <Grid container spacing={2.5}>
                {/* Server Network Configuration */}
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={1.5}>
                    Remote OpenMRS Server (Host Laptop / LAN IP)
                  </Typography>
                  <Stack spacing={2}>
                    <TextField
                      fullWidth
                      size="small"
                      label="OpenMRS Server Base URL"
                      helperText="e.g. http://192.168.100.205:8080/openmrs or http://localhost:8080/openmrs"
                      value={nmrsConfig.openmrsBaseUrl}
                      onChange={e => setNmrsConfig({ ...nmrsConfig, openmrsBaseUrl: e.target.value })}
                    />
                    <Grid container spacing={2}>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="OpenMRS Username"
                          value={nmrsConfig.openmrsUsername}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, openmrsUsername: e.target.value })}
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          type={showOpenmrsPassword ? 'text' : 'password'}
                          label="OpenMRS Password"
                          value={nmrsConfig.openmrsPassword}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, openmrsPassword: e.target.value })}
                          InputProps={{
                            endAdornment: (
                              <IconButton
                                size="small"
                                edge="end"
                                onClick={() => setShowOpenmrsPassword(s => !s)}
                                sx={{ color: 'text.secondary' }}
                                aria-label={showOpenmrsPassword ? 'Hide OpenMRS password' : 'Show OpenMRS password'}
                              >
                                {showOpenmrsPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                              </IconButton>
                            )
                          }}
                        />
                      </Grid>
                    </Grid>
                  </Stack>
                </Grid>

                {/* Facility & National Data Repository Identifiers */}
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={1.5}>
                    Public Health Facility & NDR Identification
                  </Typography>
                  <Stack spacing={2}>
                    <Grid container spacing={2}>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Facility DATIM Code"
                          value={nmrsConfig.facilityDATIMCode}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, facilityDATIMCode: e.target.value })}
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Facility Name"
                          value={nmrsConfig.facilityName}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, facilityName: e.target.value })}
                        />
                      </Grid>
                    </Grid>
                    <Grid container spacing={2}>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="DHPRS Facility Code (National Health Architecture)"
                          placeholder="e.g. DHPRS-FCT-0482"
                          value={nmrsConfig.facilityDhprsCode || ''}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, facilityDhprsCode: e.target.value })}
                          helperText="Mandatory for NHTDAO National Health Interoperability"
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="NHFR Master Facility Code"
                          placeholder="e.g. NHFR-2489-01"
                          value={nmrsConfig.facilityNhfrCode || ''}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, facilityNhfrCode: e.target.value })}
                          helperText="National Health Facility Registry unique index"
                        />
                      </Grid>
                    </Grid>
                    <Grid container spacing={2}>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="State"
                          value={nmrsConfig.stateName}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, stateName: e.target.value })}
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          size="small"
                          label="LGA"
                          value={nmrsConfig.lgaName}
                          onChange={e => setNmrsConfig({ ...nmrsConfig, lgaName: e.target.value })}
                        />
                      </Grid>
                    </Grid>
                  </Stack>
                </Grid>

                {/* Direct MySQL Database (NMRS) */}
                <Grid item xs={12}>
                  <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={0.5}>
                    Direct MySQL Database (NMRS)
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                    Used to pull patients, visits &amp; encounters straight from the NMRS MySQL server. Change these to point at a different database, then click Save Gateway Configuration.
                  </Typography>
                  <Grid container spacing={2} alignItems="center">
                    <Grid item xs={12} sm={4} md={3}>
                      <TextField fullWidth size="small" id="nmrs-mysql-host" label="MySQL Host / IP" placeholder="10.11.2.29"
                        value={nmrsConfig.mysqlHost || ''}
                        onChange={e => setNmrsConfig({ ...nmrsConfig, mysqlHost: e.target.value })} />
                    </Grid>
                    <Grid item xs={6} sm={2} md={1.5}>
                      <TextField fullWidth size="small" id="nmrs-mysql-port" label="Port" type="number"
                        value={nmrsConfig.mysqlPort ?? ''}
                        onChange={e => setNmrsConfig({ ...nmrsConfig, mysqlPort: e.target.value })} />
                    </Grid>
                    <Grid item xs={6} sm={3} md={2}>
                      <TextField fullWidth size="small" id="nmrs-mysql-db" label="Database"
                        value={nmrsConfig.mysqlDatabase || ''}
                        onChange={e => setNmrsConfig({ ...nmrsConfig, mysqlDatabase: e.target.value })} />
                    </Grid>
                    <Grid item xs={6} sm={3} md={2}>
                      <TextField fullWidth size="small" id="nmrs-mysql-user" label="MySQL User"
                        value={nmrsConfig.mysqlUser || ''}
                        onChange={e => setNmrsConfig({ ...nmrsConfig, mysqlUser: e.target.value })} />
                    </Grid>
                    <Grid item xs={6} sm={4} md={2}>
                      <TextField
                        fullWidth
                        size="small"
                        id="nmrs-mysql-password"
                        label="MySQL Password"
                        type={showMysqlPassword ? 'text' : 'password'}
                        value={nmrsConfig.mysqlPassword || ''}
                        onChange={e => setNmrsConfig({ ...nmrsConfig, mysqlPassword: e.target.value })}
                        InputProps={{
                          endAdornment: (
                            <IconButton
                              size="small"
                              edge="end"
                              onClick={() => setShowMysqlPassword(s => !s)}
                              sx={{ color: 'text.secondary' }}
                              aria-label={showMysqlPassword ? 'Hide MySQL password' : 'Show MySQL password'}
                            >
                              {showMysqlPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                            </IconButton>
                          )
                        }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4} md={1.5}>
                      <Button fullWidth variant="outlined" id="nmrs-mysql-test" onClick={handleTestMySql} disabled={mysqlStatus?.testing}
                        startIcon={mysqlStatus?.testing ? <CircularProgress size={14} /> : undefined}
                        sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}>
                        Test MySQL
                      </Button>
                    </Grid>
                  </Grid>
                  {mysqlStatus && !mysqlStatus.testing && (
                    <Typography variant="caption" sx={{ display: 'block', mt: 1, fontWeight: 600, color: mysqlStatus.connected ? '#059669' : '#dc2626' }}>
                      {mysqlStatus.connected
                        ? `✓ Connected — ${Number(mysqlStatus.patients || 0).toLocaleString()} active patients found`
                        : `✗ ${mysqlStatus.message}`}
                    </Typography>
                  )}
                </Grid>
                {/* Actions & Bulk Pull Patients */}
                <Grid item xs={12}>
                  <Divider sx={{ my: 1 }} />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, pt: 1 }}>
                    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                      <Button
                        variant="contained"
                        size="large"
                        startIcon={pullingNmrs ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : <Download />}
                        onClick={handlePullAllNmrsPatients}
                        disabled={pullingNmrs || pullingNmrsForms}
                        sx={{
                          background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                          color: '#fff',
                          fontWeight: 800,
                          px: 3,
                          py: 1.2,
                          borderRadius: 2,
                          textTransform: 'none',
                          boxShadow: '0 4px 14px rgba(2, 132, 199, 0.3)'
                        }}
                      >
                        {pullingNmrs ? 'Pulling & Synchronizing Cohort...' : '📥 Pull & Sync All 4,200+ Patients & 103 Forms'}
                      </Button>

                      <Button
                        variant="outlined"
                        size="large"
                        startIcon={pullingNmrsForms ? <CircularProgress size={20} sx={{ color: '#0284c7' }} /> : <SyncAlt />}
                        onClick={handlePullAllNmrsForms}
                        disabled={pullingNmrs || pullingNmrsForms}
                        sx={{
                          borderColor: '#0284c7',
                          color: '#0284c7',
                          fontWeight: 800,
                          px: 2.5,
                          py: 1.2,
                          borderRadius: 2,
                          textTransform: 'none',
                          bgcolor: 'rgba(2, 132, 199, 0.04)',
                          '&:hover': { bgcolor: 'rgba(2, 132, 199, 0.1)', borderColor: '#0369a1' }
                        }}
                      >
                        {pullingNmrsForms ? 'Syncing Form Schemas...' : '📑 Sync All 103 Official Forms'}
                      </Button>
                    </Box>

                    <Box sx={{ display: 'flex', gap: 2 }}>
                      <Button
                        variant="contained"
                        startIcon={savingNmrs ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <CheckCircle />}
                        onClick={handleSaveNmrsConfig}
                        disabled={savingNmrs}
                        sx={{
                          bgcolor: '#059669',
                          '&:hover': { bgcolor: '#047857' },
                          fontWeight: 800,
                          borderRadius: 2,
                          textTransform: 'none',
                          px: 3
                        }}
                      >
                        Save Gateway Configuration
                      </Button>
                    </Box>
                  </Box>
                  {nmrsPullProgress && (
                    <Box sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: 'rgba(2, 132, 199, 0.05)', border: '1px solid rgba(2, 132, 199, 0.2)' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: '#0369a1' }}>
                          {nmrsPullProgress.phase} ({nmrsPullProgress.status})
                        </Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {nmrsPullProgress.processed?.toLocaleString() || 0} / {nmrsPullProgress.total?.toLocaleString() || '…'}
                        </Typography>
                      </Box>
                      <LinearProgress
                        variant={nmrsPullProgress.total > 0 ? 'determinate' : 'indeterminate'}
                        value={nmrsPullProgress.total > 0 ? Math.min(100, (nmrsPullProgress.processed / nmrsPullProgress.total) * 100) : 0}
                        sx={{ height: 8, borderRadius: 4 }}
                      />
                      <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary' }}>
                        New: {nmrsPullProgress.imported || 0} · Updated: {nmrsPullProgress.updated || 0} · Failed: {nmrsPullProgress.failed || 0}
                      </Typography>
                    </Box>
                  )}
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* ── Hospital Record & Data Migration Hub ── */}
        <Grid item xs={12} id="hospital-migration-hub">
          <Box sx={{ mb: 2 }}>
            <Stack direction="row" spacing={1.5} alignItems="center" mb={0.5}>
              <Avatar sx={{ bgcolor: 'primary.main', width: 40, height: 40 }}>
                <SyncAlt />
              </Avatar>
              <Box>
                <Typography variant="h5" fontWeight={800} color="text.primary">
                  Hospital Record & Data Migration Station
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Choose your facility&apos;s migration pathway — whether converting physical paper records or migrating from an existing electronic database/application.
                </Typography>
              </Box>
            </Stack>
          </Box>

          {/* TWO SEPARATE MIGRATION PATHWAY CARDS */}
          <Grid container spacing={3} sx={{ mb: 3 }}>
            {/* Card 1: Manual Migration (No Existing Database) */}
            <Grid item xs={12} md={6}>
              <Card
                onClick={() => {
                  setActiveMigrationPathway('PAPER');
                  setPaperModalOpen(true);
                }}
                sx={{
                  height: '100%',
                  cursor: 'pointer',
                  borderRadius: 3,
                  transition: 'all 0.25s ease-in-out',
                  border: activeMigrationPathway === 'PAPER' ? '2px solid #0284c7' : '1px solid #e2e8f0',
                  boxShadow: activeMigrationPathway === 'PAPER' ? '0 12px 32px rgba(2, 132, 199, 0.16)' : '0 4px 16px rgba(0,0,0,0.04)',
                  position: 'relative',
                  overflow: 'hidden',
                  '&:hover': {
                    borderColor: '#0284c7',
                    transform: 'translateY(-3px)',
                    boxShadow: '0 16px 36px rgba(2, 132, 199, 0.18)'
                  }
                }}
              >
                <Box
                  sx={{
                    background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
                    p: 2.5,
                    color: '#fff'
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Avatar sx={{ bgcolor: '#0284c7', width: 44, height: 44 }}>
                      <CameraAlt />
                    </Avatar>
                    <Chip
                      size="small"
                      label="Pathway 1: Paper-to-Digital"
                      sx={{ bgcolor: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', fontWeight: 800 }}
                    />
                  </Stack>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 2 }}>
                    Manual Paper & Folder Migration
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                    For hospitals that are completely on paper and do not have any existing database
                  </Typography>
                </Box>

                <CardContent sx={{ p: 2.5 }}>
                  <Typography variant="body2" color="text.secondary" paragraph>
                    Digitize physical paper case folders, triage charts, clinical SOAP notes, prescriptions, and lab sheets directly into structured electronic health records using Multimodal AI OCR and live camera scanning.
                  </Typography>

                  <Stack spacing={1} mb={3}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        Multi-page camera capture & file uploader
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        AI automated SOAP date sequencing & vitals chart extraction
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        Faith Foundation & Anglican Diocese folder presets
                      </Typography>
                    </Stack>
                  </Stack>

                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Button
                      variant="contained"
                      fullWidth
                      startIcon={<FolderSpecial />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMigrationPathway('PAPER');
                        setPaperModalOpen(true);
                      }}
                      sx={{
                        bgcolor: '#0f172a',
                        '&:hover': { bgcolor: '#1e293b' },
                        textTransform: 'none',
                        fontWeight: 700,
                        py: 1,
                        borderRadius: 2
                      }}
                    >
                      Open Manual Migration Modal
                    </Button>
                    <Tooltip title="Open in separate full window (/record-migration)">
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate('/record-migration');
                        }}
                        sx={{ border: '1px solid #cbd5e1', borderRadius: 2 }}
                      >
                        <ArrowForward fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>

            {/* Card 2: Existing Database & Application Migration (REST / FHIR with SMART) */}
            <Grid item xs={12} md={6}>
              <Card
                onClick={() => setActiveMigrationPathway('SMART_FHIR')}
                sx={{
                  height: '100%',
                  cursor: 'pointer',
                  borderRadius: 3,
                  transition: 'all 0.25s ease-in-out',
                  border: activeMigrationPathway === 'SMART_FHIR' ? '2px solid #0284c7' : '1px solid #e2e8f0',
                  boxShadow: activeMigrationPathway === 'SMART_FHIR' ? '0 12px 32px rgba(2, 132, 199, 0.16)' : '0 4px 16px rgba(0,0,0,0.04)',
                  position: 'relative',
                  overflow: 'hidden',
                  '&:hover': {
                    borderColor: '#0284c7',
                    transform: 'translateY(-3px)',
                    boxShadow: '0 16px 36px rgba(2, 132, 199, 0.18)'
                  }
                }}
              >
                <Box
                  sx={{
                    background: 'linear-gradient(135deg, #0369a1 0%, #0c4a6e 100%)',
                    p: 2.5,
                    color: '#fff'
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Avatar sx={{ bgcolor: '#38bdf8', width: 44, height: 44 }}>
                      <Storage sx={{ color: '#0c4a6e' }} />
                    </Avatar>
                    <Chip
                      size="small"
                      label="Pathway 2: Interoperable Electronic"
                      sx={{ bgcolor: 'rgba(255, 255, 255, 0.2)', color: '#fff', fontWeight: 800 }}
                    />
                  </Stack>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 2 }}>
                    Existing Database & Application Migration
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#bae6fd' }}>
                    For hospitals with another application or existing database (REST / SMART on FHIR)
                  </Typography>
                </Box>

                <CardContent sx={{ p: 2.5 }}>
                  <Typography variant="body2" color="text.secondary" paragraph>
                    Communicate via standard REST and SMART on FHIR R4 protocols, or directly connect to existing databases (MySQL, PostgreSQL, MSSQL, Oracle, OpenMRS) to map and import records automatically.
                  </Typography>

                  <Stack spacing={1} mb={3}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        SMART on FHIR OAuth 2.0 Token Exchange & Conformance
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        REST API & FHIR Transaction / Batch Bundle Ingestion
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircle sx={{ fontSize: 18, color: '#0284c7' }} />
                      <Typography variant="body2" fontWeight={600}>
                        Universal Direct SQL Table Introspection & Field Mapping
                      </Typography>
                    </Stack>
                  </Stack>

                  <Button
                    variant="contained"
                    fullWidth
                    startIcon={<SyncAlt />}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveMigrationPathway('SMART_FHIR');
                    }}
                    sx={{
                      bgcolor: activeMigrationPathway === 'SMART_FHIR' ? '#0369a1' : '#0284c7',
                      '&:hover': { bgcolor: '#0369a1' },
                      textTransform: 'none',
                      fontWeight: 700,
                      py: 1,
                      borderRadius: 2
                    }}
                  >
                    {activeMigrationPathway === 'SMART_FHIR' ? 'Active: REST & SMART on FHIR Studio' : 'Open REST / SMART on FHIR Section'}
                  </Button>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {/* ACTIVE EXPANDED SECTION FOR EXISTING DATABASE & APPLICATION MIGRATION */}
          {activeMigrationPathway === 'SMART_FHIR' && (
            <Box sx={{ mt: 2 }}>
              <SmartFhirMigrationStudio onSwitchToPaper={() => {
                setActiveMigrationPathway('PAPER');
                setPaperModalOpen(true);
              }} />
            </Box>
          )}

          {/* MODAL SECTION FOR MANUAL PAPER MIGRATION */}
          <Dialog
            fullScreen
            open={paperModalOpen}
            onClose={() => setPaperModalOpen(false)}
            PaperProps={{
              sx: { bgcolor: '#f8fafc' }
            }}
          >
            <RecordMigration
              isModal={true}
              onClose={() => setPaperModalOpen(false)}
              onSwitchToSmartFhir={() => {
                setPaperModalOpen(false);
                setActiveMigrationPathway('SMART_FHIR');
              }}
            />
          </Dialog>
        </Grid>

        {/* Federal Ministry of Health (HFR) Facility Linking & Deployment Switcher */}
        <Grid item xs={12}>
          <FederalHospitalRegistrySelector
            onHospitalSelected={(facility) => {
              const sub = facility.facilityLevelName
                ? `${facility.facilityLevelName} Hospital · ${facility.lgaName}`
                : `${facility.lgaName}, ${facility.stateName}`;
              const mission = `Delivering compassionate, evidence-based healthcare to ${facility.lgaName} and surrounding communities.`;
              setHospitalInfo(prev => ({
                ...prev,
                name: facility.facilityName,
                subtitle: sub,
                mission: mission,
                email: facility.emailAddress || prev.email,
                phone: facility.phoneNumber || prev.phone,
                address: facility.physicalLocation || prev.address,
                website: facility.website || prev.website,
              }));
              localStorage.setItem('app_hospital_name', facility.facilityName);
              localStorage.setItem('app_hospital_subtitle', sub);
              localStorage.setItem('app_hospital_mission', mission);
              window.dispatchEvent(new Event('hospital-config-updated'));
              setNmrsConfig((prev: any) => ({
                ...prev,
                facilityName: facility.facilityName,
                facilityNhfrCode: facility.uniqueId,
                stateName: facility.stateName,
                lgaName: facility.lgaName,
              }));
            }}
          />
        </Grid>

        <Grid item xs={12} md={6}>
        <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, marginBottom: 2 }}>
                <SettingsIcon color="primary" />
                <Typography variant="h6" fontWeight={700}>General Hospital Settings</Typography>
              </Box>
              <Divider sx={{ marginBottom: 2 }} />
              <TextField
                margin="dense" label="Hospital Name" fullWidth
                value={hospitalInfo.name}
                onChange={e => setHospitalInfo(p => ({ ...p, name: e.target.value }))}
              />
              <TextField
                margin="dense" label="Hospital Subtitle / Tagline" fullWidth
                value={hospitalInfo.subtitle}
                onChange={e => setHospitalInfo(p => ({ ...p, subtitle: e.target.value }))}
                helperText="Displayed in the sidebar top header and login page subtitle"
              />
              <TextField
                margin="dense" label="Hospital Mission Statement" fullWidth multiline rows={2}
                value={hospitalInfo.mission}
                onChange={e => setHospitalInfo(p => ({ ...p, mission: e.target.value }))}
                helperText="Displayed prominently on the login screen entrance"
              />
              <TextField
                margin="dense" label="Contact Email" fullWidth
                value={hospitalInfo.email}
                onChange={e => setHospitalInfo(p => ({ ...p, email: e.target.value }))}
              />
              <TextField
                margin="dense" label="Phone Number" fullWidth
                value={hospitalInfo.phone}
                onChange={e => setHospitalInfo(p => ({ ...p, phone: e.target.value }))}
              />
              <TextField
                margin="dense" label="Website" fullWidth
                value={hospitalInfo.website}
                onChange={e => setHospitalInfo(p => ({ ...p, website: e.target.value }))}
              />
              <TextField
                margin="dense" label="Address" fullWidth multiline rows={2}
                value={hospitalInfo.address}
                onChange={e => setHospitalInfo(p => ({ ...p, address: e.target.value }))}
              />
              <Divider sx={{ marginY: 2 }} />
              <Typography variant="subtitle2" fontWeight={800} color="primary" mb={1}>
                OpenMRS (NMRS) Server Settings
              </Typography>
              <TextField
                margin="dense" label="OpenMRS Base URL" fullWidth
                placeholder="e.g. http://192.168.1.15:8080/openmrs"
                value={hospitalInfo.openmrsUrl}
                onChange={e => setHospitalInfo(p => ({ ...p, openmrsUrl: e.target.value }))}
              />
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <TextField
                    margin="dense" label="OpenMRS Username" fullWidth
                    value={hospitalInfo.openmrsUsername}
                    onChange={e => setHospitalInfo(p => ({ ...p, openmrsUsername: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    margin="dense" label="OpenMRS Password" type="password" fullWidth
                    value={hospitalInfo.openmrsPassword}
                    onChange={e => setHospitalInfo(p => ({ ...p, openmrsPassword: e.target.value }))}
                  />
                </Grid>
              </Grid>
              <Box sx={{ marginTop: 2 }}>
                <Button
                  variant="contained"
                  onClick={saveHospitalInfo}
                  disabled={savingHospital}
                >
                  {savingHospital ? 'Saving...' : 'Save Settings'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Login Page Slideshow & Photography Manager */}
        <Grid item xs={12}>
          <LoginSlideshowManager />
        </Grid>

        {/* Security & Access Settings */}
        <Grid item xs={12} md={6}>
        <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, marginBottom: 2 }}>
                <Shield color="primary" />
                <Typography variant="h6" fontWeight={700}>Security & Authentication</Typography>
              </Box>
              <Divider sx={{ marginBottom: 2 }} />
              <FormControlLabel
                control={<Switch checked={twoFactorEnabled} onChange={handle2FAToggle} />}
                label="Enable Two-Factor Authentication (2FA)"
              />
              <Box sx={{ marginTop: 0.5, marginBottom: 2 }}>
                <Typography variant="caption" color="text.secondary">
                  Forces super-admins and doctor roles to configure Google Authenticator / TOTP keys.
                </Typography>
              </Box>
              <FormControlLabel control={<Switch defaultChecked />} label="Automatic Token Rotation" />
              <Box sx={{ marginTop: 1, marginBottom: 2 }}>
                <Typography variant="caption" color="text.secondary">
                Require 2FA registration for admin and doctor roles. Currently {is2FARegistered ? 'Active & Registered' : 'Not Configured'}.
                </Typography>
                {twoFactorEnabled && !is2FARegistered && (
                  <Button size="small" variant="outlined" sx={{ mt: 1, display: 'block' }} onClick={() => setOpen2FA(true)}>
                    Complete 2FA Registration
                  </Button>
                )}
              </Box>
              <FormControlLabel control={<Switch defaultChecked />} label="Automatic Token Rotation" />
              <Box sx={{ marginTop: 0.5, marginBottom: 2 }}>
                <Typography variant="caption" color="text.secondary">
                  Access and refresh tokens rotate on every request to prevent replay attacks.
                </Typography>
              </Box>
              <TextField margin="dense" label="JWT Access Expiration" fullWidth defaultValue="15m" disabled />
              <TextField margin="dense" label="JWT Refresh Expiration" fullWidth defaultValue="7d" disabled />
            </CardContent>
          </Card>
        </Grid>
        {/* Database & Credentials Configuration */}
        <Grid item xs={12} md={6}>
        <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Storage color="primary" />
                  <Typography variant="h6" fontWeight={700}>Exposed Credentials & DB</Typography>
                </Box>
                <FormControlLabel
                  control={<Switch checked={maskCredentials} onChange={(e) => setMaskCredentials(e.target.checked)} />}
                  label="Mask Credentials"
                />
              </Box>
              <Divider sx={{ marginBottom: 2 }} />
              <Alert severity="warning" sx={{ marginBottom: 2 }}>
                Interoperability API credentials and system keys are listed below. Ensure they are masked in public displays.
              </Alert>
              <TextField
                margin="dense"
                label="Database Connection URL"
                fullWidth
                value={maskValue(configs.dbUrl, !maskCredentials)}
                disabled
              />
              <TextField
                margin="dense"
                label="JWT Signature Secret"
                fullWidth
                value={maskValue(configs.jwtSecret, !maskCredentials)}
                disabled
              />
              <TextField
                margin="dense"
                label="Agora App ID"
                fullWidth
                value={maskValue(configs.agoraAppId, !maskCredentials)}
                disabled
              />
              <TextField
                margin="dense"
                label="SMTP Mailer Password"
                fullWidth
                value={maskValue(configs.smtpPass, !maskCredentials)}
                disabled
              />
            </CardContent>
          </Card>
        </Grid>
        {/* Roles Configuration */}
        <Grid item xs={12} md={6}>
        <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, marginBottom: 2 }}>
                <People color="primary" />
                <Typography variant="h6" fontWeight={700}>Role Matrix Directory</Typography>
              </Box>
              <Divider sx={{ marginBottom: 2 }} />
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {['SUPER_ADMIN', 'DOCTOR', 'PHARMACIST', 'RECEPTIONIST', 'ACCOUNTANT', 'PATIENT'].map((role) => (
                  <Box key={role} sx={{ display: 'flex', justifyContent: 'space-between', padding: 1.5, bgcolor: 'action.hover', borderRadius: 2 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{role}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {role === 'SUPER_ADMIN' ? 'Full root access' : role === 'DOCTOR' ? 'Clinical encounters & diagnostics' : role === 'PHARMACIST' ? 'Stock logs & dispensing' : 'Scoped client interface'}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Staff ID Format Configuration */}
        <Grid item xs={12} md={6}>
          <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)', background: 'linear-gradient(135deg, rgba(59,91,219,0.04) 0%, rgba(103,65,217,0.04) 100%)' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                <BadgeIcon color="primary" />
                <Typography variant="h6" fontWeight={700}>Staff ID Format</Typography>
              </Box>
              <Divider sx={{ mb: 2 }} />
              <Stack spacing={2}>
                <Grid container spacing={2}>
                  <Grid item xs={6}>
                    <TextField
                      label="Prefix"
                      size="small"
                      fullWidth
                      value={staffIdFormat.prefix}
                      onChange={e => setStaffIdFormat((p: any) => ({ ...p, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'') }))}
                      helperText="e.g. FF, EMP, STF"
                      inputProps={{ maxLength: 6 }}
                    />
                  </Grid>
                  <Grid item xs={6}>
                    <TextField
                      select
                      label="Separator"
                      size="small"
                      fullWidth
                      value={staffIdFormat.separator}
                      onChange={e => setStaffIdFormat((p: any) => ({ ...p, separator: e.target.value }))}
                    >
                      <MenuItem value="-">Hyphen  (FF-0001)</MenuItem>
                      <MenuItem value="/">Slash   (FF/0001)</MenuItem>
                      <MenuItem value="_">Underscore (FF_0001)</MenuItem>
                      <MenuItem value="">None    (FF0001)</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid item xs={6}>
                    <TextField
                      label="Number of Digits"
                      size="small"
                      type="number"
                      fullWidth
                      value={staffIdFormat.digits}
                      onChange={e => setStaffIdFormat((p: any) => ({ ...p, digits: Math.max(1, Math.min(8, parseInt(e.target.value)||4)) }))}
                      helperText="e.g. 4 → 0001"
                      inputProps={{ min: 1, max: 8 }}
                    />
                  </Grid>
                  <Grid item xs={6}>
                    <TextField
                      label="Start From"
                      size="small"
                      type="number"
                      fullWidth
                      value={staffIdFormat.startFrom}
                      onChange={e => setStaffIdFormat((p: any) => ({ ...p, startFrom: Math.max(1, parseInt(e.target.value)||1) }))}
                      helperText="First staff number"
                      inputProps={{ min: 1 }}
                    />
                  </Grid>
                </Grid>
                {/* Live Preview */}
                <Box sx={{
                  p: 2, borderRadius: 2, textAlign: 'center',
                  background: 'linear-gradient(135deg, #3b5bdb 0%, #6741d9 100%)',
                  color: '#fff',
                }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 0.5 }}>
                    <Visibility sx={{ fontSize: 16 }} />
                    <Typography variant="caption" sx={{ opacity: 0.85, textTransform: 'uppercase', letterSpacing: 1 }}>Preview</Typography>
                  </Box>
                  <Typography variant="h5" fontWeight={800} sx={{ letterSpacing: '0.15em', fontFamily: 'monospace' }}>
                    {staffIdPreview}
                  </Typography>
                  <Typography variant="caption" sx={{ opacity: 0.75 }}>→ next staff will get this ID</Typography>
                </Box>
                <Button
                  variant="contained"
                  onClick={handleSaveStaffIdFormat}
                  disabled={savingFormat || !staffIdFormat.prefix}
                  fullWidth
                >
                  {savingFormat ? 'Saving…' : 'Save Staff ID Format'}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Service Charges & Tariffs Router Card */}
        <Grid item xs={12}>
          <Card sx={{
            border: 'none',
            borderRadius: 3,
            background: 'linear-gradient(135deg, #1a237e 0%, #0d47a1 100%)',
            color: '#ffffff',
            boxShadow: '0 8px 32px rgba(26, 35, 126, 0.25)',
            p: 1
          }}>
            <CardContent sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.15)', width: 52, height: 52 }}>
                  <NairaCircleIcon sx={{ color: '#fff', fontSize: 30 }} />
                </Avatar>
                <Box>
                  <Typography variant="h6" fontWeight={800} sx={{ color: '#fff' }}>
                    Service Charges, Registration Fees & Tariffs
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.85)', maxWidth: 650 }}>
                    All hospital service charges, patient registration fees, consultation tariffs, and price schedules are consolidated under the <strong>Charge Master & Service Catalogue</strong> page.
                  </Typography>
                </Box>
              </Box>
              <Button
                variant="contained"
                onClick={() => navigate('/billing/charge-master')}
                endIcon={<ArrowForward />}
                sx={{
                  bgcolor: '#ffffff',
                  color: '#1a237e',
                  fontWeight: 800,
                  px: 3,
                  py: 1.2,
                  borderRadius: 2,
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' }
                }}
              >
                Go to Charge Master & Catalogue
              </Button>
            </CardContent>
          </Card>
        </Grid>

        {/* Nigerian Banks Configuration */}
        <Grid item xs={12} md={6}>
          <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <AccountBalance color="primary" />
                  <Typography variant="h6" fontWeight={700}>Nigerian Banks Registry</Typography>
                </Box>
                <Button size="small" variant="outlined" startIcon={<Add />} onClick={() => setOpenAddBank(true)}>
                  Add Bank
                </Button>
              </Box>
              <Divider sx={{ marginBottom: 2 }} />
              
              <Box sx={{ 
                maxHeight: 280, 
                overflowY: 'auto',
                pr: 0.5,
                '&::-webkit-scrollbar': { width: 5 },
                '&::-webkit-scrollbar-thumb': { bgcolor: 'divider', borderRadius: 2 }
              }}>
                <List disablePadding>
                  {banks.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" textAlign="center" py={3}>No banks registered.</Typography>
                  ) : (
                    banks.map((b) => (
                      <ListItem 
                        key={b.id}
                        sx={{ 
                          py: 1, 
                          px: 1.5, 
                          mb: 1, 
                          bgcolor: 'action.hover', 
                          borderRadius: 2,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                      >
                        <ListItemText 
                          primary={<Typography variant="body2" fontWeight={700}>{b.name}</Typography>}
                          secondaryTypographyProps={{ component: 'div' }}
                          secondary={
                            <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                              <Chip label={b.type} size="small" variant="outlined" sx={{ fontSize: 9, height: 16 }} />
                              {b.code && <Chip label={`Code: ${b.code}`} size="small" sx={{ fontSize: 9, height: 16 }} />}
                            </Stack>
                          }
                        />
                        <ListItemSecondaryAction sx={{ right: 8 }}>
                          <IconButton size="small" color="error" onClick={() => handleDeleteBank(b.id)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </ListItemSecondaryAction>
                      </ListItem>
                    ))
                  )}
                </List>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Consultation Service Tariff moved to /billing/charge-master */}
        
        {/* Module Configuration (Dynamic On/Off) */}
        {/* <Grid item xs={12}>
          <ModuleConfig />
        </Grid> */}

        {/* Print Templates Configuration */}
        <Grid item xs={12}>
          <PrintTemplateConfig />
        </Grid>

        {/* System Health Panel */}
        <Grid item xs={12}>
          <SystemHealthPanel />
        </Grid>
      </Grid>

       {/* Dialog: Setup 2FA */}
       <Dialog open={open2FA} onClose={() => setOpen2FA(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Setup Two-Factor Authentication (TOTP)</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1, alignItems: 'center', textAlign: 'center' }}>
            <Typography variant="body2">
              Scan the QR code below in your Authenticator app (Google Authenticator, Authy, etc.) to link your account.
            </Typography>
            {/* Mock QR Code representation */}
            <Box
              sx={{
                width: 180, height: 180,
                border: '2px solid rgba(0,0,0,0.1)',
                borderRadius: 2,
                p: 1.5,
                bgcolor: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              {/* Visual simulated QR Grid using Canvas/CSS */}
              <Box
                sx={{
                  width: 140, height: 140,
                  backgroundImage: 'radial-gradient(circle, #000 25%, transparent 26%), radial-gradient(circle, #000 25%, transparent 26%)',
                  backgroundSize: '10px 10px',
                  backgroundPosition: '0 0, 5px 5px',
                  position: 'relative',
                  border: '1px solid #ddd',
                }}
              >
                {/* QR Finder patterns in corners */}
                <Box sx={{ position: 'absolute', top: 4, left: 4, width: 30, height: 30, border: '6px solid #000', bgcolor: '#fff' }} />
                <Box sx={{ position: 'absolute', top: 4, right: 4, width: 30, height: 30, border: '6px solid #000', bgcolor: '#fff' }} />
                <Box sx={{ position: 'absolute', bottom: 4, left: 4, width: 30, height: 30, border: '6px solid #000', bgcolor: '#fff' }} />
              </Box>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Or enter the manual secret key:</Typography>
              <Typography variant="body1" fontWeight={700} sx={{ letterSpacing: '0.1em', mt: 0.5, bgcolor: 'action.hover', px: 2, py: 0.5, borderRadius: 1 }}>
                JBSW Y3DP EHPK 3PXP
              </Typography>
            </Box>
            <TextField
              label="Enter 6-Digit Code"
              variant="outlined"
              fullWidth
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').substring(0, 6))}
              inputProps={{ maxLength: 6, style: { textAlign: 'center', fontSize: '1.2rem', letterSpacing: '0.25em', fontWeight: 'bold' } }}
              placeholder="000000"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen2FA(false)}>Cancel</Button>
          <Button onClick={handleVerify2FA} variant="contained">Verify & Activate</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Add Category */}
      <Dialog open={openAddCat} onClose={() => setOpenAddCat(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Add Registration Category</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <TextField
              label="Category Name"
              placeholder="e.g. Special VIP Account"
              fullWidth
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
            <TextField
              label="Unique Code (Alphanumeric)"
              placeholder="e.g. VIP_SPECIAL"
              fullWidth
              value={newCatCode}
              onChange={(e) => setNewCatCode(e.target.value.toUpperCase())}
              helperText="Only letters, numbers and underscores."
            />
            <TextField
              label="Registration Fee (₦)"
              type="number"
              placeholder="e.g. 5000"
              fullWidth
              value={newCatFee}
              onChange={(e) => setNewCatFee(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenAddCat(false)}>Cancel</Button>
          <Button onClick={handleAddCategory} variant="contained">Add Category</Button>
        </DialogActions>
      </Dialog>


      {/* Dialog: Add Bank */}
      <Dialog open={openAddBank} onClose={() => setOpenAddBank(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Add Nigerian Bank</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <TextField
              label="Bank Name"
              placeholder="e.g. United Bank for Africa (UBA)"
              fullWidth
              value={newBankName}
              onChange={(e) => setNewBankName(e.target.value)}
            />
            <TextField
              label="CBN Bank Code (Optional)"
              placeholder="e.g. 033"
              fullWidth
              value={newBankCode}
              onChange={(e) => setNewBankCode(e.target.value)}
            />
            <FormControl fullWidth>
              <InputLabel>Bank Type</InputLabel>
              <Select
                value={newBankType}
                onChange={(e) => setNewBankType(e.target.value)}
                label="Bank Type"
              >
                <MenuItem value="COMMERCIAL">Commercial Bank</MenuItem>
                <MenuItem value="MICROFINANCE">Microfinance Bank</MenuItem>
                <MenuItem value="MORTGAGE">Mortgage Bank</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenAddBank(false)}>Cancel</Button>
          <Button onClick={handleAddBank} variant="contained">Add Bank</Button>
        </DialogActions>
      </Dialog>
      {/* Dialog: Add/Edit Consultation Service */}
      <Dialog open={openAddService} onClose={() => setOpenAddService(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>{editingService ? 'Edit Consultation Service' : 'Add Consultation Service Type'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField label="Service Code" placeholder="e.g. OPD-CARDIOLOGIST" fullWidth value={svcForm.code} onChange={e => setSvcForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/\s/g, '-') }))} disabled={!!editingService} helperText="Unique identifier" />
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth>
                  <InputLabel>Category</InputLabel>
                  <Select value={svcForm.category} label="Category" onChange={e => setSvcForm(f => ({ ...f, category: e.target.value }))}>
                    {['GENERAL', 'SPECIALIST', 'PROCEDURE', 'DIAGNOSTIC', 'ANC', 'EMERGENCY'].map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
            <TextField label="Service Name" placeholder="e.g. Cardiologist Consultation" fullWidth value={svcForm.name} onChange={e => setSvcForm(f => ({ ...f, name: e.target.value }))} />
            <TextField label="Description" multiline rows={2} fullWidth value={svcForm.description} onChange={e => setSvcForm(f => ({ ...f, description: e.target.value }))} />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField label="Price (₦)" type="number" fullWidth value={svcForm.price} onChange={e => setSvcForm(f => ({ ...f, price: e.target.value }))} inputProps={{ min: 0 }} />
              </Grid>
              <Grid item xs={6}>
                <TextField label="Duration (minutes)" type="number" fullWidth value={svcForm.duration} onChange={e => setSvcForm(f => ({ ...f, duration: e.target.value }))} inputProps={{ min: 5 }} />
              </Grid>
            </Grid>
            <FormControlLabel
              control={<Switch checked={svcForm.requiresDoctor} onChange={e => setSvcForm(f => ({ ...f, requiresDoctor: e.target.checked }))} />}
              label="Requires Doctor Assignment"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenAddService(false)}>Cancel</Button>
          <Button onClick={handleSaveService} variant="contained">{editingService ? 'Update Service' : 'Add Service'}</Button>
        </DialogActions>
      </Dialog>

      {/* 
      // ════════════════════════════════════════════════════════════
      //     WARD MANAGEMENT SECTION
      // ════════════════════════════════════════════════════════════
      <Grid container spacing={3} sx={{ mt: 1 }}>
        <Grid item xs={12}>
          <Card sx={{ borderRadius: 3, boxShadow: '0 4px 24px rgba(0,0,0,0.07)' }}>
            <CardContent sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Bed sx={{ color: 'primary.main' }} />
                  <Typography variant="h6" fontWeight={800}>Ward Management</Typography>
                </Box>
                <Button variant="contained" startIcon={<Add />} onClick={() => { setEditingWard(null); setWardForm({ name: '', wardCategory: 'MEDICAL', gender: 'MIXED', capacity: '10', description: '', color: '' }); setOpenAddWard(true); }}>
                  Add Ward
                </Button>
              </Box>
              <Typography variant="body2" color="text.secondary" mb={2}>
                Create and manage wards. Beds are auto-generated based on capacity. Changes are reflected immediately on the IPD dashboard.
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Ward Name</TableCell>
                      <TableCell>Category</TableCell>
                      <TableCell>Gender</TableCell>
                      <TableCell>Capacity</TableCell>
                      <TableCell>Occupied</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {wardsLoading ? (
                      <TableRow><TableCell colSpan={7} align="center"><Typography color="text.secondary">Loading…</Typography></TableCell></TableRow>
                    ) : wards.length === 0 ? (
                      <TableRow><TableCell colSpan={7} align="center"><Typography color="text.secondary" py={2}>No wards configured yet. Add your first ward above.</Typography></TableCell></TableRow>
                    ) : wards.map(w => {
                      const color = w.color || WARD_COLORS_MAP[w.wardCategory] || '#495057';
                      return (
                        <TableRow key={w.id} hover>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color }} />
                              <Typography variant="body2" fontWeight={700}>{w.name}</Typography>
                            </Box>
                          </TableCell>
                          <TableCell><Chip label={w.wardCategory} size="small" sx={{ bgcolor: `${color}22`, color, fontWeight: 700, fontSize: '0.7rem' }} /></TableCell>
                          <TableCell><Chip label={w.gender || 'N/A'} size="small" variant="outlined" sx={{ fontSize: '0.7rem' }} /></TableCell>
                          <TableCell>{w.capacity} beds</TableCell>
                          <TableCell>
                            <Typography variant="body2" color={w.occupiedBeds >= w.capacity ? 'error.main' : 'success.main'} fontWeight={600}>
                              {w.occupiedBeds}/{w.totalBeds}
                            </Typography>
                          </TableCell>
                          <TableCell><Chip label={w.isActive ? 'Active' : 'Inactive'} color={w.isActive ? 'success' : 'default'} size="small" /></TableCell>
                          <TableCell>
                            <IconButton size="small" onClick={() => { setEditingWard(w); setWardForm({ name: w.name, wardCategory: w.wardCategory, gender: w.gender || 'MIXED', capacity: String(w.capacity), description: w.description || '', color: w.color || '' }); setOpenAddWard(true); }}>
                              <Edit fontSize="small" />
                            </IconButton>
                            <IconButton size="small" color="error" onClick={() => handleDeactivateWard(w.id)}>
                              <Delete fontSize="small" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={openAddWard} onClose={() => setOpenAddWard(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>{editingWard ? 'Edit Ward' : 'Add New Ward'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <TextField label="Ward Name *" fullWidth placeholder="e.g. Medical Ward A" value={wardForm.name} onChange={e => setWardForm(f => ({ ...f, name: e.target.value }))} />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <FormControl fullWidth>
                  <InputLabel>Ward Category *</InputLabel>
                  <Select value={wardForm.wardCategory} label="Ward Category *" onChange={e => setWardForm(f => ({ ...f, wardCategory: e.target.value }))}>
                    {WARD_CATEGORIES.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth>
                  <InputLabel>Gender</InputLabel>
                  <Select value={wardForm.gender} label="Gender" onChange={e => setWardForm(f => ({ ...f, gender: e.target.value }))}>
                    {WARD_GENDERS.map(g => <MenuItem key={g} value={g}>{g}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
            <TextField label="Bed Capacity" type="number" fullWidth value={wardForm.capacity} onChange={e => setWardForm(f => ({ ...f, capacity: e.target.value }))} helperText="Beds will be auto-generated with names like MED-01, MED-02…" inputProps={{ min: 1, max: 200 }} />
            <TextField label="Description (optional)" fullWidth value={wardForm.description} onChange={e => setWardForm(f => ({ ...f, description: e.target.value }))} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <TextField label="Color (hex)" fullWidth value={wardForm.color} onChange={e => setWardForm(f => ({ ...f, color: e.target.value }))} placeholder={WARD_COLORS_MAP[wardForm.wardCategory]} helperText="Leave blank to use category default" />
              <Box sx={{ width: 40, height: 40, borderRadius: 1, bgcolor: wardForm.color || WARD_COLORS_MAP[wardForm.wardCategory] || '#495057', border: '2px solid rgba(0,0,0,0.1)', flexShrink: 0 }} />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenAddWard(false)}>Cancel</Button>
          <Button onClick={handleSaveWard} variant="contained">{editingWard ? 'Update Ward' : 'Create Ward'}</Button>
        </DialogActions>
      </Dialog>
      */}

        {/* ── AI Engine Configuration ────────────────────────────────────────── */}
        <Grid item xs={12}>
          <Card sx={{
            border: 'none',
            boxShadow: '0 4px 32px rgba(99,102,241,0.13)',
            background: 'linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)',
            color: '#fff',
            borderRadius: 3,
            overflow: 'hidden',
            position: 'relative',
          }}>
            {/* Decorative glow */}
            <Box sx={{ position: 'absolute', top: -40, right: -40, width: 200, height: 200, borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.3) 0%, transparent 70%)', pointerEvents: 'none' }} />
            <CardContent sx={{ p: 4 }}>
              <Stack direction="row" alignItems="center" spacing={2} mb={3}>
                <Box sx={{ p: 1.5, borderRadius: 2, background: 'rgba(139,92,246,0.25)', display: 'flex' }}>
                  <SmartToy sx={{ color: '#a78bfa', fontSize: 28 }} />
                </Box>
                <Box>
                  <Typography variant="h6" fontWeight={800} sx={{ color: '#fff', letterSpacing: '-0.3px' }}>
                    🤖 AI Engine Configuration
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)' }}>
                    Admin-only · System-wide · Offline & Private
                  </Typography>
                </Box>
              </Stack>

              <Grid container spacing={3}>

                {/* ── 1. Google Gemini Cloud Multimodal Vision Card ──────────────── */}
                <Grid item xs={12}>
                  <Box sx={{
                    p: 3,
                    borderRadius: 2.5,
                    background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.15) 0%, rgba(124, 58, 237, 0.15) 100%)',
                    border: '1px solid rgba(99, 102, 241, 0.35)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.2)'
                  }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2} flexWrap="wrap" gap={1.5}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar sx={{ bgcolor: 'rgba(59, 130, 246, 0.25)', border: '1px solid rgba(59, 130, 246, 0.5)', width: 40, height: 40 }}>
                          <AutoAwesome sx={{ color: '#60a5fa', fontSize: 22 }} />
                        </Avatar>
                        <Box>
                          <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
                            Google Gemini Multimodal Vision & Cloud AI
                            <Chip label="PRIMARY VISION & OCR" size="small" sx={{ bgcolor: 'rgba(59, 130, 246, 0.3)', color: '#93c5fd', fontWeight: 800, fontSize: 10, height: 20 }} />
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)' }}>
                            Used for instant AI Drug Packaging OCR, NAFDAC extraction & formulation identification when internet is available.
                          </Typography>
                        </Box>
                      </Stack>

                      {/* Action Buttons: Test Connection & Save */}
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={testingGemini ? <CircularProgress size={14} color="inherit" /> : <CloudQueue fontSize="small" />}
                          onClick={() => handleTestGemini()}
                          disabled={testingGemini || !geminiApiKey.trim()}
                          sx={{
                            borderColor: '#60a5fa',
                            color: '#93c5fd',
                            fontWeight: 700,
                            fontSize: 12,
                            textTransform: 'none',
                            px: 2,
                            py: 0.8,
                            borderRadius: 1.5,
                            '&:hover': { bgcolor: 'rgba(96, 165, 250, 0.15)', borderColor: '#93c5fd' }
                          }}
                        >
                          {testingGemini ? 'Testing Ping...' : 'Test Gemini Connection'}
                        </Button>

                        <Button
                          variant="contained"
                          size="small"
                          startIcon={savingAiConfig ? <CircularProgress size={14} color="inherit" /> : <CheckCircle sx={{ fontSize: 16 }} />}
                          onClick={handleSaveAiConfig}
                          disabled={savingAiConfig}
                          sx={{
                            background: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: 12,
                            textTransform: 'none',
                            px: 2.5,
                            py: 0.8,
                            borderRadius: 1.5,
                            boxShadow: '0 4px 12px rgba(37,99,235,0.4)',
                            '&:hover': { background: 'linear-gradient(135deg, #1d4ed8 0%, #6d28d9 100%)' }
                          }}
                        >
                          {savingAiConfig ? 'Saving...' : 'Save Gemini Settings'}
                        </Button>
                      </Stack>
                    </Stack>

                    {geminiTestResult && (
                      <Alert
                        severity={geminiTestResult.success ? 'success' : 'error'}
                        variant="filled"
                        sx={{
                          mb: 2,
                          borderRadius: 2,
                          py: 0.5,
                          bgcolor: geminiTestResult.success ? 'rgba(5, 150, 105, 0.9)' : 'rgba(220, 38, 38, 0.9)'
                        }}
                      >
                        {geminiTestResult.message}
                      </Alert>
                    )}

                    <Grid container spacing={2.5} sx={{ mt: 0.5 }}>
                      {/* Gemini API Key */}
                      <Grid item xs={12}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Google Gemini API Key *"
                          placeholder="AIzaSy..."
                          type={showGeminiKey ? 'text' : 'password'}
                          value={geminiApiKey}
                          onChange={e => setGeminiApiKey(e.target.value)}
                          InputProps={{
                            startAdornment: <Key sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 18, mr: 1 }} />,
                            endAdornment: (
                              <IconButton
                                size="small"
                                onClick={() => setShowGeminiKey(s => !s)}
                                sx={{ color: 'rgba(255,255,255,0.6)' }}
                              >
                                {showGeminiKey ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                              </IconButton>
                            )
                          }}
                          helperText={
                            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>
                              Need a key? Generate one for free at{' '}
                              <a
                                href="https://aistudio.google.com/app/apikey"
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: '#93c5fd', textDecoration: 'underline' }}
                              >
                                Google AI Studio (aistudio.google.com)
                              </a>
                            </span>
                          }
                          sx={{
                            '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' },
                            '& .MuiOutlinedInput-root': {
                              color: '#fff',
                              bgcolor: 'rgba(0,0,0,0.3)',
                              '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
                              '&:hover fieldset': { borderColor: '#60a5fa' },
                              '&.Mui-focused fieldset': { borderColor: '#3b82f6' }
                            }
                          }}
                        />
                      </Grid>

                      {/* 3-Tier Multi-Model Failover Hierarchy Header */}
                      <Grid item xs={12}>
                        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#93c5fd', display: 'flex', alignItems: 'center', gap: 1 }}>
                            <span>⚡ Multi-Model Traffic Spike Failover Cascade (Primary → Secondary → Tertiary)</span>
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.72rem', display: 'block', mt: 0.5 }}>
                            Configures 3 models in the PostgreSQL database. When performing document OCR or Clinical AI queries, the system attempts the <strong>Primary Model</strong>. If Google returns a demand spike (HTTP 503 / 429), it instantly and automatically routes to the <strong>Secondary Model</strong>. If that model is also busy, it routes to the <strong>Tertiary Model</strong>.
                          </Typography>
                        </Box>
                      </Grid>

                      {/* 1. Primary Model (Priority 1) */}
                      <Grid item xs={12} md={4}>
                        <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(59, 130, 246, 0.4)', height: '100%' }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#60a5fa', textTransform: 'uppercase' }}>
                              Priority 1 (Default)
                            </Typography>
                            <Chip label="PRIMARY" size="small" sx={{ bgcolor: 'rgba(59, 130, 246, 0.3)', color: '#93c5fd', fontWeight: 800, fontSize: 10, height: 20 }} />
                          </Stack>
                          <TextField
                            fullWidth
                            size="small"
                            label="1st Priority Model *"
                            placeholder="e.g. gemini-3.6-flash"
                            value={geminiModel}
                            onChange={e => setGeminiModel(e.target.value.trim())}
                            sx={{
                              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' },
                              '& .MuiOutlinedInput-root': {
                                color: '#fff',
                                bgcolor: 'rgba(0,0,0,0.3)',
                                '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
                                '&:hover fieldset': { borderColor: '#60a5fa' },
                                '&.Mui-focused fieldset': { borderColor: '#3b82f6' }
                              }
                            }}
                          />
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 10.5, display: 'block', mt: 0.8 }}>
                            Always invoked first for folder OCR & queries.
                          </Typography>
                          <Stack direction="row" spacing={0.6} mt={1} flexWrap="wrap" gap={0.5} alignItems="center">
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 10 }}>Fill:</Typography>
                            {['gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.8-flash'].map(m => (
                              <Chip
                                key={m}
                                label={m}
                                size="small"
                                onClick={() => setGeminiModel(m)}
                                sx={{
                                  height: 20,
                                  fontSize: 10,
                                  cursor: 'pointer',
                                  bgcolor: geminiModel === m ? 'rgba(59, 130, 246, 0.5)' : 'rgba(255,255,255,0.08)',
                                  color: geminiModel === m ? '#fff' : 'rgba(255,255,255,0.7)',
                                  border: '1px solid rgba(255,255,255,0.1)'
                                }}
                              />
                            ))}
                          </Stack>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={testingGemini}
                            onClick={() => handleTestGemini(geminiModel)}
                            sx={{ mt: 1.5, width: '100%', borderColor: 'rgba(59, 130, 246, 0.4)', color: '#93c5fd', textTransform: 'none', fontSize: 11, py: 0.3 }}
                          >
                            {testingGemini && testingModelTarget === geminiModel ? <CircularProgress size={12} sx={{ mr: 1, color: '#93c5fd' }} /> : '⚡ '}
                            Ping Priority 1 Model
                          </Button>
                        </Box>
                      </Grid>

                      {/* 2. Secondary Model (Priority 2 - Failover 1) */}
                      <Grid item xs={12} md={4}>
                        <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(234, 179, 8, 0.3)', height: '100%' }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase' }}>
                              Priority 2 (Failover 1)
                            </Typography>
                            <Chip label="SPIKE FALLBACK 1" size="small" sx={{ bgcolor: 'rgba(234, 179, 8, 0.25)', color: '#fde047', fontWeight: 800, fontSize: 10, height: 20 }} />
                          </Stack>
                          <TextField
                            fullWidth
                            size="small"
                            label="2nd Priority Model *"
                            placeholder="e.g. gemini-2.5-flash"
                            value={geminiModelSecondary}
                            onChange={e => setGeminiModelSecondary(e.target.value.trim())}
                            sx={{
                              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' },
                              '& .MuiOutlinedInput-root': {
                                color: '#fff',
                                bgcolor: 'rgba(0,0,0,0.3)',
                                '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
                                '&:hover fieldset': { borderColor: '#fbbf24' },
                                '&.Mui-focused fieldset': { borderColor: '#eab308' }
                              }
                            }}
                          />
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 10.5, display: 'block', mt: 0.8 }}>
                            Invoked if Priority 1 experiences a 503 / 429 spike.
                          </Typography>
                          <Stack direction="row" spacing={0.6} mt={1} flexWrap="wrap" gap={0.5} alignItems="center">
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 10 }}>Fill:</Typography>
                            {['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-2.5-pro'].map(m => (
                              <Chip
                                key={m}
                                label={m}
                                size="small"
                                onClick={() => setGeminiModelSecondary(m)}
                                sx={{
                                  height: 20,
                                  fontSize: 10,
                                  cursor: 'pointer',
                                  bgcolor: geminiModelSecondary === m ? 'rgba(234, 179, 8, 0.4)' : 'rgba(255,255,255,0.08)',
                                  color: geminiModelSecondary === m ? '#fff' : 'rgba(255,255,255,0.7)',
                                  border: '1px solid rgba(255,255,255,0.1)'
                                }}
                              />
                            ))}
                          </Stack>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={testingGemini}
                            onClick={() => handleTestGemini(geminiModelSecondary)}
                            sx={{ mt: 1.5, width: '100%', borderColor: 'rgba(234, 179, 8, 0.4)', color: '#fde047', textTransform: 'none', fontSize: 11, py: 0.3 }}
                          >
                            {testingGemini && testingModelTarget === geminiModelSecondary ? <CircularProgress size={12} sx={{ mr: 1, color: '#fde047' }} /> : '⚡ '}
                            Ping Priority 2 Model
                          </Button>
                        </Box>
                      </Grid>

                      {/* 3. Tertiary Model (Priority 3 - Failover 2) */}
                      <Grid item xs={12} md={4}>
                        <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(168, 85, 247, 0.3)', height: '100%' }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#c084fc', textTransform: 'uppercase' }}>
                              Priority 3 (Failover 2)
                            </Typography>
                            <Chip label="BACKUP SAFETY NET" size="small" sx={{ bgcolor: 'rgba(168, 85, 247, 0.25)', color: '#d8b4fe', fontWeight: 800, fontSize: 10, height: 20 }} />
                          </Stack>
                          <TextField
                            fullWidth
                            size="small"
                            label="3rd Priority Model *"
                            placeholder="e.g. gemini-2.5-pro"
                            value={geminiModelTertiary}
                            onChange={e => setGeminiModelTertiary(e.target.value.trim())}
                            sx={{
                              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' },
                              '& .MuiOutlinedInput-root': {
                                color: '#fff',
                                bgcolor: 'rgba(0,0,0,0.3)',
                                '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
                                '&:hover fieldset': { borderColor: '#c084fc' },
                                '&.Mui-focused fieldset': { borderColor: '#a855f7' }
                              }
                            }}
                          />
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 10.5, display: 'block', mt: 0.8 }}>
                            Invoked if Priority 2 also encounters high demand.
                          </Typography>
                          <Stack direction="row" spacing={0.6} mt={1} flexWrap="wrap" gap={0.5} alignItems="center">
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 10 }}>Fill:</Typography>
                            {['gemini-2.5-pro', 'gemini-3.8-flash', 'gemini-2.5-flash'].map(m => (
                              <Chip
                                key={m}
                                label={m}
                                size="small"
                                onClick={() => setGeminiModelTertiary(m)}
                                sx={{
                                  height: 20,
                                  fontSize: 10,
                                  cursor: 'pointer',
                                  bgcolor: geminiModelTertiary === m ? 'rgba(168, 85, 247, 0.4)' : 'rgba(255,255,255,0.08)',
                                  color: geminiModelTertiary === m ? '#fff' : 'rgba(255,255,255,0.7)',
                                  border: '1px solid rgba(255,255,255,0.1)'
                                }}
                              />
                            ))}
                          </Stack>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={testingGemini}
                            onClick={() => handleTestGemini(geminiModelTertiary)}
                            sx={{ mt: 1.5, width: '100%', borderColor: 'rgba(168, 85, 247, 0.4)', color: '#d8b4fe', textTransform: 'none', fontSize: 11, py: 0.3 }}
                          >
                            {testingGemini && testingModelTarget === geminiModelTertiary ? <CircularProgress size={12} sx={{ mr: 1, color: '#d8b4fe' }} /> : '⚡ '}
                            Ping Priority 3 Model
                          </Button>
                        </Box>
                      </Grid>
                    </Grid>
                  </Box>
                </Grid>

                {/* ── 2. Local Vision Model (Offline Fallback) ────────────────────── */}
                <Grid item xs={12} md={6}>
                  <Box sx={{ p: 2.5, borderRadius: 2, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', height: '100%' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <CameraAlt sx={{ color: '#fbbf24', fontSize: 22 }} />
                        <Typography fontWeight={700} sx={{ color: '#fff' }}>Local Vision Model (Offline Fallback)</Typography>
                      </Stack>
                      <Chip
                        label={ollamaModels.some(m => m.name.includes(visionLocalModel) || visionLocalModel.includes(m.name)) ? "LOCAL ✓" : "OPTIONAL"}
                        size="small"
                        sx={{ bgcolor: 'rgba(251,191,36,0.2)', color: '#fbbf24', fontWeight: 700, fontSize: 11 }}
                      />
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', lineHeight: 1.5, mb: 1.5 }}>
                      When offline or internet drops, drug package scans automatically fall back to this local Ollama vision model running directly on hospital hardware.
                    </Typography>

                    <FormControl fullWidth size="small">
                      <Select
                        value={visionLocalModel}
                        onChange={e => setVisionLocalModel(e.target.value)}
                        sx={{
                          color: '#fff',
                          bgcolor: 'rgba(0,0,0,0.25)',
                          '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.2)' },
                          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#fbbf24' },
                          '& .MuiSvgIcon-root': { color: '#fff' },
                        }}
                      >
                        <MenuItem value="medgemma:4b">MedGamma / MedGemma 4B ★ (Google Health Medical Images & Diagnostics)</MenuItem>
                        <MenuItem value="medgemma:27b">MedGamma / MedGemma 27B (Google Health Medical Clinical Reasoning)</MenuItem>
                        <MenuItem value="medgamma">MedGamma (Radiology & Diagnostic Vision)</MenuItem>
                        <MenuItem value="llama3.2-vision:latest">llama3.2-vision:latest (11B Multimodal Vision)</MenuItem>
                        <MenuItem value="llama3.2-vision">llama3.2-vision (11B Medical & Package Vision)</MenuItem>
                        <MenuItem value="llava">llava (7B General OCR & Package Vision)</MenuItem>
                        <MenuItem value="minicpm-v">minicpm-v (8B Lightweight Vision)</MenuItem>
                        <MenuItem value="moondream">moondream (2B Ultralight Fast Vision)</MenuItem>
                        {ollamaModels.filter(m => !['medgemma:4b', 'medgemma:27b', 'medgamma', 'llama3.2-vision:latest', 'llama3.2-vision', 'llava', 'minicpm-v', 'moondream'].includes(m.name)).map(m => (
                          <MenuItem key={m.name} value={m.name}>{m.name} ({m.sizeMB} MB — Installed)</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Box>
                </Grid>

                {/* ── 3. Clinical NER (OpenMed SDK) ──────────────────────────────── */}
                <Grid item xs={12} md={6}>
                  <Box sx={{ p: 2.5, borderRadius: 2, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', height: '100%' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Biotech sx={{ color: '#34d399', fontSize: 22 }} />
                        <Typography fontWeight={700} sx={{ color: '#fff' }}>Clinical NER (OpenMed SDK)</Typography>
                      </Stack>
                      <Chip label="ALWAYS ACTIVE" size="small" sx={{ bgcolor: 'rgba(52,211,153,0.2)', color: '#34d399', fontWeight: 700, fontSize: 11 }} />
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', lineHeight: 1.6 }}>
                      Medical dictionary enrichment runs on every chat query. Extracts
                      💊&nbsp;drugs, 🦠&nbsp;diseases, 🤒&nbsp;symptoms and 📏&nbsp;dosages
                      automatically from natural language — making every response smarter.
                    </Typography>
                  </Box>
                </Grid>

                {/* ── 4. Ollama LLM Toggle ───────────────────────────────────────── */}
                <Grid item xs={12} md={6}>
                  <Box sx={{ p: 2.5, borderRadius: 2, background: aiLlmEnabled ? 'rgba(139,92,246,0.15)' : 'rgba(255,255,255,0.06)', border: `1px solid ${aiLlmEnabled ? 'rgba(139,92,246,0.4)' : 'rgba(255,255,255,0.1)'}`, height: '100%', transition: 'all 0.3s' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Psychology sx={{ color: '#a78bfa', fontSize: 22 }} />
                        <Typography fontWeight={700} sx={{ color: '#fff' }}>Quantized Local LLM (Ollama Text)</Typography>
                      </Stack>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={aiLlmEnabled}
                            onChange={e => setAiLlmEnabled(e.target.checked)}
                            sx={{
                              '& .MuiSwitch-switchBase.Mui-checked': { color: '#a78bfa' },
                              '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: '#7c3aed' },
                            }}
                          />
                        }
                        label=""
                        sx={{ m: 0 }}
                      />
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', lineHeight: 1.6 }}>
                      {aiLlmEnabled
                        ? '✅ LLM active — Ollama will generate richer prose for clinical summaries, SOAP notes, and complex analyses.'
                        : 'Enable to use a local quantized AI model for generative responses. Requires Ollama installed + ≥8GB RAM.'}
                    </Typography>
                  </Box>
                </Grid>

                {/* ── 5. Ollama Live Status & OS Installer ────────────────────────── */}
                <Grid item xs={12} md={6}>
                  <Box sx={{ p: 2.5, borderRadius: 2, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Circle sx={{ fontSize: 12, color: ollamaStatus === 'running' ? '#34d399' : ollamaStatus === 'checking' ? '#fbbf24' : '#f87171', animation: ollamaStatus === 'checking' ? 'pulse 1s infinite' : 'none' }} />
                        <Typography fontWeight={700} sx={{ color: '#fff' }}>
                          Ollama Server — {ollamaStatus === 'running' ? '🟢 Running' : ollamaStatus === 'checking' ? '🟡 Checking...' : '🔴 Offline'}
                        </Typography>
                      </Stack>
                      <Chip
                        label={hostPlatform === 'win32' ? '🪟 Windows' : hostPlatform === 'darwin' ? '🍎 macOS' : '🐧 Linux'}
                        size="small"
                        sx={{ bgcolor: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 11, fontWeight: 700 }}
                      />
                    </Stack>

                    {ollamaStatus === 'running' ? (
                      <Box>
                        {ollamaModels.length > 0 ? (
                          <Stack spacing={0.5}>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', mb: 0.5 }}>Installed local models:</Typography>
                            {ollamaModels.map(m => (
                              <Chip key={m.name} label={`${m.name} (${m.sizeMB} MB)`} size="small" sx={{ bgcolor: 'rgba(139,92,246,0.2)', color: '#c4b5fd', width: 'fit-content', fontSize: 12, fontWeight: 600 }} />
                            ))}
                          </Stack>
                        ) : (
                          <Typography variant="caption" sx={{ color: '#fbbf24', display: 'block', mb: 1 }}>
                            ⚠️ Ollama server is running, but no models are downloaded yet. Use the Model Manager to download a model below!
                          </Typography>
                        )}
                      </Box>
                    ) : (
                      <Box sx={{ mt: 1 }}>
                        <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', display: 'block', mb: 1.5, lineHeight: 1.5 }}>
                          Ollama server is currently not connected on <code style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 6px', borderRadius: 4 }}>http://localhost:11434</code>. Install or launch it using your operating system:
                        </Typography>

                        {/* OS Selection Tabs */}
                        <Stack direction="row" spacing={1} mb={2}>
                          {[
                            { key: 'win32', label: '🪟 Windows' },
                            { key: 'darwin', label: '🍎 macOS' },
                            { key: 'linux', label: '🐧 Linux' },
                          ].map(osItem => {
                            const isDetected = hostPlatform === osItem.key;
                            const isSelected = (selectedOsTab === 'auto' && isDetected) || selectedOsTab === osItem.key;
                            return (
                              <Button
                                key={osItem.key}
                                size="small"
                                variant={isSelected ? 'contained' : 'outlined'}
                                onClick={() => setSelectedOsTab(osItem.key as any)}
                                sx={{
                                  py: 0.3,
                                  px: 1.5,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  bgcolor: isSelected ? 'rgba(139,92,246,0.4)' : 'transparent',
                                  borderColor: isSelected ? '#a78bfa' : 'rgba(255,255,255,0.2)',
                                  color: '#fff',
                                  '&:hover': { bgcolor: 'rgba(139,92,246,0.3)' },
                                }}
                              >
                                {osItem.label} {isDetected ? '(Detected)' : ''}
                              </Button>
                            );
                          })}
                        </Stack>

                        {/* OS Specific Actions & Downloads */}
                        {((selectedOsTab === 'auto' && hostPlatform === 'win32') || selectedOsTab === 'win32') && (
                          <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: '#60a5fa', display: 'block', mb: 1 }}>
                              🪟 Windows Installation Guide
                            </Typography>
                            <Stack direction="row" spacing={1} alignItems="center" mb={1}>
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<Download fontSize="small" />}
                                onClick={() => window.open('https://ollama.com/download/OllamaSetup.exe', '_blank')}
                                sx={{ bgcolor: '#2563eb', color: '#fff', fontSize: 11, fontWeight: 700, '&:hover': { bgcolor: '#1d4ed8' } }}
                              >
                                Download Ollama for Windows (OllamaSetup.exe)
                              </Button>
                            </Stack>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', display: 'block', fontSize: 11 }}>
                              • Run <b>OllamaSetup.exe</b>. It automatically starts Ollama in your system tray.
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#fbbf24', display: 'block', fontSize: 11, mt: 0.5 }}>
                              💡 <b>Note for Medical Vision AI (MedGamma / Llama 3.2 Vision):</b> Ensure Ollama is updated to the latest version via the button above so Windows supports multimodal vision architectures.
                            </Typography>
                          </Box>
                        )}

                        {((selectedOsTab === 'auto' && hostPlatform === 'darwin') || selectedOsTab === 'darwin') && (
                          <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: '#a78bfa', display: 'block', mb: 1 }}>
                              🍎 macOS Installation & Service Start
                            </Typography>
                            <Stack direction="row" spacing={1} flexWrap="wrap" gap={1} mb={1}>
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<Download fontSize="small" />}
                                onClick={() => window.open('https://ollama.com/download/Ollama-darwin.zip', '_blank')}
                                sx={{ bgcolor: '#7c3aed', color: '#fff', fontSize: 11, fontWeight: 700, '&:hover': { bgcolor: '#6d28d9' } }}
                              >
                                Download Ollama (.zip)
                              </Button>
                              <Button
                                variant="outlined"
                                size="small"
                                startIcon={<Refresh fontSize="small" />}
                                onClick={handleStartOllamaService}
                                disabled={startingService}
                                sx={{ borderColor: '#34d399', color: '#34d399', fontSize: 11, fontWeight: 700, '&:hover': { bgcolor: 'rgba(52,211,153,0.1)' } }}
                              >
                                {startingService ? 'Starting Service...' : 'Auto-Start Background Server'}
                              </Button>
                            </Stack>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', display: 'block', fontSize: 11 }}>
                              • Or install via Homebrew Terminal: <code style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 4px', borderRadius: 3 }}>brew install ollama</code>
                            </Typography>
                          </Box>
                        )}

                        {((selectedOsTab === 'auto' && hostPlatform === 'linux') || selectedOsTab === 'linux') && (
                          <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: '#34d399', display: 'block', mb: 1 }}>
                              🐧 Linux One-Line Installer
                            </Typography>
                            <Box sx={{ p: 1, borderRadius: 1, bgcolor: 'rgba(255,255,255,0.08)', fontFamily: 'monospace', fontSize: 11, color: '#34d399', mb: 1, wordBreak: 'break-all' }}>
                              curl -fsSL https://ollama.com/install.sh | sh
                            </Box>
                            <Button
                              variant="outlined"
                              size="small"
                              startIcon={<Download fontSize="small" />}
                              onClick={() => window.open('https://ollama.com/download/linux', '_blank')}
                              sx={{ borderColor: 'rgba(255,255,255,0.3)', color: '#fff', fontSize: 11 }}
                            >
                              View Linux Documentation
                            </Button>
                          </Box>
                        )}
                      </Box>
                    )}
                  </Box>
                </Grid>

                {/* ── 6. Model Selection & Download Manager ───────────────────────── */}
                <Grid item xs={12}>
                  <Box sx={{ p: 2.5, borderRadius: 2, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                      <MemoryOutlined sx={{ color: '#60a5fa', fontSize: 20 }} />
                      <Typography fontWeight={700} sx={{ color: '#fff' }}>Local Model Manager & Clinical Models</Typography>
                    </Stack>

                    <Typography variant="subtitle2" fontWeight={700} sx={{ color: 'rgba(255,255,255,0.9)', mb: 1 }}>
                      Model Download Manager
                    </Typography>

                    <Grid container spacing={2}>
                      {AVAILABLE_MODELS.map(m => {
                        const installedInfo = ollamaModels.find(om => om.name.includes(m.value) || m.value.includes(om.name));
                        const state = pullState[m.value] || { progress: 0, status: 'idle', statusText: '' };
                        const isDownloading = state.status === 'pulling';

                        return (
                          <Grid item xs={12} md={6} key={m.value}>
                            <Box sx={{ p: 1.5, borderRadius: 1.5, background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                              <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={0.5}>
                                <Box sx={{ pr: 1 }}>
                                  <Stack direction="row" alignItems="center" spacing={1}>
                                    <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>
                                      {m.label}
                                    </Typography>
                                    {m.recommended && (
                                      <Chip label="Recommended" size="small" sx={{ height: 18, fontSize: 10, bgcolor: 'rgba(99,102,241,0.3)', color: '#818cf8', fontWeight: 700 }} />
                                    )}
                                  </Stack>
                                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', display: 'block', mt: 0.5 }}>
                                    {m.desc}
                                  </Typography>
                                </Box>

                                <Box sx={{ flexShrink: 0 }}>
                                  {installedInfo ? (
                                    <Stack direction="row" alignItems="center" spacing={1}>
                                      <Chip icon={<CheckCircle sx={{ fontSize: '14px !important', color: '#34d399 !important' }} />} label="Installed" size="small" sx={{ bgcolor: 'rgba(52,211,153,0.15)', color: '#34d399', fontSize: 11, fontWeight: 700 }} />
                                      <Tooltip title="Delete Model">
                                        <IconButton size="small" onClick={() => handleDeleteModel(installedInfo.name)} sx={{ color: 'rgba(255,255,255,0.4)', '&:hover': { color: '#f87171' } }}>
                                          <DeleteOutline fontSize="small" />
                                        </IconButton>
                                      </Tooltip>
                                    </Stack>
                                  ) : isDownloading ? (
                                    <Chip label={`${state.progress}%`} size="small" sx={{ bgcolor: 'rgba(251,191,36,0.2)', color: '#fbbf24', fontSize: 11, fontWeight: 700 }} />
                                  ) : (
                                    <Button
                                      variant="outlined"
                                      size="small"
                                      startIcon={<Download fontSize="small" />}
                                      onClick={() => handlePullModel(m.value)}
                                      disabled={ollamaStatus !== 'running'}
                                      sx={{
                                        borderColor: 'rgba(139,92,246,0.5)',
                                        color: '#c4b5fd',
                                        fontSize: 11,
                                        py: 0.3,
                                        px: 1.5,
                                        '&:hover': { borderColor: '#a78bfa', bgcolor: 'rgba(139,92,246,0.1)' },
                                      }}
                                    >
                                      Download
                                    </Button>
                                  )}
                                </Box>
                              </Stack>

                              {isDownloading && (
                                <Box sx={{ mt: 1 }}>
                                  <LinearProgress variant="determinate" value={state.progress} sx={{ height: 4, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.1)', '& .MuiLinearProgress-bar': { bgcolor: '#a78bfa' } }} />
                                  <Typography variant="caption" sx={{ color: '#fbbf24', fontSize: 10, mt: 0.5, display: 'block' }}>
                                    {state.statusText} ({state.progress}%)
                                  </Typography>
                                </Box>
                              )}
                            </Box>
                          </Grid>
                        );
                      })}
                    </Grid>
                  </Box>
                </Grid>

                {/* ── 7. Save All AI Configurations ──────────────────────────────── */}
                <Grid item xs={12}>
                  <Divider sx={{ borderColor: 'rgba(255,255,255,0.1)', mb: 2 }} />
                  <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" gap={1}>
                    <Button
                      variant="contained"
                      onClick={handleSaveAiConfig}
                      disabled={savingAiConfig}
                      startIcon={savingAiConfig ? <CircularProgress size={18} color="inherit" /> : <SmartToy />}
                      sx={{
                        background: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
                        color: '#fff',
                        fontWeight: 800,
                        px: 4,
                        py: 1.3,
                        borderRadius: 2,
                        boxShadow: '0 4px 16px rgba(37,99,235,0.35)',
                        '&:hover': { background: 'linear-gradient(135deg, #1d4ed8 0%, #6d28d9 100%)' },
                        '&.Mui-disabled': { opacity: 0.5, color: '#fff' },
                      }}
                    >
                      {savingAiConfig ? 'Saving Configurations...' : 'Save AI, Gemini & Vision Configuration'}
                    </Button>
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)' }}>
                      Settings are saved in the PostgreSQL database and immediately applied to Drug Vision Scanner, Clinical Assistant, and OpenMed modules.
                    </Typography>
                  </Stack>
                </Grid>

              </Grid>
            </CardContent>
          </Card>
        </Grid>

      {/* Dialog: Add New Nurse Shift */}
      <Dialog open={openAddShift} onClose={() => setOpenAddShift(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Configure New Nurse Shift</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Shift Name *"
              placeholder="e.g. Twilight Shift"
              value={shiftForm.name}
              onChange={e => setShiftForm(f => ({ ...f, name: e.target.value, code: e.target.value.toUpperCase().replace(/\s+/g, '_') }))}
              fullWidth
            />
            <TextField
              label="Shift Code *"
              value={shiftForm.code}
              onChange={e => setShiftForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/\s+/g, '_') }))}
              fullWidth
            />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField
                  label="Start Time *"
                  type="time"
                  value={shiftForm.startTime}
                  onChange={e => setShiftForm(f => ({ ...f, startTime: e.target.value }))}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  label="End Time *"
                  type="time"
                  value={shiftForm.endTime}
                  onChange={e => setShiftForm(f => ({ ...f, endTime: e.target.value }))}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
            </Grid>
            <TextField
              label="Description (Optional)"
              placeholder="e.g. Mid-day emergency coverage"
              value={shiftForm.description}
              onChange={e => setShiftForm(f => ({ ...f, description: e.target.value }))}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Theme Color</InputLabel>
              <Select
                value={shiftForm.color}
                label="Theme Color"
                onChange={e => setShiftForm(f => ({ ...f, color: e.target.value }))}
              >
                <MenuItem value="#2563eb">Blue (Morning)</MenuItem>
                <MenuItem value="#d97706">Amber (Afternoon)</MenuItem>
                <MenuItem value="#7c3aed">Purple (Night)</MenuItem>
                <MenuItem value="#059669">Green (Day 12h)</MenuItem>
                <MenuItem value="#dc2626">Red (Night 12h)</MenuItem>
                <MenuItem value="#0891b2">Cyan (On-Call)</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenAddShift(false)}>Cancel</Button>
          <Button onClick={handleAddShift} variant="contained">Save Shift</Button>
        </DialogActions>
      </Dialog>
      {/* Dialog: Ward Settings & Management */}
      <Dialog open={wardSettingsOpen} onClose={() => setWardSettingsOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SettingsIcon color="primary" />
            <Typography variant="h6" fontWeight={800}>Hospital Ward & Unit Settings</Typography>
          </Box>
          <Button variant="contained" size="small" startIcon={<Add />} onClick={() => setAddWardModalOpen(true)}>
            Add New Ward
          </Button>
        </DialogTitle>
        <DialogContent dividers>
          <Alert severity="info" sx={{ mb: 2 }}>
            Configure hospital ward names, bed capacities, and clinical categories. Configured wards are automatically loaded into Nurse Rostering and Inpatient Allocation.
          </Alert>
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead sx={{ bgcolor: alpha('#1e293b', 0.04) }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>Ward Name</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Category</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="center">Bed Capacity</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="center">Status</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="center">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {wards.length === 0 ? (
                  <TableRow><TableCell colSpan={6} align="center"><Typography py={3} color="text.secondary">No wards configured yet.</Typography></TableCell></TableRow>
                ) : (
                  wards.map((w: any) => (
                    <TableRow key={w.id} hover>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: w.color || '#3f51b5' }} />
                          <Typography variant="body2" fontWeight={700}>{w.name}</Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip label={w.wardCategory || w.type || 'GENERAL'} size="small" variant="outlined" color="primary" />
                      </TableCell>
                      <TableCell align="center">
                        <Chip label={`${w.capacity || w.totalBeds || 0} Beds`} size="small" color="secondary" />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">{w.description || 'N/A'}</Typography>
                      </TableCell>
                      <TableCell align="center">
                        <Chip label={w.isActive !== false ? 'ACTIVE' : 'INACTIVE'} size="small" color={w.isActive !== false ? 'success' : 'default'} />
                      </TableCell>
                      <TableCell align="center">
                        <Stack direction="row" spacing={0.5} justifyContent="center">
                          <Tooltip title="Edit Ward Name & Configuration">
                            <IconButton size="small" color="primary" onClick={() => handleOpenEditWard(w)}>
                              <Edit fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete Ward">
                            <IconButton size="small" color="error" onClick={() => handleDeleteWard(w.id, w.name)}>
                              <Delete fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWardSettingsOpen(false)} variant="outlined">Close</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Add New Ward */}
      <Dialog open={addWardModalOpen} onClose={() => setAddWardModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Add New Hospital Ward</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Ward Name *" value={wardForm.name} onChange={e => setWardForm(f => ({ ...f, name: e.target.value }))} fullWidth placeholder="e.g. Surgical Ward B" />
            <FormControl fullWidth>
              <InputLabel>Ward Category *</InputLabel>
              <Select value={wardForm.wardCategory} label="Ward Category *" onChange={e => setWardForm(f => ({ ...f, wardCategory: e.target.value, type: e.target.value }))}>
                <MenuItem value="GENERAL">General Ward</MenuItem>
                <MenuItem value="ICU">ICU (Intensive Care)</MenuItem>
                <MenuItem value="MATERNITY">Maternity & Delivery</MenuItem>
                <MenuItem value="PAEDIATRIC">Paediatric Ward</MenuItem>
                <MenuItem value="EMERGENCY">Emergency Ward</MenuItem>
                <MenuItem value="SURGICAL">Surgical Recovery</MenuItem>
                <MenuItem value="PRIVATE">Private VIP Suite</MenuItem>
              </Select>
            </FormControl>
            <TextField type="number" label="Bed Capacity" value={wardForm.capacity} onChange={e => setWardForm(f => ({ ...f, capacity: e.target.value }))} fullWidth />
            <TextField label="Description / Location Notes" value={wardForm.description} onChange={e => setWardForm(f => ({ ...f, description: e.target.value }))} multiline rows={2} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddWardModalOpen(false)}>Cancel</Button>
          <Button onClick={handleCreateWard} variant="contained">Create Ward</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Edit Ward */}
      <Dialog open={editWardModalOpen} onClose={() => setEditWardModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Edit Ward Configuration</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Ward Name *" value={wardForm.name} onChange={e => setWardForm(f => ({ ...f, name: e.target.value }))} fullWidth />
            <FormControl fullWidth>
              <InputLabel>Ward Category *</InputLabel>
              <Select value={wardForm.wardCategory} label="Ward Category *" onChange={e => setWardForm(f => ({ ...f, wardCategory: e.target.value, type: e.target.value }))}>
                <MenuItem value="GENERAL">General Ward</MenuItem>
                <MenuItem value="ICU">ICU (Intensive Care)</MenuItem>
                <MenuItem value="MATERNITY">Maternity & Delivery</MenuItem>
                <MenuItem value="PAEDIATRIC">Paediatric Ward</MenuItem>
                <MenuItem value="EMERGENCY">Emergency Ward</MenuItem>
                <MenuItem value="SURGICAL">Surgical Recovery</MenuItem>
                <MenuItem value="PRIVATE">Private VIP Suite</MenuItem>
              </Select>
            </FormControl>
            <TextField type="number" label="Bed Capacity" value={wardForm.capacity} onChange={e => setWardForm(f => ({ ...f, capacity: e.target.value }))} fullWidth />
            <TextField label="Description" value={wardForm.description} onChange={e => setWardForm(f => ({ ...f, description: e.target.value }))} multiline rows={2} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditWardModalOpen(false)}>Cancel</Button>
          <Button onClick={handleUpdateWard} variant="contained">Save Changes</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Confirm Truncate Database for New Hospital Deployment */}
      <Dialog
        open={truncateModalOpen}
        onClose={() => !isTruncating && setTruncateModalOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#fef2f2', color: '#991b1b', display: 'flex', alignItems: 'center', gap: 1 }}>
          <WarningAmber sx={{ color: '#dc2626', fontSize: 26 }} />
          Hospital Database Truncation & Factory Reset
        </DialogTitle>

        <DialogContent sx={{ mt: 2 }}>
          {truncateSuccessData ? (
            <Box sx={{ p: 2, textAlign: 'center' }}>
              <CheckCircle sx={{ color: '#059669', fontSize: 56, mb: 1.5 }} />
              <Typography variant="h6" fontWeight={800} color="#065f46" gutterBottom>
                Database Successfully Truncated & Sanitized!
              </Typography>
              <Typography variant="body2" color="text.secondary" paragraph>
                {truncateSuccessData.message}
              </Typography>
              {truncateSuccessData.backupFilename && (
                <Alert severity="success" sx={{ textAlign: 'left', borderRadius: 2 }}>
                  Pre-reset disaster recovery snapshot saved: <strong>{truncateSuccessData.backupFilename}</strong>
                </Alert>
              )}
            </Box>
          ) : (
            <Stack spacing={2.5}>
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                <strong>CRITICAL ACTION:</strong> This will truncate all clinical encounters, visits, patient profiles, prescriptions, and financial data so that the new hospital can start with a clean record slate.
              </Alert>

              <Box sx={{ p: 2, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={1}>
                  What will be truncated:
                </Typography>
                <Grid container spacing={1}>
                  <Grid item xs={6}>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.patientCount?.toLocaleString() || 0} Patient Records & Profiles
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.encounterCount?.toLocaleString() || 0} Clinical Encounters & SOAP Notes
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.visitCount?.toLocaleString() || 0} Front-Desk Visits & Triage
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.admissionCount?.toLocaleString() || 0} Inpatient Ward Admissions
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.prescriptionCount?.toLocaleString() || 0} Prescriptions & Dispensary Logs
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ {truncateStats.invoiceCount?.toLocaleString() || 0} Bills, Invoices & HMO Claims
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ Lab Results & Radiology Studies
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#dc2626', fontWeight: 600 }}>
                      ✕ Audit Trails & Security Sessions
                    </Typography>
                  </Grid>
                </Grid>
              </Box>

              <Box sx={{ p: 2, bgcolor: '#ecfdf5', borderRadius: 2, border: '1px solid #a7f3d0' }}>
                <Typography variant="subtitle2" fontWeight={800} color="#047857" mb={0.5}>
                  ✓ What will be preserved:
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block' }}>
                  • Administrator & clinician accounts so you can log in immediately
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block' }}>
                  • Hospital departments, system modules & role permissions (RBAC)
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block' }}>
                  • ICD-10 medical dictionaries & lab test catalog
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block' }}>
                  • Physical wards & hospital bed infrastructure
                </Typography>
              </Box>

              {/* Optional New Hospital Info */}
              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={1}>
                  New Hospital Details (Optional):
                </Typography>
                <Stack spacing={1.5}>
                  <TextField
                    fullWidth
                    size="small"
                    label="New Hospital Facility Name"
                    placeholder="e.g. Grace Memorial Specialist Hospital"
                    value={newDeployHospitalName}
                    onChange={e => setNewDeployHospitalName(e.target.value)}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    label="New Hospital Physical Address / City"
                    placeholder="e.g. 15 Hospital Road, Enugu, Nigeria"
                    value={newDeployHospitalAddress}
                    onChange={e => setNewDeployHospitalAddress(e.target.value)}
                  />
                </Stack>
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={preserveStaffAccounts}
                    onChange={e => setPreserveStaffAccounts(e.target.checked)}
                    color="primary"
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={700}>
                      Preserve Staff Accounts
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Keep doctor and nurse user accounts so clinicians can log in right away (uncheck to keep superadmin only).
                    </Typography>
                  </Box>
                }
              />

              <FormControlLabel
                control={
                  <Switch
                    checked={autoBackupEnabled}
                    onChange={e => setAutoBackupEnabled(e.target.checked)}
                    color="secondary"
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={700}>
                      Generate Pre-Truncate Disaster Recovery Archive (.dump)
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Full DR snapshots are already safely archived under Infrastructure & Security. Leave unchecked for instant 1-second reset.
                    </Typography>
                  </Box>
                }
              />

              {/* Confirmation Phrase Input */}
              <Box>
                <Typography variant="body2" fontWeight={700} color="text.primary" mb={0.5}>
                  To confirm, type <strong style={{ color: '#dc2626' }}>TRUNCATE-DATA</strong> below:
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Type TRUNCATE-DATA"
                  value={truncateConfirmPhrase}
                  onChange={e => setTruncateConfirmPhrase(e.target.value)}
                  error={truncateConfirmPhrase.length > 0 && truncateConfirmPhrase.trim().toUpperCase() !== 'TRUNCATE-DATA'}
                  helperText={
                    truncateConfirmPhrase.length > 0 && truncateConfirmPhrase.trim().toUpperCase() !== 'TRUNCATE-DATA'
                      ? 'Phrase must match TRUNCATE-DATA exactly'
                      : ''
                  }
                />
              </Box>
            </Stack>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2.5, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
          {truncateSuccessData ? (
            <Button
              variant="contained"
              onClick={() => {
                setTruncateModalOpen(false);
                setTruncateSuccessData(null);
                setTruncateConfirmPhrase('');
              }}
              sx={{ bgcolor: '#059669', fontWeight: 800 }}
            >
              Done & Close
            </Button>
          ) : (
            <>
              <Button
                onClick={() => setTruncateModalOpen(false)}
                disabled={isTruncating}
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                Cancel
              </Button>
              <Button
                variant="contained"
                color="error"
                startIcon={isTruncating ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <DeleteForever />}
                disabled={isTruncating || truncateConfirmPhrase.trim().toUpperCase() !== 'TRUNCATE-DATA'}
                onClick={handleExecuteTruncate}
                sx={{
                  bgcolor: '#dc2626',
                  '&:hover': { bgcolor: '#b91c1c' },
                  textTransform: 'none',
                  fontWeight: 800,
                  px: 2.5
                }}
              >
                {isTruncating
                  ? autoBackupEnabled
                    ? 'Creating Backup & Truncating...'
                    : 'Truncating Database...'
                  : 'Confirm & Truncate Database'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* Dialog: Confirm Hard Reset (Full Factory Wipe) */}
      <Dialog
        open={hardResetModalOpen}
        onClose={() => !isHardResetting && setHardResetModalOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#450a0a', color: '#ffffff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <WarningAmber sx={{ color: '#fca5a5', fontSize: 28 }} />
          Hard Reset — Complete Hospital Factory Wipe
        </DialogTitle>

        <DialogContent sx={{ mt: 2 }}>
          {hardResetSuccessData ? (
            <Box sx={{ p: 2, textAlign: 'center' }}>
              <CheckCircle sx={{ color: '#059669', fontSize: 56, mb: 1.5 }} />
              <Typography variant="h6" fontWeight={800} color="#065f46" gutterBottom>
                Hard Reset Successfully Completed!
              </Typography>
              <Typography variant="body2" color="text.secondary" paragraph>
                {hardResetSuccessData.message}
              </Typography>
              {hardResetSuccessData.backupFilename && (
                <Alert severity="success" sx={{ textAlign: 'left', borderRadius: 2 }}>
                  Pre-reset disaster recovery snapshot reference: <strong>{hardResetSuccessData.backupFilename}</strong>
                </Alert>
              )}
            </Box>
          ) : (
            <Stack spacing={2.5}>
              <Alert severity="error" sx={{ borderRadius: 2, bgcolor: '#fef2f2', border: '1px solid #f87171' }}>
                <strong>EXTREME ACTION — FULL FACTORY WIPE:</strong> This will permanently wipe all staff accounts (except Super Admin), duty rosters, ward & bed maps, all external and internal patient records, Pathology, Mortuary, Cashier, Laboratory, and Pharmacy including all inventories.
              </Alert>

              <Box sx={{ p: 2, bgcolor: '#fff1f2', borderRadius: 2, border: '1px solid #fecdd3' }}>
                <Typography variant="subtitle2" fontWeight={800} color="#881337" mb={1}>
                  Everything that will be completely wiped & reset to zero:
                </Typography>
                <Grid container spacing={1}>
                  <Grid item xs={12} sm={6}>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ All Staff & User Accounts (except Super Admin)
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Duty Roster, Shift Schedules & Staff Name Tables
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ All Ward & Bed Maps (IPD, ICU, Emergency, Labour, Theatre)
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ All External & Internal Patient Records Across All Pages
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Pathology Ward (Histology, Cytology, IHC, Archive & Referrals)
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Mortuary Admissions, Autopsies, Embalming & Cold Vault Occupancy
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Cashier Shifts, Invoices, Payments, Wallets & HMO Claims
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Laboratory Orders, Specimens, Results, Analyzers & Reagents
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ Pharmacy Prescriptions, Dispensary, Warehouses & All Inventories
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', color: '#be123c', fontWeight: 700 }}>
                      ✕ HR Attendance, Leave, Payroll, Appraisals & Audit Trails
                    </Typography>
                  </Grid>
                </Grid>
              </Box>

              <Box sx={{ p: 2, bgcolor: '#ecfdf5', borderRadius: 2, border: '1px solid #a7f3d0' }}>
                <Typography variant="subtitle2" fontWeight={800} color="#047857" mb={0.5}>
                  {hardResetPreserveStaffOrg
                    ? '✓ What will be preserved (Staff Management, Roles, Organogram & Metadata):'
                    : '✓ What will be preserved (Metadata & Root Login Only):'}
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block', fontWeight: 600 }}>
                  • Super Admin Login Account (<strong>FaithFoundation</strong>)
                </Typography>
                {hardResetPreserveStaffOrg && (
                  <Typography variant="caption" color="#065f46" sx={{ display: 'block', fontWeight: 700 }}>
                    • All Staff Directory Profiles (FF-0001..N), Login Accounts, Roles/RBAC, Departments, Supervisor Mappings &amp; Organogram (employees_metadata.json &amp; shifts config)
                  </Typography>
                )}
                <Typography variant="caption" color="#065f46" sx={{ display: 'block', fontWeight: 600 }}>
                  • Data Dictionary (ICD-10/11, LOINC, SNOMED Terminology Concepts &amp; Code Mappings)
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block', fontWeight: 600 }}>
                  • Service &amp; Procedure Tariffs, Lab Test Catalog &amp; Radiology Catalog
                </Typography>
                <Typography variant="caption" color="#065f46" sx={{ display: 'block', fontWeight: 600 }}>
                  • Federal Health Facilities Registry, Banks Metadata, RBAC Roles &amp; Base Departments
                </Typography>
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={hardResetPreserveStaffOrg}
                    onChange={e => setHardResetPreserveStaffOrg(e.target.checked)}
                    color="success"
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={800} color="#065f46">
                      Preserve Staff Management, Roles &amp; Organogram (Recommended)
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Wipes all patients, clinical encounters, inventories, pharmacy, lab, billing, mortuary, rosters &amp; audit logs while keeping your Staff Directory, Roles/RBAC, Departments, and Organogram intact.
                    </Typography>
                  </Box>
                }
              />

              {/* Optional New Hospital Info */}
              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.primary" mb={1}>
                  New Hospital Details (Optional):
                </Typography>
                <Stack spacing={1.5}>
                  <TextField
                    fullWidth
                    size="small"
                    label="New Hospital Facility Name"
                    placeholder="e.g. Grace Memorial Specialist Hospital"
                    value={newDeployHospitalName}
                    onChange={e => setNewDeployHospitalName(e.target.value)}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    label="New Hospital Physical Address / City"
                    placeholder="e.g. 15 Hospital Road, Enugu, Nigeria"
                    value={newDeployHospitalAddress}
                    onChange={e => setNewDeployHospitalAddress(e.target.value)}
                  />
                </Stack>
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={autoBackupEnabled}
                    onChange={e => setAutoBackupEnabled(e.target.checked)}
                    color="secondary"
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={700}>
                      Generate Pre-Reset Disaster Recovery Archive (.dump)
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Leave unchecked for instant 1-second factory wipe.
                    </Typography>
                  </Box>
                }
              />

              {/* Confirmation Phrase Input */}
              <Box>
                <Typography variant="body2" fontWeight={700} color="text.primary" mb={0.5}>
                  To confirm, type <strong style={{ color: '#991b1b' }}>HARD-RESET</strong> below:
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Type HARD-RESET"
                  value={hardResetConfirmPhrase}
                  onChange={e => setHardResetConfirmPhrase(e.target.value)}
                  error={hardResetConfirmPhrase.length > 0 && hardResetConfirmPhrase.trim().toUpperCase() !== 'HARD-RESET'}
                  helperText={
                    hardResetConfirmPhrase.length > 0 && hardResetConfirmPhrase.trim().toUpperCase() !== 'HARD-RESET'
                      ? 'Phrase must match HARD-RESET exactly'
                      : ''
                  }
                />
              </Box>
            </Stack>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2.5, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
          {hardResetSuccessData ? (
            <Stack direction="row" spacing={1.5}>
              <Button
                variant="contained"
                startIcon={<AutoAwesome />}
                onClick={() => {
                  setHardResetModalOpen(false);
                  setHardResetSuccessData(null);
                  setHardResetConfirmPhrase('');
                  setStarterResult(null);
                  setStarterModalOpen(true);
                }}
                sx={{ bgcolor: '#047857', '&:hover': { bgcolor: '#065f46' }, fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
              >
                Onboard Starter Pharmacy, Lab & Billing Catalogs
              </Button>
              <Button
                variant="outlined"
                onClick={() => {
                  setHardResetModalOpen(false);
                  setHardResetSuccessData(null);
                  setHardResetConfirmPhrase('');
                }}
                sx={{ fontWeight: 700, textTransform: 'none', borderRadius: 2 }}
              >
                Done & Close
              </Button>
            </Stack>
          ) : (
            <>
              <Button
                onClick={() => setHardResetModalOpen(false)}
                disabled={isHardResetting}
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                Cancel
              </Button>
              <Button
                variant="contained"
                color="error"
                startIcon={isHardResetting ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <DeleteForever />}
                disabled={isHardResetting || hardResetConfirmPhrase.trim().toUpperCase() !== 'HARD-RESET'}
                onClick={handleExecuteHardReset}
                sx={{
                  bgcolor: '#7f1d1d',
                  '&:hover': { bgcolor: '#450a0a' },
                  textTransform: 'none',
                  fontWeight: 800,
                  px: 2.5
                }}
              >
                {isHardResetting
                  ? autoBackupEnabled
                    ? 'Creating Backup & Executing Hard Reset...'
                    : 'Executing Hard Reset...'
                  : 'Confirm & Execute Hard Reset'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* Dialog: Onboard Starter Catalogs (Pharmacy, Laboratory & Billing) for Fresh Databases */}
      <Dialog
        open={starterModalOpen}
        onClose={() => !isOnboardingStarter && setStarterModalOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#065f46', color: '#fff', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <AutoAwesome />
          Onboard Starter Hospital Catalogs
        </DialogTitle>
        <DialogContent sx={{ p: 3, mt: 1 }}>
          <Typography variant="body2" color="text.secondary" mb={2.5}>
            Quickly populate a fresh or newly hard-reset database with essential Nigerian hospital Pharmacy drugs, Clinical Laboratory tests, and Billing tariffs. Every item can be freely edited, repriced, or removed later, and existing items are never overwritten.
          </Typography>

          {starterResult ? (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              <Typography variant="subtitle2" fontWeight={800} mb={1}>
                Starter Catalogs Successfully Onboarded!
              </Typography>
              <Stack spacing={0.5}>
                <Typography variant="body2">
                  • <strong>Pharmacy Inventory:</strong> {starterResult.pharmacy?.created ?? 0} drug(s) added with initial stock batches ({starterResult.pharmacy?.skipped ?? 0} already existed)
                </Typography>
                <Typography variant="body2">
                  • <strong>Laboratory Test Catalog:</strong> {starterResult.laboratory?.created ?? 0} test(s) added ({starterResult.laboratory?.skipped ?? 0} already existed)
                </Typography>
                <Typography variant="body2">
                  • <strong>Billing Charge Master:</strong> {starterResult.billing?.created ?? 0} tariff(s) added ({starterResult.billing?.skipped ?? 0} already existed)
                </Typography>
              </Stack>
            </Alert>
          ) : (
            <Stack spacing={1.5}>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: starterOpts.pharmacy ? '#10b981' : '#e2e8f0' }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={starterOpts.pharmacy}
                      onChange={(e) => setStarterOpts((prev) => ({ ...prev, pharmacy: e.target.checked }))}
                      color="success"
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="subtitle2" fontWeight={800}>Pharmacy Starter Inventory (24 Essential Drugs + Stock Batches)</Typography>
                      <Typography variant="caption" color="text.secondary">ACT/Artesunate, Amoxicillin, Augmentin, Ceftriaxone, Ciprofloxacin, Paracetamol, Amlodipine, Metformin, Omeprazole, IV Fluids, Oxytocin, etc.</Typography>
                    </Box>
                  }
                />
              </Paper>

              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: starterOpts.laboratory ? '#10b981' : '#e2e8f0' }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={starterOpts.laboratory}
                      onChange={(e) => setStarterOpts((prev) => ({ ...prev, laboratory: e.target.checked }))}
                      color="success"
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="subtitle2" fontWeight={800}>Laboratory Starter Test Catalog (20 Essential Clinical Tests)</Typography>
                      <Typography variant="caption" color="text.secondary">FBC, PCV, MP/mRDT, Widal, Urinalysis, Urine MCS, FBS/RBS, HbA1c, E/U/Cr, LFT, Lipid Profile, HIV, HBsAg, HCV, Genotype, Blood Group, Beta-hCG.</Typography>
                    </Box>
                  }
                />
              </Paper>

              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: starterOpts.billing ? '#10b981' : '#e2e8f0' }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={starterOpts.billing}
                      onChange={(e) => setStarterOpts((prev) => ({ ...prev, billing: e.target.checked }))}
                      color="success"
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="subtitle2" fontWeight={800}>Billing Charge Master Catalog (26 Starter Hospital Tariffs)</Typography>
                      <Typography variant="caption" color="text.secondary">Registration, GP/Specialist/Emergency Consultations, Ward & ICU Bed Fees, ANC/Deliveries, Theatre, Radiology, and Pharmacy Dispensing Fees.</Typography>
                    </Box>
                  }
                />
              </Paper>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
          {starterResult ? (
            <Button
              variant="contained"
              onClick={() => setStarterModalOpen(false)}
              sx={{ bgcolor: '#047857', '&:hover': { bgcolor: '#065f46' }, fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
            >
              Done
            </Button>
          ) : (
            <>
              <Button onClick={() => setStarterModalOpen(false)} disabled={isOnboardingStarter} sx={{ textTransform: 'none', fontWeight: 700 }}>
                Cancel
              </Button>
              <Button
                variant="contained"
                startIcon={isOnboardingStarter ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <AutoAwesome />}
                disabled={isOnboardingStarter || (!starterOpts.pharmacy && !starterOpts.laboratory && !starterOpts.billing)}
                onClick={handleOnboardStarterCatalogs}
                sx={{ bgcolor: '#047857', '&:hover': { bgcolor: '#065f46' }, fontWeight: 800, textTransform: 'none', borderRadius: 2, px: 2.5 }}
              >
                {isOnboardingStarter ? 'Onboarding Starter Catalogs...' : 'Onboard Selected Catalogs'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </div>

  );
};
export default Settings;
