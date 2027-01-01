import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box,
  Paper,
  Typography,
  Stack,
  Chip,
  Button,
  TextField,
  InputAdornment,
  IconButton,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Avatar,
  Drawer,
  Tabs,
  Tab,
  Alert,
  CircularProgress,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Tooltip,
  Badge,
  Grid,
  ToggleButton,
  ToggleButtonGroup,
  LinearProgress,
} from '@mui/material';
import {
  Search,
  Close,
  Refresh,
  LocalPharmacy,
  NotificationsActive,
  HourglassEmpty,
  Science,
  CheckCircle,
  Hotel,
  Description,
  ExpandMore,
  Warning,
  MedicalServices,
  Schedule,
  Assessment,
  AccessTime,
  MonitorHeart,
  TableChart,
  ViewAgenda,
  Print,
  Lock,
} from '@mui/icons-material';
import { api } from '../services/api';
import { useSnackbar } from 'notistack';
import { useAuth } from '../contexts/AuthContext';
import { useLiveDataRefresh } from '../utils/liveDataEvents';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';

interface RosterPatient {
  patientId: string;
  patientName: string;
  patientNumber: string;
  gender?: string;
  ageYears: number | null;
  weightKg: number | null;
  wardId: string;
  wardName: string;
  wardType: string;
  bedNumber: string;
  admissionId: string;
  admittedAt: string;
  clinicalCondition: string;
  source: 'IPD' | 'EMERGENCY';
  allergiesCount: number;
  allergies: string[];
  soapCount: number;
  latestSoapAt: string | null;
  latestSoapAuthor: string | null;
  latestSoapAssessment: string | null;
  latestDoctorActivityAt: string | null;
  totalActiveRxCount: number;
  readyToGiveCount: number;
  ongoingCoursesCount?: number;
  pendingPharmacyCount: number;
  pendingLabsCount: number;
  completedLabsCount: number;
  totalAdministeredCount: number;
  lastAdministeredAt: string | null;
  priorityTier: number;
  attentionStatus: 'READY_TO_GIVE' | 'ONGOING_COURSE' | 'PENDING_PHARMACY' | 'PENDING_LABS' | 'UP_TO_DATE';
}

interface InpatientEmarWorkspaceProps {
  onAdministrationLogged?: () => void;
  onOpenClinicalCharts?: (patient: {
    id: string;
    name: string;
    mrn?: string;
    ward?: string;
    bed?: string;
  }) => void;
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDueCountdown(nextDueIso?: string | null): string {
  if (!nextDueIso) return '';
  const due = new Date(nextDueIso);
  if (isNaN(due.getTime())) return '';
  const diffMs = due.getTime() - Date.now();
  const timeStr = due.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (diffMs <= 0) return `Due since ${timeStr}`;
  const minsTotal = Math.ceil(diffMs / 60000);
  const hrs = Math.floor(minsTotal / 60);
  const mins = minsTotal % 60;
  return hrs > 0 ? `in ${hrs}h ${mins}m (${timeStr})` : `in ${mins}m (${timeStr})`;
}

function renderLabResultCell(result: any) {
  if (!result) return <Typography variant="caption" color="text.secondary">Awaiting result</Typography>;
  if (result.resultText) {
    try {
      const parsed = JSON.parse(result.resultText);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.parameter) {
        return (
          <Stack spacing={0.4} sx={{ mt: 0.5 }}>
            {parsed.map((row: any, i: number) => (
              <Box
                key={i}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  fontSize: '0.75rem',
                  bgcolor: row.flag && row.flag !== 'NORMAL' ? '#fef2f2' : '#f8fafc',
                  px: 1,
                  py: 0.35,
                  borderRadius: 1,
                }}
              >
                <Typography variant="caption" fontWeight={700}>{row.parameter}</Typography>
                <Typography
                  variant="caption"
                  fontWeight={800}
                  color={row.flag === 'HIGH' || row.flag === 'LOW' ? 'error.main' : 'text.primary'}
                >
                  {row.value} {row.unit || ''} {row.flag && row.flag !== 'NORMAL' ? `(${row.flag})` : ''}
                </Typography>
              </Box>
            ))}
          </Stack>
        );
      }
    } catch {
      // plain text fallback below
    }
  }
  return (
    <Box>
      <Typography
        variant="body2"
        fontWeight={800}
        color={result.isCritical ? 'error.main' : 'text.primary'}
      >
        {result.value || result.resultText || 'Recorded'} {result.unit || ''}
      </Typography>
      {result.referenceRange && (
        <Typography variant="caption" color="text.secondary" display="block">
          Ref: {result.referenceRange}
        </Typography>
      )}
    </Box>
  );
}

export const InpatientEmarWorkspace: React.FC<InpatientEmarWorkspaceProps> = ({
  onAdministrationLogged,
  onOpenClinicalCharts,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const { user } = useAuth();

  const [roster, setRoster] = useState<RosterPatient[]>([]);
  const [summary, setSummary] = useState<{
    totalInpatients: number;
    readyToGivePatients: number;
    pendingPharmacyPatients: number;
    pendingLabsPatients: number;
    wards: string[];
  }>({
    totalInpatients: 0,
    readyToGivePatients: 0,
    pendingPharmacyPatients: 0,
    pendingLabsPatients: 0,
    wards: [],
  });
  const [loadingRoster, setLoadingRoster] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [wardFilter, setWardFilter] = useState<string>('ALL');
  const [attentionFilter, setAttentionFilter] = useState<string>('ALL');
  const prevReadyCountRef = useRef<number | null>(null);

  // Bedside eMAR Drawer State
  const [selectedPatient, setSelectedPatient] = useState<RosterPatient | null>(null);
  const [drawerTab, setDrawerTab] = useState<number>(0);
  const [overview, setOverview] = useState<any | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(false);

  // Triage & Vitals Tab State (Blank inputs by default + Table/List view toggle)
  const [vitalsRecords, setVitalsRecords] = useState<any[]>([]);
  const [loadingVitals, setLoadingVitals] = useState<boolean>(false);
  const [vitalsViewMode, setVitalsViewMode] = useState<'TABLE' | 'LIST'>('TABLE');
  const [savingVitals, setSavingVitals] = useState<boolean>(false);
  const [vitalsForm, setVitalsForm] = useState({
    temperature: '',
    pulseRate: '',
    respiratoryRate: '',
    systolic: '',
    diastolic: '',
    urineOutput: '',
    stoolStatus: '',
  });

  // Quick Dose Administration Modal State
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(false);
  const [adminTargetRx, setAdminTargetRx] = useState<any | null>(null);
  const [adminDoseGiven, setAdminDoseGiven] = useState<string>('');
  const [adminStatus, setAdminStatus] = useState<'ADMINISTERED' | 'DELAYED' | 'OMITTED'>('ADMINISTERED');
  const [adminSite, setAdminSite] = useState<string>('');
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [adminOmittedReason, setAdminOmittedReason] = useState<string>('');
  const [submittingDose, setSubmittingDose] = useState<boolean>(false);

  // Treatment Chart View Toggle (Table View / List View)
  const [treatmentViewMode, setTreatmentViewMode] = useState<'TABLE' | 'LIST'>('TABLE');

  const fetchRoster = async (silent = false) => {
    if (!silent) setLoadingRoster(true);
    try {
      const res = await api.get('/emar/inpatient-roster');
      const nextRoster: RosterPatient[] = res.data?.roster || [];
      const nextSummary = res.data?.summary || {
        totalInpatients: nextRoster.length,
        readyToGivePatients: 0,
        pendingPharmacyPatients: 0,
        pendingLabsPatients: 0,
        wards: [],
      };
      // Live notification when a new doctor order becomes ready for administration
      if (
        prevReadyCountRef.current !== null &&
        nextSummary.readyToGivePatients > prevReadyCountRef.current
      ) {
        const newestReady = nextRoster.find(r => r.attentionStatus === 'READY_TO_GIVE');
        enqueueSnackbar(
          newestReady
            ? `🔔 New doctor order ready for ${newestReady.patientName} (${newestReady.wardName} • ${newestReady.bedNumber})`
            : `🔔 ${nextSummary.readyToGivePatients} inpatient(s) have new doctor orders ready for eMAR`,
          { variant: 'warning' }
        );
      }
      prevReadyCountRef.current = nextSummary.readyToGivePatients;
      setRoster(nextRoster);
      setSummary(nextSummary);
    } catch (err) {
      if (!silent) {
        enqueueSnackbar('Failed to load active inpatient eMAR roster', { variant: 'error' });
      }
    } finally {
      if (!silent) setLoadingRoster(false);
    }
  };

  const fetchPatientVitals = async (patientId: string, silent = false) => {
    if (!silent) setLoadingVitals(true);
    try {
      const res = await api.get(`/triage/chart/${patientId}?_t=${Date.now()}`);
      const payload = res.data?.data || res.data || {};
      const list = Array.isArray(payload.records) ? [...payload.records] : [];
      // Ensure latest → oldest chronological order
      list.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setVitalsRecords(list);
    } catch {
      if (!silent) setVitalsRecords([]);
    } finally {
      if (!silent) setLoadingVitals(false);
    }
  };

  const handleSaveBedsideVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    if (!vitalsForm.temperature && !vitalsForm.pulseRate && !vitalsForm.systolic && !vitalsForm.respiratoryRate) {
      enqueueSnackbar('Please enter at least one vital sign measurement before saving.', { variant: 'warning' });
      return;
    }
    setSavingVitals(true);
    try {
      const payload = {
        temperature: vitalsForm.temperature ? Number(vitalsForm.temperature) : 0,
        pulseRate: vitalsForm.pulseRate ? Number(vitalsForm.pulseRate) : 0,
        respiratoryRate: vitalsForm.respiratoryRate ? Number(vitalsForm.respiratoryRate) : 0,
        systolic: vitalsForm.systolic ? Number(vitalsForm.systolic) : 0,
        diastolic: vitalsForm.diastolic ? Number(vitalsForm.diastolic) : 0,
        urineOutput: vitalsForm.urineOutput.trim() || null,
        stoolStatus: vitalsForm.stoolStatus.trim() || null,
        triageType: selectedPatient.source === 'EMERGENCY' ? 'EMERGENCY' : 'INPATIENT',
      };
      const postRes = await api.post(`/triage/chart/${selectedPatient.patientId}/log`, payload);
      const created = postRes.data?.data || postRes.data || {};
      const signerName = user?.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : 'Nurse';

      // Optimistically prepend immediately so it appears in the open tab with 0ms delay
      setVitalsRecords(prev => [
        {
          id: created.id || `local-${Date.now()}`,
          temperature: payload.temperature,
          pulseRate: payload.pulseRate,
          respiratoryRate: payload.respiratoryRate,
          systolic: payload.systolic,
          diastolic: payload.diastolic,
          urineOutput: payload.urineOutput || '',
          stoolStatus: payload.stoolStatus || '',
          signedBy: created.signedBy || signerName,
          createdAt: created.createdAt || new Date().toISOString(),
        },
        ...prev,
      ]);

      enqueueSnackbar(`✅ Vital signs recorded and signed for ${selectedPatient.patientName}`, { variant: 'success' });
      setVitalsForm({
        temperature: '',
        pulseRate: '',
        respiratoryRate: '',
        systolic: '',
        diastolic: '',
        urineOutput: '',
        stoolStatus: '',
      });
      await fetchPatientVitals(selectedPatient.patientId, true);
      onAdministrationLogged?.();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save vital signs', { variant: 'error' });
    } finally {
      setSavingVitals(false);
    }
  };

  const fetchPatientOverview = async (patientId: string, silent = false) => {
    if (!silent) setLoadingOverview(true);
    try {
      const res = await api.get(`/emar/patient/${patientId}/clinical-overview?_t=${Date.now()}`);
      setOverview(res.data);
    } catch {
      if (!silent) {
        enqueueSnackbar('Failed to load patient SOAP notes, prescriptions, and lab orders', {
          variant: 'error',
        });
      }
    } finally {
      if (!silent) setLoadingOverview(false);
    }
  };

  useEffect(() => {
    fetchRoster();
  }, []);

  useLiveDataRefresh(
    () => {
      fetchRoster(true);
      if (selectedPatient) {
        fetchPatientOverview(selectedPatient.patientId, true);
        fetchPatientVitals(selectedPatient.patientId, true);
      }
    },
    ['emar', 'ipd', 'nursing', 'pharmacy', 'laboratory', 'visits', 'emergency', 'triage']
  );

  const handleOpenPatientDrawer = (p: RosterPatient, initialTab = 0) => {
    setSelectedPatient(p);
    setDrawerTab(initialTab);
    setOverview(null);
    setVitalsRecords([]);
    fetchPatientOverview(p.patientId);
    fetchPatientVitals(p.patientId);
  };

  const handleOpenQuickAdmin = (rx: any, defaultStatus: 'ADMINISTERED' | 'DELAYED' | 'OMITTED' = 'ADMINISTERED') => {
    setAdminTargetRx(rx);
    setAdminDoseGiven(rx.dosage || '1 Dose');
    setAdminStatus(defaultStatus);
    setAdminSite(rx.route?.toLowerCase().includes('iv') || rx.route?.toLowerCase().includes('intravenous') ? 'IV Cannula' : '');
    setAdminNotes(
      rx.pharmacistDispensingNote
        ? `Pharm Label: ${rx.pharmacistDispensingNote}`
        : rx.notes
          ? `Per Dr. order (${rx.prescriptionNumber}): ${rx.notes}`
          : `Administered per ${rx.doctorName || 'Doctor'} order`
    );
    setAdminOmittedReason('');
    setAdminModalOpen(true);
  };

  const handlePrintOfficialTreatmentChart = () => {
    if (!selectedPatient) return;
    const logs = overview?.emarLogs || [];
    const origin = window.location.origin;
    const minRows = Math.max(24, logs.length + 6);
    const rowsHtml = Array.from({ length: minRows })
      .map((_, idx) => {
        const log = logs[idx];
        if (!log) {
          return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>`;
        }
        const ordDt = new Date(log.orderedDate || log.scheduledTime);
        const givDt = new Date(log.administeredTime || log.scheduledTime);
        const ordDate = isNaN(ordDt.getTime()) ? '—' : ordDt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
        const givDate = isNaN(givDt.getTime()) ? '—' : givDt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
        const givTime = isNaN(givDt.getTime()) ? '—' : givDt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const nurseSign = log.administerer
          ? `${log.administerer.firstName} ${log.administerer.lastName}`.trim()
          : 'Nurse';
        return `<tr>
          <td style="text-align:center;">${ordDate}</td>
          <td><strong>${log.medicationName || '—'}</strong>${log.status && log.status !== 'ADMINISTERED' ? ` <em>(${log.status})</em>` : ''}</td>
          <td style="text-align:center;">${log.dosage || '—'}${log.route ? ` (${log.route})` : ''}</td>
          <td style="text-align:center;">${givDate}</td>
          <td style="text-align:center;">${givTime}</td>
          <td style="text-align:center;font-size:10.5px;">${nurseSign}</td>
        </tr>`;
      })
      .join('');

    const todayStr = new Date().toLocaleDateString('en-GB');
    const ok = openHospitalPrintPreview({
      title: `Treatment Chart — ${selectedPatient.patientName}`,
      pdfFileName: `Treatment_Chart_${selectedPatient.patientName}`,
      styles: `
        .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
        .header img { width: 68px; height: 68px; object-fit: contain; }
        .header-center { text-align: center; flex: 1; padding: 0 12px; }
        .hosp-name { font-size: 19px; font-weight: 700; letter-spacing: 0.4px; }
        .hosp-addr { font-size: 12.5px; margin-top: 2px; }
        .meta-row { display: flex; justify-content: space-between; gap: 14px; font-size: 13px; margin: 6px 0; }
        .meta-field { flex: 1; display: flex; align-items: baseline; gap: 6px; }
        .meta-val { flex: 1; border-bottom: 1px dotted #222; font-weight: 700; padding: 0 6px; min-height: 16px; }
        .section-label { font-size: 14px; font-weight: 700; letter-spacing: 0.8px; margin: 12px 0 6px; }
        table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
        th, td { border: 1px solid #222; padding: 5px 6px; height: 24px; vertical-align: middle; }
        th { background: #f3f4f6; font-weight: 700; font-size: 12px; text-align: center; }
        .footer { margin-top: 10px; font-size: 12px; font-style: italic; display: flex; justify-content: space-between; }
      `,
      bodyHtml: `
        <div class="header">
          <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
          <div class="header-center">
            <div class="hosp-name">FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</div>
            <div class="hosp-addr">No. 20 Ogurugu Road, Nsukka</div>
          </div>
          <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
        </div>
        <div class="meta-row">
          <div class="meta-field" style="flex: 1.6;"><span>Patient Name:</span><span class="meta-val">${selectedPatient.patientName}</span></div>
          <div class="meta-field"><span>O.P.N / MRN:</span><span class="meta-val">${selectedPatient.patientNumber}</span></div>
        </div>
        <div class="meta-row">
          <div class="meta-field"><span>Ward:</span><span class="meta-val">${selectedPatient.wardName}</span></div>
          <div class="meta-field" style="flex: 0.8;"><span>Bed No:</span><span class="meta-val">${selectedPatient.bedNumber}</span></div>
          <div class="meta-field" style="flex: 0.8;"><span>Date:</span><span class="meta-val">${todayStr}</span></div>
        </div>
        <div class="section-label">TREATMENTS</div>
        <table>
          <thead>
            <tr>
              <th style="width:11%">Date</th>
              <th style="width:33%">Drug</th>
              <th style="width:20%">Drug Dosage</th>
              <th style="width:11%">Date</th>
              <th style="width:10%">Time</th>
              <th style="width:15%">Sign</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="footer">
          <span>Motto: Jehovah Rapha</span>
          <span>Printed: ${new Date().toLocaleString('en-GB')} · Total Doses: ${logs.length}</span>
        </div>
      `,
    });
    if (!ok) {
      enqueueSnackbar('Pop-up blocked — please allow pop-ups to print the Official Treatment Chart.', { variant: 'warning' });
    }
  };

  const handleConfirmAdminister = async () => {
    if (!selectedPatient || !adminTargetRx) return;
    if ((adminStatus === 'OMITTED' || adminStatus === 'DELAYED') && !adminOmittedReason.trim()) {
      enqueueSnackbar('Please enter a reason for delaying or omitting this dose.', { variant: 'warning' });
      return;
    }
    setSubmittingDose(true);
    try {
      const nowIso = new Date().toISOString();
      const doseText = adminDoseGiven.trim() || adminTargetRx.dosage || '1 Dose';
      const postRes = await api.post('/emar/administer', {
        patientId: selectedPatient.patientId,
        medicationName: adminTargetRx.medicationName,
        dosage: doseText,
        route: adminTargetRx.route || 'Oral',
        site: adminSite || null,
        status: adminStatus,
        omittedReason: adminStatus === 'ADMINISTERED' ? null : adminOmittedReason.trim(),
        notes: adminNotes.trim() || null,
        scheduledTime: nowIso,
        administeredById: user?.staffId || undefined,
        maxPrescribedDoses: adminTargetRx.totalPrescribedDoses ?? null,
        prescriptionAuthoredOn: adminTargetRx.authoredOn ?? null,
      });
      const createdLog = postRes.data?.data || postRes.data || {};
      const optimisticLog = {
        id: createdLog.id || `local-emar-${Date.now()}`,
        medicationName: adminTargetRx.medicationName,
        dosage: doseText,
        route: adminTargetRx.route || 'Oral',
        status: adminStatus,
        orderedDate: adminTargetRx.authoredOn || nowIso,
        scheduledTime: nowIso,
        administeredTime: adminStatus === 'ADMINISTERED' ? nowIso : null,
        omittedReason: adminStatus === 'ADMINISTERED' ? null : adminOmittedReason.trim(),
        administerer: createdLog.administerer || {
          firstName: user?.firstName || 'Nurse',
          lastName: user?.lastName || '',
        },
      };

      // Optimistically update the open Prescriptions & Treatment Chart tab immediately (0ms)
      setOverview((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          emarLogs: [optimisticLog, ...(prev.emarLogs || [])],
          prescriptions: (prev.prescriptions || []).map((rx: any) => {
            if (rx.id !== adminTargetRx.id || adminStatus !== 'ADMINISTERED') return rx;
            const nextCount = (rx.administeredCount || 0) + 1;
            const total = rx.totalPrescribedDoses ?? null;
            const nextRemaining = total !== null ? Math.max(0, total - nextCount) : null;
            const completed = total !== null && nextCount >= total;
            const nextDue =
              !completed && rx.intervalHours
                ? new Date(Date.now() + rx.intervalHours * 3600000).toISOString()
                : null;
            return {
              ...rx,
              administeredSinceOrder: true,
              administeredCount: nextCount,
              remainingDoses: nextRemaining,
              isCourseCompleted: completed,
              lastAdministeredAt: nowIso,
              nextDueAt: nextDue,
              isDueNow: !nextDue,
            };
          }),
        };
      });

      enqueueSnackbar(
        adminStatus === 'ADMINISTERED'
          ? `✅ Logged ${adminTargetRx.medicationName} (${doseText}) as ADMINISTERED for ${selectedPatient.patientName}`
          : `Logged ${adminTargetRx.medicationName} as ${adminStatus}`,
        { variant: 'success' }
      );
      setAdminModalOpen(false);
      setAdminTargetRx(null);
      await Promise.all([
        fetchPatientOverview(selectedPatient.patientId, true),
        fetchRoster(true),
      ]);
      onAdministrationLogged?.();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to log medication administration', {
        variant: 'error',
      });
    } finally {
      setSubmittingDose(false);
    }
  };

  const filteredRoster = useMemo(() => {
    return roster.filter(p => {
      if (wardFilter !== 'ALL' && p.wardName !== wardFilter) return false;
      if (attentionFilter === 'READY_TO_GIVE' && p.attentionStatus !== 'READY_TO_GIVE') return false;
      if (attentionFilter === 'ONGOING_COURSE' && !(p.ongoingCoursesCount && p.ongoingCoursesCount > 0)) return false;
      if (attentionFilter === 'PENDING_PHARMACY' && p.attentionStatus !== 'PENDING_PHARMACY') return false;
      if (attentionFilter === 'PENDING_LABS' && p.pendingLabsCount === 0) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const hay = `${p.patientName} ${p.patientNumber} ${p.wardName} ${p.bedNumber} ${p.latestSoapAssessment || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roster, wardFilter, attentionFilter, searchQuery]);

  const readyRxList = useMemo(
    () => (overview?.prescriptions || []).filter((r: any) => r.readyToGive && !r.administeredSinceOrder && !r.isCourseCompleted),
    [overview]
  );
  const pendingRxList = useMemo(
    () => (overview?.prescriptions || []).filter((r: any) => !r.readyToGive),
    [overview]
  );
  const ongoingRxList = useMemo(
    () => (overview?.prescriptions || []).filter((r: any) => r.readyToGive && r.administeredSinceOrder && !r.isCourseCompleted),
    [overview]
  );
  const completedRxList = useMemo(
    () => (overview?.prescriptions || []).filter((r: any) => r.readyToGive && r.isCourseCompleted),
    [overview]
  );

  return (
    <Box>
      {/* Top Priority Quick-Filter Strip */}
      <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Chip
          icon={<NotificationsActive />}
          label={`New Doctor Orders — Ready to Give (${summary.readyToGivePatients})`}
          onClick={() => setAttentionFilter(attentionFilter === 'READY_TO_GIVE' ? 'ALL' : 'READY_TO_GIVE')}
          color={attentionFilter === 'READY_TO_GIVE' ? 'error' : summary.readyToGivePatients > 0 ? 'error' : 'default'}
          variant={attentionFilter === 'READY_TO_GIVE' ? 'filled' : summary.readyToGivePatients > 0 ? 'outlined' : 'outlined'}
          sx={{
            fontWeight: 800,
            px: 0.5,
            cursor: 'pointer',
            bgcolor: attentionFilter === 'READY_TO_GIVE' ? undefined : summary.readyToGivePatients > 0 ? '#fef2f2' : undefined,
          }}
        />
        <Chip
          icon={<LocalPharmacy />}
          label={`Ongoing Courses (${roster.filter(r => (r.ongoingCoursesCount || 0) > 0).length})`}
          onClick={() => setAttentionFilter(attentionFilter === 'ONGOING_COURSE' ? 'ALL' : 'ONGOING_COURSE')}
          color="secondary"
          variant={attentionFilter === 'ONGOING_COURSE' ? 'filled' : 'outlined'}
          sx={{ fontWeight: 800, px: 0.5, cursor: 'pointer' }}
        />
        <Chip
          icon={<HourglassEmpty />}
          label={`Awaiting Pharmacy / Cashier (${summary.pendingPharmacyPatients})`}
          onClick={() => setAttentionFilter(attentionFilter === 'PENDING_PHARMACY' ? 'ALL' : 'PENDING_PHARMACY')}
          color={attentionFilter === 'PENDING_PHARMACY' ? 'warning' : 'warning'}
          variant={attentionFilter === 'PENDING_PHARMACY' ? 'filled' : 'outlined'}
          sx={{ fontWeight: 700, cursor: 'pointer' }}
        />
        <Chip
          icon={<Science />}
          label={`Pending Lab Orders (${summary.pendingLabsPatients})`}
          onClick={() => setAttentionFilter(attentionFilter === 'PENDING_LABS' ? 'ALL' : 'PENDING_LABS')}
          color="info"
          variant={attentionFilter === 'PENDING_LABS' ? 'filled' : 'outlined'}
          sx={{ fontWeight: 700, cursor: 'pointer' }}
        />
        <Chip
          icon={<Hotel />}
          label={`All Admitted Inpatients (${summary.totalInpatients})`}
          onClick={() => setAttentionFilter('ALL')}
          color="primary"
          variant={attentionFilter === 'ALL' ? 'filled' : 'outlined'}
          sx={{ fontWeight: 700, cursor: 'pointer' }}
        />
      </Stack>

      {/* Search + Ward Filter Bar */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 2,
          borderRadius: 2.5,
          border: '1px solid rgba(0,0,0,0.08)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1.5,
          alignItems: 'center',
        }}
      >
        <TextField
          size="small"
          placeholder="Search admitted patient, MRN, ward, bed, or diagnosis..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          sx={{ flexGrow: 1, minWidth: 240 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search fontSize="small" color="action" />
              </InputAdornment>
            ),
            endAdornment: searchQuery ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setSearchQuery('')}>
                  <Close fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
        />
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Filter by Ward</InputLabel>
          <Select
            label="Filter by Ward"
            value={wardFilter}
            onChange={e => setWardFilter(e.target.value)}
          >
            <MenuItem value="ALL">All Inpatient Wards ({summary.totalInpatients})</MenuItem>
            {summary.wards.map(w => (
              <MenuItem key={w} value={w}>{w}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button
          size="small"
          variant="outlined"
          startIcon={<Refresh />}
          onClick={() => fetchRoster()}
          sx={{ fontWeight: 700, borderRadius: 2 }}
        >
          Refresh Roster
        </Button>
      </Paper>

      {/* Active Admitted Inpatient Roster Table */}
      <TableContainer
        component={Paper}
        elevation={0}
        sx={{
          borderRadius: 3,
          border: '1px solid rgba(0,0,0,0.08)',
          overflow: 'hidden',
        }}
      >
        {loadingRoster ? (
          <Box sx={{ p: 6, textAlign: 'center' }}>
            <CircularProgress size={36} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Loading all admitted ward patients & checking latest doctor orders...
            </Typography>
          </Box>
        ) : filteredRoster.length === 0 ? (
          <Box sx={{ p: 5, textAlign: 'center' }}>
            <Hotel sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={700}>
              No admitted inpatients match this filter
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Patients admitted into any Inpatient Ward or active in Emergency (A&E) automatically appear here.
            </Typography>
          </Box>
        ) : (
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 800, width: '24%' }}>Inpatient & Bio</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '17%' }}>Ward & Bed</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '26%' }}>Doctor Order & Attention Flag</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '18%' }}>SOAP / Rx / Labs</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '15%' }} align="right">Bedside Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRoster.map(p => {
                const isReady = p.attentionStatus === 'READY_TO_GIVE';
                const isPendingPharm = p.attentionStatus === 'PENDING_PHARMACY';
                return (
                  <TableRow
                    key={p.patientId}
                    hover
                    onClick={() => handleOpenPatientDrawer(p, 0)}
                    sx={{
                      cursor: 'pointer',
                      bgcolor: isReady
                        ? 'rgba(254, 242, 242, 0.72)'
                        : isPendingPharm
                          ? 'rgba(255, 251, 235, 0.65)'
                          : '#fff',
                      borderLeft: isReady
                        ? '4px solid #dc2626'
                        : isPendingPharm
                          ? '4px solid #d97706'
                          : '4px solid transparent',
                      '&:hover': {
                        bgcolor: isReady ? 'rgba(254, 226, 226, 0.85)' : '#f8fafc',
                      },
                    }}
                  >
                    {/* Patient Name, MRN, Age & Weight */}
                    <TableCell sx={{ wordBreak: 'break-word' }}>
                      <Stack direction="row" spacing={1.2} alignItems="center">
                        <Badge
                          color={isReady ? 'error' : isPendingPharm ? 'warning' : 'default'}
                          variant={isReady || isPendingPharm ? 'dot' : 'standard'}
                          overlap="circular"
                        >
                          <Avatar
                            sx={{
                              width: 34,
                              height: 34,
                              fontSize: '0.8rem',
                              fontWeight: 800,
                              bgcolor: isReady ? '#dc2626' : '#0f766e',
                            }}
                          >
                            {p.patientName
                              .split(' ')
                              .map(n => n[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </Avatar>
                        </Badge>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={800} sx={{ lineHeight: 1.2 }}>
                            {p.patientName}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {p.patientNumber}
                          </Typography>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.35 }}>
                            <Chip
                              size="small"
                              label={p.ageYears != null ? `${p.ageYears}y` : 'Age N/A'}
                              sx={{ height: 18, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#e0f2fe', color: '#0369a1' }}
                            />
                            <Chip
                              size="small"
                              label={p.weightKg != null ? `${p.weightKg} kg` : 'Wt N/A'}
                              sx={{ height: 18, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e' }}
                            />
                            {p.allergiesCount > 0 && (
                              <Chip
                                size="small"
                                label={`⚠ ${p.allergiesCount} Allergy`}
                                color="error"
                                sx={{ height: 18, fontSize: '0.65rem', fontWeight: 800 }}
                              />
                            )}
                          </Stack>
                        </Box>
                      </Stack>
                    </TableCell>

                    {/* Ward & Bed */}
                    <TableCell sx={{ wordBreak: 'break-word' }}>
                      <Chip
                        size="small"
                        icon={<Hotel sx={{ fontSize: '14px !important' }} />}
                        label={p.wardName}
                        sx={{
                          fontWeight: 800,
                          fontSize: '0.72rem',
                          bgcolor: p.source === 'EMERGENCY' ? '#fee2e2' : '#eef2ff',
                          color: p.source === 'EMERGENCY' ? '#b91c1c' : '#3730a3',
                          mb: 0.4,
                          maxWidth: '100%',
                        }}
                      />
                      <Typography variant="caption" display="block" fontWeight={700} color="text.secondary">
                        Bed: {p.bedNumber}
                      </Typography>
                    </TableCell>

                    {/* Priority Attention Flag & Latest Doctor Activity */}
                    <TableCell sx={{ wordBreak: 'break-word' }}>
                      {isReady ? (
                        <Chip
                          size="small"
                          icon={<NotificationsActive sx={{ fontSize: '15px !important' }} />}
                          label={`NEW ORDER • ${p.readyToGiveCount} READY TO GIVE`}
                          color="error"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', mb: 0.4 }}
                        />
                      ) : (p.ongoingCoursesCount || 0) > 0 ? (
                        <Chip
                          size="small"
                          icon={<LocalPharmacy sx={{ fontSize: '15px !important' }} />}
                          label={`ONGOING COURSE • ${p.ongoingCoursesCount} ACTIVE MED${p.ongoingCoursesCount === 1 ? '' : 'S'}`}
                          color="secondary"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', mb: 0.4 }}
                        />
                      ) : isPendingPharm ? (
                        <Chip
                          size="small"
                          icon={<HourglassEmpty sx={{ fontSize: '15px !important' }} />}
                          label={`DOCTOR SEEN • ${p.pendingPharmacyCount} PENDING PHARMACY`}
                          color="warning"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', mb: 0.4 }}
                        />
                      ) : p.pendingLabsCount > 0 ? (
                        <Chip
                          size="small"
                          icon={<Science sx={{ fontSize: '15px !important' }} />}
                          label={`${p.pendingLabsCount} LAB ORDER(S) PENDING`}
                          color="info"
                          variant="outlined"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', mb: 0.4 }}
                        />
                      ) : (
                        <Chip
                          size="small"
                          icon={<CheckCircle sx={{ fontSize: '15px !important' }} />}
                          label={p.lastAdministeredAt ? `UP TO DATE • ${formatRelativeTime(p.lastAdministeredAt)}` : 'ADMITTED • NO PENDING RX'}
                          color="success"
                          variant="outlined"
                          sx={{ fontWeight: 700, fontSize: '0.7rem', mb: 0.4 }}
                        />
                      )}
                      {p.latestDoctorActivityAt && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          {p.latestSoapAuthor ? `${p.latestSoapAuthor} • ` : 'Doctor order • '}
                          {formatRelativeTime(p.latestDoctorActivityAt)}
                        </Typography>
                      )}
                    </TableCell>

                    {/* Quick Counters */}
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        <Tooltip title="View Chronological SOAP Notes">
                          <Chip
                            size="small"
                            label={`SOAP: ${p.soapCount}`}
                            onClick={e => {
                              e.stopPropagation();
                              handleOpenPatientDrawer(p, 1);
                            }}
                            sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: '#f1f5f9' }}
                          />
                        </Tooltip>
                        <Tooltip title="View Prescriptions & Administer">
                          <Chip
                            size="small"
                            label={`Rx: ${p.totalActiveRxCount}`}
                            onClick={e => {
                              e.stopPropagation();
                              handleOpenPatientDrawer(p, 0);
                            }}
                            sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: '#ecfdf5', color: '#065f46' }}
                          />
                        </Tooltip>
                        <Tooltip title="View Lab Requests & Results">
                          <Chip
                            size="small"
                            label={`Labs: ${p.pendingLabsCount + p.completedLabsCount}`}
                            onClick={e => {
                              e.stopPropagation();
                              handleOpenPatientDrawer(p, 3);
                            }}
                            sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: '#eff6ff', color: '#1d4ed8' }}
                          />
                        </Tooltip>
                      </Stack>
                    </TableCell>

                    {/* Open Bedside eMAR */}
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant={isReady ? 'contained' : 'outlined'}
                        color={isReady ? 'error' : 'primary'}
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenPatientDrawer(p, 0);
                        }}
                        sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.75rem' }}
                      >
                        {isReady ? 'Give Meds' : 'Open eMAR'}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      {/* Bedside Patient eMAR & Clinical Overview Drawer */}
      <Drawer
        anchor="right"
        open={Boolean(selectedPatient)}
        onClose={() => setSelectedPatient(null)}
        PaperProps={{
          sx: { width: { xs: '100%', sm: 620, md: 760 }, bgcolor: '#f8fafc' },
        }}
      >
        {selectedPatient && (
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Pinned Patient Header */}
            <Box sx={{ p: 2.5, bgcolor: '#0f172a', color: '#fff' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                <Box>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="h6" fontWeight={800}>
                      {selectedPatient.patientName}
                    </Typography>
                    <Chip
                      size="small"
                      label={`${selectedPatient.wardName} • Bed ${selectedPatient.bedNumber}`}
                      sx={{ bgcolor: '#1e293b', color: '#93c5fd', fontWeight: 700 }}
                    />
                  </Stack>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                    <Typography variant="caption" sx={{ color: '#cbd5e1' }}>
                      MRN: <strong>{selectedPatient.patientNumber}</strong>
                    </Typography>
                    <Chip
                      size="small"
                      label={`Age: ${selectedPatient.ageYears != null ? `${selectedPatient.ageYears} yrs` : 'N/A'}`}
                      sx={{ height: 20, bgcolor: '#0369a1', color: '#fff', fontWeight: 700, fontSize: '0.7rem' }}
                    />
                    <Chip
                      size="small"
                      label={`Weight: ${selectedPatient.weightKg != null ? `${selectedPatient.weightKg} kg` : 'N/A'}`}
                      sx={{ height: 20, bgcolor: '#b45309', color: '#fff', fontWeight: 700, fontSize: '0.7rem' }}
                    />
                  </Stack>
                </Box>
                <Stack direction="row" spacing={0.5}>
                  {onOpenClinicalCharts && (
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<Assessment />}
                      onClick={() =>
                        onOpenClinicalCharts({
                          id: selectedPatient.patientId,
                          name: selectedPatient.patientName,
                          mrn: selectedPatient.patientNumber,
                          ward: selectedPatient.wardName,
                          bed: selectedPatient.bedNumber,
                        })
                      }
                      sx={{
                        bgcolor: '#0f766e',
                        '&:hover': { bgcolor: '#0d9488' },
                        textTransform: 'none',
                        fontWeight: 700,
                      }}
                    >
                      Clinical Charts
                    </Button>
                  )}
                  <IconButton
                    size="small"
                    onClick={() => {
                      fetchPatientOverview(selectedPatient.patientId);
                      fetchPatientVitals(selectedPatient.patientId);
                    }}
                    sx={{ color: '#e2e8f0' }}
                  >
                    <Refresh fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => setSelectedPatient(null)}
                    sx={{ color: '#e2e8f0' }}
                  >
                    <Close />
                  </IconButton>
                </Stack>
              </Stack>
            </Box>

            {/* Pinned Allergy Warning Banner */}
            {overview?.allergies && overview.allergies.length > 0 && (
              <Alert
                severity="error"
                icon={<Warning />}
                sx={{ borderRadius: 0, py: 0.75, fontWeight: 700 }}
              >
                ALLERGY ALERT:{' '}
                {overview.allergies
                  .map((a: any) => `${a.allergen}${a.severity ? ` (${a.severity})` : ''}`)
                  .join(', ')}
              </Alert>
            )}

            {/* Drawer Sub-Tabs: Prescriptions → Doctor SOAP Notes → Triage → Lab Requests */}
            <Box sx={{ bgcolor: '#fff', borderBottom: '1px solid #e2e8f0', px: 1 }}>
              <Tabs
                value={drawerTab}
                onChange={(_, v) => setDrawerTab(v)}
                variant="fullWidth"
                sx={{
                  minHeight: 46,
                  '& .MuiTab-root': {
                    minWidth: 0,
                    px: { xs: 0.75, sm: 1.25 },
                    fontSize: { xs: '0.72rem', sm: '0.8rem' },
                    textTransform: 'none',
                    fontWeight: 800,
                    minHeight: 46,
                  },
                }}
              >
                <Tab
                  icon={<LocalPharmacy fontSize="small" />}
                  iconPosition="start"
                  label={`Prescriptions (${overview?.prescriptions?.length ?? selectedPatient.totalActiveRxCount})`}
                />
                <Tab
                  icon={<Description fontSize="small" />}
                  iconPosition="start"
                  label={`Doctor SOAP Notes (${overview?.soapNotes?.length ?? selectedPatient.soapCount})`}
                />
                <Tab
                  icon={<MonitorHeart fontSize="small" />}
                  iconPosition="start"
                  label={`Triage (${vitalsRecords.length})`}
                />
                <Tab
                  icon={<Science fontSize="small" />}
                  iconPosition="start"
                  label={`Lab Requests (${overview?.labOrders?.length ?? (selectedPatient.pendingLabsCount + selectedPatient.completedLabsCount)})`}
                />
              </Tabs>
            </Box>

            {/* Drawer Body */}
            <Box sx={{ p: 2.5, overflowY: 'auto', flexGrow: 1 }}>
              {loadingOverview ? (
                <Box sx={{ py: 8, textAlign: 'center' }}>
                  <CircularProgress />
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                    Loading doctor SOAP notes, active prescriptions, lab orders, and eMAR logs...
                  </Typography>
                </Box>
              ) : !overview ? (
                <Alert severity="info">Could not load patient clinical overview.</Alert>
              ) : (
                <>
                  {/* TAB 0: PRESCRIPTIONS & ONE-CLICK ADMINISTRATION */}
                  {drawerTab === 0 && (
                    <Stack spacing={2.5}>
                      {/* 1. Ready to Administer (New Orders) */}
                      <Box>
                        <Typography variant="subtitle2" fontWeight={800} color="error.main" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.75 }}>
                          <NotificationsActive fontSize="small" />
                          Ready to Administer — Not Yet Given ({readyRxList.length})
                        </Typography>
                        {readyRxList.length === 0 ? (
                          <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px dashed #cbd5e1', bgcolor: '#fff' }}>
                            <Typography variant="caption" color="text.secondary">
                              All dispensed medications have already been administered for this patient.
                            </Typography>
                          </Paper>
                        ) : (
                          <Stack spacing={1.2}>
                            {readyRxList.map((rx: any) => (
                              <Paper
                                key={rx.id}
                                elevation={0}
                                sx={{
                                  p: 2,
                                  borderRadius: 2.5,
                                  border: '1.5px solid #fca5a5',
                                  bgcolor: '#fff5f5',
                                }}
                              >
                                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5}>
                                  <Box>
                                    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                                      <Typography variant="subtitle2" fontWeight={800}>
                                        {rx.medicationName}
                                      </Typography>
                                      <Chip size="small" label="NEW ORDER" color="error" sx={{ height: 19, fontSize: '0.65rem', fontWeight: 800 }} />
                                      {rx.isExternal && (
                                        <Chip size="small" label="External Purchase" color="secondary" sx={{ height: 19, fontSize: '0.65rem', fontWeight: 700 }} />
                                      )}
                                    </Stack>
                                    <Typography variant="body2" fontWeight={700} color="text.primary" sx={{ mt: 0.35 }}>
                                      {rx.dosage} • {rx.route} • {rx.frequency}
                                      {rx.durationDays ? ` • ${rx.durationDays} days` : ''}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                                      Ordered by <strong>{rx.doctorName}</strong> ({formatDateTime(rx.authoredOn)})
                                      {rx.dispensedBy ? ` • Dispensed by ${rx.dispensedBy}` : ''}
                                    </Typography>
                                    {rx.notes && (
                                      <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.3, fontStyle: 'italic' }}>
                                        Note: {rx.notes}
                                      </Typography>
                                    )}
                                    {/* 3-Way Doctor ↔ Pharmacy ↔ Nurse Dosing Handshake Strip */}
                                    <Box sx={{ mt: 1, p: 1, borderRadius: 1.5, bgcolor: '#fff', border: '1px solid #fed7aa' }}>
                                      <Stack spacing={0.4}>
                                        <Typography variant="caption" fontWeight={800} sx={{ color: '#9a3412' }}>
                                          🤝 3-WAY DOSING HANDSHAKE {(selectedPatient.ageYears != null && selectedPatient.ageYears < 12) ? '• ⚠ PAEDIATRIC CHECK' : ''}
                                        </Typography>
                                        <Typography variant="caption" color="text.primary">
                                          <strong>🩺 Doctor Clinical Dose:</strong> Give <strong>{rx.dosage}</strong> ({rx.route}, {rx.frequency})
                                          {rx.packSummary ? ` • Dispensed Pack: ${rx.packSummary}` : ''}
                                        </Typography>
                                        {rx.linkedSoapPlan && (
                                          <Typography variant="caption" sx={{ color: '#0369a1', display: 'block' }}>
                                            <strong>📋 Doctor SOAP Plan:</strong> {String(rx.linkedSoapPlan).slice(0, 180)}
                                            {String(rx.linkedSoapPlan).length > 180 ? '…' : ''}
                                          </Typography>
                                        )}
                                        {rx.pharmacistDispensingNote && (
                                          <Typography variant="caption" sx={{ color: '#065f46', display: 'block', fontWeight: 700 }}>
                                            <strong>💊 Pharmacy Dispensing Label:</strong> {rx.pharmacistDispensingNote}
                                          </Typography>
                                        )}
                                      </Stack>
                                    </Box>
                                  </Box>
                                  <Stack direction="row" spacing={1} flexShrink={0}>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      color="success"
                                      startIcon={<CheckCircle />}
                                      onClick={() => handleOpenQuickAdmin(rx, 'ADMINISTERED')}
                                      sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
                                    >
                                      Give Dose
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      color="warning"
                                      onClick={() => handleOpenQuickAdmin(rx, 'DELAYED')}
                                      sx={{ fontWeight: 700, textTransform: 'none', borderRadius: 2 }}
                                    >
                                      Delay / Omit
                                    </Button>
                                  </Stack>
                                </Stack>
                              </Paper>
                            ))}
                          </Stack>
                        )}
                      </Box>

                      {/* 2. Awaiting Pharmacy / Cashier */}
                      {pendingRxList.length > 0 && (
                        <Box>
                          <Typography variant="subtitle2" fontWeight={800} color="warning.dark" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <HourglassEmpty fontSize="small" />
                            Doctor Ordered — Awaiting Pharmacy / Cashier ({pendingRxList.length})
                          </Typography>
                          <Stack spacing={1}>
                            {pendingRxList.map((rx: any) => (
                              <Paper
                                key={rx.id}
                                elevation={0}
                                sx={{ p: 1.5, borderRadius: 2, border: '1px solid #fde68a', bgcolor: '#fffbeb' }}
                              >
                                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                  <Box>
                                    <Typography variant="body2" fontWeight={800}>{rx.medicationName}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      {rx.dosage} • {rx.route} • {rx.frequency} — {rx.doctorName} ({formatDateTime(rx.authoredOn)})
                                    </Typography>
                                  </Box>
                                  <Chip
                                    size="small"
                                    color="warning"
                                    label={!rx.isPaid ? 'Unpaid at Cashier' : 'Paid — Awaiting Pharmacy Dispense'}
                                    sx={{ fontWeight: 800, fontSize: '0.7rem' }}
                                  />
                                </Stack>
                              </Paper>
                            ))}
                          </Stack>
                        </Box>
                      )}

                      {/* 3. Ongoing Active Courses (With X/Y Dose Counter & Next-Dose Due Timer) */}
                      {ongoingRxList.length > 0 && (
                        <Box>
                          <Typography variant="subtitle2" fontWeight={800} color="success.dark" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <Schedule fontSize="small" />
                            Ongoing Active Courses ({ongoingRxList.length})
                          </Typography>
                          <Stack spacing={1.1}>
                            {ongoingRxList.map((rx: any) => {
                              const pct = rx.totalPrescribedDoses
                                ? Math.min(100, Math.round(((rx.administeredCount || 0) / rx.totalPrescribedDoses) * 100))
                                : 0;
                              return (
                                <Paper
                                  key={rx.id}
                                  elevation={0}
                                  sx={{ p: 1.5, borderRadius: 2, border: '1px solid #bbf7d0', bgcolor: '#fff' }}
                                >
                                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.25}>
                                    <Box sx={{ flexGrow: 1 }}>
                                      <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                                        <Typography variant="body2" fontWeight={800}>{rx.medicationName}</Typography>
                                        <Chip
                                          size="small"
                                          label={
                                            rx.totalPrescribedDoses
                                              ? `${rx.administeredCount}/${rx.totalPrescribedDoses} doses (${rx.remainingDoses} left)`
                                              : `${rx.administeredCount} dose(s) given (Ongoing)`
                                          }
                                          color="primary"
                                          variant="outlined"
                                          sx={{ height: 20, fontSize: '0.67rem', fontWeight: 800 }}
                                        />
                                        {rx.nextDueAt && (
                                          <Chip
                                            size="small"
                                            label={rx.isDueNow ? '🔔 Dose Due Now' : `⏰ Next due ${formatDueCountdown(rx.nextDueAt)}`}
                                            color={rx.isDueNow ? 'success' : 'warning'}
                                            variant={rx.isDueNow ? 'filled' : 'outlined'}
                                            sx={{ height: 20, fontSize: '0.66rem', fontWeight: 800 }}
                                          />
                                        )}
                                      </Stack>
                                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.35 }}>
                                        {rx.dosage} • {rx.route} • {rx.frequency}
                                        {rx.duration ? ` • ${rx.duration}` : rx.durationDaysResolved ? ` • ${rx.durationDaysResolved} days` : ''} — {rx.doctorName}
                                      </Typography>
                                      <Typography variant="caption" color="success.main" fontWeight={700} display="block">
                                        ✓ Last given: {formatDateTime(rx.lastAdministeredAt)}
                                      </Typography>
                                      {rx.totalPrescribedDoses && (
                                        <LinearProgress
                                          variant="determinate"
                                          value={pct}
                                          color="success"
                                          sx={{ height: 5, borderRadius: 3, mt: 0.6, maxWidth: 260, bgcolor: '#e2e8f0' }}
                                        />
                                      )}
                                    </Box>
                                    <Button
                                      size="small"
                                      variant={rx.isDueNow ? 'contained' : 'outlined'}
                                      color={rx.isDueNow ? 'success' : 'primary'}
                                      startIcon={<Schedule />}
                                      onClick={() => handleOpenQuickAdmin(rx, 'ADMINISTERED')}
                                      sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, flexShrink: 0 }}
                                    >
                                      Give Next Dose
                                    </Button>
                                  </Stack>
                                </Paper>
                              );
                            })}
                          </Stack>
                        </Box>
                      )}

                      {/* 3B. Completed Courses (Auto-Locked — STAT 1/1 & Finished Multi-Day Courses) */}
                      {completedRxList.length > 0 && (
                        <Accordion
                          defaultExpanded={false}
                          elevation={0}
                          sx={{
                            borderRadius: '10px !important',
                            border: '1px solid #cbd5e1',
                            bgcolor: '#f8fafc',
                            '&:before': { display: 'none' },
                          }}
                        >
                          <AccordionSummary expandIcon={<ExpandMore />}>
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Lock fontSize="small" color="success" />
                              <Typography variant="subtitle2" fontWeight={800} color="success.dark">
                                Completed Courses — Auto-Locked ({completedRxList.length})
                              </Typography>
                            </Stack>
                          </AccordionSummary>
                          <AccordionDetails sx={{ pt: 0 }}>
                            <Stack spacing={0.9}>
                              {completedRxList.map((rx: any) => (
                                <Paper
                                  key={rx.id}
                                  elevation={0}
                                  sx={{ p: 1.25, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: '#fff' }}
                                >
                                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
                                    <Box>
                                      <Typography variant="body2" fontWeight={800} color="text.secondary">
                                        {rx.medicationName}
                                      </Typography>
                                      <Typography variant="caption" color="text.secondary" display="block">
                                        {rx.dosage} • {rx.route} • {rx.frequency} — {rx.doctorName}
                                      </Typography>
                                      <Typography variant="caption" color="success.dark" fontWeight={700}>
                                        Final dose given: {formatDateTime(rx.lastAdministeredAt)}
                                      </Typography>
                                    </Box>
                                    <Chip
                                      size="small"
                                      icon={<CheckCircle sx={{ fontSize: '14px !important' }} />}
                                      label={
                                        rx.isStat
                                          ? 'STAT Completed (1/1)'
                                          : `Course Completed (${rx.administeredCount}/${rx.totalPrescribedDoses})`
                                      }
                                      color="success"
                                      sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                                    />
                                  </Stack>
                                </Paper>
                              ))}
                            </Stack>
                          </AccordionDetails>
                        </Accordion>
                      )}

                      <Divider />

                      {/* 4. Official Hospital Treatment Chart (Date | Drug | Drug Dosage | Date | Time | Sign) */}
                      <Box>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.25 }}>
                          <Box>
                            <Typography variant="subtitle2" fontWeight={800}>
                              Official Treatment Chart ({overview.emarLogs?.length || 0})
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Date Ordered · Drug · Actual Dosage Given · Date Given · Time · Nurse Sign
                            </Typography>
                          </Box>
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            <ToggleButtonGroup
                              size="small"
                              exclusive
                              value={treatmentViewMode}
                              onChange={(_, val) => val && setTreatmentViewMode(val)}
                            >
                              <ToggleButton value="TABLE" sx={{ textTransform: 'none', fontWeight: 700, px: 1.1, py: 0.35 }}>
                                <TableChart fontSize="small" sx={{ mr: 0.4 }} /> Table
                              </ToggleButton>
                              <ToggleButton value="LIST" sx={{ textTransform: 'none', fontWeight: 700, px: 1.1, py: 0.35 }}>
                                <ViewAgenda fontSize="small" sx={{ mr: 0.4 }} /> List
                              </ToggleButton>
                            </ToggleButtonGroup>
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<Print fontSize="small" />}
                              onClick={handlePrintOfficialTreatmentChart}
                              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
                            >
                              Print A4 Chart
                            </Button>
                          </Stack>
                        </Stack>

                        {!overview.emarLogs || overview.emarLogs.length === 0 ? (
                          <Alert severity="info" sx={{ borderRadius: 2 }}>
                            No doses logged yet on this patient&apos;s Treatment Chart. Click <strong>Give Dose</strong> above to record the first entry.
                          </Alert>
                        ) : treatmentViewMode === 'TABLE' ? (
                          <TableContainer
                            component={Paper}
                            elevation={0}
                            sx={{ borderRadius: 2, border: '1px solid #cbd5e1', bgcolor: '#fff', overflowX: 'auto' }}
                          >
                            <Table size="small" sx={{ minWidth: 580 }}>
                              <TableHead>
                                <TableRow sx={{ bgcolor: '#1e293b', '& th': { color: '#ffffff !important', bgcolor: '#1e293b' } }}>
                                  {['Date (Ord)', 'Drug', 'Drug Dosage', 'Date (Given)', 'Time', 'Sign'].map(col => (
                                    <TableCell
                                      key={col}
                                      sx={{ color: '#ffffff !important', fontWeight: 800, fontSize: '0.72rem', whiteSpace: 'nowrap', px: 1.1, py: 0.9 }}
                                    >
                                      {col}
                                    </TableCell>
                                  ))}
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {overview.emarLogs.map((log: any, idx: number) => {
                                  const ordDt = new Date(log.orderedDate || log.scheduledTime);
                                  const givDt = new Date(log.administeredTime || log.scheduledTime);
                                  const ordStr = isNaN(ordDt.getTime())
                                    ? '—'
                                    : ordDt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
                                  const givDateStr = isNaN(givDt.getTime())
                                    ? '—'
                                    : givDt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
                                  const givTimeStr = isNaN(givDt.getTime())
                                    ? '—'
                                    : givDt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                  const signName = log.administerer
                                    ? `${log.administerer.firstName} ${log.administerer.lastName}`.trim()
                                    : 'Nurse';
                                  return (
                                    <TableRow key={log.id || idx} hover sx={{ bgcolor: idx % 2 === 1 ? '#f8fafc' : '#fff' }}>
                                      <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap', px: 1.1 }}>{ordStr}</TableCell>
                                      <TableCell sx={{ fontSize: '0.75rem', fontWeight: 800, px: 1.1 }}>
                                        {log.medicationName}
                                        {log.status !== 'ADMINISTERED' && (
                                          <Chip
                                            size="small"
                                            label={log.status}
                                            color={log.status === 'DELAYED' ? 'warning' : 'error'}
                                            sx={{ ml: 0.75, height: 17, fontSize: '0.62rem', fontWeight: 800 }}
                                          />
                                        )}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#0369a1', px: 1.1 }}>
                                        {log.dosage} {log.route ? `(${log.route})` : ''}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap', px: 1.1 }}>{givDateStr}</TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap', px: 1.1 }}>{givTimeStr}</TableCell>
                                      <TableCell sx={{ fontSize: '0.73rem', fontWeight: 700, color: '#0f766e', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {signName}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </TableContainer>
                        ) : (
                          <Stack spacing={0.9}>
                            {overview.emarLogs.map((log: any) => (
                              <Paper
                                key={log.id}
                                elevation={0}
                                sx={{ p: 1.25, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: '#fff' }}
                              >
                                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                                  <Box>
                                    <Typography variant="body2" fontWeight={800}>
                                      {log.medicationName} — <span style={{ color: '#0369a1' }}>{log.dosage} ({log.route})</span>
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      Given: {formatDateTime(log.administeredTime || log.scheduledTime)}
                                      {log.administerer
                                        ? ` • Sign: ${log.administerer.firstName} ${log.administerer.lastName}`
                                        : ''}
                                      {log.omittedReason ? ` • Reason: ${log.omittedReason}` : ''}
                                    </Typography>
                                  </Box>
                                  <Chip
                                    size="small"
                                    label={log.status}
                                    color={log.status === 'ADMINISTERED' ? 'success' : log.status === 'DELAYED' ? 'warning' : 'error'}
                                    sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                                  />
                                </Stack>
                              </Paper>
                            ))}
                          </Stack>
                        )}
                      </Box>
                    </Stack>
                  )}

                  {/* TAB 1: CHRONOLOGICAL DOCTOR SOAP NOTES TIMELINE */}
                  {drawerTab === 1 && (
                    <Stack spacing={2}>
                      {/* Active Working Diagnoses */}
                      {overview.conditions && overview.conditions.length > 0 && (
                        <Paper elevation={0} sx={{ p: 1.5, borderRadius: 2, border: '1px solid #dbeafe', bgcolor: '#eff6ff' }}>
                          <Typography variant="caption" fontWeight={800} color="primary.dark" display="block" sx={{ mb: 0.75 }}>
                            RECORDED DIAGNOSES (ICD-10)
                          </Typography>
                          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                            {overview.conditions.slice(0, 8).map((c: any) => (
                              <Chip
                                key={c.id}
                                size="small"
                                label={`${c.code ? `${c.code} — ` : ''}${c.display}`}
                                sx={{ bgcolor: '#fff', fontWeight: 700, fontSize: '0.72rem' }}
                              />
                            ))}
                          </Stack>
                        </Paper>
                      )}

                      {!overview.soapNotes || overview.soapNotes.length === 0 ? (
                        <Alert severity="info">
                          No doctor SOAP notes have been recorded yet for this patient.
                        </Alert>
                      ) : (
                        overview.soapNotes.map((note: any, idx: number) => (
                          <Accordion
                            key={note.id}
                            defaultExpanded={idx === 0}
                            elevation={0}
                            sx={{
                              borderRadius: '12px !important',
                              border: idx === 0 ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                              '&:before': { display: 'none' },
                              overflow: 'hidden',
                            }}
                          >
                            <AccordionSummary expandIcon={<ExpandMore />} sx={{ bgcolor: idx === 0 ? '#f0f9ff' : '#fff' }}>
                              <Box sx={{ width: '100%', pr: 1 }}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={0.75}>
                                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                                    <MedicalServices fontSize="small" color={idx === 0 ? 'primary' : 'action'} />
                                    <Typography variant="subtitle2" fontWeight={800}>
                                      {note.authorName}
                                    </Typography>
                                    {note.authorDesignation && (
                                      <Chip
                                        size="small"
                                        label={note.authorDesignation}
                                        variant="outlined"
                                        sx={{ height: 19, fontSize: '0.65rem', fontWeight: 700, borderColor: '#94a3b8', color: '#334155' }}
                                      />
                                    )}
                                    {idx === 0 && (
                                      <Chip size="small" label="LATEST ROUND" color="primary" sx={{ height: 19, fontSize: '0.65rem', fontWeight: 800 }} />
                                    )}
                                  </Stack>
                                  <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}>
                                    <AccessTime sx={{ fontSize: 13 }} />
                                    {formatDateTime(note.createdAt)}
                                  </Typography>
                                </Stack>
                                {(note.linkedPrescriptionsCount > 0 || note.linkedLabsCount > 0) && (
                                  <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                                    {note.linkedPrescriptionsCount > 0 && (
                                      <Chip
                                        size="small"
                                        label={`💊 ${note.linkedPrescriptionsCount} Prescription(s) ordered`}
                                        onClick={e => {
                                          e.stopPropagation();
                                          setDrawerTab(0);
                                        }}
                                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#dcfce7', color: '#166534' }}
                                      />
                                    )}
                                    {note.linkedLabsCount > 0 && (
                                      <Chip
                                        size="small"
                                        label={`🧪 ${note.linkedLabsCount} Lab Request(s)`}
                                        onClick={e => {
                                          e.stopPropagation();
                                          setDrawerTab(3);
                                        }}
                                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#dbeafe', color: '#1e40af' }}
                                      />
                                    )}
                                  </Stack>
                                )}
                              </Box>
                            </AccordionSummary>
                            <AccordionDetails sx={{ bgcolor: '#fff', pt: 1.5 }}>
                              <Stack spacing={1.2}>
                                {note.subjective && (
                                  <Box sx={{ p: 1.25, borderRadius: 1.5, bgcolor: '#f8fafc', borderLeft: '3px solid #64748b' }}>
                                    <Typography variant="caption" fontWeight={800} color="text.secondary">S — SUBJECTIVE</Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>{note.subjective}</Typography>
                                  </Box>
                                )}
                                {note.objective && (
                                  <Box sx={{ p: 1.25, borderRadius: 1.5, bgcolor: '#f0f9ff', borderLeft: '3px solid #0284c7' }}>
                                    <Typography variant="caption" fontWeight={800} color="info.dark">O — OBJECTIVE</Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>{note.objective}</Typography>
                                  </Box>
                                )}
                                {note.assessment && (
                                  <Box sx={{ p: 1.25, borderRadius: 1.5, bgcolor: '#fffbeb', borderLeft: '3px solid #d97706' }}>
                                    <Typography variant="caption" fontWeight={800} color="warning.dark">A — ASSESSMENT / DIAGNOSIS</Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>{note.assessment}</Typography>
                                  </Box>
                                )}
                                {note.plan && (
                                  <Box sx={{ p: 1.25, borderRadius: 1.5, bgcolor: '#ecfdf5', borderLeft: '3px solid #059669' }}>
                                    <Typography variant="caption" fontWeight={800} color="success.dark">P — PLAN & NURSING INSTRUCTIONS</Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>{note.plan}</Typography>
                                  </Box>
                                )}
                              </Stack>
                            </AccordionDetails>
                          </Accordion>
                        ))
                      )}
                    </Stack>
                  )}

                  {/* TAB 3: LAB REQUESTS & RESULTS */}
                  {drawerTab === 3 && (
                    <Stack spacing={1.8}>
                      {!overview.labOrders || overview.labOrders.length === 0 ? (
                        <Alert severity="info">No laboratory requests found for this patient.</Alert>
                      ) : (
                        overview.labOrders.map((order: any) => {
                          const isCompleted = ['COMPLETED', 'VERIFIED', 'VALIDATED', 'RESULTED'].includes(
                            String(order.status || '').toUpperCase()
                          );
                          return (
                            <Paper
                              key={order.id}
                              elevation={0}
                              sx={{
                                p: 2,
                                borderRadius: 2.5,
                                border: isCompleted ? '1px solid #bbf7d0' : '1px solid #bfdbfe',
                                bgcolor: '#fff',
                              }}
                            >
                              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1 }}>
                                <Box>
                                  <Typography variant="subtitle2" fontWeight={800}>
                                    Lab Order #{order.orderNumber}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    Ordered by <strong>{order.requestedByName}</strong> • {formatDateTime(order.orderedAt)}
                                  </Typography>
                                </Box>
                                <Stack direction="row" spacing={0.75}>
                                  {order.priority && order.priority !== 'ROUTINE' && (
                                    <Chip size="small" label={order.priority} color="error" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                                  )}
                                  <Chip
                                    size="small"
                                    label={order.status}
                                    color={isCompleted ? 'success' : 'info'}
                                    sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                                  />
                                </Stack>
                              </Stack>
                              {order.clinicalNotes && (
                                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1, fontStyle: 'italic' }}>
                                  Clinical Note: {order.clinicalNotes}
                                </Typography>
                              )}
                              <Stack spacing={1}>
                                {(order.items || []).map((it: any) => (
                                  <Box
                                    key={it.id}
                                    sx={{
                                      p: 1.25,
                                      borderRadius: 1.5,
                                      bgcolor: '#f8fafc',
                                      border: '1px solid #e2e8f0',
                                    }}
                                  >
                                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                                      <Box>
                                        <Typography variant="body2" fontWeight={700}>
                                          {it.testName} {it.testCode ? `(${it.testCode})` : ''}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                          Specimen: <strong>{it.sampleType || 'Standard'}</strong> • Status: {it.status}
                                        </Typography>
                                      </Box>
                                      <Box sx={{ textAlign: 'right', minWidth: 140 }}>
                                        {renderLabResultCell(it.result)}
                                      </Box>
                                    </Stack>
                                  </Box>
                                ))}
                              </Stack>
                            </Paper>
                          );
                        })
                      )}
                    </Stack>
                  )}
                  {/* TAB 2: TRIAGE & INPATIENT VITAL SIGNS (Temp, Pulse, Resp., BP, Urine, Stool, Sign — Table & List Views) */}
                  {drawerTab === 2 && (
                    <Stack spacing={2.5}>
                      {/* Record New Bedside Vitals Form */}
                      <Paper
                        component="form"
                        onSubmit={handleSaveBedsideVitals}
                        elevation={0}
                        sx={{ p: 2, borderRadius: 2.5, border: '1.5px solid #bae6fd', bgcolor: '#f0f9ff' }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
                          <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#0369a1', display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <MonitorHeart fontSize="small" />
                            Record Bedside Triage / Vital Signs
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Auto-signed by <strong>{user?.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : 'Active Nurse'}</strong>
                          </Typography>
                        </Stack>

                        <Grid container spacing={1.5}>
                          <Grid item xs={6} sm={4}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              inputProps={{ step: '0.1' }}
                              label="Temp (°C)"
                              placeholder="e.g. 36.8"
                              value={vitalsForm.temperature}
                              onChange={e => setVitalsForm(prev => ({ ...prev, temperature: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={4}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="Pulse (bpm)"
                              placeholder="e.g. 78"
                              value={vitalsForm.pulseRate}
                              onChange={e => setVitalsForm(prev => ({ ...prev, pulseRate: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={4}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="Resp. (/min)"
                              placeholder="e.g. 18"
                              value={vitalsForm.respiratoryRate}
                              onChange={e => setVitalsForm(prev => ({ ...prev, respiratoryRate: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={3}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="BP Systolic"
                              placeholder="e.g. 120"
                              value={vitalsForm.systolic}
                              onChange={e => setVitalsForm(prev => ({ ...prev, systolic: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={3}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="BP Diastolic"
                              placeholder="e.g. 80"
                              value={vitalsForm.diastolic}
                              onChange={e => setVitalsForm(prev => ({ ...prev, diastolic: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={3}>
                            <TextField
                              fullWidth
                              size="small"
                              label="Urine"
                              placeholder="e.g. Passed / 300ml"
                              value={vitalsForm.urineOutput}
                              onChange={e => setVitalsForm(prev => ({ ...prev, urineOutput: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                          <Grid item xs={6} sm={3}>
                            <TextField
                              fullWidth
                              size="small"
                              label="Stool"
                              placeholder="e.g. Normal / Loose"
                              value={vitalsForm.stoolStatus}
                              onChange={e => setVitalsForm(prev => ({ ...prev, stoolStatus: e.target.value }))}
                              sx={{ bgcolor: '#fff', borderRadius: 1 }}
                            />
                          </Grid>
                        </Grid>

                        <Box sx={{ mt: 1.5, display: 'flex', justifyContent: 'flex-end' }}>
                          <Button
                            type="submit"
                            variant="contained"
                            size="small"
                            disabled={savingVitals}
                            startIcon={savingVitals ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
                            sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, bgcolor: '#0284c7', '&:hover': { bgcolor: '#0369a1' } }}
                          >
                            {savingVitals ? 'Saving Vitals...' : 'Save & Sign Vitals'}
                          </Button>
                        </Box>
                      </Paper>

                      {/* Historical Vitals Header + Table / List View Toggle */}
                      <Box>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.25 }}>
                          <Box>
                            <Typography variant="subtitle2" fontWeight={800}>
                              Historical Vital Signs ({vitalsRecords.length})
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Ordered from latest to oldest • Synced with Official Vital Signs Chart
                            </Typography>
                          </Box>
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={vitalsViewMode}
                            onChange={(_, val) => val && setVitalsViewMode(val)}
                          >
                            <ToggleButton value="TABLE" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25, py: 0.4 }}>
                              <TableChart fontSize="small" sx={{ mr: 0.5 }} /> Table View
                            </ToggleButton>
                            <ToggleButton value="LIST" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25, py: 0.4 }}>
                              <ViewAgenda fontSize="small" sx={{ mr: 0.5 }} /> List View
                            </ToggleButton>
                          </ToggleButtonGroup>
                        </Stack>

                        {loadingVitals ? (
                          <Box sx={{ py: 4, textAlign: 'center' }}>
                            <CircularProgress size={28} />
                          </Box>
                        ) : vitalsRecords.length === 0 ? (
                          <Alert severity="info" sx={{ borderRadius: 2 }}>
                            No vital signs recorded yet for this patient. Use the form above to record the first entry.
                          </Alert>
                        ) : vitalsViewMode === 'TABLE' ? (
                          <TableContainer
                            component={Paper}
                            elevation={0}
                            sx={{
                              borderRadius: 2,
                              border: '1px solid #cbd5e1',
                              bgcolor: '#fff',
                              overflowX: 'auto',
                            }}
                          >
                            <Table size="small" sx={{ minWidth: 620 }}>
                              <TableHead>
                                <TableRow sx={{ bgcolor: '#1e293b', '& th': { color: '#ffffff !important', bgcolor: '#1e293b' } }}>
                                  {['Date', 'Time', 'Temp', 'Pulse', 'Resp.', 'BP', 'Urine', 'Stool', 'Sign'].map(col => (
                                    <TableCell
                                      key={col}
                                      sx={{
                                        color: '#ffffff !important',
                                        fontWeight: 800,
                                        fontSize: '0.72rem',
                                        whiteSpace: 'nowrap',
                                        px: 1.1,
                                        py: 1,
                                      }}
                                    >
                                      {col}
                                    </TableCell>
                                  ))}
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {vitalsRecords.map((r: any, idx: number) => {
                                  const dt = new Date(r.createdAt);
                                  const dateStr = isNaN(dt.getTime())
                                    ? '—'
                                    : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
                                  const timeStr = isNaN(dt.getTime())
                                    ? '—'
                                    : dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                                  const highTemp = Number(r.temperature) >= 38;
                                  const highBp = Number(r.systolic) >= 140 || Number(r.diastolic) >= 90;
                                  return (
                                    <TableRow
                                      key={r.id || idx}
                                      hover
                                      sx={{ bgcolor: idx === 0 ? '#f0f9ff' : idx % 2 === 1 ? '#f8fafc' : '#fff' }}
                                    >
                                      <TableCell sx={{ fontSize: '0.74rem', fontWeight: 700, whiteSpace: 'nowrap', px: 1.1 }}>
                                        {dateStr}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {timeStr}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', fontWeight: 800, color: highTemp ? 'error.main' : 'text.primary', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {r.temperature ? `${r.temperature}°C` : '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', fontWeight: 700, whiteSpace: 'nowrap', px: 1.1 }}>
                                        {r.pulseRate || '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {r.respiratoryRate || '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', fontWeight: 800, color: highBp ? 'error.main' : 'text.primary', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {r.systolic || r.diastolic ? `${r.systolic || '—'}/${r.diastolic || '—'}` : '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', px: 1.1 }}>
                                        {r.urineOutput || '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.74rem', px: 1.1 }}>
                                        {r.stoolStatus || '—'}
                                      </TableCell>
                                      <TableCell sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f766e', whiteSpace: 'nowrap', px: 1.1 }}>
                                        {r.signedBy || 'Nurse'}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </TableContainer>
                        ) : (
                          /* Responsive Mobile-Friendly List / Card View */
                          <Stack spacing={1.25}>
                            {vitalsRecords.map((r: any, idx: number) => {
                              const dt = new Date(r.createdAt);
                              const dateTimeStr = isNaN(dt.getTime())
                                ? '—'
                                : dt.toLocaleString('en-GB', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                              return (
                                <Paper
                                  key={r.id || idx}
                                  elevation={0}
                                  sx={{
                                    p: 1.5,
                                    borderRadius: 2,
                                    border: idx === 0 ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                                    bgcolor: idx === 0 ? '#f0f9ff' : '#fff',
                                  }}
                                >
                                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={0.75} sx={{ mb: 1 }}>
                                    <Stack direction="row" spacing={0.75} alignItems="center">
                                      <Typography variant="caption" fontWeight={800} color="text.primary">
                                        {dateTimeStr}
                                      </Typography>
                                      {idx === 0 && (
                                        <Chip size="small" label="LATEST" color="primary" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 800 }} />
                                      )}
                                    </Stack>
                                    <Chip
                                      size="small"
                                      label={`Sign: ${r.signedBy || 'Nurse'}`}
                                      sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#ecfdf5', color: '#065f46' }}
                                    />
                                  </Stack>
                                  <Grid container spacing={1}>
                                    {[
                                      { label: 'Temp', val: r.temperature ? `${r.temperature} °C` : '—' },
                                      { label: 'Pulse', val: r.pulseRate ? `${r.pulseRate} bpm` : '—' },
                                      { label: 'Resp.', val: r.respiratoryRate ? `${r.respiratoryRate} /min` : '—' },
                                      { label: 'BP', val: r.systolic || r.diastolic ? `${r.systolic || '—'}/${r.diastolic || '—'} mmHg` : '—' },
                                      { label: 'Urine', val: r.urineOutput || '—' },
                                      { label: 'Stool', val: r.stoolStatus || '—' },
                                    ].map(item => (
                                      <Grid item xs={6} sm={4} key={item.label}>
                                        <Box sx={{ p: 0.9, borderRadius: 1.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                          <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" sx={{ fontSize: '0.65rem' }}>
                                            {item.label}
                                          </Typography>
                                          <Typography variant="body2" fontWeight={800} sx={{ fontSize: '0.8rem' }}>
                                            {item.val}
                                          </Typography>
                                        </Box>
                                      </Grid>
                                    ))}
                                  </Grid>
                                </Paper>
                              );
                            })}
                          </Stack>
                        )}
                      </Box>
                    </Stack>
                  )}
                </>
              )}
            </Box>
          </Box>
        )}
      </Drawer>

      {/* Quick Bedside Administration Confirmation Dialog */}
      <Dialog
        open={adminModalOpen}
        onClose={() => !submittingDose && setAdminModalOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          {adminStatus === 'ADMINISTERED' ? 'Confirm Bedside Administration' : 'Log Delayed / Omitted Dose'}
        </DialogTitle>
        <DialogContent dividers>
          {adminTargetRx && selectedPatient && (
            <Stack spacing={2}>
              <Alert severity={adminStatus === 'ADMINISTERED' ? 'success' : 'warning'} sx={{ py: 0.75 }}>
                <Typography variant="body2" fontWeight={800}>
                  {selectedPatient.patientName} ({selectedPatient.wardName} • {selectedPatient.bedNumber})
                </Typography>
                <Typography variant="caption" display="block">
                  {adminTargetRx.medicationName} — Ordered: <strong>{adminTargetRx.dosage}</strong> ({adminTargetRx.route})
                  {adminTargetRx.packSummary ? ` • Pack: ${adminTargetRx.packSummary}` : ''}
                </Typography>
              </Alert>

              {((selectedPatient.ageYears != null && selectedPatient.ageYears < 12) || adminTargetRx.hasPartialContainerAlert || adminTargetRx.linkedSoapPlan || adminTargetRx.pharmacistDispensingNote) && (
                <Alert severity="warning" icon={<Warning />} sx={{ py: 0.75, borderRadius: 2 }}>
                  <Typography variant="caption" fontWeight={900} display="block">
                    {(selectedPatient.ageYears != null && selectedPatient.ageYears < 12)
                      ? `⚠ PAEDIATRIC / PARTIAL-CONTAINER DOUBLE-CHECK (Age: ${selectedPatient.ageYears}y, Wt: ${selectedPatient.weightKg ?? 'N/A'} kg)`
                      : '⚠ VERIFY EXACT DRAWN DOSE BEFORE ADMINISTERING'}
                  </Typography>
                  {adminTargetRx.linkedSoapPlan && (
                    <Typography variant="caption" display="block" sx={{ mt: 0.3 }}>
                      <strong>Doctor SOAP Plan:</strong> {String(adminTargetRx.linkedSoapPlan).slice(0, 160)}
                    </Typography>
                  )}
                  {adminTargetRx.pharmacistDispensingNote && (
                    <Typography variant="caption" display="block" sx={{ mt: 0.3 }}>
                      <strong>Pharmacy Label:</strong> {adminTargetRx.pharmacistDispensingNote}
                    </Typography>
                  )}
                </Alert>
              )}

              {adminTargetRx.nextDueAt && !adminTargetRx.isDueNow && adminStatus === 'ADMINISTERED' && (
                <Alert severity="error" icon={<Warning />} sx={{ py: 0.75, borderRadius: 2 }}>
                  <Typography variant="caption" fontWeight={900} display="block">
                    ⏰ EARLY ADMINISTRATION WARNING
                  </Typography>
                  <Typography variant="caption" display="block">
                    Last dose was given <strong>{formatDateTime(adminTargetRx.lastAdministeredAt)}</strong>. Next scheduled dose is due <strong>{formatDueCountdown(adminTargetRx.nextDueAt)}</strong>. Confirm only if clinically indicated.
                  </Typography>
                </Alert>
              )}

              <TextField
                fullWidth
                size="small"
                required
                label="Actual Dose Administered (Recorded on Treatment Chart) *"
                placeholder="e.g. 2 ml IV, 500mg PO"
                value={adminDoseGiven}
                onChange={e => setAdminDoseGiven(e.target.value)}
                helperText="Confirm exact dose drawn/given (e.g. 2 ml from a 5 ml vial), not the full container size."
              />

              <FormControl fullWidth size="small">
                <InputLabel>Administration Status</InputLabel>
                <Select
                  label="Administration Status"
                  value={adminStatus}
                  onChange={e => setAdminStatus(e.target.value as any)}
                >
                  <MenuItem value="ADMINISTERED">Administered (Given)</MenuItem>
                  <MenuItem value="DELAYED">Delayed</MenuItem>
                  <MenuItem value="OMITTED">Omitted / Held</MenuItem>
                </Select>
              </FormControl>

              {adminStatus === 'ADMINISTERED' ? (
                <TextField
                  fullWidth
                  size="small"
                  label="Injection / Administration Site (Optional)"
                  placeholder="e.g. Left forearm IV cannula, Oral, Right deltoid"
                  value={adminSite}
                  onChange={e => setAdminSite(e.target.value)}
                />
              ) : (
                <TextField
                  fullWidth
                  size="small"
                  required
                  label="Reason for Delay / Omission *"
                  placeholder="e.g. Patient NPO for theatre, Patient refused, Out of ward for scan"
                  value={adminOmittedReason}
                  onChange={e => setAdminOmittedReason(e.target.value)}
                />
              )}

              <TextField
                fullWidth
                size="small"
                multiline
                rows={2}
                label="Nursing Administration Notes"
                value={adminNotes}
                onChange={e => setAdminNotes(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setAdminModalOpen(false)} disabled={submittingDose}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={adminStatus === 'ADMINISTERED' ? 'success' : 'warning'}
            onClick={handleConfirmAdminister}
            disabled={submittingDose}
            startIcon={submittingDose ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
            sx={{ fontWeight: 800 }}
          >
            {submittingDose ? 'Logging...' : 'Confirm & Sign eMAR'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default InpatientEmarWorkspace;
