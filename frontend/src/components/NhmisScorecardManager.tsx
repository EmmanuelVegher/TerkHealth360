import React, { useEffect, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Stack,
  Tooltip,
  Alert,
  CircularProgress,
  Grid,
  Divider,
} from '@mui/material';
import {
  Add,
  Edit,
  Delete,
  Save,
  RestartAlt,
  ArrowUpward,
  ArrowDownward,
  Assessment,
  CheckCircle,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';

export interface ScorecardIndicator {
  id: string;
  code: string;
  indicator: string;
  target: number;
  unit: string;
  metricKey: string;
  direction: 'higher_is_better' | 'lower_is_better';
  manualActual?: number;
  category?: string;
  isActive?: boolean;
  actualValue?: number;
  actualFormatted?: string;
  targetFormatted?: string;
  compliancePct?: number;
  complianceFormatted?: string;
  status?: string;
}

const METRIC_SOURCE_OPTIONS = [
  { value: 'opd_visits', label: 'Live DB — Total Outpatient Visits (OPD)' },
  { value: 'anc_visits', label: 'Live DB — Antenatal Care (ANC) Visits' },
  { value: 'deliveries', label: 'Live DB — Maternity & Labour Deliveries' },
  { value: 'malaria_cases', label: 'Live DB — Confirmed Malaria Cases (ICD-10 B50)' },
  { value: 'immunizations', label: 'Live DB — Immunization / Penta-3 Observations' },
  { value: 'hypertension_screenings', label: 'Live DB — Hypertension & NCD Screenings (ICD-10 I10)' },
  { value: 'bed_occupancy_rate', label: 'Live DB — Ward Bed Occupancy Rate (BOR %)' },
  { value: 'maternal_mortality', label: 'Live DB — Institutional Maternal Mortality' },
  { value: 'total_patients', label: 'Live DB — Total Registered Patients (MPI)' },
  { value: 'active_admissions', label: 'Live DB — Active Inpatient Admissions (IPD)' },
  { value: 'lab_orders', label: 'Live DB — Laboratory Orders (LIMS)' },
  { value: 'radiology_orders', label: 'Live DB — Radiology & Imaging Scans (PACS)' },
  { value: 'prescriptions', label: 'Live DB — Pharmacy Prescriptions Dispensed (Main Hospital)' },
  { value: 'specialty_pharmacy', label: 'Live DB — Specialty Clinics Pharmacy Dispensations' },
  { value: 'specialty_lab', label: 'Live DB — Specialty Clinics Laboratory Encounters' },
  { value: 'transferred_out', label: 'Live DB — Total Transferred Out (Segregated by Clinic)' },
  { value: 'total_deaths', label: 'Live DB — Total Deaths Recorded (Segregated by Clinic)' },
  { value: 'emergency_visits', label: 'Live DB — Accident & Emergency (A&E) Visits' },
  { value: 'manual', label: 'Manual Entry — Custom Hospital KPI' },
];

const CATEGORY_OPTIONS = [
  'Outpatient',
  'Maternal Health',
  'Disease Surveillance',
  'Immunization',
  'NCD Surveillance',
  'Inpatient Utilization',
  'Patient Safety',
  'Diagnostics & Lab',
  'Pharmacy',
  'Quality & Governance',
  'General',
];

const emptyForm: ScorecardIndicator = {
  id: '',
  code: '',
  indicator: '',
  target: 100,
  unit: '',
  metricKey: 'manual',
  direction: 'higher_is_better',
  manualActual: 0,
  category: 'Quality & Governance',
  isActive: true,
};

export const NhmisScorecardManager: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const [indicators, setIndicators] = useState<ScorecardIndicator[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [form, setForm] = useState<ScorecardIndicator>(emptyForm);

  const fetchIndicators = async () => {
    setLoading(true);
    try {
      const res = await api.get('/system/scorecard-indicators');
      if (res.data?.success && Array.isArray(res.data.indicators)) {
        setIndicators(res.data.indicators);
        setDirty(false);
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to load NHMIS scorecard indicators', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIndicators();
  }, []);

  const handleOpenAdd = () => {
    const nextNum = String(indicators.length + 1).padStart(3, '0');
    setEditingIndex(null);
    setForm({
      ...emptyForm,
      id: `kpi-${Date.now()}`,
      code: `NHMIS-${nextNum}`,
    });
    setDialogOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    setEditingIndex(index);
    setForm({ ...indicators[index] });
    setDialogOpen(true);
  };

  const handleDialogSave = () => {
    if (!form.code.trim() || !form.indicator.trim()) {
      enqueueSnackbar('Indicator Code and Name are required.', { variant: 'warning' });
      return;
    }

    const updated = [...indicators];
    const cleaned: ScorecardIndicator = {
      ...form,
      id: form.id || `kpi-${Date.now()}`,
      code: form.code.trim().toUpperCase(),
      indicator: form.indicator.trim(),
      target: Number(form.target) || 0,
      unit: form.unit.trim(),
      manualActual: form.metricKey === 'manual' ? Number(form.manualActual || 0) : undefined,
    };

    if (editingIndex !== null) {
      updated[editingIndex] = cleaned;
    } else {
      updated.push(cleaned);
    }
    setIndicators(updated);
    setDirty(true);
    setDialogOpen(false);
  };

  const handleDelete = (index: number) => {
    if (indicators.length <= 1) {
      enqueueSnackbar('At least one indicator must remain on the scorecard.', { variant: 'warning' });
      return;
    }
    const updated = indicators.filter((_, i) => i !== index);
    setIndicators(updated);
    setDirty(true);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= indicators.length) return;
    const updated = [...indicators];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIdx, 0, moved);
    setIndicators(updated);
    setDirty(true);
  };

  const handlePersistToDatabase = async () => {
    setSaving(true);
    try {
      const res = await api.put('/system/scorecard-indicators', { indicators });
      if (res.data?.success) {
        setIndicators(res.data.indicators || indicators);
        setDirty(false);
        enqueueSnackbar(res.data.message || 'Scorecard saved to PostgreSQL!', { variant: 'success' });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save scorecard indicators', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      const res = await api.post('/system/scorecard-indicators/reset');
      if (res.data?.success) {
        setIndicators(res.data.indicators || []);
        setDirty(false);
        enqueueSnackbar('Restored default FMOH NHMIS Form 001 indicators.', { variant: 'info' });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to reset scorecard indicators', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const getSourceLabel = (key: string) => {
    const found = METRIC_SOURCE_OPTIONS.find((m) => m.value === key);
    return found ? found.label.replace('Live DB — ', '') : key;
  };

  return (
    <Card
      sx={{
        border: '1px solid #6366f1',
        boxShadow: '0 8px 32px rgba(99, 102, 241, 0.08)',
        borderRadius: 3,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
          p: 2.5,
          color: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 2,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: 2,
              bgcolor: 'rgba(255,255,255,0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Assessment />
          </Box>
          <Box>
            <Typography variant="h6" fontWeight={800}>
              NHMIS Form 001 & Hospital Quality Scorecard Manager
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.9 }}>
              Customize standard targets, edit national health indicators, or add custom measurable KPIs displayed on the Super Admin Dashboard. Stored in PostgreSQL.
            </Typography>
          </Box>
        </Box>

        <Stack direction="row" spacing={1.2} flexWrap="wrap">
          <Button
            variant="outlined"
            size="small"
            startIcon={<RestartAlt />}
            onClick={handleResetDefaults}
            disabled={saving || loading}
            sx={{
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.45)',
              fontWeight: 700,
              '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.1)' },
            }}
          >
            Reset FMOH Defaults
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<Add />}
            onClick={handleOpenAdd}
            disabled={loading}
            sx={{
              bgcolor: 'rgba(255,255,255,0.2)',
              color: '#fff',
              fontWeight: 700,
              boxShadow: 'none',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' },
            }}
          >
            Add Indicator
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Save />}
            onClick={handlePersistToDatabase}
            disabled={saving || !dirty}
            sx={{
              bgcolor: dirty ? '#10b981' : 'rgba(255,255,255,0.15)',
              color: '#fff',
              fontWeight: 800,
              '&:hover': { bgcolor: '#059669' },
            }}
          >
            {saving ? 'Saving...' : 'Save Scorecard'}
          </Button>
        </Stack>
      </Box>

      <CardContent sx={{ p: 2.5 }}>
        {dirty && (
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
            You have unsaved scorecard changes. Click <strong>Save Scorecard</strong> to persist them to PostgreSQL and update the Super Admin Dashboard.
          </Alert>
        )}

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 800 }}>Order</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Code</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Indicator Name</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Data Source</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>Standard Target</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>Live Actual</TableCell>
                  <TableCell align="center" sx={{ fontWeight: 800 }}>Status</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {indicators.map((ind, idx) => (
                  <TableRow key={ind.id || ind.code} hover>
                    <TableCell>
                      <Stack direction="row" spacing={0.2}>
                        <IconButton size="small" disabled={idx === 0} onClick={() => handleMove(idx, -1)}>
                          <ArrowUpward sx={{ fontSize: 16 }} />
                        </IconButton>
                        <IconButton size="small" disabled={idx === indicators.length - 1} onClick={() => handleMove(idx, 1)}>
                          <ArrowDownward sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={800} sx={{ fontFamily: 'monospace', color: '#4f46e5' }}>
                        {ind.code}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{ind.indicator}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {ind.category || 'General'} · {ind.direction === 'lower_is_better' ? 'Lower is better' : 'Higher is better'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={getSourceLabel(ind.metricKey)}
                        color={ind.metricKey === 'manual' ? 'default' : 'primary'}
                        variant="outlined"
                        sx={{ fontWeight: 600, fontSize: '0.72rem' }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      {ind.unit === '%' ? `${ind.target}%` : `${Number(ind.target).toLocaleString()}${ind.unit ? ` ${ind.unit}` : ''}`}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>
                      {ind.actualFormatted ?? (ind.metricKey === 'manual' ? String(ind.manualActual ?? 0) : '0')}
                    </TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={ind.status || (dirty ? 'Pending Save' : 'Active')}
                        color={ind.status === 'Target Met' || ind.status === 'Active' || ind.status === 'Zero Benchmark' ? 'success' : 'default'}
                        sx={{ fontWeight: 700, fontSize: '0.7rem' }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Edit Indicator">
                        <IconButton size="small" color="primary" onClick={() => handleOpenEdit(idx)}>
                          <Edit fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete Indicator">
                        <IconButton size="small" color="error" onClick={() => handleDelete(idx)}>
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

      {/* Add / Edit Indicator Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          {editingIndex !== null ? 'Edit Scorecard Indicator' : 'Add Custom Measurable Indicator'}
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2.5 }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Indicator Code *"
                placeholder="e.g. NHMIS-009"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={8}>
              <TextField
                select
                fullWidth
                size="small"
                label="Category"
                value={form.category || 'General'}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <MenuItem key={c} value={c}>{c}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                size="small"
                label="National / Hospital Health Indicator Name *"
                placeholder="e.g. Emergency Triage Wait Time Compliance"
                value={form.indicator}
                onChange={(e) => setForm({ ...form, indicator: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                select
                fullWidth
                size="small"
                label="Live Metric Data Source"
                value={form.metricKey}
                onChange={(e) => setForm({ ...form, metricKey: e.target.value })}
                helperText="Choose a live PostgreSQL database table counter, or Manual Entry for custom KPIs."
              >
                {METRIC_SOURCE_OPTIONS.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Standard Target *"
                value={form.target}
                onChange={(e) => setForm({ ...form, target: Number(e.target.value) })}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                label="Unit (Optional)"
                placeholder="e.g. %, Deaths, Visits"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                select
                fullWidth
                size="small"
                label="Goal Direction"
                value={form.direction}
                onChange={(e) => setForm({ ...form, direction: e.target.value as 'higher_is_better' | 'lower_is_better' })}
              >
                <MenuItem value="higher_is_better">Higher is Better</MenuItem>
                <MenuItem value="lower_is_better">Lower is Better (e.g. Mortality)</MenuItem>
              </TextField>
            </Grid>
            {form.metricKey === 'manual' && (
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label="Current Recorded Actual Value"
                  value={form.manualActual ?? 0}
                  onChange={(e) => setForm({ ...form, manualActual: Number(e.target.value) })}
                  helperText="Enter the current measured value for this manual indicator."
                />
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" startIcon={<CheckCircle />} onClick={handleDialogSave}>
            {editingIndex !== null ? 'Apply Changes' : 'Add to Scorecard'}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};
