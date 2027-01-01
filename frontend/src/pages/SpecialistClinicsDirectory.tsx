import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  Add,
  CalendarMonth,
  Edit,
  LocalHospital,
  LocationOn,
  Print,
  Refresh,
  Schedule,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { SpecialistClinicItem } from '../components/SpecialistReferralModal';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';

const ALL_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

const DEPT_OPTIONS = [
  { value: 'SURGERY', label: 'Surgery Department (SOPD)', color: '#dc2626', bg: '#fef2f2' },
  { value: 'INTERNAL_MEDICINE', label: 'Internal Medicine (MOPD)', color: '#2563eb', bg: '#eff6ff' },
  { value: 'OBGYN', label: 'Obstetrics & Gynaecology', color: '#9333ea', bg: '#faf5ff' },
  { value: 'PAEDIATRICS', label: 'Paediatrics Department', color: '#059669', bg: '#ecfdf5' },
  { value: 'GENERAL', label: 'General Specialist Clinic', color: '#475569', bg: '#f8fafc' },
];

export const SpecialistClinicsDirectory: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [clinics, setClinics] = useState<SpecialistClinicItem[]>([]);
  const [doctors, setDoctors] = useState<Array<{ id: string; fullName: string; designation: string; specialization: string }>>([]);
  const [upcomingBookings, setUpcomingBookings] = useState<any[]>([]);
  const [ancReferrals, setAncReferrals] = useState<any[]>([]);
  const [deptFilter, setDeptFilter] = useState(() => (searchParams.get('dept') || 'ALL').toUpperCase());

  // Specialist High-Risk ANC Review & Disposition Modal State
  const [reviewRef, setReviewRef] = useState<any | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [specBp, setSpecBp] = useState('');
  const [specDiagnosis, setSpecDiagnosis] = useState('');
  const [specAssessment, setSpecAssessment] = useState('');
  const [specManagementPlan, setSpecManagementPlan] = useState('');
  const [specDisposition, setSpecDisposition] = useState<'RETURN_TO_ANC' | 'EXTERNAL_REFERRAL'>('RETURN_TO_ANC');
  const [specNextAncDate, setSpecNextAncDate] = useState('');
  const [specExternalHospital, setSpecExternalHospital] = useState('');
  const [specExternalReason, setSpecExternalReason] = useState('');

  useEffect(() => {
    const paramDept = (searchParams.get('dept') || 'ALL').toUpperCase();
    setDeptFilter(paramDept);
    // When opening Medical Clinic (MOPD) or Surgical Clinic (SOPD) directly, show the referred patients tab if there are bookings
    if (paramDept === 'INTERNAL_MEDICINE' || paramDept === 'SURGERY') {
      setTab(1);
    } else {
      setTab(0);
    }
  }, [searchParams]);

  // Edit / Create Modal state
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingClinic, setEditingClinic] = useState<SpecialistClinicItem | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const todayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [clinicsRes, apptsRes, ancRefRes] = await Promise.all([
        api.get('/appointments/specialist-clinics'),
        api.get(`/appointments?startDate=${encodeURIComponent(todayIso)}&includeSpecialty=false`),
        api.get('/maternity/specialist-referrals').catch(() => ({ data: { data: [] } })),
      ]);
      setClinics(clinicsRes.data?.clinics || []);
      setDoctors(clinicsRes.data?.doctors || []);
      setAncReferrals(ancRefRes.data?.data || []);
      const allAppts: any[] = Array.isArray(apptsRes.data) ? apptsRes.data : apptsRes.data?.appointments || [];
      const specOnly = allAppts.filter((a) => {
        if (a.appointmentType === 'SPECIALIST') return true;
        try {
          if (a.comment && String(a.comment).trim().startsWith('{')) {
            return JSON.parse(a.comment).type === 'SPECIALIST_REFERRAL';
          }
        } catch {}
        return false;
      });
      setUpcomingBookings(specOnly);
    } catch {
      enqueueSnackbar('Failed to load Specialist Clinics Directory', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredClinics = useMemo(() => {
    if (deptFilter === 'ALL') return clinics;
    return clinics.filter((c) => c.department === deptFilter);
  }, [clinics, deptFilter]);

  const openCreateModal = () => {
    setEditingClinic({
      id: `clinic-custom-${Date.now()}`,
      code: 'SPEC-NEW',
      name: '',
      department: 'SURGERY',
      departmentLabel: 'Surgery Department (SOPD)',
      clinicDays: ['TUESDAY'],
      startTime: '09:00',
      endTime: '14:00',
      defaultDoctorId: '',
      defaultDoctorName: '',
      consultationFeeNgn: 5000,
      location: 'Specialist Outpatient Suite',
      active: true,
    });
    setEditOpen(true);
  };

  const openEditModal = (clinic: SpecialistClinicItem) => {
    setEditingClinic({ ...clinic, clinicDays: [...(clinic.clinicDays || [])] });
    setEditOpen(true);
  };

  const handleToggleDay = (day: string) => {
    if (!editingClinic) return;
    const exists = editingClinic.clinicDays.includes(day);
    const nextDays = exists
      ? editingClinic.clinicDays.filter((d) => d !== day)
      : [...editingClinic.clinicDays, day];
    setEditingClinic({ ...editingClinic, clinicDays: nextDays });
  };

  const handleSaveClinic = async () => {
    if (!editingClinic || !editingClinic.name.trim()) {
      enqueueSnackbar('Clinic name is required.', { variant: 'warning' });
      return;
    }
    if (editingClinic.clinicDays.length === 0) {
      enqueueSnackbar('Select at least one Clinic Day.', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const existsIdx = clinics.findIndex((c) => c.id === editingClinic.id);
      const nextList = existsIdx >= 0
        ? clinics.map((c, idx) => (idx === existsIdx ? editingClinic : c))
        : [...clinics, editingClinic];
      const res = await api.put('/appointments/specialist-clinics', { clinics: nextList });
      setClinics(res.data?.clinics || nextList);
      setEditOpen(false);
      enqueueSnackbar('Specialist Clinic schedule saved!', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save Specialist Clinic schedule', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (clinic: SpecialistClinicItem) => {
    const nextList = clinics.map((c) => (c.id === clinic.id ? { ...c, active: !c.active } : c));
    try {
      const res = await api.put('/appointments/specialist-clinics', { clinics: nextList });
      setClinics(res.data?.clinics || nextList);
    } catch {
      enqueueSnackbar('Failed to update clinic status', { variant: 'error' });
    }
  };

  const openAncReviewModal = (ref: any) => {
    setReviewRef(ref);
    setSpecBp(ref.specialistBp || '');
    setSpecDiagnosis(ref.specialistDiagnosis || ref.complicationType || '');
    setSpecAssessment(ref.specialistAssessment || '');
    setSpecManagementPlan(ref.managementPlan || '');
    setSpecDisposition(ref.disposition === 'EXTERNAL_REFERRAL' ? 'EXTERNAL_REFERRAL' : 'RETURN_TO_ANC');
    setSpecNextAncDate(ref.nextAncReturnDate || '');
    setSpecExternalHospital(ref.externalHospitalName || '');
    setSpecExternalReason(ref.externalReferralReason || '');
  };

  const handleSaveAncReview = async () => {
    if (!reviewRef) return;
    if (specDisposition === 'EXTERNAL_REFERRAL' && !specExternalHospital.trim()) {
      enqueueSnackbar('Please enter the Receiving External Hospital Name.', { variant: 'warning' });
      return;
    }
    setReviewSaving(true);
    try {
      const res = await api.post(`/maternity/specialist-referrals/${reviewRef.id}/review`, {
        specialistBp: specBp,
        specialistDiagnosis: specDiagnosis,
        specialistAssessment: specAssessment,
        managementPlan: specManagementPlan,
        disposition: specDisposition,
        nextAncReturnDate: specDisposition === 'RETURN_TO_ANC' ? specNextAncDate : '',
        externalHospitalName: specDisposition === 'EXTERNAL_REFERRAL' ? specExternalHospital.trim() : '',
        externalReferralReason: specDisposition === 'EXTERNAL_REFERRAL' ? specExternalReason.trim() : '',
      });
      enqueueSnackbar(res.data?.message || 'Specialist review saved!', { variant: 'success' });
      setReviewRef(null);
      loadData();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save specialist consultation', { variant: 'error' });
    } finally {
      setReviewSaving(false);
    }
  };

  const handlePrintExternalReferral = (ref: any) => {
    const hospital = specExternalHospital.trim() || ref.externalHospitalName || 'Receiving Tertiary Hospital';
    const reason = specExternalReason.trim() || ref.externalReferralReason || 'Tertiary obstetric specialist management';
    const diag = specDiagnosis || ref.specialistDiagnosis || ref.complicationType;
    const bp = specBp || ref.specialistBp || 'As documented';
    const assess = specAssessment || ref.specialistAssessment || ref.midwifeNotes || '—';
    const plan = specManagementPlan || ref.managementPlan || '—';
    openHospitalPrintPreview({
      title: `ANC External Referral Letter — ${ref.patientName}`,
      pdfFileName: `ANC_External_Referral_${ref.patientName.replace(/\s+/g, '_')}.pdf`,
      landscape: false,
      styles: `
        body { font-family: Arial, sans-serif; color: #0f172a; padding: 20px; }
        .hdr { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
        .hdr h2 { margin: 0; font-size: 18px; }
        .hdr p { margin: 4px 0 0; font-size: 12px; color: #475569; }
        .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 12px; }
        .lbl { font-weight: bold; font-size: 12px; color: #334155; text-transform: uppercase; margin-bottom: 4px; }
        .val { font-size: 13px; white-space: pre-wrap; }
        .sig { margin-top: 32px; display: flex; justify-content: space-between; font-size: 12px; }
      `,
      bodyHtml: `
        <div class="hdr">
          <h2>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA</h2>
          <p>OFFICIAL OBSTETRIC / SPECIALIST EXTERNAL REFERRAL LETTER</p>
        </div>
        <div class="box">
          <div class="lbl">Receiving Hospital</div>
          <div class="val"><strong>${hospital}</strong></div>
        </div>
        <div class="box">
          <div class="lbl">Patient &amp; Obstetric Summary</div>
          <div class="val">
            <strong>Mother Name:</strong> ${ref.patientName} &nbsp;|&nbsp; <strong>MRN:</strong> ${ref.patientNumber || '—'} &nbsp;|&nbsp; <strong>Gestational Age:</strong> ${ref.gestationalWeeks ? `${ref.gestationalWeeks} weeks` : '—'}<br/>
            <strong>Flagged Complication:</strong> ${ref.complicationType} (${ref.severity}) &nbsp;|&nbsp; <strong>Maternal BP / Vitals:</strong> ${bp}<br/>
            <strong>Date of Referral:</strong> ${new Date().toLocaleDateString('en-GB')}
          </div>
        </div>
        <div class="box">
          <div class="lbl">Confirmed Specialist Diagnosis</div>
          <div class="val">${diag}</div>
        </div>
        <div class="box">
          <div class="lbl">Clinical Assessment &amp; Examination Findings</div>
          <div class="val">${assess}</div>
        </div>
        <div class="box">
          <div class="lbl">Initial Stabilization &amp; Treatment Given</div>
          <div class="val">${plan}</div>
        </div>
        <div class="box">
          <div class="lbl">Reason for External Transfer</div>
          <div class="val">${reason}</div>
        </div>
        <div class="sig">
          <div>Referring Specialist: <strong>${ref.reviewedByName || 'Hospital Specialist Doctor'}</strong></div>
          <div>Signature &amp; Stamp: ____________________________</div>
        </div>
      `,
    });
  };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2.5, md: 3 }, maxWidth: 1440, mx: 'auto' }}>
      {/* Header Banner */}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2, sm: 3 },
          mb: 3,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          color: '#fff',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <LocalHospital sx={{ color: '#60a5fa' }} />
              <Typography variant="h5" fontWeight={900} sx={{ fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                Specialist Clinics &amp; Consultant Clinic Days
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: '#cbd5e1', mt: 0.5 }}>
              Configure Surgery (SOPD) &amp; Internal Medicine (MOPD) clinic days, assigned consultants, and view booked GP-to-Specialist referrals.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant="outlined"
              size="small"
              startIcon={<Refresh />}
              onClick={loadData}
              sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)', textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              Refresh
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<Add />}
              onClick={openCreateModal}
              sx={{ bgcolor: '#3b82f6', '&:hover': { bgcolor: '#2563eb' }, textTransform: 'none', fontWeight: 800, borderRadius: 2 }}
            >
              Add Specialist Clinic
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: 3, mb: 2.5 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: 1.5, borderBottom: '1px solid #e2e8f0' }}
        >
          <Tab label={`Specialist Clinics & Days (${clinics.length})`} sx={{ fontWeight: 800, textTransform: 'none' }} />
          <Tab label={`Booked Specialist Referrals (${upcomingBookings.length})`} sx={{ fontWeight: 800, textTransform: 'none' }} />
          <Tab
            label={`High-Risk ANC Referrals (${ancReferrals.filter((r) => r.status === 'PENDING_SPECIALIST').length} Pending)`}
            sx={{ fontWeight: 800, textTransform: 'none', color: ancReferrals.some((r) => r.status === 'PENDING_SPECIALIST') ? '#b91c1c' : undefined }}
          />
        </Tabs>

        {loading ? (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : tab === 0 ? (
          <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
            {/* Department Filter */}
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mb: 2.5 }}>
              <Chip
                label={`All Clinics (${clinics.length})`}
                color={deptFilter === 'ALL' ? 'primary' : 'default'}
                onClick={() => setDeptFilter('ALL')}
                sx={{ fontWeight: 700, cursor: 'pointer' }}
              />
              {DEPT_OPTIONS.map((d) => {
                const count = clinics.filter((c) => c.department === d.value).length;
                if (count === 0) return null;
                return (
                  <Chip
                    key={d.value}
                    label={`${d.label} (${count})`}
                    color={deptFilter === d.value ? 'primary' : 'default'}
                    variant={deptFilter === d.value ? 'filled' : 'outlined'}
                    onClick={() => setDeptFilter(d.value)}
                    sx={{ fontWeight: 700, cursor: 'pointer' }}
                  />
                );
              })}
            </Stack>

            <Grid container spacing={2}>
              {filteredClinics.map((c) => {
                const deptStyle = DEPT_OPTIONS.find((d) => d.value === c.department) || DEPT_OPTIONS[4];
                return (
                  <Grid item xs={12} sm={6} lg={4} key={c.id}>
                    <Card
                      variant="outlined"
                      sx={{
                        borderRadius: 3,
                        height: '100%',
                        opacity: c.active ? 1 : 0.6,
                        borderTop: `4px solid ${deptStyle.color}`,
                      }}
                    >
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                          <Box>
                            <Chip
                              label={c.departmentLabel}
                              size="small"
                              sx={{ bgcolor: deptStyle.bg, color: deptStyle.color, fontWeight: 800, fontSize: '0.68rem', mb: 0.75 }}
                            />
                            <Typography variant="subtitle1" fontWeight={900} color="#0f172a">
                              {c.name}
                            </Typography>
                          </Box>
                          <Stack direction="row" alignItems="center" spacing={0.25}>
                            <Switch size="small" checked={c.active} onChange={() => handleToggleActive(c)} />
                            <IconButton size="small" onClick={() => openEditModal(c)} title="Edit Clinic Schedule">
                              <Edit fontSize="small" />
                            </IconButton>
                          </Stack>
                        </Stack>

                        <Stack spacing={0.75} sx={{ mt: 1.5 }}>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap alignItems="center">
                            <CalendarMonth sx={{ fontSize: 16, color: '#475569' }} />
                            {c.clinicDays.map((day) => (
                              <Chip key={day} label={day.slice(0, 3)} size="small" color="primary" variant="outlined" sx={{ fontWeight: 800, fontSize: '0.7rem', height: 22 }} />
                            ))}
                          </Stack>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Schedule sx={{ fontSize: 15 }} /> {c.startTime} – {c.endTime} • Fee: ₦{Number(c.consultationFeeNgn || 0).toLocaleString()}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <LocationOn sx={{ fontSize: 15 }} /> {c.location || 'Specialist Outpatient Suite'}
                          </Typography>
                          <Typography variant="caption" fontWeight={700} color="#1e293b">
                            Consultant: {c.defaultDoctorName || 'Assigned Specialist'}
                          </Typography>
                          {c.nextClinicDates?.[0] && (
                            <Chip
                              label={`Next Clinic: ${c.nextClinicDates[0].label}`}
                              size="small"
                              sx={{ alignSelf: 'flex-start', mt: 0.5, bgcolor: '#ecfdf5', color: '#065f46', fontWeight: 800, fontSize: '0.72rem' }}
                            />
                          )}
                        </Stack>
                      </CardContent>
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          </Box>
        ) : tab === 1 ? (
          <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
            {upcomingBookings.length === 0 ? (
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                No upcoming Specialist Clinic referrals booked yet. Doctors can book them directly from OPD, Emergency, or IPD.
              </Alert>
            ) : (
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead sx={{ bgcolor: '#1e293b', '& .MuiTableCell-head': { color: '#ffffff !important', fontWeight: 800 } }}>
                    <TableRow>
                      <TableCell>Clinic Date</TableCell>
                      <TableCell>Patient &amp; MRN</TableCell>
                      <TableCell>Specialist Clinic</TableCell>
                      <TableCell>Consultant</TableCell>
                      <TableCell>Diagnosis / Reason</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {upcomingBookings
                      .filter((b) => {
                        if (deptFilter === 'ALL') return true;
                        let meta: any = {};
                        try {
                          if (b.comment && String(b.comment).trim().startsWith('{')) meta = JSON.parse(b.comment);
                        } catch {}
                        const hay = `${meta.department || ''} ${meta.clinicName || ''} ${b.serviceType || ''} ${meta.specialistDoctorName || ''}`.toUpperCase();
                        if (deptFilter === 'SURGERY') {
                          return hay.includes('SURG') || hay.includes('ORTHO') || hay.includes('UROL') || hay.includes('NEUROSURG') || hay.includes('SOPD') || hay.includes('ENT');
                        }
                        if (deptFilter === 'INTERNAL_MEDICINE') {
                          return hay.includes('MEDIC') || hay.includes('MOPD') || hay.includes('CARDIO') || hay.includes('NEUROLOG') || hay.includes('ENDOCRIN') || hay.includes('NEPHRO') || hay.includes('PHYSICIAN');
                        }
                        return hay.includes(deptFilter);
                      })
                      .map((b) => {
                      let meta: any = {};
                      try {
                        if (b.comment && String(b.comment).trim().startsWith('{')) meta = JSON.parse(b.comment);
                      } catch {}
                      const patName = b.patient ? `${b.patient.firstName} ${b.patient.lastName}` : 'Patient';
                      const mrn = b.patient?.patientNumber || '';
                      return (
                        <TableRow key={b.id} hover>
                          <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {new Date(b.start).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" fontWeight={800}>{patName}</Typography>
                            <Typography variant="caption" color="text.secondary">{mrn}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip label={meta.clinicName || b.serviceType || 'Specialist Clinic'} size="small" color="primary" sx={{ fontWeight: 700 }} />
                          </TableCell>
                          <TableCell>{b.staff ? `Dr. ${b.staff.firstName} ${b.staff.lastName}` : meta.specialistDoctorName || 'Consultant'}</TableCell>
                          <TableCell>{meta.diagnosis || b.reasonText || '—'}</TableCell>
                          <TableCell>
                            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                              <Chip
                                label={b.status}
                                size="small"
                                color={b.status === 'ARRIVED' || b.status === 'CHECKED_IN' ? 'success' : 'warning'}
                                sx={{ fontWeight: 800 }}
                              />
                              {b.patientId && (
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() => navigate(`/opd?patientId=${encodeURIComponent(b.patientId)}`)}
                                  sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.7rem', py: 0.2 }}
                                >
                                  Open OPD
                                </Button>
                              )}
                            </Stack>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        ) : (
          <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
            <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
              <strong>Midwife-to-Specialist High-Risk ANC Escalations:</strong> Review flagged ANC mothers (e.g., Pre-Eclampsia, GDM, Severe Anemia), document specialist findings, and either <strong>manage in-house &amp; return to ANC</strong> or <strong>refer externally</strong> (which automatically ends the active ANC cycle in this hospital).
            </Alert>
            {ancReferrals.length === 0 ? (
              <Alert severity="success" sx={{ borderRadius: 2 }}>
                No high-risk ANC referrals from Midwives at this time.
              </Alert>
            ) : (
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead sx={{ bgcolor: '#1e293b', '& .MuiTableCell-head': { color: '#ffffff !important', fontWeight: 800 } }}>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell>Mother &amp; MRN</TableCell>
                      <TableCell>Complication &amp; Severity</TableCell>
                      <TableCell>Target Clinic</TableCell>
                      <TableCell>Referred By</TableCell>
                      <TableCell>Status &amp; Disposition</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {ancReferrals.map((ref) => (
                      <TableRow key={ref.id} hover>
                        <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                          {new Date(ref.createdAt).toLocaleDateString('en-GB')}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={800}>{ref.patientName}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {ref.patientNumber || '—'}{ref.gestationalWeeks ? ` • GA: ${ref.gestationalWeeks}w` : ''}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{ref.complicationType}</Typography>
                          <Chip
                            size="small"
                            label={ref.severity}
                            color={ref.severity === 'SEVERE' || ref.severity === 'LIFE_THREATENING' ? 'error' : 'warning'}
                            sx={{ fontWeight: 800, height: 20, fontSize: '0.68rem', mt: 0.25 }}
                          />
                        </TableCell>
                        <TableCell>{ref.targetClinicName}</TableCell>
                        <TableCell>{ref.referredByName}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={
                              ref.status === 'REFERRED_EXTERNALLY'
                                ? `External → ${ref.externalHospitalName}`
                                : ref.status === 'RETURNED_TO_ANC'
                                ? `Returned to ANC${ref.nextAncReturnDate ? ` (${ref.nextAncReturnDate})` : ''}`
                                : 'Pending Specialist'
                            }
                            color={
                              ref.status === 'REFERRED_EXTERNALLY'
                                ? 'error'
                                : ref.status === 'RETURNED_TO_ANC'
                                ? 'success'
                                : 'warning'
                            }
                            sx={{ fontWeight: 800 }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                            <Button
                              size="small"
                              variant={ref.status === 'PENDING_SPECIALIST' ? 'contained' : 'outlined'}
                              color={ref.status === 'PENDING_SPECIALIST' ? 'primary' : 'inherit'}
                              onClick={() => openAncReviewModal(ref)}
                              sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.72rem' }}
                            >
                              {ref.status === 'PENDING_SPECIALIST' ? 'Review & Decide' : 'View / Update'}
                            </Button>
                            {ref.status === 'REFERRED_EXTERNALLY' && (
                              <IconButton size="small" color="primary" title="Print Official External Referral Letter" onClick={() => handlePrintExternalReferral(ref)}>
                                <Print fontSize="small" />
                              </IconButton>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
      </Paper>

      {/* Specialist High-Risk ANC Consultation & Disposition Dialog */}
      <Dialog open={Boolean(reviewRef)} onClose={() => setReviewRef(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#581c87', color: '#fff' }}>
          🩺 Specialist High-Risk ANC Consultation &amp; Disposition
        </DialogTitle>
        <DialogContent dividers>
          {reviewRef && (
            <Stack spacing={2.25}>
              <Paper variant="outlined" sx={{ p: 1.5, bgcolor: '#faf5ff', borderColor: '#d8b4fe', borderRadius: 2 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={900} color="#581c87">
                      {reviewRef.patientName} ({reviewRef.patientNumber || 'ANC Mother'})
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      <strong>Complication:</strong> {reviewRef.complicationType} ({reviewRef.severity}) • <strong>GA:</strong> {reviewRef.gestationalWeeks ? `${reviewRef.gestationalWeeks} weeks` : 'Not specified'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      <strong>Referred by:</strong> {reviewRef.referredByName} → {reviewRef.targetClinicName}
                    </Typography>
                  </Box>
                </Stack>
                {reviewRef.midwifeNotes && (
                  <Typography variant="body2" sx={{ mt: 1, p: 1, bgcolor: '#fff', borderRadius: 1, border: '1px solid #e9d5ff' }}>
                    <strong>Midwife Notes:</strong> {reviewRef.midwifeNotes}
                  </Typography>
                )}
              </Paper>

              <Grid container spacing={2}>
                <Grid item xs={12} sm={5}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Maternal BP / Vitals / FHR"
                    value={specBp}
                    onChange={(e) => setSpecBp(e.target.value)}
                    placeholder="e.g. BP 160/105 mmHg, PR 96, FHR 144 bpm, Prot +3"
                  />
                </Grid>
                <Grid item xs={12} sm={7}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Confirmed Specialist Diagnosis *"
                    value={specDiagnosis}
                    onChange={(e) => setSpecDiagnosis(e.target.value)}
                    placeholder="e.g. Severe Pre-Eclampsia at 34 weeks gestation"
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    rows={3}
                    size="small"
                    label="Specialist Clinical Assessment &amp; Obstetric Findings *"
                    value={specAssessment}
                    onChange={(e) => setSpecAssessment(e.target.value)}
                    placeholder="Document physical exam, reflexes/clonus, fundal height, fetal heart rate/movements, ultrasound/lab findings..."
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    rows={3}
                    size="small"
                    label="Management Plan, Medications &amp; Monitoring *"
                    value={specManagementPlan}
                    onChange={(e) => setSpecManagementPlan(e.target.value)}
                    placeholder="e.g. Commence IV Hydralazine / Oral Nifedipine 20mg BD, MgSO4 Pritchard loading dose, Dexamethasone 6mg 12-hourly x4, serial BP & urine output monitoring..."
                  />
                </Grid>
              </Grid>

              <FormControl fullWidth size="small">
                <InputLabel>Specialist Disposition Decision *</InputLabel>
                <Select
                  label="Specialist Disposition Decision *"
                  value={specDisposition}
                  onChange={(e) => setSpecDisposition(e.target.value as 'RETURN_TO_ANC' | 'EXTERNAL_REFERRAL')}
                >
                  <MenuItem value="RETURN_TO_ANC">
                    ✅ Manage In-House &amp; Return Patient to ANC Unit on Next Appointment
                  </MenuItem>
                  <MenuItem value="EXTERNAL_REFERRAL">
                    🏥 Refer to External Hospital (Automatically Ends Active ANC Cycle Here)
                  </MenuItem>
                </Select>
              </FormControl>

              {specDisposition === 'RETURN_TO_ANC' ? (
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label="Next Scheduled ANC Return Date"
                  InputLabelProps={{ shrink: true }}
                  value={specNextAncDate}
                  onChange={(e) => setSpecNextAncDate(e.target.value)}
                  helperText="The ANC Midwife will see your clinical assessment, management plan, and this return date directly on the mother's ANC workspace."
                />
              ) : (
                <Stack spacing={1.5}>
                  <Alert severity="error" sx={{ borderRadius: 2 }}>
                    <strong>Notice:</strong> Referring this mother to an external hospital will <strong>automatically close/end her active ANC pregnancy cycle</strong> at Faith Foundation Mission Hospital.
                  </Alert>
                  <TextField
                    fullWidth
                    size="small"
                    required
                    label="Receiving External Hospital Name *"
                    value={specExternalHospital}
                    onChange={(e) => setSpecExternalHospital(e.target.value)}
                    placeholder="e.g. University of Nigeria Teaching Hospital (UNTH), Ituku-Ozalla"
                  />
                  <TextField
                    fullWidth
                    multiline
                    rows={2}
                    size="small"
                    label="Clinical Reason for External Hospital Transfer *"
                    value={specExternalReason}
                    onChange={(e) => setSpecExternalReason(e.target.value)}
                    placeholder="e.g. Requires tertiary NICU / ICU monitoring and urgent obstetric specialist surgical intervention."
                  />
                </Stack>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
          <Box>
            {reviewRef && specDisposition === 'EXTERNAL_REFERRAL' && (
              <Button
                variant="outlined"
                startIcon={<Print />}
                onClick={() => handlePrintExternalReferral(reviewRef)}
                sx={{ fontWeight: 700, textTransform: 'none' }}
              >
                Print External Referral Letter
              </Button>
            )}
          </Box>
          <Stack direction="row" spacing={1}>
            <Button onClick={() => setReviewRef(null)}>Cancel</Button>
            <Button
              variant="contained"
              color={specDisposition === 'EXTERNAL_REFERRAL' ? 'error' : 'success'}
              disabled={reviewSaving}
              onClick={handleSaveAncReview}
              sx={{ fontWeight: 800 }}
            >
              {reviewSaving
                ? 'Saving...'
                : specDisposition === 'EXTERNAL_REFERRAL'
                ? 'Confirm External Referral & End ANC Cycle'
                : 'Save Consultation & Return to ANC'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* Edit / Create Specialist Clinic Dialog */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#0f172a', color: '#fff' }}>
          {editingClinic && clinics.some((c) => c.id === editingClinic.id) ? 'Edit Specialist Clinic Schedule' : 'Add Specialist Clinic'}
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          {editingClinic && (
            <Stack spacing={2}>
              <TextField
                label="Specialist Clinic Name *"
                size="small"
                fullWidth
                value={editingClinic.name}
                onChange={(e) => setEditingClinic({ ...editingClinic, name: e.target.value })}
                placeholder="e.g. Orthopedic Surgery Clinic"
              />
              <Grid container spacing={1.5}>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Department</InputLabel>
                    <Select
                      label="Department"
                      value={editingClinic.department}
                      onChange={(e) => {
                        const dep = DEPT_OPTIONS.find((d) => d.value === e.target.value);
                        setEditingClinic({
                          ...editingClinic,
                          department: e.target.value,
                          departmentLabel: dep?.label || 'Specialist Clinic',
                        });
                      }}
                    >
                      {DEPT_OPTIONS.map((d) => (
                        <MenuItem key={d.value} value={d.value}>{d.label}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Consultation Fee (₦)"
                    type="number"
                    size="small"
                    fullWidth
                    value={editingClinic.consultationFeeNgn}
                    onChange={(e) => setEditingClinic({ ...editingClinic, consultationFeeNgn: Number(e.target.value || 0) })}
                  />
                </Grid>
              </Grid>

              <Box>
                <Typography variant="caption" fontWeight={800} color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                  Official Clinic Days *
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {ALL_DAYS.map((day) => {
                    const selected = editingClinic.clinicDays.includes(day);
                    return (
                      <Chip
                        key={day}
                        label={day.slice(0, 3)}
                        color={selected ? 'primary' : 'default'}
                        variant={selected ? 'filled' : 'outlined'}
                        onClick={() => handleToggleDay(day)}
                        sx={{ fontWeight: 800, cursor: 'pointer' }}
                      />
                    );
                  })}
                </Stack>
              </Box>

              <Grid container spacing={1.5}>
                <Grid item xs={6}>
                  <TextField
                    label="Start Time"
                    type="time"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={editingClinic.startTime}
                    onChange={(e) => setEditingClinic({ ...editingClinic, startTime: e.target.value })}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    label="End Time"
                    type="time"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={editingClinic.endTime}
                    onChange={(e) => setEditingClinic({ ...editingClinic, endTime: e.target.value })}
                  />
                </Grid>
              </Grid>

              <FormControl fullWidth size="small">
                <InputLabel>Default Assigned Consultant</InputLabel>
                <Select
                  label="Default Assigned Consultant"
                  value={editingClinic.defaultDoctorId || ''}
                  onChange={(e) => {
                    const doc = doctors.find((d) => d.id === e.target.value);
                    setEditingClinic({
                      ...editingClinic,
                      defaultDoctorId: e.target.value || null,
                      defaultDoctorName: doc ? doc.fullName : editingClinic.defaultDoctorName,
                    });
                  }}
                >
                  <MenuItem value=""><em>Use Custom Title / Any Consultant on Duty</em></MenuItem>
                  {doctors.map((doc) => (
                    <MenuItem key={doc.id} value={doc.id}>
                      {doc.fullName} — {doc.specialization || doc.designation}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <TextField
                label="Display Consultant Title / Name"
                size="small"
                fullWidth
                value={editingClinic.defaultDoctorName || ''}
                onChange={(e) => setEditingClinic({ ...editingClinic, defaultDoctorName: e.target.value })}
                placeholder="e.g. Consultant Orthopedic Surgeon"
              />

              <TextField
                label="Clinic Location / Room"
                size="small"
                fullWidth
                value={editingClinic.location || ''}
                onChange={(e) => setEditingClinic({ ...editingClinic, location: e.target.value })}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setEditOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveClinic} disabled={saving} sx={{ fontWeight: 800 }}>
            {saving ? 'Saving...' : 'Save Clinic Schedule'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SpecialistClinicsDirectory;
