import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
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
  Add,
  Delete,
  Edit,
  Print,
  Save,
  Timeline,
  WarningAmber,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';

export interface LcgHeader {
  parity: string;
  labourOnset: string;
  activeLabourDate: string;
  rupturedMembranesDate: string;
  rupturedMembranesTime: string;
  riskFactors: string;
}

export interface LcgEntry {
  id: string;
  stage: 'ACTIVE_FIRST' | 'SECOND';
  hourSlot: number; // 1..12 for ACTIVE_FIRST, 1..3 for SECOND
  recordedTime: string; // HH:mm
  // Section 2: Supportive Care
  companion: string; // Y | N | D | ''
  painRelief: string; // Y | N | D | ''
  oralFluid: string; // Y | N | D | ''
  posture: string; // MO | SP | ''
  // Section 3: Baby
  baselineFhr: string; // bpm
  fhrDeceleration: string; // N | E | V | L | ''
  amnioticFluid: string; // I | C | M+ | M++ | M+++ | B | ''
  fetalPosition: string; // A | P | T | ''
  caput: string; // 0 | + | ++ | +++ | ''
  moulding: string; // 0 | + | ++ | +++ | ''
  // Section 4: Woman
  pulse: string;
  systolicBp: string;
  diastolicBp: string;
  temperature: string;
  urineProtein: string; // 0 | P+ | P++ | P+++ | ''
  urineAcetone: string; // 0 | A+ | A++ | A+++ | ''
  // Section 5: Labour Progress
  contractionsPer10Min: string;
  contractionDurationSec: string;
  cervixCm: string; // 5..10
  descentFifths: string; // 0..5
  pushingStarted: boolean;
  // Section 6: Medication
  oxytocin: string;
  medicine: string;
  ivFluids: string;
  // Section 7: Shared Decision-Making
  assessment: string;
  plan: string;
  initials: string;
}

interface WhoLabourCareGuideProps {
  patientId: string;
  patientName: string;
  patientMrn?: string;
  pregnancyId?: string | null;
  labourRecordId?: string | null;
  defaultParity?: string;
  onEntrySaved?: () => void;
}

// Official WHO Labour Care Guide (LCG) Cervical Dilatation Lag-Time Thresholds (hours)
const WHO_CERVIX_LAG_HOURS: Record<number, number> = {
  5: 6,
  6: 5,
  7: 3,
  8: 2.5,
  9: 2,
};

const ACTIVE_FIRST_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const SECOND_STAGE_HOURS = [1, 2, 3];

export function evaluateLcgAlerts(entry: LcgEntry): Record<string, string> {
  const alerts: Record<string, string> = {};
  // Section 2: Supportive Care
  if (entry.companion === 'N') alerts.companion = 'No companion (N)';
  if (entry.painRelief === 'N') alerts.painRelief = 'No pain relief offered/given (N)';
  if (entry.oralFluid === 'N') alerts.oralFluid = 'No oral fluid (N)';
  if (entry.posture === 'SP') alerts.posture = 'Supine posture (SP) — encourage mobility/upright';

  // Section 3: Baby
  const fhr = Number(entry.baselineFhr);
  if (entry.baselineFhr !== '' && !Number.isNaN(fhr) && (fhr < 110 || fhr >= 160)) {
    alerts.baselineFhr = `Abnormal Baseline FHR (${fhr} bpm; Alert <110 or ≥160)`;
  }
  if (entry.fhrDeceleration === 'L') alerts.fhrDeceleration = 'Late FHR Deceleration (L)';
  if (entry.amnioticFluid === 'M+++' || entry.amnioticFluid === 'B') {
    alerts.amnioticFluid = `Abnormal Amniotic Fluid (${entry.amnioticFluid})`;
  }
  if (entry.fetalPosition === 'P' || entry.fetalPosition === 'T') {
    alerts.fetalPosition = `Malposition (${entry.fetalPosition === 'P' ? 'Posterior' : 'Transverse'})`;
  }
  if (entry.caput === '+++') alerts.caput = 'Severe Caput (+++)';
  if (entry.moulding === '+++') alerts.moulding = 'Severe Moulding (+++)';

  // Section 4: Woman
  const pulse = Number(entry.pulse);
  if (entry.pulse !== '' && !Number.isNaN(pulse) && (pulse < 60 || pulse >= 120)) {
    alerts.pulse = `Abnormal Maternal Pulse (${pulse} bpm; Alert <60 or ≥120)`;
  }
  const sys = Number(entry.systolicBp);
  if (entry.systolicBp !== '' && !Number.isNaN(sys) && (sys < 80 || sys >= 140)) {
    alerts.systolicBp = `Abnormal Systolic BP (${sys} mmHg; Alert <80 or ≥140)`;
  }
  const dia = Number(entry.diastolicBp);
  if (entry.diastolicBp !== '' && !Number.isNaN(dia) && dia >= 90) {
    alerts.diastolicBp = `Elevated Diastolic BP (${dia} mmHg; Alert ≥90)`;
  }
  const temp = Number(entry.temperature);
  if (entry.temperature !== '' && !Number.isNaN(temp) && (temp < 35.0 || temp >= 37.5)) {
    alerts.temperature = `Abnormal Temperature (${temp} °C; Alert <35.0 or ≥37.5)`;
  }
  if (entry.urineProtein === 'P++' || entry.urineProtein === 'P+++' || entry.urineAcetone === 'A++' || entry.urineAcetone === 'A+++') {
    alerts.urine = `Abnormal Urine (${[entry.urineProtein, entry.urineAcetone].filter((x) => x && x !== '0').join(', ')})`;
  }

  // Section 5: Labour Progress
  const cont = Number(entry.contractionsPer10Min);
  if (entry.contractionsPer10Min !== '' && !Number.isNaN(cont) && (cont <= 2 || cont > 5)) {
    alerts.contractionsPer10Min = `Abnormal Contractions (${cont}/10 min; Alert ≤2 or >5)`;
  }
  const dur = Number(entry.contractionDurationSec);
  if (entry.contractionDurationSec !== '' && !Number.isNaN(dur) && (dur < 20 || dur > 60)) {
    alerts.contractionDurationSec = `Abnormal Contraction Duration (${dur}s; Alert <20 or >60)`;
  }

  return alerts;
}

// Detect WHO LCG Cervical Dilatation Lag-Time Alerts across sequential entries
function computeCervixLagAlertEntryIds(entries: LcgEntry[]): Set<string> {
  const flagged = new Set<string>();
  const activeFirst = entries
    .filter((e) => e.stage === 'ACTIVE_FIRST' && e.cervixCm !== '' && !Number.isNaN(Number(e.cervixCm)))
    .sort((a, b) => a.hourSlot - b.hourSlot);

  const firstHourAtCm: Record<number, number> = {};
  for (const e of activeFirst) {
    const cm = Math.round(Number(e.cervixCm));
    if (firstHourAtCm[cm] === undefined) {
      firstHourAtCm[cm] = e.hourSlot;
    } else {
      const elapsed = e.hourSlot - firstHourAtCm[cm];
      const limit = WHO_CERVIX_LAG_HOURS[cm];
      if (limit !== undefined && elapsed >= limit) {
        flagged.add(e.id);
      }
    }
  }
  return flagged;
}

const emptyEntry = (nextHour: number, stage: 'ACTIVE_FIRST' | 'SECOND' = 'ACTIVE_FIRST'): LcgEntry => ({
  id: '',
  stage,
  hourSlot: nextHour,
  recordedTime: new Date().toTimeString().slice(0, 5),
  companion: 'Y',
  painRelief: 'Y',
  oralFluid: 'Y',
  posture: 'MO',
  baselineFhr: '140',
  fhrDeceleration: 'N',
  amnioticFluid: 'C',
  fetalPosition: 'A',
  caput: '0',
  moulding: '0',
  pulse: '82',
  systolicBp: '120',
  diastolicBp: '78',
  temperature: '36.8',
  urineProtein: '0',
  urineAcetone: '0',
  contractionsPer10Min: '3',
  contractionDurationSec: '40',
  cervixCm: stage === 'SECOND' ? '10' : '5',
  descentFifths: '3',
  pushingStarted: stage === 'SECOND',
  oxytocin: '',
  medicine: '',
  ivFluids: '',
  assessment: '',
  plan: '',
  initials: '',
});

const AlertCircleCell: React.FC<{ value: string; isAlert?: boolean; tooltip?: string }> = ({ value, isAlert, tooltip }) => {
  if (!value) return <span style={{ color: '#cbd5e1' }}>—</span>;
  if (!isAlert) return <span style={{ fontWeight: 700, fontSize: '0.75rem' }}>{value}</span>;
  return (
    <Tooltip title={tooltip || 'WHO LCG Alert Threshold Met — Alert Senior Midwife / Doctor'}>
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          px: 0.75,
          py: 0.15,
          borderRadius: '999px',
          border: '2px solid #dc2626',
          bgcolor: '#fef2f2',
          color: '#b91c1c',
          fontWeight: 900,
          fontSize: '0.72rem',
          lineHeight: 1.2,
        }}
      >
        {value}
      </Box>
    </Tooltip>
  );
};

export const WhoLabourCareGuide: React.FC<WhoLabourCareGuideProps> = ({
  patientId,
  patientName,
  patientMrn,
  pregnancyId,
  labourRecordId,
  defaultParity,
  onEntrySaved,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const [loading, setLoading] = useState(false);
  const [lcgId, setLcgId] = useState<string>('');
  const [header, setHeader] = useState<LcgHeader>({
    parity: defaultParity || '',
    labourOnset: 'Spontaneous',
    activeLabourDate: new Date().toISOString().slice(0, 10),
    rupturedMembranesDate: '',
    rupturedMembranesTime: '',
    riskFactors: '',
  });
  const [entries, setEntries] = useState<LcgEntry[]>([]);
  const [savingHeader, setSavingHeader] = useState(false);

  // Entry modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [draft, setDraft] = useState<LcgEntry>(emptyEntry(1, 'ACTIVE_FIRST'));
  const [savingEntry, setSavingEntry] = useState(false);

  const loadLcg = async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const qs = pregnancyId ? `?pregnancyId=${encodeURIComponent(pregnancyId)}` : '';
      const res = await api.get(`/maternity/lcg/${encodeURIComponent(patientId)}${qs}`);
      const d = res.data?.data;
      if (d) {
        setLcgId(d.id || '');
        setHeader({
          parity: d.header?.parity || defaultParity || '',
          labourOnset: d.header?.labourOnset || 'Spontaneous',
          activeLabourDate: d.header?.activeLabourDate || new Date().toISOString().slice(0, 10),
          rupturedMembranesDate: d.header?.rupturedMembranesDate || '',
          rupturedMembranesTime: d.header?.rupturedMembranesTime || '',
          riskFactors: d.header?.riskFactors || '',
        });
        setEntries(Array.isArray(d.entries) ? d.entries : []);
      }
    } catch {
      enqueueSnackbar('Failed to load WHO Labour Care Guide', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLcg();
  }, [patientId, pregnancyId]);

  const cervixLagAlerts = useMemo(() => computeCervixLagAlertEntryIds(entries), [entries]);

  const allActiveAlerts = useMemo(() => {
    const list: Array<{ label: string; slot: string }> = [];
    for (const e of entries) {
      const slotLabel = e.stage === 'SECOND' ? `2nd Stage Hr ${e.hourSlot}` : `1st Stage Hr ${e.hourSlot}`;
      const map = evaluateLcgAlerts(e);
      Object.values(map).forEach((msg) => list.push({ label: msg, slot: slotLabel }));
      if (cervixLagAlerts.has(e.id)) {
        list.push({
          label: `Cervical Dilatation Lag-Time Exceeded at ${e.cervixCm} cm (WHO Limit ≥ ${WHO_CERVIX_LAG_HOURS[Math.round(Number(e.cervixCm))]}h)`,
          slot: slotLabel,
        });
      }
    }
    return list;
  }, [entries, cervixLagAlerts]);

  const handleSaveHeader = async () => {
    setSavingHeader(true);
    try {
      await api.put(`/maternity/lcg/${encodeURIComponent(patientId)}/header`, {
        lcgId,
        ...header,
      });
      enqueueSnackbar('WHO LCG Section 1 header saved', { variant: 'success' });
    } catch {
      enqueueSnackbar('Failed to save Section 1 header', { variant: 'error' });
    } finally {
      setSavingHeader(false);
    }
  };

  const openNewEntryModal = (stage: 'ACTIVE_FIRST' | 'SECOND' = 'ACTIVE_FIRST') => {
    const stageEntries = entries.filter((e) => e.stage === stage);
    const maxSlot = stageEntries.reduce((m, e) => Math.max(m, Number(e.hourSlot || 0)), 0);
    const maxAllowed = stage === 'SECOND' ? 3 : 12;
    const nextSlot = Math.min(maxSlot + 1, maxAllowed);
    const lastEntry = stageEntries[stageEntries.length - 1];
    const base = emptyEntry(nextSlot, stage);
    if (lastEntry) {
      base.cervixCm = lastEntry.cervixCm || base.cervixCm;
      base.descentFifths = lastEntry.descentFifths || base.descentFifths;
      base.companion = lastEntry.companion || 'Y';
      base.painRelief = lastEntry.painRelief || 'Y';
      base.oralFluid = lastEntry.oralFluid || 'Y';
      base.posture = lastEntry.posture || 'MO';
    }
    setDraft(base);
    setEntryModalOpen(true);
  };

  const handleSaveEntry = async () => {
    setSavingEntry(true);
    try {
      const res = await api.post(`/maternity/lcg/${encodeURIComponent(patientId)}/entry`, {
        lcgId,
        pregnancyId,
        labourRecordId,
        entry: draft,
      });
      const updated = res.data?.data?.entries || [];
      setEntries(updated);
      if (res.data?.data?.id) setLcgId(res.data.data.id);
      setEntryModalOpen(false);
      enqueueSnackbar('WHO Labour Care Guide observation logged!', { variant: 'success' });
      onEntrySaved?.();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save LCG observation', { variant: 'error' });
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!window.confirm('Delete this WHO LCG observation column?')) return;
    try {
      const res = await api.delete(`/maternity/lcg/${encodeURIComponent(patientId)}/entry/${encodeURIComponent(entryId)}`);
      setEntries(res.data?.data?.entries || []);
      enqueueSnackbar('Observation removed', { variant: 'info' });
    } catch {
      enqueueSnackbar('Failed to delete observation', { variant: 'error' });
    }
  };

  // Lookup map by stage + hourSlot
  const slotMap = useMemo(() => {
    const map: Record<string, LcgEntry> = {};
    entries.forEach((e) => {
      map[`${e.stage}-${e.hourSlot}`] = e;
    });
    return map;
  }, [entries]);

  const draftAlerts = useMemo(() => evaluateLcgAlerts(draft), [draft]);

  // Build SVG coordinate helpers for Section 5 (Cervix X + Descent O)
  const buildSvgChartMarkup = () => {
    const leftPad = 92;
    const colW = 46;
    const totalCols = 15; // 12 Active First Stage + 3 Second Stage
    const width = leftPad + totalCols * colW + 16;
    const cervixTop = 26;
    const cervixRowH = 22; // 10, 9, 8, 7, 6, 5 (6 rows -> 132px)
    const descentTop = cervixTop + 6 * cervixRowH + 26;
    const descentRowH = 18; // 5, 4, 3, 2, 1, 0 (6 rows -> 108px)
    const height = descentTop + 6 * descentRowH + 22;

    const xFor = (stage: 'ACTIVE_FIRST' | 'SECOND', hourSlot: number) => {
      const colIndex = stage === 'SECOND' ? 12 + (hourSlot - 1) : hourSlot - 1;
      return leftPad + colIndex * colW + colW / 2;
    };
    const yForCervix = (cm: number) => {
      const clamped = Math.max(5, Math.min(10, cm));
      return cervixTop + (10 - clamped) * cervixRowH + cervixRowH / 2;
    };
    const yForDescent = (fifths: number) => {
      const clamped = Math.max(0, Math.min(5, fifths));
      return descentTop + (5 - clamped) * descentRowH + descentRowH / 2;
    };

    const cervixPts = entries
      .filter((e) => e.cervixCm !== '' && !Number.isNaN(Number(e.cervixCm)))
      .map((e) => ({
        x: xFor(e.stage, e.hourSlot),
        y: yForCervix(Number(e.cervixCm)),
        cm: Number(e.cervixCm),
        isAlert: cervixLagAlerts.has(e.id),
        pushing: e.stage === 'SECOND' && e.pushingStarted,
        id: e.id,
      }));

    const descentPts = entries
      .filter((e) => e.descentFifths !== '' && !Number.isNaN(Number(e.descentFifths)))
      .map((e) => ({
        x: xFor(e.stage, e.hourSlot),
        y: yForDescent(Number(e.descentFifths)),
        fifths: Number(e.descentFifths),
        id: e.id,
      }));

    return { width, height, leftPad, colW, totalCols, cervixTop, cervixRowH, descentTop, descentRowH, cervixPts, descentPts };
  };

  const svgData = useMemo(buildSvgChartMarkup, [entries, cervixLagAlerts]);

  const handlePrintOfficialLcg = () => {
    const colKeys = [
      ...ACTIVE_FIRST_HOURS.map((h) => ({ stage: 'ACTIVE_FIRST' as const, h, label: `${h}` })),
      ...SECOND_STAGE_HOURS.map((h) => ({ stage: 'SECOND' as const, h, label: `2S-${h}` })),
    ];

    const renderRow = (label: string, alertText: string, getter: (e?: LcgEntry) => { val: string; alert?: boolean }) => {
      const cells = colKeys
        .map(({ stage, h }) => {
          const e = slotMap[`${stage}-${h}`];
          const { val, alert } = getter(e);
          return `<td class="${alert ? 'alert-cell' : ''}">${val || ''}</td>`;
        })
        .join('');
      return `<tr><td class="row-lbl">${label}</td><td class="alert-col">${alertText}</td>${cells}</tr>`;
    };

    const cervixPolyline = svgData.cervixPts.map((p) => `${p.x},${p.y}`).join(' ');
    const descentPolyline = svgData.descentPts.map((p) => `${p.x},${p.y}`).join(' ');

    const svgPrint = `
      <svg viewBox="0 0 ${svgData.width} ${svgData.height}" width="100%" style="max-height:240px;border:1px solid #94a3b8;background:#fff;">
        <rect x="0" y="0" width="${svgData.leftPad}" height="${svgData.height}" fill="#f1f5f9" />
        <line x1="${svgData.leftPad + 12 * svgData.colW}" y1="0" x2="${svgData.leftPad + 12 * svgData.colW}" y2="${svgData.height}" stroke="#0f766e" stroke-width="2" />
        <text x="${svgData.leftPad + 6 * svgData.colW}" y="15" text-anchor="middle" font-size="10" font-weight="bold" fill="#0f766e">ACTIVE FIRST STAGE (Hours 1–12)</text>
        <text x="${svgData.leftPad + 13.5 * svgData.colW}" y="15" text-anchor="middle" font-size="10" font-weight="bold" fill="#7c2d12">2ND STAGE</text>
        ${[10, 9, 8, 7, 6, 5].map((cm, idx) => {
          const y = svgData.cervixTop + idx * svgData.cervixRowH;
          const lag = WHO_CERVIX_LAG_HOURS[cm] ? `≥${WHO_CERVIX_LAG_HOURS[cm]}h` : '';
          return `
            <line x1="${svgData.leftPad}" y1="${y}" x2="${svgData.width - 16}" y2="${y}" stroke="#cbd5e1" stroke-width="1" />
            <text x="12" y="${y + 14}" font-size="10" font-weight="bold" fill="#0f172a">Cervix ${cm}cm</text>
            <text x="66" y="${y + 14}" font-size="9" font-weight="bold" fill="#b91c1c">${lag}</text>
          `;
        }).join('')}
        ${[5, 4, 3, 2, 1, 0].map((f, idx) => {
          const y = svgData.descentTop + idx * svgData.descentRowH;
          return `
            <line x1="${svgData.leftPad}" y1="${y}" x2="${svgData.width - 16}" y2="${y}" stroke="#cbd5e1" stroke-width="1" />
            <text x="12" y="${y + 12}" font-size="10" font-weight="bold" fill="#1e40af">Descent ${f}/5</text>
          `;
        }).join('')}
        ${cervixPolyline ? `<polyline points="${cervixPolyline}" fill="none" stroke="#0f172a" stroke-width="2" />` : ''}
        ${svgData.cervixPts.map((p) => `
          ${p.isAlert ? `<circle cx="${p.x}" cy="${p.y}" r="9" fill="#fef2f2" stroke="#dc2626" stroke-width="2" />` : ''}
          <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="12" font-weight="bold" fill="${p.isAlert ? '#dc2626' : '#0f172a'}">${p.pushing ? 'P' : 'X'}</text>
        `).join('')}
        ${descentPolyline ? `<polyline points="${descentPolyline}" fill="none" stroke="#2563eb" stroke-width="2" stroke-dasharray="4 2" />` : ''}
        ${svgData.descentPts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="5" fill="#fff" stroke="#2563eb" stroke-width="2" />`).join('')}
      </svg>
    `;

    openHospitalPrintPreview({
      title: `WHO Labour Care Guide (LCG) — ${patientName}`,
      pdfFileName: `WHO_Labour_Care_Guide_${patientName.replace(/\s+/g, '_')}.pdf`,
      landscape: true,
      styles: `
        body { font-family: Arial, sans-serif; font-size: 9.5px; color: #0f172a; margin: 0; padding: 10px; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f766e; padding-bottom: 6px; margin-bottom: 8px; }
        .hdr h2 { margin: 0; font-size: 14px; color: #0f766e; }
        .meta { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; border: 1px solid #94a3b8; padding: 6px; margin-bottom: 8px; background: #f8fafc; font-size: 9px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
        th, td { border: 1px solid #94a3b8; padding: 2px 3px; text-align: center; font-size: 8.5px; }
        th { background: #0f766e; color: #fff; }
        .sec-hdr td { background: #ccfbf1; color: #134e4a; font-weight: bold; text-align: left; padding-left: 6px; }
        .row-lbl { text-align: left; font-weight: bold; width: 110px; background: #f8fafc; }
        .alert-col { width: 58px; background: #fef2f2; color: #991b1b; font-weight: bold; }
        .alert-cell { background: #fee2e2; color: #b91c1c; font-weight: bold; border: 2px solid #dc2626 !important; }
      `,
      bodyHtml: `
        <div class="hdr">
          <div>
            <h2>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA — WHO LABOUR CARE GUIDE (LCG)</h2>
            <div style="font-size:9px;color:#475569;">Instructions: Any observation meeting criteria in the ALERT column is circled in red; alert senior midwife/doctor and document Assessment &amp; Plan.</div>
          </div>
          <div style="text-align:right;font-size:9px;">Printed: ${new Date().toLocaleString('en-GB')}</div>
        </div>
        <div class="meta">
          <div><strong>Name:</strong> ${patientName} (${patientMrn || '—'})</div>
          <div><strong>Parity:</strong> ${header.parity || '—'}</div>
          <div><strong>Labour Onset:</strong> ${header.labourOnset || '—'}</div>
          <div><strong>Active Labour Date:</strong> ${header.activeLabourDate || '—'}</div>
          <div><strong>Ruptured Membranes:</strong> ${header.rupturedMembranesDate || '—'} ${header.rupturedMembranesTime || ''}</div>
          <div><strong>Risk Factors:</strong> ${header.riskFactors || 'None documented'}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Section / Parameter</th>
              <th>ALERT</th>
              ${colKeys.map((c) => `<th>${c.label}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${renderRow('Time', '—', (e) => ({ val: e?.recordedTime || '' }))}
            <tr class="sec-hdr"><td colspan="${colKeys.length + 2}">SECTION 2: SUPPORTIVE CARE</td></tr>
            ${renderRow('Companion', 'N', (e) => ({ val: e?.companion || '', alert: e?.companion === 'N' }))}
            ${renderRow('Pain relief', 'N', (e) => ({ val: e?.painRelief || '', alert: e?.painRelief === 'N' }))}
            ${renderRow('Oral fluid', 'N', (e) => ({ val: e?.oralFluid || '', alert: e?.oralFluid === 'N' }))}
            ${renderRow('Posture', 'SP', (e) => ({ val: e?.posture || '', alert: e?.posture === 'SP' }))}
            <tr class="sec-hdr"><td colspan="${colKeys.length + 2}">SECTION 3: BABY</td></tr>
            ${renderRow('Baseline FHR', '<110, ≥160', (e) => ({ val: e?.baselineFhr || '', alert: e ? Boolean(evaluateLcgAlerts(e).baselineFhr) : false }))}
            ${renderRow('FHR Deceleration', 'L', (e) => ({ val: e?.fhrDeceleration || '', alert: e?.fhrDeceleration === 'L' }))}
            ${renderRow('Amniotic Fluid', 'M+++, B', (e) => ({ val: e?.amnioticFluid || '', alert: e?.amnioticFluid === 'M+++' || e?.amnioticFluid === 'B' }))}
            ${renderRow('Fetal Position', 'P, T', (e) => ({ val: e?.fetalPosition || '', alert: e?.fetalPosition === 'P' || e?.fetalPosition === 'T' }))}
            ${renderRow('Caput', '+++', (e) => ({ val: e?.caput || '', alert: e?.caput === '+++' }))}
            ${renderRow('Moulding', '+++', (e) => ({ val: e?.moulding || '', alert: e?.moulding === '+++' }))}
            <tr class="sec-hdr"><td colspan="${colKeys.length + 2}">SECTION 4: WOMAN</td></tr>
            ${renderRow('Pulse (bpm)', '<60, ≥120', (e) => ({ val: e?.pulse || '', alert: e ? Boolean(evaluateLcgAlerts(e).pulse) : false }))}
            ${renderRow('Systolic BP', '<80, ≥140', (e) => ({ val: e?.systolicBp || '', alert: e ? Boolean(evaluateLcgAlerts(e).systolicBp) : false }))}
            ${renderRow('Diastolic BP', '≥90', (e) => ({ val: e?.diastolicBp || '', alert: e ? Boolean(evaluateLcgAlerts(e).diastolicBp) : false }))}
            ${renderRow('Temperature °C', '<35.0, ≥37.5', (e) => ({ val: e?.temperature || '', alert: e ? Boolean(evaluateLcgAlerts(e).temperature) : false }))}
            ${renderRow('Urine (P / A)', 'P++, A++', (e) => ({ val: e ? [e.urineProtein, e.urineAcetone].filter((x) => x && x !== '0').join('/') || 'Nil' : '', alert: e ? Boolean(evaluateLcgAlerts(e).urine) : false }))}
            <tr class="sec-hdr"><td colspan="${colKeys.length + 2}">SECTION 5: LABOUR PROGRESS — CONTRACTIONS</td></tr>
            ${renderRow('Contractions /10m', '≤2, >5', (e) => ({ val: e?.contractionsPer10Min || '', alert: e ? Boolean(evaluateLcgAlerts(e).contractionsPer10Min) : false }))}
            ${renderRow('Duration (sec)', '<20, >60', (e) => ({ val: e?.contractionDurationSec || '', alert: e ? Boolean(evaluateLcgAlerts(e).contractionDurationSec) : false }))}
          </tbody>
        </table>
        ${svgPrint}
        <table style="margin-top:6px;">
          <tbody>
            <tr class="sec-hdr"><td colspan="${colKeys.length + 2}">SECTION 6: MEDICATION &amp; SECTION 7: SHARED DECISION-MAKING</td></tr>
            ${renderRow('Oxytocin', '—', (e) => ({ val: e?.oxytocin || '' }))}
            ${renderRow('Medicine', '—', (e) => ({ val: e?.medicine || '' }))}
            ${renderRow('IV Fluids', '—', (e) => ({ val: e?.ivFluids || '' }))}
            ${renderRow('Assessment', '—', (e) => ({ val: e?.assessment || '' }))}
            ${renderRow('Plan', '—', (e) => ({ val: e?.plan || '' }))}
            ${renderRow('Initials', '—', (e) => ({ val: e?.initials || '' }))}
          </tbody>
        </table>
      `,
    });
  };

  return (
    <Card sx={{ borderRadius: 3, border: '1px solid #99f6e4', boxShadow: '0 4px 20px rgba(15,118,110,0.08)' }}>
      <CardHeader
        avatar={<Timeline sx={{ color: '#0f766e' }} />}
        title={
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h6" fontWeight={900} color="#0f766e">
              WHO Labour Care Guide (LCG)
            </Typography>
            <Chip size="small" label="WHO Standard (Replaces Legacy Partograph)" sx={{ bgcolor: '#ccfbf1', color: '#115e59', fontWeight: 800, fontSize: '0.7rem' }} />
          </Stack>
        }
        subheader={`Active First Stage (≥ 5 cm) & Second Stage Surveillance for ${patientName}${patientMrn ? ` (${patientMrn})` : ''}`}
        action={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              size="small"
              variant="outlined"
              startIcon={<Print />}
              onClick={handlePrintOfficialLcg}
              sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#0f766e', color: '#0f766e' }}
            >
              Print WHO LCG
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<Add />}
              onClick={() => openNewEntryModal('ACTIVE_FIRST')}
              sx={{ textTransform: 'none', fontWeight: 800, bgcolor: '#0f766e', '&:hover': { bgcolor: '#115e59' } }}
            >
              Log LCG Observation
            </Button>
          </Stack>
        }
      />
      <Divider />
      <CardContent>
        {loading ? (
          <Box sx={{ py: 5, textAlign: 'center' }}><CircularProgress /></Box>
        ) : (
          <Stack spacing={2.5}>
            {/* Live WHO LCG Alert Banner */}
            {allActiveAlerts.length > 0 && (
              <Alert severity="error" icon={<WarningAmber />} sx={{ borderRadius: 2 }}>
                <Typography variant="subtitle2" fontWeight={900}>
                  {allActiveAlerts.length} WHO Labour Care Guide Alert{allActiveAlerts.length > 1 ? 's' : ''} Triggered — Alert Senior Midwife / Doctor &amp; Document Plan!
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                  {allActiveAlerts.slice(0, 8).map((a, i) => (
                    <Chip key={i} size="small" color="error" label={`${a.slot}: ${a.label}`} sx={{ fontWeight: 700, fontSize: '0.7rem' }} />
                  ))}
                </Stack>
              </Alert>
            )}

            {/* SECTION 1: Identifying Information & Labour Characteristics */}
            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, bgcolor: '#f0fdfa', borderColor: '#99f6e4' }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 1.25 }}>
                <Typography variant="subtitle2" fontWeight={900} color="#115e59">
                  Section 1 — Admission &amp; Labour Characteristics
                </Typography>
                <Button size="small" startIcon={<Save />} onClick={handleSaveHeader} disabled={savingHeader} sx={{ textTransform: 'none', fontWeight: 700 }}>
                  {savingHeader ? 'Saving...' : 'Save Section 1'}
                </Button>
              </Stack>
              <Grid container spacing={1.5}>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" label="Parity" value={header.parity} onChange={(e) => setHeader({ ...header, parity: e.target.value })} placeholder="e.g. G2 P1" />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField select fullWidth size="small" label="Labour Onset" value={header.labourOnset} onChange={(e) => setHeader({ ...header, labourOnset: e.target.value })}>
                    <MenuItem value="Spontaneous">Spontaneous</MenuItem>
                    <MenuItem value="Induced">Induced</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={4} md={2.5}>
                  <TextField fullWidth size="small" type="date" label="Active Labour Date (≥5cm)" InputLabelProps={{ shrink: true }} value={header.activeLabourDate} onChange={(e) => setHeader({ ...header, activeLabourDate: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" type="date" label="Ruptured Membranes Date" InputLabelProps={{ shrink: true }} value={header.rupturedMembranesDate} onChange={(e) => setHeader({ ...header, rupturedMembranesDate: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={1.5}>
                  <TextField fullWidth size="small" type="time" label="ROM Time" InputLabelProps={{ shrink: true }} value={header.rupturedMembranesTime} onChange={(e) => setHeader({ ...header, rupturedMembranesTime: e.target.value })} />
                </Grid>
                <Grid item xs={12} sm={8} md={2}>
                  <TextField fullWidth size="small" label="Risk Factors" value={header.riskFactors} onChange={(e) => setHeader({ ...header, riskFactors: e.target.value })} placeholder="e.g. Prev CS, PIH" />
                </Grid>
              </Grid>
            </Paper>

            {/* SECTION 5 VISUAL GRAPH: Cervix [Plot X] & Descent [Plot O] */}
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#ffffff' }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                  Section 5 — Labour Progress Graph: Cervix [Plot X] (5–10 cm) &amp; Descent [Plot O] (5–0 Fifths)
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label="X = Cervix (cm)" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.7rem' }} />
                  <Chip size="small" label="O = Descent (/5)" color="primary" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.7rem' }} />
                  <Chip size="small" label="P = Pushing (2nd Stage)" color="secondary" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.7rem' }} />
                </Stack>
              </Stack>
              <Box sx={{ overflowX: 'auto' }}>
                <svg viewBox={`0 0 ${svgData.width} ${svgData.height}`} style={{ width: '100%', minWidth: 680, height: 'auto', display: 'block' }}>
                  {/* Left axis background */}
                  <rect x={0} y={0} width={svgData.leftPad} height={svgData.height} fill="#f1f5f9" />
                  {/* Stage header labels */}
                  <text x={svgData.leftPad + 6 * svgData.colW} y={16} textAnchor="middle" fontSize={11} fontWeight="bold" fill="#0f766e">
                    ACTIVE FIRST STAGE (Hours 1–12)
                  </text>
                  <text x={svgData.leftPad + 13.5 * svgData.colW} y={16} textAnchor="middle" fontSize={11} fontWeight="bold" fill="#9a3412">
                    SECOND STAGE (1–3h)
                  </text>

                  {/* Vertical hour grid lines */}
                  {Array.from({ length: svgData.totalCols + 1 }).map((_, i) => {
                    const x = svgData.leftPad + i * svgData.colW;
                    const isStageDivider = i === 12;
                    return (
                      <line
                        key={i}
                        x1={x}
                        y1={svgData.cervixTop}
                        x2={x}
                        y2={svgData.descentTop + 6 * svgData.descentRowH}
                        stroke={isStageDivider ? '#0f766e' : '#e2e8f0'}
                        strokeWidth={isStageDivider ? 2.5 : 1}
                      />
                    );
                  })}

                  {/* Cervix rows (10 down to 5) + WHO Lag-Time Alert Thresholds */}
                  {[10, 9, 8, 7, 6, 5].map((cm, idx) => {
                    const y = svgData.cervixTop + idx * svgData.cervixRowH;
                    const lag = WHO_CERVIX_LAG_HOURS[cm] ? `≥${WHO_CERVIX_LAG_HOURS[cm]}h` : '';
                    return (
                      <g key={cm}>
                        <line x1={svgData.leftPad} y1={y} x2={svgData.width - 16} y2={y} stroke="#cbd5e1" strokeWidth={1} />
                        <text x={10} y={y + 15} fontSize={10.5} fontWeight="bold" fill="#0f172a">
                          {cm} cm
                        </text>
                        {lag && (
                          <text x={54} y={y + 15} fontSize={9.5} fontWeight="bold" fill="#b91c1c">
                            {lag}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <line x1={svgData.leftPad} y1={svgData.cervixTop + 6 * svgData.cervixRowH} x2={svgData.width - 16} y2={svgData.cervixTop + 6 * svgData.cervixRowH} stroke="#64748b" strokeWidth={1.5} />

                  {/* Hour ticks between Cervix and Descent */}
                  {[...ACTIVE_FIRST_HOURS, ...SECOND_STAGE_HOURS].map((h, i) => (
                    <text
                      key={i}
                      x={svgData.leftPad + i * svgData.colW + svgData.colW / 2}
                      y={svgData.cervixTop + 6 * svgData.cervixRowH + 16}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight="bold"
                      fill={i >= 12 ? '#9a3412' : '#475569'}
                    >
                      {i >= 12 ? `2S-${h}h` : `${h}h`}
                    </text>
                  ))}

                  {/* Descent rows (5 down to 0) */}
                  {[5, 4, 3, 2, 1, 0].map((f, idx) => {
                    const y = svgData.descentTop + idx * svgData.descentRowH;
                    return (
                      <g key={f}>
                        <line x1={svgData.leftPad} y1={y} x2={svgData.width - 16} y2={y} stroke="#e2e8f0" strokeWidth={1} />
                        <text x={10} y={y + 13} fontSize={10} fontWeight="bold" fill="#1d4ed8">
                          Descent {f}/5
                        </text>
                      </g>
                    );
                  })}
                  <line x1={svgData.leftPad} y1={svgData.descentTop + 6 * svgData.descentRowH} x2={svgData.width - 16} y2={svgData.descentTop + 6 * svgData.descentRowH} stroke="#64748b" strokeWidth={1.5} />

                  {/* Plotted Cervix line + X / P markers */}
                  {svgData.cervixPts.length > 1 && (
                    <polyline
                      points={svgData.cervixPts.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#0f172a"
                      strokeWidth={2.2}
                    />
                  )}
                  {svgData.cervixPts.map((p) => (
                    <g key={p.id}>
                      {p.isAlert && <circle cx={p.x} cy={p.y} r={10} fill="#fef2f2" stroke="#dc2626" strokeWidth={2} />}
                      <text x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize={13} fontWeight="bold" fill={p.isAlert ? '#dc2626' : p.pushing ? '#7e22ce' : '#0f172a'}>
                        {p.pushing ? 'P' : 'X'}
                      </text>
                    </g>
                  ))}

                  {/* Plotted Descent line + O markers */}
                  {svgData.descentPts.length > 1 && (
                    <polyline
                      points={svgData.descentPts.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth={2}
                      strokeDasharray="4 2"
                    />
                  )}
                  {svgData.descentPts.map((p) => (
                    <circle key={p.id} cx={p.x} cy={p.y} r={5.5} fill="#ffffff" stroke="#2563eb" strokeWidth={2.2} />
                  ))}
                </svg>
              </Box>
            </Paper>

            {/* FULL 7-SECTION WHO LCG OBSERVATION TABLE */}
            <Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                  Full WHO Labour Care Guide Observations (Sections 2–7)
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  startIcon={<Add />}
                  onClick={() => openNewEntryModal('SECOND')}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  + Log Second Stage Entry
                </Button>
              </Stack>

              {entries.length === 0 ? (
                <Alert severity="info" sx={{ borderRadius: 2 }}>
                  No WHO Labour Care Guide observations recorded yet. Click <strong>&ldquo;Log LCG Observation&rdquo;</strong> when active labour (≥ 5 cm cervical dilatation) begins.
                </Alert>
              ) : (
                <TableContainer component={Paper} variant="outlined" sx={{ overflowX: 'auto', borderRadius: 2 }}>
                  <Table size="small" sx={{ '& th, & td': { borderRight: '1px solid #e2e8f0', px: 1, py: 0.65 } }}>
                    <TableHead>
                      <TableRow sx={{ bgcolor: '#0f766e', '& th': { color: '#fff', fontWeight: 800, fontSize: '0.72rem', whiteSpace: 'nowrap' } }}>
                        <TableCell sx={{ minWidth: 140 }}>WHO Section / Field</TableCell>
                        <TableCell sx={{ bgcolor: '#991b1b', minWidth: 74, textAlign: 'center' }}>ALERT</TableCell>
                        {entries.map((e) => (
                          <TableCell key={e.id} align="center" sx={{ minWidth: 88, bgcolor: e.stage === 'SECOND' ? '#7c2d12' : '#0f766e' }}>
                            <Stack direction="row" spacing={0.25} alignItems="center" justifyContent="center">
                              <span>{e.stage === 'SECOND' ? `2S-Hr ${e.hourSlot}` : `Hr ${e.hourSlot}`}</span>
                              <IconButton
                                size="small"
                                sx={{ color: '#fff', p: 0.25 }}
                                onClick={() => {
                                  setDraft({ ...e });
                                  setEntryModalOpen(true);
                                }}
                              >
                                <Edit sx={{ fontSize: 13 }} />
                              </IconButton>
                              <IconButton size="small" sx={{ color: '#fecaca', p: 0.25 }} onClick={() => handleDeleteEntry(e.id)}>
                                <Delete sx={{ fontSize: 13 }} />
                              </IconButton>
                            </Stack>
                            <Typography variant="caption" sx={{ display: 'block', color: '#ccfbf1', fontSize: '0.66rem' }}>
                              {e.recordedTime || '—'}
                            </Typography>
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {/* Section 2: Supportive Care */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 2 — SUPPORTIVE CARE
                        </TableCell>
                      </TableRow>
                      {[
                        { label: 'Companion', alert: 'N', key: 'companion' as const },
                        { label: 'Pain relief', alert: 'N', key: 'painRelief' as const },
                        { label: 'Oral fluid', alert: 'N', key: 'oralFluid' as const },
                        { label: 'Posture', alert: 'SP', key: 'posture' as const },
                      ].map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>{row.alert}</TableCell>
                          {entries.map((e) => {
                            const alerts = evaluateLcgAlerts(e);
                            return (
                              <TableCell key={e.id} align="center">
                                <AlertCircleCell value={e[row.key]} isAlert={Boolean(alerts[row.key])} tooltip={alerts[row.key]} />
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}

                      {/* Section 3: Baby */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 3 — BABY
                        </TableCell>
                      </TableRow>
                      {[
                        { label: 'Baseline FHR (bpm)', alert: '<110, ≥160', key: 'baselineFhr' as const },
                        { label: 'FHR Deceleration', alert: 'L', key: 'fhrDeceleration' as const },
                        { label: 'Amniotic Fluid', alert: 'M+++, B', key: 'amnioticFluid' as const },
                        { label: 'Fetal Position', alert: 'P, T', key: 'fetalPosition' as const },
                        { label: 'Caput', alert: '+++', key: 'caput' as const },
                        { label: 'Moulding', alert: '+++', key: 'moulding' as const },
                      ].map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>{row.alert}</TableCell>
                          {entries.map((e) => {
                            const alerts = evaluateLcgAlerts(e);
                            return (
                              <TableCell key={e.id} align="center">
                                <AlertCircleCell value={e[row.key]} isAlert={Boolean(alerts[row.key])} tooltip={alerts[row.key]} />
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}

                      {/* Section 4: Woman */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 4 — WOMAN
                        </TableCell>
                      </TableRow>
                      {[
                        { label: 'Pulse (bpm)', alert: '<60, ≥120', key: 'pulse' as const },
                        { label: 'Systolic BP', alert: '<80, ≥140', key: 'systolicBp' as const },
                        { label: 'Diastolic BP', alert: '≥90', key: 'diastolicBp' as const },
                        { label: 'Temperature (°C)', alert: '<35.0, ≥37.5', key: 'temperature' as const },
                      ].map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>{row.alert}</TableCell>
                          {entries.map((e) => {
                            const alerts = evaluateLcgAlerts(e);
                            return (
                              <TableCell key={e.id} align="center">
                                <AlertCircleCell value={e[row.key]} isAlert={Boolean(alerts[row.key])} tooltip={alerts[row.key]} />
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                      <TableRow hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>Urine (Protein / Acetone)</TableCell>
                        <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>P++, A++</TableCell>
                        {entries.map((e) => {
                          const alerts = evaluateLcgAlerts(e);
                          const val = [e.urineProtein, e.urineAcetone].filter((x) => x && x !== '0').join(' / ') || 'Nil';
                          return (
                            <TableCell key={e.id} align="center">
                              <AlertCircleCell value={val} isAlert={Boolean(alerts.urine)} tooltip={alerts.urine} />
                            </TableCell>
                          );
                        })}
                      </TableRow>

                      {/* Section 5: Contractions & Progress */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 5 — LABOUR PROGRESS
                        </TableCell>
                      </TableRow>
                      <TableRow hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>Contractions / 10 min</TableCell>
                        <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>≤2, &gt;5</TableCell>
                        {entries.map((e) => {
                          const alerts = evaluateLcgAlerts(e);
                          return (
                            <TableCell key={e.id} align="center">
                              <AlertCircleCell value={e.contractionsPer10Min} isAlert={Boolean(alerts.contractionsPer10Min)} tooltip={alerts.contractionsPer10Min} />
                            </TableCell>
                          );
                        })}
                      </TableRow>
                      <TableRow hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>Duration (sec)</TableCell>
                        <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.7rem' }}>&lt;20, &gt;60</TableCell>
                        {entries.map((e) => {
                          const alerts = evaluateLcgAlerts(e);
                          return (
                            <TableCell key={e.id} align="center">
                              <AlertCircleCell value={e.contractionDurationSec} isAlert={Boolean(alerts.contractionDurationSec)} tooltip={alerts.contractionDurationSec} />
                            </TableCell>
                          );
                        })}
                      </TableRow>
                      <TableRow hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>Cervix [Plot X] (cm)</TableCell>
                        <TableCell align="center" sx={{ bgcolor: '#fef2f2', color: '#991b1b', fontWeight: 800, fontSize: '0.68rem' }}>Lag Time</TableCell>
                        {entries.map((e) => (
                          <TableCell key={e.id} align="center">
                            <AlertCircleCell
                              value={e.cervixCm ? `${e.cervixCm} cm${e.pushingStarted ? ' (P)' : ''}` : ''}
                              isAlert={cervixLagAlerts.has(e.id)}
                              tooltip="WHO Cervical Dilatation Lag-Time Exceeded"
                            />
                          </TableCell>
                        ))}
                      </TableRow>
                      <TableRow hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>Descent [Plot O] (/5)</TableCell>
                        <TableCell align="center" sx={{ color: '#94a3b8', fontSize: '0.7rem' }}>—</TableCell>
                        {entries.map((e) => (
                          <TableCell key={e.id} align="center" sx={{ fontWeight: 700, fontSize: '0.75rem', color: '#1d4ed8' }}>
                            {e.descentFifths !== '' ? `${e.descentFifths}/5` : '—'}
                          </TableCell>
                        ))}
                      </TableRow>

                      {/* Section 6: Medication */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 6 — MEDICATION
                        </TableCell>
                      </TableRow>
                      {[
                        { label: 'Oxytocin (U/L, drops/min)', key: 'oxytocin' as const },
                        { label: 'Medicine', key: 'medicine' as const },
                        { label: 'IV Fluids', key: 'ivFluids' as const },
                      ].map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ color: '#94a3b8', fontSize: '0.7rem' }}>—</TableCell>
                          {entries.map((e) => (
                            <TableCell key={e.id} align="center" sx={{ fontSize: '0.72rem' }}>{e[row.key] || '—'}</TableCell>
                          ))}
                        </TableRow>
                      ))}

                      {/* Section 7: Shared Decision-Making */}
                      <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                        <TableCell colSpan={entries.length + 2} sx={{ fontWeight: 900, color: '#115e59', fontSize: '0.72rem' }}>
                          SECTION 7 — SHARED DECISION-MAKING
                        </TableCell>
                      </TableRow>
                      {[
                        { label: 'Assessment', key: 'assessment' as const },
                        { label: 'Plan', key: 'plan' as const },
                        { label: 'Initials', key: 'initials' as const },
                      ].map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '0.74rem' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ color: '#94a3b8', fontSize: '0.7rem' }}>—</TableCell>
                          {entries.map((e) => (
                            <TableCell key={e.id} align="center" sx={{ fontSize: '0.72rem', maxWidth: 140, whiteSpace: 'normal' }}>{e[row.key] || '—'}</TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          </Stack>
        )}
      </CardContent>

      {/* Log / Edit WHO LCG Observation Dialog */}
      <Dialog open={entryModalOpen} onClose={() => setEntryModalOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#0f766e', color: '#fff' }}>
          {draft.id ? 'Edit WHO Labour Care Guide Observation' : 'Log WHO Labour Care Guide (LCG) Observation'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.25}>
            {Object.keys(draftAlerts).length > 0 && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                <strong>WHO LCG Alert Thresholds Met:</strong> {Object.values(draftAlerts).join(' • ')}
              </Alert>
            )}

            {/* Stage & Time */}
            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={4}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Labour Stage"
                  value={draft.stage}
                  onChange={(e) => {
                    const st = e.target.value as 'ACTIVE_FIRST' | 'SECOND';
                    setDraft({ ...draft, stage: st, hourSlot: st === 'SECOND' ? Math.min(draft.hourSlot, 3) : draft.hourSlot, pushingStarted: st === 'SECOND' });
                  }}
                >
                  <MenuItem value="ACTIVE_FIRST">Active First Stage (Hours 1–12)</MenuItem>
                  <MenuItem value="SECOND">Second Stage (Hours 1–3)</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={6} sm={4}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Hour Column"
                  value={draft.hourSlot}
                  onChange={(e) => setDraft({ ...draft, hourSlot: Number(e.target.value) })}
                >
                  {(draft.stage === 'SECOND' ? SECOND_STAGE_HOURS : ACTIVE_FIRST_HOURS).map((h) => (
                    <MenuItem key={h} value={h}>Hour {h}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={6} sm={4}>
                <TextField fullWidth size="small" type="time" label="Observation Time" InputLabelProps={{ shrink: true }} value={draft.recordedTime} onChange={(e) => setDraft({ ...draft, recordedTime: e.target.value })} />
              </Grid>
            </Grid>

            {/* Section 2: Supportive Care */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 2 — SUPPORTIVE CARE</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Companion (Alert: N)" value={draft.companion} onChange={(e) => setDraft({ ...draft, companion: e.target.value })}>
                    <MenuItem value="Y">Y — Yes</MenuItem>
                    <MenuItem value="N">N — No (Alert)</MenuItem>
                    <MenuItem value="D">D — Declined</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Pain Relief (Alert: N)" value={draft.painRelief} onChange={(e) => setDraft({ ...draft, painRelief: e.target.value })}>
                    <MenuItem value="Y">Y — Yes</MenuItem>
                    <MenuItem value="N">N — No (Alert)</MenuItem>
                    <MenuItem value="D">D — Declined</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Oral Fluid (Alert: N)" value={draft.oralFluid} onChange={(e) => setDraft({ ...draft, oralFluid: e.target.value })}>
                    <MenuItem value="Y">Y — Yes</MenuItem>
                    <MenuItem value="N">N — No (Alert)</MenuItem>
                    <MenuItem value="D">D — Declined</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Posture (Alert: SP)" value={draft.posture} onChange={(e) => setDraft({ ...draft, posture: e.target.value })}>
                    <MenuItem value="MO">MO — Mobile / Upright</MenuItem>
                    <MenuItem value="SP">SP — Supine (Alert)</MenuItem>
                  </TextField>
                </Grid>
              </Grid>
            </Box>

            {/* Section 3: Baby */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 3 — BABY</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6} sm={4}>
                  <TextField fullWidth size="small" type="number" label="Baseline FHR (bpm) [Alert <110, ≥160]" value={draft.baselineFhr} onChange={(e) => setDraft({ ...draft, baselineFhr: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4}>
                  <TextField select fullWidth size="small" label="FHR Deceleration [Alert: L]" value={draft.fhrDeceleration} onChange={(e) => setDraft({ ...draft, fhrDeceleration: e.target.value })}>
                    <MenuItem value="N">N — None</MenuItem>
                    <MenuItem value="E">E — Early</MenuItem>
                    <MenuItem value="V">V — Variable</MenuItem>
                    <MenuItem value="L">L — Late (Alert)</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={4}>
                  <TextField select fullWidth size="small" label="Amniotic Fluid [Alert: M+++, B]" value={draft.amnioticFluid} onChange={(e) => setDraft({ ...draft, amnioticFluid: e.target.value })}>
                    <MenuItem value="I">I — Intact</MenuItem>
                    <MenuItem value="C">C — Clear</MenuItem>
                    <MenuItem value="M+">M+ — Light Meconium</MenuItem>
                    <MenuItem value="M++">M++ — Moderate Meconium</MenuItem>
                    <MenuItem value="M+++">M+++ — Thick Meconium (Alert)</MenuItem>
                    <MenuItem value="B">B — Blood-stained (Alert)</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={4}>
                  <TextField select fullWidth size="small" label="Fetal Position [Alert: P, T]" value={draft.fetalPosition} onChange={(e) => setDraft({ ...draft, fetalPosition: e.target.value })}>
                    <MenuItem value="A">A — Anterior</MenuItem>
                    <MenuItem value="P">P — Posterior (Alert)</MenuItem>
                    <MenuItem value="T">T — Transverse (Alert)</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={4}>
                  <TextField select fullWidth size="small" label="Caput [Alert: +++]" value={draft.caput} onChange={(e) => setDraft({ ...draft, caput: e.target.value })}>
                    <MenuItem value="0">0 (None)</MenuItem>
                    <MenuItem value="+">+</MenuItem>
                    <MenuItem value="++">++</MenuItem>
                    <MenuItem value="+++">+++ (Alert)</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={4}>
                  <TextField select fullWidth size="small" label="Moulding [Alert: +++]" value={draft.moulding} onChange={(e) => setDraft({ ...draft, moulding: e.target.value })}>
                    <MenuItem value="0">0 (None)</MenuItem>
                    <MenuItem value="+">+</MenuItem>
                    <MenuItem value="++">++</MenuItem>
                    <MenuItem value="+++">+++ (Alert)</MenuItem>
                  </TextField>
                </Grid>
              </Grid>
            </Box>

            {/* Section 4: Woman */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 4 — WOMAN</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" type="number" label="Pulse (<60, ≥120)" value={draft.pulse} onChange={(e) => setDraft({ ...draft, pulse: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" type="number" label="Sys BP (<80, ≥140)" value={draft.systolicBp} onChange={(e) => setDraft({ ...draft, systolicBp: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" type="number" label="Dia BP (≥90)" value={draft.diastolicBp} onChange={(e) => setDraft({ ...draft, diastolicBp: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField fullWidth size="small" type="number" inputProps={{ step: '0.1' }} label="Temp °C" value={draft.temperature} onChange={(e) => setDraft({ ...draft, temperature: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField select fullWidth size="small" label="Urine Protein" value={draft.urineProtein} onChange={(e) => setDraft({ ...draft, urineProtein: e.target.value })}>
                    <MenuItem value="0">Nil</MenuItem>
                    <MenuItem value="P+">P+</MenuItem>
                    <MenuItem value="P++">P++ (Alert)</MenuItem>
                    <MenuItem value="P+++">P+++ (Alert)</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={4} md={2}>
                  <TextField select fullWidth size="small" label="Urine Acetone" value={draft.urineAcetone} onChange={(e) => setDraft({ ...draft, urineAcetone: e.target.value })}>
                    <MenuItem value="0">Nil</MenuItem>
                    <MenuItem value="A+">A+</MenuItem>
                    <MenuItem value="A++">A++ (Alert)</MenuItem>
                    <MenuItem value="A+++">A+++ (Alert)</MenuItem>
                  </TextField>
                </Grid>
              </Grid>
            </Box>

            {/* Section 5: Labour Progress */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 5 — LABOUR PROGRESS</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6} sm={3}>
                  <TextField fullWidth size="small" type="number" label="Contractions /10m (≤2, >5)" value={draft.contractionsPer10Min} onChange={(e) => setDraft({ ...draft, contractionsPer10Min: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField fullWidth size="small" type="number" label="Duration sec (<20, >60)" value={draft.contractionDurationSec} onChange={(e) => setDraft({ ...draft, contractionDurationSec: e.target.value })} />
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Cervix [Plot X] (cm)" value={draft.cervixCm} onChange={(e) => setDraft({ ...draft, cervixCm: e.target.value })}>
                    <MenuItem value="">Not Examined</MenuItem>
                    {[5, 6, 7, 8, 9, 10].map((cm) => (
                      <MenuItem key={cm} value={String(cm)}>{cm} cm{WHO_CERVIX_LAG_HOURS[cm] ? ` (Alert ≥${WHO_CERVIX_LAG_HOURS[cm]}h)` : ' (Full)'}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <TextField select fullWidth size="small" label="Descent [Plot O] (/5)" value={draft.descentFifths} onChange={(e) => setDraft({ ...draft, descentFifths: e.target.value })}>
                    <MenuItem value="">Not Examined</MenuItem>
                    {[5, 4, 3, 2, 1, 0].map((f) => (
                      <MenuItem key={f} value={String(f)}>{f}/5 Palpable</MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </Grid>
            </Box>

            {/* Section 6: Medication */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 6 — MEDICATION</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={12} sm={4}>
                  <TextField fullWidth size="small" label="Oxytocin (U/L, drops/min)" value={draft.oxytocin} onChange={(e) => setDraft({ ...draft, oxytocin: e.target.value })} placeholder="e.g. 10 IU in 1L, 15 dpm" />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField fullWidth size="small" label="Medicine" value={draft.medicine} onChange={(e) => setDraft({ ...draft, medicine: e.target.value })} placeholder="e.g. Pentazocine, Ampicillin" />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField fullWidth size="small" label="IV Fluids" value={draft.ivFluids} onChange={(e) => setDraft({ ...draft, ivFluids: e.target.value })} placeholder="e.g. Ringer's Lactate 500mL" />
                </Grid>
              </Grid>
            </Box>

            {/* Section 7: Shared Decision-Making */}
            <Box>
              <Typography variant="caption" fontWeight={900} color="#0f766e" display="block" sx={{ mb: 1 }}>SECTION 7 — SHARED DECISION-MAKING</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={12} sm={5}>
                  <TextField fullWidth size="small" label="Assessment" value={draft.assessment} onChange={(e) => setDraft({ ...draft, assessment: e.target.value })} placeholder="Progress satisfactory / Alert addressed..." />
                </Grid>
                <Grid item xs={12} sm={5}>
                  <TextField fullWidth size="small" label="Plan" value={draft.plan} onChange={(e) => setDraft({ ...draft, plan: e.target.value })} placeholder="Continue 30-min FHR, re-examine in 4h..." />
                </Grid>
                <Grid item xs={12} sm={2}>
                  <TextField fullWidth size="small" label="Initials" value={draft.initials} onChange={(e) => setDraft({ ...draft, initials: e.target.value })} placeholder="MW" />
                </Grid>
              </Grid>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setEntryModalOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveEntry} disabled={savingEntry} sx={{ bgcolor: '#0f766e', '&:hover': { bgcolor: '#115e59' }, fontWeight: 800 }}>
            {savingEntry ? 'Saving...' : 'Save WHO LCG Observation'}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

export default WhoLabourCareGuide;
