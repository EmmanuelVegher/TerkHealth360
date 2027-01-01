import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  CalendarMonth,
  CheckCircle,
  LocalHospital,
  Print,
  Schedule,
  WarningAmber,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';
import TerminologyAutocomplete, { resolveDiagnosisFromDictionary } from './TerminologyAutocomplete';

export interface SpecialistClinicItem {
  id: string;
  code: string;
  name: string;
  department: string;
  departmentLabel: string;
  clinicDays: string[];
  startTime: string;
  endTime: string;
  defaultDoctorId?: string | null;
  defaultDoctorName?: string | null;
  consultationFeeNgn: number;
  location?: string;
  active: boolean;
  nextClinicDates?: Array<{ date: string; dayName: string; label: string }>;
}

interface DoctorOption {
  id: string;
  fullName: string;
  designation: string;
  specialization: string;
  department: string;
}

export interface SpecialistReferralPatient {
  id: string;
  mrn?: string;
  name: string;
  diagnosis?: string;
  soapSummary?: string;
  sourceUnit?: string;
}

interface SpecialistReferralModalProps {
  open: boolean;
  onClose: () => void;
  patient: SpecialistReferralPatient | null;
  onBooked?: (appointment: any) => void;
}

const DAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export const SpecialistReferralModal: React.FC<SpecialistReferralModalProps> = ({
  open,
  onClose,
  patient,
  onBooked,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clinics, setClinics] = useState<SpecialistClinicItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);

  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [selectedClinicId, setSelectedClinicId] = useState<string>('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [appointmentDate, setAppointmentDate] = useState<string>('');
  const [appointmentTime, setAppointmentTime] = useState<string>('09:00');
  const [urgency, setUrgency] = useState<string>('ROUTINE');
  const [diagnosis, setDiagnosis] = useState<string>('');
  const [clinicalNotes, setClinicalNotes] = useState<string>('');
  const [bookedResult, setBookedResult] = useState<any | null>(null);

  useEffect(() => {
    if (!open) return;
    setBookedResult(null);
    setDiagnosis(patient?.diagnosis || '');
    if (patient?.diagnosis) {
      resolveDiagnosisFromDictionary(patient.diagnosis).then((canonical) => {
        if (canonical) setDiagnosis(canonical);
      }).catch(() => {});
    }
    setClinicalNotes(patient?.soapSummary || '');
    setUrgency('ROUTINE');
    setDeptFilter('ALL');

    let active = true;
    setLoading(true);
    api
      .get('/appointments/specialist-clinics')
      .then((res) => {
        if (!active) return;
        const list: SpecialistClinicItem[] = (res.data?.clinics || []).filter((c: SpecialistClinicItem) => c.active !== false);
        setClinics(list);
        setDoctors(res.data?.doctors || []);
        if (list.length > 0) {
          const first = list[0];
          setSelectedClinicId(first.id);
          setAppointmentDate(first.nextClinicDates?.[0]?.date || new Date().toISOString().split('T')[0]);
          setAppointmentTime(first.startTime || '09:00');
          setSelectedDoctorId(first.defaultDoctorId || '');
        }
      })
      .catch(() => {
        enqueueSnackbar('Could not load Specialist Clinics directory', { variant: 'error' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, patient, enqueueSnackbar]);

  const filteredClinics = useMemo(() => {
    if (deptFilter === 'ALL') return clinics;
    return clinics.filter((c) => c.department === deptFilter);
  }, [clinics, deptFilter]);

  const selectedClinic = useMemo(
    () => clinics.find((c) => c.id === selectedClinicId) || null,
    [clinics, selectedClinicId]
  );

  const handleSelectClinic = (clinicId: string) => {
    setSelectedClinicId(clinicId);
    const c = clinics.find((x) => x.id === clinicId);
    if (c) {
      if (c.nextClinicDates && c.nextClinicDates.length > 0) {
        setAppointmentDate(c.nextClinicDates[0].date);
      }
      setAppointmentTime(c.startTime || '09:00');
      setSelectedDoctorId(c.defaultDoctorId || '');
    }
  };

  const selectedDayName = useMemo(() => {
    if (!appointmentDate) return '';
    const d = new Date(`${appointmentDate}T09:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    return DAY_NAMES[d.getDay()];
  }, [appointmentDate]);

  const isNonClinicDay = useMemo(() => {
    if (!selectedClinic || !selectedDayName || !selectedClinic.clinicDays?.length) return false;
    return !selectedClinic.clinicDays.map((d) => d.toUpperCase()).includes(selectedDayName);
  }, [selectedClinic, selectedDayName]);

  const handleSubmit = async () => {
    if (!patient?.id || !selectedClinic || !appointmentDate) {
      enqueueSnackbar('Please select a Specialist Clinic and Appointment Date.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const matchedDoc = doctors.find((d) => d.id === selectedDoctorId);
      const res = await api.post('/appointments/specialist-referral', {
        patientId: patient.id,
        clinicId: selectedClinic.id,
        clinicName: selectedClinic.name,
        departmentLabel: selectedClinic.departmentLabel,
        staffId: selectedDoctorId || null,
        specialistDoctorName: matchedDoc?.fullName || selectedClinic.defaultDoctorName || 'Specialist Consultant',
        appointmentDate,
        appointmentTime,
        diagnosis: diagnosis.trim(),
        clinicalNotes: clinicalNotes.trim(),
        urgency,
      });
      const created = res.data?.appointment;
      setBookedResult(created);
      enqueueSnackbar(`Booked ${patient.name} for ${selectedClinic.name} on ${appointmentDate}!`, { variant: 'success' });
      if (onBooked) onBooked(created);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to book Specialist Clinic appointment', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintSlip = () => {
    if (!bookedResult || !patient || !selectedClinic) return;
    const meta = bookedResult.referralMeta || {};
    const dt = new Date(bookedResult.start);
    const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    const timeStr = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const origin = window.location.origin;

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; max-width: 720px; margin: 0 auto; border: 2px solid #1e3a8a; border-radius: 10px; padding: 24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #1e3a8a; padding-bottom:12px; margin-bottom:16px;">
          <img src="${origin}/faith-logo-left.png" style="height:56px;" onerror="this.style.display='none'" />
          <div style="text-align:center;">
            <div style="font-size:16px; font-weight:900; color:#1e3a8a;">FAITH FOUNDATION MISSION HOSPITAL, NSUKKA</div>
            <div style="font-size:11px; color:#475569;">20 Ogurugu Road, Odenigbo, Nsukka, Enugu State</div>
            <div style="font-size:13px; font-weight:800; color:#0f172a; margin-top:4px; letter-spacing:0.5px;">SPECIALIST CLINIC APPOINTMENT SLIP</div>
          </div>
          <img src="${origin}/faith-logo-right.png" style="height:56px;" onerror="this.style.display='none'" />
        </div>
        <table style="width:100%; border-collapse:collapse; font-size:13px; margin-bottom:14px;">
          <tr><td style="padding:6px; font-weight:700; width:35%; background:#f8fafc; border:1px solid #cbd5e1;">Appointment Ref #</td><td style="padding:6px; border:1px solid #cbd5e1; font-weight:800;">${bookedResult.appointmentNumber || 'SPEC-REF'}</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Patient Name &amp; MRN</td><td style="padding:6px; border:1px solid #cbd5e1;"><strong>${patient.name}</strong> (${patient.mrn || 'N/A'})</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Specialist Clinic</td><td style="padding:6px; border:1px solid #cbd5e1; font-weight:800; color:#1e3a8a;">${meta.clinicName || selectedClinic.name} (${meta.departmentLabel || selectedClinic.departmentLabel})</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Specialist Doctor</td><td style="padding:6px; border:1px solid #cbd5e1;">${meta.specialistDoctorName || selectedClinic.defaultDoctorName || 'Assigned Consultant'}</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Clinic Date &amp; Time</td><td style="padding:6px; border:1px solid #cbd5e1; font-weight:800; color:#b91c1c;">${dateStr} at ${timeStr}</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Clinic Location</td><td style="padding:6px; border:1px solid #cbd5e1;">${meta.location || selectedClinic.location || 'Specialist Outpatient Suite'}</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Referred By</td><td style="padding:6px; border:1px solid #cbd5e1;">${meta.referringDoctorName || 'Referring Doctor'}</td></tr>
          <tr><td style="padding:6px; font-weight:700; background:#f8fafc; border:1px solid #cbd5e1;">Working Diagnosis</td><td style="padding:6px; border:1px solid #cbd5e1;">${meta.diagnosis || diagnosis || 'Specialist Evaluation'}</td></tr>
        </table>
        <div style="font-size:12px; background:#eff6ff; border:1px solid #bfdbfe; padding:10px 12px; border-radius:6px; color:#1e3a8a;">
          <strong>Patient Instructions:</strong> Please present this slip at the <strong>Medical Records Desk</strong> on your appointment date by <strong>8:30 AM</strong> for priority Specialist Clinic check-in.
        </div>
      </div>
    `;
    openHospitalPrintPreview({
      title: `Specialist Appointment Slip — ${patient.name}`,
      pdfFileName: `Specialist_Appointment_${patient.name}`,
      styles: '',
      bodyHtml: html,
    });
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ bgcolor: '#1e3a8a', color: '#fff', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 1 }}>
        <LocalHospital /> Refer &amp; Book Specialist Clinic Appointment
      </DialogTitle>
      <DialogContent sx={{ mt: 2 }}>
        {loading ? (
          <Box sx={{ py: 5, textAlign: 'center' }}>
            <CircularProgress />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Loading Specialist Clinics &amp; Clinic Days...
            </Typography>
          </Box>
        ) : bookedResult ? (
          <Stack spacing={2} sx={{ py: 1 }}>
            <Alert icon={<CheckCircle />} severity="success" sx={{ borderRadius: 2 }}>
              <strong>Specialist Appointment Booked!</strong> Medical Records will automatically see an alert when{' '}
              <strong>{patient?.name}</strong> returns to check in for <strong>{selectedClinic?.name}</strong>.
            </Alert>
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <Grid container spacing={1.5}>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">Reference #</Typography>
                  <Typography variant="body2" fontWeight={800}>{bookedResult.appointmentNumber}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">Specialist Clinic</Typography>
                  <Typography variant="body2" fontWeight={800} color="primary.main">{selectedClinic?.name}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">Scheduled Clinic Day</Typography>
                  <Typography variant="body2" fontWeight={800}>
                    {new Date(bookedResult.start).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} • {appointmentTime}
                  </Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">Assigned Consultant</Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {bookedResult.referralMeta?.specialistDoctorName || selectedClinic?.defaultDoctorName}
                  </Typography>
                </Grid>
              </Grid>
            </Box>
            <Button
              variant="contained"
              startIcon={<Print />}
              onClick={handlePrintSlip}
              sx={{ alignSelf: 'flex-start', borderRadius: 2, fontWeight: 800, textTransform: 'none', bgcolor: '#0f172a' }}
            >
              Print / Save Patient Appointment Slip (PDF)
            </Button>
          </Stack>
        ) : (
          <Stack spacing={2.25}>
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#eff6ff', border: '1px solid #bfdbfe' }}>
              <Typography variant="subtitle2" fontWeight={800} color="#1e3a8a">
                Patient: {patient?.name || 'Selected Patient'} {patient?.mrn ? `(${patient.mrn})` : ''}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Select the target Specialist Clinic (Surgery / Internal Medicine / OB-GYN / Paediatrics). Next official clinic dates are automatically suggested.
              </Typography>
            </Box>

            {/* Department quick filter pills */}
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              {[
                { key: 'ALL', label: 'All Departments' },
                { key: 'SURGERY', label: 'Surgery (SOPD)' },
                { key: 'INTERNAL_MEDICINE', label: 'Internal Medicine (MOPD)' },
                { key: 'OBGYN', label: 'OB-GYN' },
                { key: 'PAEDIATRICS', label: 'Paediatrics' },
              ].map((d) => (
                <Chip
                  key={d.key}
                  label={d.label}
                  size="small"
                  color={deptFilter === d.key ? 'primary' : 'default'}
                  variant={deptFilter === d.key ? 'filled' : 'outlined'}
                  onClick={() => {
                    setDeptFilter(d.key);
                    const nextList = d.key === 'ALL' ? clinics : clinics.filter((c) => c.department === d.key);
                    if (nextList.length > 0 && !nextList.some((c) => c.id === selectedClinicId)) {
                      handleSelectClinic(nextList[0].id);
                    }
                  }}
                  sx={{ fontWeight: 700, cursor: 'pointer' }}
                />
              ))}
            </Stack>

            <Grid container spacing={2}>
              <Grid item xs={12} sm={7}>
                <FormControl fullWidth size="small">
                  <InputLabel>Specialist Clinic *</InputLabel>
                  <Select
                    label="Specialist Clinic *"
                    value={selectedClinicId}
                    onChange={(e) => handleSelectClinic(e.target.value)}
                  >
                    {filteredClinics.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        <Box>
                          <Typography variant="body2" fontWeight={700}>{c.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {c.departmentLabel} • Days: {c.clinicDays.map((d) => d.slice(0, 3)).join(', ')} ({c.startTime}–{c.endTime})
                          </Typography>
                        </Box>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid item xs={12} sm={5}>
                <FormControl fullWidth size="small">
                  <InputLabel>Specific Consultant (Optional)</InputLabel>
                  <Select
                    label="Specific Consultant (Optional)"
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                  >
                    <MenuItem value="">
                      <em>{selectedClinic?.defaultDoctorName || 'Any Specialist on Duty'}</em>
                    </MenuItem>
                    {doctors.map((doc) => (
                      <MenuItem key={doc.id} value={doc.id}>
                        {doc.fullName} — {doc.specialization || doc.designation}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            {/* Next Official Clinic Dates Quick-Pick Chips */}
            {selectedClinic && (
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap">
                  <CalendarMonth sx={{ fontSize: 18, color: '#1e3a8a' }} />
                  <Typography variant="caption" fontWeight={800} color="#1e3a8a">
                    Official {selectedClinic.name} Days ({selectedClinic.clinicDays.join(', ')} • {selectedClinic.startTime}–{selectedClinic.endTime}):
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {(selectedClinic.nextClinicDates || []).map((slot) => (
                    <Chip
                      key={slot.date}
                      label={slot.label}
                      size="small"
                      icon={<Schedule sx={{ fontSize: 14 }} />}
                      color={appointmentDate === slot.date ? 'primary' : 'default'}
                      variant={appointmentDate === slot.date ? 'filled' : 'outlined'}
                      onClick={() => setAppointmentDate(slot.date)}
                      sx={{ fontWeight: 700, cursor: 'pointer' }}
                    />
                  ))}
                </Stack>
              </Box>
            )}

            <Grid container spacing={2}>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Appointment Date *"
                  type="date"
                  size="small"
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  value={appointmentDate}
                  onChange={(e) => setAppointmentDate(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Clinic Time"
                  type="time"
                  size="small"
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  value={appointmentTime}
                  onChange={(e) => setAppointmentTime(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <FormControl fullWidth size="small">
                  <InputLabel>Referral Priority</InputLabel>
                  <Select label="Referral Priority" value={urgency} onChange={(e) => setUrgency(e.target.value)}>
                    <MenuItem value="ROUTINE">Routine Clinic Day</MenuItem>
                    <MenuItem value="URGENT">Urgent (Next Clinic Day)</MenuItem>
                    <MenuItem value="POST_OP_REVIEW">Post-Op / Ward Follow-Up</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            {isNonClinicDay && (
              <Alert severity="warning" icon={<WarningAmber />} sx={{ borderRadius: 2 }}>
                <strong>Non-Clinic Day Notice:</strong> {appointmentDate} is a <strong>{selectedDayName}</strong>, whereas{' '}
                <strong>{selectedClinic?.name}</strong> officially holds on{' '}
                <strong>{selectedClinic?.clinicDays.join(', ')}</strong>. You may pick one of the highlighted official clinic dates above or proceed if a special review was arranged.
              </Alert>
            )}

            <Divider />

            <TerminologyAutocomplete
              system="ICD10"
              label="Working Diagnosis / Reason for Specialist Referral (ICD-10 Data Dictionary) *"
              placeholder="Search ICD-10 / ICD-11 diagnosis (or type custom if not listed)..."
              value={diagnosis}
              size="small"
              onChange={(code, display, concept) => {
                const cleanCode = concept?.code || (typeof code === 'string' && !code.includes('—') ? code : '');
                const cleanDisplay = concept?.display || display || code || '';
                if (cleanCode && cleanDisplay && !cleanDisplay.includes(cleanCode)) {
                  setDiagnosis(`${cleanDisplay} [${cleanCode}]`);
                } else {
                  setDiagnosis(cleanDisplay);
                }
              }}
              fullWidth
            />

            <TextField
              label="Clinical Summary & Notes for Specialist Consultant"
              multiline
              rows={3}
              fullWidth
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              placeholder="Include key SOAP findings, labs/imaging already done, and specific question for the Specialist..."
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>
          {bookedResult ? 'Close' : 'Cancel'}
        </Button>
        {!bookedResult && (
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={submitting || !selectedClinicId || !appointmentDate}
            sx={{ fontWeight: 800, bgcolor: '#1e3a8a', '&:hover': { bgcolor: '#1e40af' }, borderRadius: 2 }}
          >
            {submitting ? 'Booking...' : 'Confirm Specialist Clinic Referral'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
