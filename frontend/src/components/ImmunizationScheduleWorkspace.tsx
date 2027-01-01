import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CalendarMonth,
  CheckCircle,
  EventAvailable,
  MonitorWeight,
  Save,
  Settings as SettingsIcon,
  Vaccines,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';

// Official Nigerian NPHCDA Vaccination Schedule Matrix (Exact replica of National Child Immunization Card)
const MILESTONES = [
  { key: 'Birth', label: 'Birth', offsetDays: 0 },
  { key: '6w', label: '6w', offsetDays: 42 },
  { key: '10w', label: '10w', offsetDays: 70 },
  { key: '14w', label: '14w', offsetDays: 98 },
  { key: '6m', label: '6m', offsetDays: 183 },
  { key: '9m', label: '9m', offsetDays: 274 },
  { key: '12m', label: '12m', offsetDays: 365 },
  { key: '15m', label: '15m', offsetDays: 456 },
] as const;

type MilestoneKey = (typeof MILESTONES)[number]['key'];

interface AntigenRow {
  antigen: string;
  schedule: Partial<Record<MilestoneKey, string>>;
}

const VACCINATION_SCHEDULE: AntigenRow[] = [
  { antigen: 'BCG', schedule: { Birth: '✓' } },
  { antigen: 'HepB', schedule: { Birth: '✓' } },
  { antigen: 'OPV', schedule: { Birth: '0', '6w': '1', '10w': '2', '14w': '3' } },
  { antigen: 'PENTA', schedule: { '6w': '1', '10w': '2', '14w': '3' } },
  { antigen: 'PCV', schedule: { '6w': '1', '10w': '2', '14w': '3' } },
  { antigen: 'ROTA', schedule: { '6w': '1', '10w': '2', '14w': '3' } },
  { antigen: 'IPV', schedule: { '6w': '1', '14w': '2' } },
  { antigen: 'Measles', schedule: { '9m': '1', '15m': '2' } },
  { antigen: 'Vitamin A', schedule: { '6m': '1', '12m': '2' } },
  { antigen: 'Yellow Fever', schedule: { '9m': '✓' } },
  { antigen: 'Meningitis', schedule: { '9m': '✓' } },
];

const WEEKDAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function snapToNextClinicDay(targetDate: Date, clinicDays: string[]): Date {
  const allowedIndices = clinicDays
    .map((d) => WEEKDAY_INDEX[d])
    .filter((n) => typeof n === 'number');
  if (allowedIndices.length === 0) return targetDate;

  const candidate = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  // Ensure we don't suggest a date in the past
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (candidate < todayStart) {
    candidate.setTime(todayStart.getTime());
    candidate.setDate(candidate.getDate() + 1);
  }

  for (let i = 0; i < 14; i++) {
    if (allowedIndices.includes(candidate.getDay())) {
      return candidate;
    }
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReadableDate(iso: string): string {
  try {
    const dt = new Date(`${iso}T12:00:00`);
    return dt.toLocaleDateString('en-NG', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

interface Props {
  patientId: string;
  onRecordSaved?: () => void;
}

export const ImmunizationScheduleWorkspace: React.FC<Props> = ({ patientId, onRecordSaved }) => {
  const nav = useNavigate();
  const { enqueueSnackbar } = useSnackbar();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cardData, setCardData] = useState<any>(null);
  const [clinicDays, setClinicDays] = useState<string[]>(['Tuesday', 'Thursday']);
  const [clinicTime, setClinicTime] = useState<string>('09:00');
  const [weights, setWeights] = useState<any[]>([]);

  // Map of `${antigen}__${milestone}` -> { givenDate, batchNumber, givenBy }
  const [savedDoses, setSavedDoses] = useState<Record<string, { givenDate: string; batchNumber?: string; givenBy?: string }>>({});
  const [tickedDoses, setTickedDoses] = useState<Record<string, { givenDate: string; batchNumber?: string; givenBy?: string }>>({});

  // Visit & Weight fields
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [muacCm, setMuacCm] = useState('');
  const [weightMilestone, setWeightMilestone] = useState<string>('Birth');
  const [weightNotes, setWeightNotes] = useState('');

  // Next Appointment fields
  const [nextAppointmentDate, setNextAppointmentDate] = useState('');
  const [appointmentNotes, setAppointmentNotes] = useState('');

  const loadCard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/disease-clinics/immunization/patient/${patientId}/card`);
      const payload = res.data?.data;
      setCardData(payload);
      setClinicDays(payload?.clinicDays || ['Tuesday', 'Thursday']);
      setClinicTime(payload?.clinicTime || '09:00');
      setWeights(payload?.weights || []);

      const map: Record<string, { givenDate: string; batchNumber?: string; givenBy?: string }> = {};
      for (const d of payload?.doses || []) {
        map[`${d.antigen}__${d.milestone}`] = {
          givenDate: d.givenDate,
          batchNumber: d.batchNumber,
          givenBy: d.givenBy,
        };
      }
      setSavedDoses(map);
      setTickedDoses(map);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadCard();
  }, [loadCard]);

  const toggleDose = (antigen: string, milestone: MilestoneKey) => {
    const key = `${antigen}__${milestone}`;
    setTickedDoses((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = { givenDate: visitDate };
      }
      return next;
    });
  };

  // Compute completion stats & smart next milestone + next clinic day suggestion
  const { totalScheduledDoses, totalTickedDoses, nextMilestoneInfo } = useMemo(() => {
    let total = 0;
    let ticked = 0;
    for (const row of VACCINATION_SCHEDULE) {
      for (const m of MILESTONES) {
        if (row.schedule[m.key]) {
          total++;
          if (tickedDoses[`${row.antigen}__${m.key}`]) ticked++;
        }
      }
    }

    // Find first milestone that still has any unticked vaccine
    let nextM: (typeof MILESTONES)[number] | null = null;
    let dueAntigens: string[] = [];
    for (const m of MILESTONES) {
      const pendingInMilestone = VACCINATION_SCHEDULE.filter(
        (r) => r.schedule[m.key] && !tickedDoses[`${r.antigen}__${m.key}`]
      );
      if (pendingInMilestone.length > 0) {
        nextM = m;
        dueAntigens = pendingInMilestone.map((r) => `${r.antigen}${r.schedule[m.key] !== '✓' ? ` ${r.schedule[m.key]}` : ''}`);
        break;
      }
    }

    const dobStr = cardData?.card?.dateOfBirth || cardData?.patient?.birthDate || '';
    const dob = dobStr ? new Date(`${dobStr}T12:00:00`) : new Date();
    const validDob = isNaN(dob.getTime()) ? new Date() : dob;

    let suggestedIso = '';
    if (nextM) {
      const rawTarget = new Date(validDob.getTime() + nextM.offsetDays * 86400000);
      const snapped = snapToNextClinicDay(rawTarget, clinicDays);
      suggestedIso = toIsoDate(snapped);
    }

    return {
      totalScheduledDoses: total,
      totalTickedDoses: ticked,
      nextMilestoneInfo: nextM
        ? {
            milestone: nextM.key,
            label: nextM.label,
            dueAntigens,
            suggestedDate: suggestedIso,
          }
        : null,
    };
  }, [tickedDoses, cardData, clinicDays]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const dosesToSave: any[] = [];
      const removedDoses: any[] = [];

      for (const row of VACCINATION_SCHEDULE) {
        for (const m of MILESTONES) {
          const doseLabel = row.schedule[m.key];
          if (!doseLabel) continue;
          const key = `${row.antigen}__${m.key}`;
          if (tickedDoses[key]) {
            dosesToSave.push({
              antigen: row.antigen,
              milestone: m.key,
              doseLabel,
              givenDate: tickedDoses[key].givenDate || visitDate,
              batchNumber: tickedDoses[key].batchNumber || '',
            });
          } else if (savedDoses[key]) {
            removedDoses.push({ antigen: row.antigen, milestone: m.key });
          }
        }
      }

      const res = await api.post(`/disease-clinics/immunization/patient/${patientId}/record`, {
        doses: dosesToSave,
        removedDoses,
        visitDate,
        weightKg: weightKg ? Number(weightKg) : undefined,
        heightCm: heightCm ? Number(heightCm) : undefined,
        muacCm: muacCm ? Number(muacCm) : undefined,
        weightMilestone,
        weightNotes,
        nextAppointmentDate: nextAppointmentDate || undefined,
        nextMilestone: nextMilestoneInfo?.milestone || '',
        appointmentNotes,
      });

      enqueueSnackbar(res.data?.message || 'Immunization card & appointment saved!', { variant: 'success' });
      setWeightKg('');
      setHeightCm('');
      setMuacCm('');
      setWeightNotes('');
      setAppointmentNotes('');
      await loadCard();
      onRecordSaved?.();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save immunization record', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Paper sx={{ p: 4, borderRadius: 4, mb: 3, textAlign: 'center' }}>
        <CircularProgress size={28} />
      </Paper>
    );
  }

  const card = cardData?.card;

  return (
    <Box sx={{ mb: 3 }}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2, md: 3 },
          borderRadius: 4,
          bgcolor: '#ffffff',
          border: '1px solid #bfdbfe',
          boxShadow: '0 4px 24px rgba(37, 99, 235, 0.08)',
        }}
      >
        {/* Header & Child Card Metadata */}
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1.5} mb={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Vaccines sx={{ color: '#1d4ed8' }} />
              <Typography variant="h6" fontWeight={800} color="#1e3a8a">
                National Child Immunization Schedule (NPHCDA Card)
              </Typography>
              {card?.cardNumber && (
                <Chip label={`Card #${card.cardNumber}`} size="small" color="primary" sx={{ fontFamily: 'monospace', fontWeight: 800 }} />
              )}
              <Chip
                label={`${totalTickedDoses} / ${totalScheduledDoses} Doses Completed`}
                size="small"
                color={totalTickedDoses === totalScheduledDoses ? 'success' : 'info'}
                sx={{ fontWeight: 800 }}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
              {card
                ? `Mother: ${card.motherName} · DOB: ${card.dateOfBirth} (${card.sex}) · Birth Cert: ${card.birthCertificateNo || '—'} · Facility: ${card.phcFacility}`
                : 'Click any valid milestone circle below to tick administered vaccines, document baby weight, and schedule the next immunization clinic day.'}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip
              icon={<CalendarMonth sx={{ fontSize: 16 }} />}
              label={`Clinic Days: ${clinicDays.join(', ')} (${clinicTime})`}
              size="small"
              variant="outlined"
              color="primary"
              sx={{ fontWeight: 700 }}
            />
            <Tooltip title="Configure Immunization Clinic Days in Hospital Settings">
              <Button
                size="small"
                variant="text"
                startIcon={<SettingsIcon sx={{ fontSize: 16 }} />}
                onClick={() => nav('/settings')}
                sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.74rem' }}
              >
                Clinic Days
              </Button>
            </Tooltip>
          </Stack>
        </Stack>

        {/* Official NPHCDA 11-Antigen × 8-Interval Interactive Vaccination Matrix */}
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2.5, mb: 3, overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 680 }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#1e3a8a' }}>
                <TableCell sx={{ color: '#fff !important', fontWeight: 800, fontSize: '0.8rem', minWidth: 130 }}>
                  Antigen
                </TableCell>
                {MILESTONES.map((m) => (
                  <TableCell
                    key={m.key}
                    align="center"
                    sx={{ color: '#fff !important', fontWeight: 800, fontSize: '0.8rem', minWidth: 68 }}
                  >
                    {m.label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {VACCINATION_SCHEDULE.map((row) => (
                <TableRow key={row.antigen} hover>
                  <TableCell sx={{ fontWeight: 800, color: '#0f172a', bgcolor: '#f8fafc', borderRight: '1px solid #e2e8f0' }}>
                    {row.antigen}
                  </TableCell>
                  {MILESTONES.map((m) => {
                    const doseLabel = row.schedule[m.key];
                    const key = `${row.antigen}__${m.key}`;
                    const entry = tickedDoses[key];

                    if (!doseLabel) {
                      return (
                        <TableCell
                          key={m.key}
                          align="center"
                          sx={{
                            borderRight: '1px solid #e2e8f0',
                            background: 'repeating-linear-gradient(135deg, #f1f5f9, #f1f5f9 4px, #e2e8f0 4px, #e2e8f0 6px)',
                          }}
                        />
                      );
                    }

                    const isGiven = Boolean(entry);
                    return (
                      <TableCell
                        key={m.key}
                        align="center"
                        onClick={() => toggleDose(row.antigen, m.key)}
                        sx={{
                          borderRight: '1px solid #e2e8f0',
                          cursor: 'pointer',
                          py: 0.75,
                          bgcolor: isGiven ? '#dcfce7' : '#ffffff',
                          transition: 'all 0.15s ease',
                          '&:hover': { bgcolor: isGiven ? '#bbf7d0' : '#eff6ff' },
                        }}
                      >
                        <Tooltip
                          title={
                            isGiven
                              ? `${row.antigen} (${m.label}) — Given on ${entry.givenDate}${entry.givenBy ? ` by ${entry.givenBy}` : ''}. Click to untick.`
                              : `Click to mark ${row.antigen} (${m.label}) as administered on ${visitDate}`
                          }
                        >
                          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25 }}>
                            <Box
                              sx={{
                                width: 30,
                                height: 30,
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 900,
                                fontSize: '0.8rem',
                                bgcolor: isGiven ? '#16a34a' : '#1e293b',
                                color: '#ffffff',
                                border: isGiven ? '2px solid #15803d' : '2px solid transparent',
                                boxShadow: isGiven ? '0 2px 8px rgba(22,163,74,0.35)' : 'none',
                              }}
                            >
                              {isGiven ? '✓' : doseLabel}
                            </Box>
                            {isGiven && (
                              <Typography sx={{ fontSize: '0.58rem', fontWeight: 700, color: '#166534', lineHeight: 1 }}>
                                {entry.givenDate.slice(5)}
                              </Typography>
                            )}
                          </Box>
                        </Tooltip>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Bottom 2-Column Section: Baby Weight Documentation + Smart Next Immunization Clinic Appointment */}
        <Grid container spacing={2.5}>
          {/* Left: Baby Weight & Growth Documentation */}
          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, bgcolor: '#f8fafc', height: '100%' }}>
              <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                <MonitorWeight sx={{ color: '#0f766e' }} />
                <Typography variant="subtitle2" fontWeight={800} color="#0f766e">
                  Baby Weight &amp; Growth Measurement
                </Typography>
              </Stack>

              <Grid container spacing={1.5}>
                <Grid item xs={6}>
                  <TextField
                    size="small"
                    fullWidth
                    type="date"
                    label="Visit Date"
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    select
                    size="small"
                    fullWidth
                    label="Visit Milestone"
                    value={weightMilestone}
                    onChange={(e) => setWeightMilestone(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  >
                    {MILESTONES.map((m) => (
                      <MenuItem key={m.key} value={m.key}>{m.label}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={4}>
                  <TextField
                    size="small"
                    fullWidth
                    type="number"
                    label="Weight (kg)"
                    placeholder="e.g. 4.8"
                    inputProps={{ step: '0.1', min: 0.5, max: 35 }}
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
                <Grid item xs={4}>
                  <TextField
                    size="small"
                    fullWidth
                    type="number"
                    label="Length (cm)"
                    placeholder="Optional"
                    inputProps={{ step: '0.5', min: 25, max: 140 }}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
                <Grid item xs={4}>
                  <TextField
                    size="small"
                    fullWidth
                    type="number"
                    label="MUAC (cm)"
                    placeholder="Optional"
                    inputProps={{ step: '0.1', min: 5, max: 30 }}
                    value={muacCm}
                    onChange={(e) => setMuacCm(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Growth / Clinical Observation Notes"
                    placeholder="e.g. Feeding well, active, no AEFI reactions..."
                    value={weightNotes}
                    onChange={(e) => setWeightNotes(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
              </Grid>

              {weights.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                    Recorded Weight History ({weights.length})
                  </Typography>
                  <Stack spacing={0.6} sx={{ maxHeight: 130, overflowY: 'auto' }}>
                    {weights.map((w) => (
                      <Stack
                        key={w.id}
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        sx={{ px: 1.25, py: 0.6, borderRadius: 1.5, bgcolor: '#fff', border: '1px solid #e2e8f0' }}
                      >
                        <Typography variant="caption" fontWeight={700}>
                          {w.visitDate} {w.milestone ? `(${w.milestone})` : ''}
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip label={`${w.weightKg} kg`} size="small" color="success" sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }} />
                          {w.heightCm && <Typography variant="caption" color="text.secondary">{w.heightCm} cm</Typography>}
                        </Stack>
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              )}
            </Paper>
          </Grid>

          {/* Right: Smart Next Immunization Clinic Day Suggestion & Appointment Booking */}
          <Grid item xs={12} md={6}>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, bgcolor: '#eff6ff', borderColor: '#bfdbfe', height: '100%' }}>
              <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                <EventAvailable sx={{ color: '#1d4ed8' }} />
                <Typography variant="subtitle2" fontWeight={800} color="#1e3a8a">
                  Date of Next Vaccination &amp; Smart Clinic Day Suggestion
                </Typography>
              </Stack>

              {nextMilestoneInfo ? (
                <Alert
                  severity="info"
                  sx={{ mb: 1.75, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #93c5fd' }}
                  action={
                    <Button
                      size="small"
                      variant="contained"
                      onClick={() => setNextAppointmentDate(nextMilestoneInfo.suggestedDate)}
                      sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5, whiteSpace: 'nowrap' }}
                    >
                      Use Suggested Date
                    </Button>
                  }
                >
                  <Typography variant="body2" fontWeight={800} color="#1e3a8a">
                    Next Due ({nextMilestoneInfo.label}): {formatReadableDate(nextMilestoneInfo.suggestedDate)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    Due Vaccines: <strong>{nextMilestoneInfo.dueAntigens.join(', ')}</strong> · Matched to configured clinic day ({clinicDays.join(', ')}).
                  </Typography>
                </Alert>
              ) : (
                <Alert severity="success" icon={<CheckCircle />} sx={{ mb: 1.75, borderRadius: 2 }}>
                  All scheduled Routine Immunization (EPI) doses from Birth through 15 months are completed!
                </Alert>
              )}

              <Grid container spacing={1.5}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    fullWidth
                    type="date"
                    label="Next Immunization Appointment Date"
                    value={nextAppointmentDate}
                    onChange={(e) => setNextAppointmentDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    helperText="Click 'Use Suggested Date' or pick custom date"
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Appointment Reminder Notes"
                    placeholder="e.g. Bring Immunization Card"
                    value={appointmentNotes}
                    onChange={(e) => setAppointmentNotes(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Grid>
              </Grid>

              {/* Next Vaccination Dates Log (Card Slots 1..8) */}
              {Array.isArray(card?.nextVaccinationDates) && card.nextVaccinationDates.length > 0 && (
                <Box sx={{ mt: 1.75 }}>
                  <Typography variant="caption" fontWeight={800} color="#1e3a8a" sx={{ display: 'block', mb: 0.75 }}>
                    Booked Next Vaccination Dates (Card Slots 1–8)
                  </Typography>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {card.nextVaccinationDates.map((slot: any, idx: number) => {
                      const dStr = typeof slot === 'string' ? slot : slot?.date;
                      const mStr = typeof slot === 'object' ? slot?.milestone : '';
                      return (
                        <Chip
                          key={`${dStr}-${idx}`}
                          size="small"
                          color="primary"
                          variant="outlined"
                          label={`#${idx + 1} · ${dStr}${mStr ? ` (${mStr})` : ''}`}
                          sx={{ fontWeight: 700, bgcolor: '#fff', fontSize: '0.7rem' }}
                        />
                      );
                    })}
                  </Stack>
                </Box>
              )}
            </Paper>
          </Grid>
        </Grid>

        <Divider sx={{ my: 2 }} />

        <Stack direction="row" justifyContent="flex-end" spacing={1.5}>
          <Button
            variant="contained"
            size="large"
            startIcon={saving ? <CircularProgress size={18} color="inherit" /> : <Save />}
            disabled={saving}
            onClick={handleSave}
            sx={{
              textTransform: 'none',
              fontWeight: 800,
              borderRadius: 2.5,
              px: 3.5,
              bgcolor: '#1d4ed8',
              '&:hover': { bgcolor: '#1e40af' },
            }}
          >
            {saving
              ? 'Saving Immunization Record…'
              : nextAppointmentDate
              ? 'Save Doses, Weight & Book Next Clinic Appointment'
              : 'Save Immunization Doses & Weight'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
};

// ── Settings Card for Configuring Hospital Immunization (EPI) Clinic Days ────
const ALL_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const ImmunizationClinicSettingsCard: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const [clinicDays, setClinicDays] = useState<string[]>(['Tuesday', 'Thursday']);
  const [clinicTime, setClinicTime] = useState<string>('09:00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/disease-clinics/immunization/settings')
      .then((res) => {
        if (res.data?.data?.clinicDays) setClinicDays(res.data.data.clinicDays);
        if (res.data?.data?.clinicTime) setClinicTime(res.data.data.clinicTime);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const toggleDay = (day: string) => {
    setClinicDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSave = async () => {
    if (clinicDays.length === 0) {
      enqueueSnackbar('Select at least one Immunization Clinic day.', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const res = await api.put('/disease-clinics/immunization/settings', { clinicDays, clinicTime });
      enqueueSnackbar(res.data?.message || 'Immunization Clinic Days saved!', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save Immunization Clinic Days', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 3,
        border: '1.5px solid #bfdbfe',
        bgcolor: '#ffffff',
        boxShadow: '0 4px 20px rgba(37, 99, 235, 0.06)',
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} mb={2}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Vaccines sx={{ color: '#1d4ed8' }} />
            <Typography variant="h6" fontWeight={800} color="#1e3a8a">
              Immunization (EPI) Clinic Days &amp; Smart Next-Appointment Schedule
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Configure the weekly day(s) Faith Foundation Mission Hospital conducts Routine Immunization. The child&apos;s Immunization Card automatically suggests the nearest matching clinic date for 6w, 10w, 14w, 6m, 9m, 12m, and 15m doses.
          </Typography>
        </Box>
        <Button
          variant="contained"
          size="small"
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Save />}
          disabled={saving || loading}
          onClick={handleSave}
          sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 2, px: 2.5, bgcolor: '#1d4ed8' }}
        >
          {saving ? 'Saving…' : 'Save Clinic Days'}
        </Button>
      </Stack>

      {loading ? (
        <CircularProgress size={22} />
      ) : (
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={8}>
            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              Select Weekly Immunization Clinic Day(s):
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {ALL_WEEKDAYS.map((day) => {
                const active = clinicDays.includes(day);
                return (
                  <Chip
                    key={day}
                    label={day}
                    clickable
                    onClick={() => toggleDay(day)}
                    color={active ? 'primary' : 'default'}
                    variant={active ? 'filled' : 'outlined'}
                    sx={{ fontWeight: 800, px: 0.5 }}
                  />
                );
              })}
            </Stack>
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              size="small"
              fullWidth
              type="time"
              label="Clinic Start Time"
              value={clinicTime}
              onChange={(e) => setClinicTime(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
        </Grid>
      )}
    </Paper>
  );
};

