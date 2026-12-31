import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Close as CloseIcon,
  MonitorHeart as MonitorHeartIcon,
  Print as PrintIcon,
  Refresh as RefreshIcon,
  ShowChart as ShowChartIcon,
  TableChart as TableChartIcon,
} from '@mui/icons-material';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';

export interface VitalChartRecord {
  id: string;
  patientId: string;
  triageType: string;
  systolic: number;
  diastolic: number;
  temperature: number;
  pulseRate: number;
  respiratoryRate: number;
  spo2: number;
  weight?: number | null;
  height?: number | null;
  bmi?: number | null;
  presentingComplaints?: string;
  news2Score: number;
  news2Risk: string;
  urineOutput: string;
  stoolStatus: string;
  signedBy: string;
  staffDesignation?: string;
  createdAt: string;
}

export interface VitalSignsChartProps {
  patientId: string;
  patientName?: string;
  patientNumber?: string;
  defaultUnit?: string;
  allowQuickLog?: boolean;
  compact?: boolean;
  refreshKey?: number;
  onVitalLogged?: () => void;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function unitBadgeLabel(triageType?: string) {
  const t = String(triageType || 'OUTPATIENT').toUpperCase();
  if (t.includes('INPATIENT')) return { label: 'IPD', color: '#7c3aed', bg: '#f5f3ff' };
  if (t.includes('EMERGENCY')) return { label: 'A&E', color: '#dc2626', bg: '#fef2f2' };
  if (t.includes('ANC') || t.includes('MATERNITY') || t.includes('LABOUR')) return { label: 'ANC/Mat', color: '#d97706', bg: '#fffbeb' };
  if (t.includes('EMAR')) return { label: 'eMAR', color: '#0891b2', bg: '#ecfeff' };
  return { label: 'OPD', color: '#2563eb', bg: '#eff6ff' };
}

function isTempAbnormal(v: number) {
  return v > 0 && (v >= 37.8 || v < 35.5);
}
function isPulseAbnormal(v: number) {
  return v > 0 && (v > 100 || v < 55);
}
function isRespAbnormal(v: number) {
  return v > 0 && (v > 22 || v < 12);
}
function isBpAbnormal(sys: number, dia: number) {
  return (sys > 0 && (sys >= 140 || sys < 90)) || (dia > 0 && (dia >= 90 || dia < 60));
}

export const VitalSignsChart: React.FC<VitalSignsChartProps> = ({
  patientId,
  patientName,
  patientNumber,
  defaultUnit = 'OUTPATIENT',
  allowQuickLog = true,
  compact = false,
  refreshKey = 0,
  onVitalLogged,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [patientInfo, setPatientInfo] = useState<any>(null);
  const [records, setRecords] = useState<VitalChartRecord[]>([]);
  const [viewMode, setViewMode] = useState<'sheet' | 'trend'>('sheet');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [showLogForm, setShowLogForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    temperature: '36.8',
    pulseRate: '76',
    respiratoryRate: '18',
    systolic: '120',
    diastolic: '80',
    spo2: '98',
    urineOutput: 'Normal',
    stoolStatus: 'Normal',
    notes: '',
  });

  const loadChart = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/triage/chart/${patientId}`);
      const payload = res.data?.data || {};
      setPatientInfo(payload.patient || null);
      setRecords(Array.isArray(payload.records) ? payload.records : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load patient vital signs chart.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadChart();
  }, [loadChart, refreshKey]);

  const resolvedName = useMemo(() => {
    if (patientInfo) {
      const full = `${patientInfo.firstName || ''} ${patientInfo.lastName || ''}`.trim();
      if (full) return full;
    }
    return patientName || 'Patient';
  }, [patientInfo, patientName]);

  const resolvedFolder = patientInfo?.patientNumber || patientNumber || '—';

  const filteredRecords = useMemo(() => {
    if (unitFilter === 'ALL') return records;
    return records.filter((r) => unitBadgeLabel(r.triageType).label === unitFilter);
  }, [records, unitFilter]);

  const trendData = useMemo(() => {
    return [...filteredRecords]
      .reverse()
      .map((r) => ({
        label: `${formatDate(r.createdAt).slice(0, 6)} ${formatTime(r.createdAt)}`,
        Temp: r.temperature,
        Pulse: r.pulseRate,
        Resp: r.respiratoryRate,
        Systolic: r.systolic,
        Diastolic: r.diastolic,
      }));
  }, [filteredRecords]);

  const latest = records[0] || null;

  const handleQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      await api.post(`/triage/chart/${patientId}/log`, {
        temperature: Number(form.temperature),
        pulseRate: Number(form.pulseRate),
        respiratoryRate: Number(form.respiratoryRate),
        systolic: Number(form.systolic),
        diastolic: Number(form.diastolic),
        spo2: Number(form.spo2 || 98),
        urineOutput: form.urineOutput.trim() || null,
        stoolStatus: form.stoolStatus.trim() || null,
        triageType: defaultUnit,
        notes: form.notes.trim() || null,
      });
      setSaveFeedback('Vital signs recorded and signed on chart.');
      setShowLogForm(false);
      await loadChart();
      onVitalLogged?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to log vital signs.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintOfficialSheet = () => {
    const win = window.open('', '_blank', 'width=900,height=1100');
    if (!win) {
      window.alert('Please allow pop-ups to print the official Vital Signs sheet.');
      return;
    }
    const origin = window.location.origin;
    const minRows = Math.max(22, filteredRecords.length + 6);
    const rowsHtml = Array.from({ length: minRows }).map((_, idx) => {
      const r = filteredRecords[idx];
      if (!r) {
        return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
      }
      return `
        <tr>
          <td>${formatDate(r.createdAt)}</td>
          <td>${formatTime(r.createdAt)}</td>
          <td style="${isTempAbnormal(r.temperature) ? 'color:#b91c1c;font-weight:700;' : ''}">${r.temperature ? `${r.temperature}°C` : '—'}</td>
          <td style="${isPulseAbnormal(r.pulseRate) ? 'color:#b91c1c;font-weight:700;' : ''}">${r.pulseRate || '—'}</td>
          <td style="${isRespAbnormal(r.respiratoryRate) ? 'color:#b91c1c;font-weight:700;' : ''}">${r.respiratoryRate || '—'}</td>
          <td style="${isBpAbnormal(r.systolic, r.diastolic) ? 'color:#b91c1c;font-weight:700;' : ''}">${r.systolic && r.diastolic ? `${r.systolic}/${r.diastolic}` : '—'}</td>
          <td>${r.urineOutput || '—'}</td>
          <td>${r.stoolStatus || '—'}</td>
          <td style="font-size:10px;">${r.signedBy || '—'}</td>
        </tr>
      `;
    }).join('');

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Vital Signs Chart - ${resolvedName}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 0; }
            .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
            .header img { width: 64px; height: 64px; object-fit: contain; }
            .header-center { text-align: center; flex: 1; padding: 0 12px; }
            .hosp-name { font-size: 20px; font-weight: 700; letter-spacing: 0.5px; }
            .hosp-addr { font-size: 13px; margin-top: 2px; }
            .sheet-title { font-size: 19px; font-weight: 700; letter-spacing: 1px; margin-top: 6px; }
            .patient-line { display: flex; justify-content: space-between; font-size: 13px; margin: 10px 0 8px; }
            .patient-line span.val { border-bottom: 1px dotted #333; padding: 0 8px; font-weight: 700; }
            table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
            th, td { border: 1px solid #222; padding: 5px 6px; text-align: center; height: 22px; }
            th { background: #f3f4f6; font-weight: 700; font-size: 12px; }
            .footer { margin-top: 10px; display: flex; justify-content: space-between; font-size: 12px; font-style: italic; }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
            <div class="header-center">
              <div class="hosp-name">FAITH FOUNDATION MISSION HOSPITAL</div>
              <div class="hosp-addr">No. 20 Ogurugu Road Nsukka</div>
              <div class="sheet-title">VITAL SIGNS</div>
            </div>
            <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
          </div>
          <div class="patient-line">
            <div>Patient Name: <span class="val">${resolvedName}</span></div>
            <div>Folder / MRN: <span class="val">${resolvedFolder}</span></div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:12%">Date</th>
                <th style="width:10%">Time</th>
                <th style="width:9%">Temp</th>
                <th style="width:9%">Pulse</th>
                <th style="width:9%">Resp.</th>
                <th style="width:12%">BP</th>
                <th style="width:12%">Urine</th>
                <th style="width:12%">Stool</th>
                <th style="width:15%">Sign</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div class="footer">
            <span>Motto: Jehovah Rapha</span>
            <span>Printed: ${new Date().toLocaleString('en-GB')} · Total Readings: ${filteredRecords.length}</span>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <Box>
      {/* Header & Controls */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1.5 }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <MonitorHeartIcon sx={{ color: '#0f766e', fontSize: 22 }} />
            <Typography variant={compact ? 'subtitle1' : 'h6'} sx={{ fontWeight: 800, color: '#0f172a' }}>
              Vital Signs Chart — {resolvedName}
            </Typography>
            <Chip label={`MRN: ${resolvedFolder}`} size="small" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
            <Chip label={`${records.length} Reading${records.length === 1 ? '' : 's'}`} size="small" color="primary" sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
          </Stack>
          <Typography variant="caption" sx={{ color: '#64748b' }}>
            Faith Foundation Mission Hospital · Longitudinal Record (Latest → Oldest) across Triage, OPD, IPD, eMAR &amp; A&amp;E
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          <ToggleButtonGroup
            size="small"
            exclusive
            value={viewMode}
            onChange={(_, v) => v && setViewMode(v)}
          >
            <ToggleButton value="sheet" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25 }}>
              <TableChartIcon sx={{ fontSize: 16, mr: 0.5 }} /> Sheet
            </ToggleButton>
            <ToggleButton value="trend" sx={{ textTransform: 'none', fontWeight: 700, px: 1.25 }}>
              <ShowChartIcon sx={{ fontSize: 16, mr: 0.5 }} /> Trend
            </ToggleButton>
          </ToggleButtonGroup>

          {allowQuickLog && (
            <Button
              size="small"
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setShowLogForm((v) => !v)}
              sx={{ bgcolor: '#0f766e', '&:hover': { bgcolor: '#115e59' }, textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
            >
              {showLogForm ? 'Hide Form' : 'Record Vitals'}
            </Button>
          )}

          <Button
            size="small"
            variant="outlined"
            startIcon={<PrintIcon />}
            onClick={handlePrintOfficialSheet}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
          >
            Print Official Sheet
          </Button>

          <Tooltip title="Refresh Vitals">
            <IconButton size="small" onClick={loadChart} disabled={loading}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      {/* Latest Vitals Quick Strip */}
      {latest && (
        <Paper
          variant="outlined"
          sx={{
            p: 1.25,
            mb: 1.5,
            borderRadius: 2,
            bgcolor: '#f8fafc',
            borderColor: latest.news2Risk === 'HIGH' ? '#fca5a5' : '#e2e8f0',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="caption" sx={{ fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
              Latest ({formatDate(latest.createdAt)} · {formatTime(latest.createdAt)}):
            </Typography>
            <Chip
              size="small"
              label={`Temp: ${latest.temperature}°C`}
              sx={{
                fontWeight: 800,
                fontSize: '0.73rem',
                bgcolor: isTempAbnormal(latest.temperature) ? '#fee2e2' : '#ecfdf5',
                color: isTempAbnormal(latest.temperature) ? '#b91c1c' : '#047857',
              }}
            />
            <Chip
              size="small"
              label={`Pulse: ${latest.pulseRate} bpm`}
              sx={{
                fontWeight: 800,
                fontSize: '0.73rem',
                bgcolor: isPulseAbnormal(latest.pulseRate) ? '#fee2e2' : '#eff6ff',
                color: isPulseAbnormal(latest.pulseRate) ? '#b91c1c' : '#1d4ed8',
              }}
            />
            <Chip
              size="small"
              label={`Resp: ${latest.respiratoryRate}/min`}
              sx={{
                fontWeight: 800,
                fontSize: '0.73rem',
                bgcolor: isRespAbnormal(latest.respiratoryRate) ? '#fee2e2' : '#f1f5f9',
                color: isRespAbnormal(latest.respiratoryRate) ? '#b91c1c' : '#334155',
              }}
            />
            <Chip
              size="small"
              label={`BP: ${latest.systolic}/${latest.diastolic} mmHg`}
              sx={{
                fontWeight: 800,
                fontSize: '0.73rem',
                bgcolor: isBpAbnormal(latest.systolic, latest.diastolic) ? '#fee2e2' : '#f5f3ff',
                color: isBpAbnormal(latest.systolic, latest.diastolic) ? '#b91c1c' : '#6d28d9',
              }}
            />
            {latest.spo2 > 0 && (
              <Chip
                size="small"
                label={`SpO₂: ${latest.spo2}%`}
                sx={{
                  fontWeight: 800,
                  fontSize: '0.73rem',
                  bgcolor: latest.spo2 < 94 ? '#fee2e2' : '#ecfeff',
                  color: latest.spo2 < 94 ? '#b91c1c' : '#0e7490',
                }}
              />
            )}
            {latest.urineOutput && (
              <Chip size="small" label={`Urine: ${latest.urineOutput}`} variant="outlined" sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
            )}
            {latest.stoolStatus && (
              <Chip size="small" label={`Stool: ${latest.stoolStatus}`} variant="outlined" sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
            )}
          </Stack>
        </Paper>
      )}

      {saveFeedback && (
        <Alert severity="success" onClose={() => setSaveFeedback(null)} sx={{ mb: 1.5, borderRadius: 2 }}>
          {saveFeedback}
        </Alert>
      )}
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 1.5, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {/* Quick-Log Vitals Form */}
      <Collapse in={showLogForm}>
        <Paper
          component="form"
          onSubmit={handleQuickLog}
          variant="outlined"
          sx={{ p: 2, mb: 2, borderRadius: 2, bgcolor: '#f0fdfa', borderColor: '#99f6e4' }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f766e', mb: 1.5 }}>
            Record New Vital Signs Row (Auto-Stamped with Your Name &amp; Timestamp)
          </Typography>
          <Grid container spacing={1.5}>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" required type="number" inputProps={{ step: '0.1' }}
                label="Temp (°C)" value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" required type="number"
                label="Pulse (bpm)" value={form.pulseRate}
                onChange={(e) => setForm({ ...form, pulseRate: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" required type="number"
                label="Resp (/min)" value={form.respiratoryRate}
                onChange={(e) => setForm({ ...form, respiratoryRate: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" required type="number"
                label="BP Systolic" value={form.systolic}
                onChange={(e) => setForm({ ...form, systolic: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" required type="number"
                label="BP Diastolic" value={form.diastolic}
                onChange={(e) => setForm({ ...form, diastolic: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField
                fullWidth size="small" type="number"
                label="SpO₂ (%)" value={form.spo2}
                onChange={(e) => setForm({ ...form, spo2: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth size="small"
                label="Urine (e.g. Normal, 400ml, Catheter)"
                value={form.urineOutput}
                onChange={(e) => setForm({ ...form, urineOutput: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth size="small"
                label="Stool (e.g. Normal, Passed, Watery)"
                value={form.stoolStatus}
                onChange={(e) => setForm({ ...form, stoolStatus: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth size="small"
                label="Clinical Remark (Optional)"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={2} sx={{ display: 'flex', alignItems: 'center' }}>
              <Button
                fullWidth type="submit" variant="contained" disabled={saving}
                sx={{ bgcolor: '#0f766e', '&:hover': { bgcolor: '#115e59' }, fontWeight: 700, textTransform: 'none', height: 40 }}
              >
                {saving ? <CircularProgress size={18} color="inherit" /> : 'Save & Sign'}
              </Button>
            </Grid>
          </Grid>
        </Paper>
      </Collapse>

      {/* Unit Filter Chips */}
      {records.length > 0 && (
        <Stack direction="row" spacing={0.75} sx={{ mb: 1.5, flexWrap: 'wrap', gap: 0.75 }} alignItems="center">
          <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569' }}>Unit:</Typography>
          {['ALL', 'OPD', 'IPD', 'A&E', 'ANC/Mat', 'eMAR'].map((u) => {
            const count = u === 'ALL' ? records.length : records.filter((r) => unitBadgeLabel(r.triageType).label === u).length;
            if (u !== 'ALL' && count === 0) return null;
            return (
              <Chip
                key={u}
                size="small"
                clickable
                label={u === 'ALL' ? `All Units (${count})` : `${u} (${count})`}
                color={unitFilter === u ? 'primary' : 'default'}
                variant={unitFilter === u ? 'filled' : 'outlined'}
                onClick={() => setUnitFilter(u)}
                sx={{ fontWeight: 700, fontSize: '0.72rem' }}
              />
            );
          })}
        </Stack>
      )}

      {/* Main Content: Loading / Empty / Sheet / Trend */}
      {loading ? (
        <Box sx={{ py: 5, textAlign: 'center' }}>
          <CircularProgress size={28} />
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: '#64748b' }}>
            Loading patient vital signs history…
          </Typography>
        </Box>
      ) : filteredRecords.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 2, bgcolor: '#f8fafc' }}>
          <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600 }}>
            No vital signs recorded for this patient yet.
          </Typography>
          {allowQuickLog && !showLogForm && (
            <Button
              size="small"
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setShowLogForm(true)}
              sx={{ mt: 1.5, bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}
            >
              Record First Vital Signs
            </Button>
          )}
        </Paper>
      ) : viewMode === 'sheet' ? (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: compact ? 380 : 520, overflowX: 'hidden' }}>
          <Table size="small" stickyHeader sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.74rem', px: 1, py: 1, color: '#0f172a', borderBottom: '2px solid #cbd5e1' } }}>
                <TableCell sx={{ width: '12%' }}>Date</TableCell>
                <TableCell sx={{ width: '10%' }}>Time</TableCell>
                <TableCell sx={{ width: '9%' }}>Temp</TableCell>
                <TableCell sx={{ width: '9%' }}>Pulse</TableCell>
                <TableCell sx={{ width: '8%' }}>Resp.</TableCell>
                <TableCell sx={{ width: '12%' }}>BP</TableCell>
                <TableCell sx={{ width: '11%' }}>Urine</TableCell>
                <TableCell sx={{ width: '11%' }}>Stool</TableCell>
                <TableCell sx={{ width: '18%' }}>Sign / Unit</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRecords.map((r) => {
                const badge = unitBadgeLabel(r.triageType);
                return (
                  <TableRow key={r.id} hover sx={{ '& td': { px: 1, py: 0.8, fontSize: '0.78rem', borderBottom: '1px solid #e2e8f0' } }}>
                    <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{formatDate(r.createdAt)}</TableCell>
                    <TableCell sx={{ color: '#475569', fontWeight: 600 }}>{formatTime(r.createdAt)}</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: isTempAbnormal(r.temperature) ? '#dc2626' : '#0f172a' }}>
                      {r.temperature ? `${r.temperature}°C` : '—'}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700, color: isPulseAbnormal(r.pulseRate) ? '#dc2626' : '#0f172a' }}>
                      {r.pulseRate || '—'}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700, color: isRespAbnormal(r.respiratoryRate) ? '#dc2626' : '#0f172a' }}>
                      {r.respiratoryRate || '—'}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700, color: isBpAbnormal(r.systolic, r.diastolic) ? '#dc2626' : '#0f172a' }}>
                      {r.systolic && r.diastolic ? `${r.systolic}/${r.diastolic}` : '—'}
                      {r.spo2 > 0 && (
                        <Typography component="div" sx={{ fontSize: '0.66rem', color: r.spo2 < 94 ? '#dc2626' : '#64748b', fontWeight: 600 }}>
                          SpO₂ {r.spo2}%
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: '#334155' }}>{r.urineOutput || '—'}</TableCell>
                    <TableCell sx={{ color: '#334155' }}>{r.stoolStatus || '—'}</TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: '#0f172a', display: 'block', lineHeight: 1.2 }}>
                        {r.signedBy || 'Nursing Staff'}
                      </Typography>
                      <Chip
                        label={badge.label}
                        size="small"
                        sx={{
                          mt: 0.25,
                          height: 17,
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          bgcolor: badge.bg,
                          color: badge.color,
                          '& .MuiChip-label': { px: 0.65 },
                        }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, height: 340 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <RechartsTooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="Systolic" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Diastolic" stroke="#f97316" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Pulse" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Temp" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Resp" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </Paper>
      )}
    </Box>
  );
};

export interface VitalSignsChartDialogProps {
  open: boolean;
  onClose: () => void;
  patientId: string | null;
  patientName?: string;
  patientNumber?: string;
  defaultUnit?: string;
  allowQuickLog?: boolean;
  onVitalLogged?: () => void;
}

export const VitalSignsChartDialog: React.FC<VitalSignsChartDialogProps> = ({
  open,
  onClose,
  patientId,
  patientName,
  patientNumber,
  defaultUnit = 'OUTPATIENT',
  allowQuickLog = true,
  onVitalLogged,
}) => {
  return (
    <Dialog open={open && Boolean(patientId)} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1.25 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <MonitorHeartIcon sx={{ color: '#0f766e' }} />
          <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
            Patient Longitudinal Vital Signs Chart
          </Typography>
        </Stack>
        <IconButton size="small" onClick={onClose}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {patientId && (
          <VitalSignsChart
            patientId={patientId}
            patientName={patientName}
            patientNumber={patientNumber}
            defaultUnit={defaultUnit}
            allowQuickLog={allowQuickLog}
            onVitalLogged={onVitalLogged}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default VitalSignsChart;
