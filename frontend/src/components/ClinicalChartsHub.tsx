import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Air as OxygenIcon,
  Bloodtype as SugarIcon,
  Close as CloseIcon,
  Description as ReferralIcon,
  Medication as TreatmentIcon,
  MonitorHeart as VitalsIcon,
  Print as PrintIcon,
  Refresh as RefreshIcon,
  Vaccines as InsulinIcon,
  WaterDrop as FluidIcon,
} from '@mui/icons-material';
import { api } from '../services/api';
import { VitalSignsChart } from './VitalSignsChart';

export type ClinicalChartTabKey = 'vitals' | 'fluid' | 'sugar' | 'insulin' | 'oxygen' | 'treatment' | 'referral';

export interface ClinicalChartsHubProps {
  patientId: string;
  patientName?: string;
  patientNumber?: string;
  defaultTab?: ClinicalChartTabKey;
  defaultUnit?: string;
  onRecordSaved?: () => void;
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function openPrintWindow(title: string, bodyHtml: string) {
  const win = window.open('', '_blank', 'width=920,height=1100');
  if (!win) {
    window.alert('Please allow pop-ups to print this official hospital form.');
    return;
  }
  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>${title}</title>
        <style>
          @page { size: A4 portrait; margin: 11mm; }
          body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 0; }
          .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; border-bottom: 2px solid #222; padding-bottom: 6px; }
          .header img { width: 62px; height: 62px; object-fit: contain; }
          .header-center { text-align: center; flex: 1; padding: 0 10px; }
          .hosp-name { font-size: 19px; font-weight: 700; letter-spacing: 0.4px; }
          .hosp-addr { font-size: 12.5px; margin-top: 2px; }
          .sheet-title { font-size: 18px; font-weight: 700; letter-spacing: 1px; margin-top: 5px; text-decoration: underline; }
          .meta-row { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: 12.5px; margin: 8px 0; }
          .meta-row span.val { border-bottom: 1px dotted #333; padding: 0 8px; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 6px; }
          th, td { border: 1px solid #222; padding: 4px 5px; text-align: center; height: 21px; }
          th { background: #f3f4f6; font-weight: 700; font-size: 11.5px; }
          .footer { margin-top: 10px; display: flex; justify-content: space-between; font-size: 12px; font-style: italic; }
          .ref-box { border: 1px solid #222; padding: 6px 10px; margin: 10px 0; display: flex; justify-content: space-between; font-size: 13px; }
          .ref-field { margin: 10px 0; font-size: 13px; line-height: 1.5; }
          .ref-field strong { display: block; margin-bottom: 2px; }
          .ref-text { border-bottom: 1px dotted #444; min-height: 24px; white-space: pre-wrap; padding-bottom: 4px; }
        </style>
      </head>
      <body>
        ${bodyHtml}
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
      </body>
    </html>
  `);
  win.document.close();
}

function hospitalHeaderHtml(title: string, subtitle = 'No. 20 Ogurugu Road Nsukka, Enugu State, Nigeria') {
  const origin = window.location.origin;
  return `
    <div class="header">
      <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
      <div class="header-center">
        <div class="hosp-name">FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</div>
        <div class="hosp-addr">${subtitle}</div>
        <div class="sheet-title">${title}</div>
      </div>
      <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
    </div>
  `;
}

const STANDARD_DOSAGE_REGIMENS = [
  '2 BD × 5 days',
  '1 BD × 5 days',
  '2 TDS × 5 days',
  '1 TDS × 5 days',
  '1 OD × 7 days',
  '1 OD × 5 days',
  '1 QDS × 5 days',
  '2 QDS × 5 days',
  '500mg TDS × 5 days',
  '500mg BD × 5 days',
  '1g IV 12-hourly × 5 days',
  '500mg IV 8-hourly × 5 days',
  '5mL TDS × 5 days',
  '10mL BD × 5 days',
  '1 tab Nocte × 7 days',
  'STAT',
  'PRN 6-hourly',
];

function parseRegimenQuantity(regimen: string): { qty: number; breakdown: string } {
  const raw = (regimen || '').trim();
  if (!raw) return { qty: 1, breakdown: '' };
  const upper = raw.toUpperCase();
  if (/\bSTAT\b/.test(upper)) return { qty: 1, breakdown: 'STAT (1 dose)' };

  // Detect frequency per day
  let freq = 1;
  let freqLabel = 'OD';
  if (/\bQDS\b|\bQID\b|6[- ]?HOURLY|Q6H/.test(upper)) { freq = 4; freqLabel = '4×/day'; }
  else if (/\bTDS\b|\bTID\b|8[- ]?HOURLY|Q8H/.test(upper)) { freq = 3; freqLabel = '3×/day'; }
  else if (/\bBD\b|\bBID\b|12[- ]?HOURLY|Q12H/.test(upper)) { freq = 2; freqLabel = '2×/day'; }
  else if (/\bOD\b|\bNOCTE\b|\bMANE\b|24[- ]?HOURLY|DAILY/.test(upper)) { freq = 1; freqLabel = '1×/day'; }

  // Detect duration in days
  const daysMatch = upper.match(/(?:×|X|FOR)\s*(\d+)\s*(?:D|DAY|DAYS)?\b/) || upper.match(/(\d+)\s*(?:DAY|DAYS)\b/);
  const days = daysMatch ? Math.max(1, Number(daysMatch[1])) : 1;

  // Detect leading unit count (e.g. "2 BD", "2 tabs TDS") — ignore mg/g/ml strengths like "500mg"
  let unitsPerDose = 1;
  const leadingCountMatch = raw.match(/^\s*(\d+(?:\.\d+)?)\s*(?:tab|tabs|tablet|tablets|cap|caps|capsule|capsules|vial|vials|amp|amps|sachet|sachets|drop|drops)?\s+(?:OD|BD|BID|TDS|TID|QDS|QID|NOCTE|MANE|STAT|PRN|\d+[- ]?HOURLY)/i);
  if (leadingCountMatch) {
    unitsPerDose = Math.max(1, Number(leadingCountMatch[1]));
  }

  const qty = Math.max(1, Math.round(unitsPerDose * freq * days));
  const breakdown = `${unitsPerDose} × ${freqLabel} × ${days}d = ${qty}`;
  return { qty, breakdown };
}

export const ClinicalChartsHub: React.FC<ClinicalChartsHubProps> = ({
  patientId,
  patientName,
  patientNumber,
  defaultTab = 'vitals',
  defaultUnit = 'OUTPATIENT',
  onRecordSaved,
}) => {
  const [tab, setTab] = useState<ClinicalChartTabKey>(defaultTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);

  // Forms for each chart
  const [fluidForm, setFluidForm] = useState({
    fluidTypeQty: '',
    intakeOralMl: '0',
    intakeIvDripMl: '0',
    dropsPerMin: '',
    outputUrineMl: '0',
    outputVomitAspirationMl: '0',
    outputCountNo: '',
    outputBowelOther: '',
    notes: '',
  });
  const [sugarForm, setSugarForm] = useState({ fbsValue: '', rbsValue: '', unit: 'mg/dL', notes: '' });
  const [insulinForm, setInsulinForm] = useState({ insulinType: 'Soluble Insulin', route: 'S/C', dose: '', notes: '' });
  const [oxygenForm, setOxygenForm] = useState({ oxygenUnitUsed: '', oxygenConcentrator: 'Concentrator #1', flowRate: '4 L/min', durationHours: '2', notes: '' });
  const [treatmentForm, setTreatmentForm] = useState({
    drugName: '',
    drugDosage: '',
    notes: '',
    inventoryItemId: '' as string,
    unitPrice: 0,
    dispensingUnit: 'Tablet',
    quantity: '1',
    sendToBilling: false,
    inStock: false,
    stockQty: 0,
  });
  const [drugCatalogOptions, setDrugCatalogOptions] = useState<any[]>([]);
  const [loadingDrugs, setLoadingDrugs] = useState(false);
  const [referralForm, setReferralForm] = useState({
    recipientName: 'The Medical Director / Consultant',
    recipientFacility: '',
    recipientAddress: '',
    presentingComplaints: '',
    clinicalFindings: '',
    impression: '',
    previousMedication: '',
    reasonForReferral: '',
    doctorName: '',
    referralDate: new Date().toISOString().slice(0, 10),
  });
  const [prefillingReferral, setPrefillingReferral] = useState(false);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const loadCharts = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/clinical-charts/patient/${patientId}`);
      setData(res.data?.data || null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load clinical charts.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadCharts();
  }, [loadCharts]);

  const loadReferralPrefill = useCallback(async () => {
    if (!patientId) return;
    setPrefillingReferral(true);
    try {
      const res = await api.get(`/clinical-charts/patient/${patientId}/referral-prefill`);
      const d = res.data?.data;
      if (d) {
        setReferralForm((prev) => ({
          ...prev,
          presentingComplaints: d.presentingComplaints || prev.presentingComplaints,
          clinicalFindings: d.clinicalFindings || prev.clinicalFindings,
          impression: d.impression || prev.impression,
          previousMedication: d.previousMedication || prev.previousMedication,
          doctorName: d.doctorName || prev.doctorName,
          referralDate: d.referralDate || prev.referralDate,
        }));
      }
    } catch {
      // Non-fatal
    } finally {
      setPrefillingReferral(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (tab === 'referral') {
      loadReferralPrefill();
    }
    if (tab === 'treatment' && drugCatalogOptions.length === 0 && !loadingDrugs) {
      setLoadingDrugs(true);
      const wardParam = (data?.patient?.wardName || defaultUnit || 'medical').toLowerCase();
      api.get(`/pharmacy/ward-medications?ward=${encodeURIComponent(wardParam)}`)
        .then((res) => {
          const rows = Array.isArray(res.data) ? res.data : (res.data?.data || []);
          setDrugCatalogOptions(rows);
        })
        .catch(() => {})
        .finally(() => setLoadingDrugs(false));
    }
  }, [tab, loadReferralPrefill, drugCatalogOptions.length, loadingDrugs, data?.patient?.wardName, defaultUnit]);

  const pName = data?.patient?.fullName || patientName || 'Patient';
  const pFolder = data?.patient?.patientNumber || patientNumber || '—';
  const pWard = data?.patient?.wardName || '—';
  const pBed = data?.patient?.bedNo || '—';
  const pSex = data?.patient?.gender || '—';
  const pAge = data?.patient?.age || '—';
  const pWeight = data?.patient?.latestWeightKg ? `${data.patient.latestWeightKg} kg` : 'Not Recorded';

  const fluidRecords = data?.fluid?.records || [];
  const fluid24h = data?.fluid?.summary24h || { totalIntakeMl: 0, totalOutputMl: 0, netBalanceMl: 0 };
  const sugarRecords = data?.sugar?.records || [];
  const insulinRecords = data?.insulin?.records || [];
  const oxygenRecords = data?.oxygen?.records || [];
  const treatmentRecords = data?.treatment?.records || [];
  const referralRecords = data?.referrals?.records || [];

  // ── Submit Handlers ───────────────────────────────────────────────────────
  const handleSaveFluid = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/clinical-charts/patient/${patientId}/fluid`, {
        wardName: pWard !== '—' ? pWard : null,
        bedNo: pBed !== '—' ? pBed : null,
        fluidTypeQty: fluidForm.fluidTypeQty,
        intakeOralMl: Number(fluidForm.intakeOralMl || 0),
        intakeIvDripMl: Number(fluidForm.intakeIvDripMl || 0),
        dropsPerMin: fluidForm.dropsPerMin,
        outputUrineMl: Number(fluidForm.outputUrineMl || 0),
        outputVomitAspirationMl: Number(fluidForm.outputVomitAspirationMl || 0),
        outputCountNo: fluidForm.outputCountNo,
        outputBowelOther: fluidForm.outputBowelOther,
        notes: fluidForm.notes,
      });
      setFeedback('Fluid intake/output entry recorded.');
      setShowAddForm(false);
      setFluidForm({ fluidTypeQty: '', intakeOralMl: '0', intakeIvDripMl: '0', dropsPerMin: '', outputUrineMl: '0', outputVomitAspirationMl: '0', outputCountNo: '', outputBowelOther: '', notes: '' });
      await loadCharts();
      onRecordSaved?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save fluid entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSugar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/clinical-charts/patient/${patientId}/sugar`, sugarForm);
      setFeedback('Blood sugar check saved and signed.');
      setShowAddForm(false);
      setSugarForm({ fbsValue: '', rbsValue: '', unit: 'mg/dL', notes: '' });
      await loadCharts();
      onRecordSaved?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save sugar check.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInsulin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/clinical-charts/patient/${patientId}/insulin`, insulinForm);
      setFeedback('Insulin administration saved and signed.');
      setShowAddForm(false);
      setInsulinForm({ insulinType: 'Soluble Insulin', route: 'S/C', dose: '', notes: '' });
      await loadCharts();
      onRecordSaved?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save insulin dose.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOxygen = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/clinical-charts/patient/${patientId}/oxygen`, {
        wardName: pWard !== '—' ? pWard : defaultUnit,
        oxygenUnitUsed: oxygenForm.oxygenUnitUsed,
        oxygenConcentrator: oxygenForm.oxygenConcentrator,
        flowRate: oxygenForm.flowRate,
        durationHours: Number(oxygenForm.durationHours || 0),
        notes: oxygenForm.notes,
      });
      setFeedback('Oxygen therapy usage logged.');
      setShowAddForm(false);
      setOxygenForm({ oxygenUnitUsed: '', oxygenConcentrator: 'Concentrator #1', flowRate: '4 L/min', durationHours: '2', notes: '' });
      await loadCharts();
      onRecordSaved?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to log oxygen usage.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!treatmentForm.drugName.trim()) {
      setError('Please select or type a Drug Name.');
      return;
    }
    setSaving(true);
    try {
      const qtyNum = Math.max(1, Number(treatmentForm.quantity || 1));
      const res = await api.post(`/clinical-charts/patient/${patientId}/treatment`, {
        drugName: treatmentForm.drugName,
        drugDosage: treatmentForm.drugDosage,
        wardName: pWard !== '—' ? pWard : '',
        bedNo: pBed !== '—' ? pBed : '',
        notes: treatmentForm.notes,
        sendToBilling: treatmentForm.sendToBilling && Boolean(treatmentForm.inventoryItemId),
        inventoryItemId: treatmentForm.inventoryItemId || null,
        quantity: qtyNum,
        unitPrice: treatmentForm.unitPrice || 0,
        dispensingUnit: treatmentForm.dispensingUnit || 'Unit',
      });
      setFeedback(res.data?.message || 'Treatment sheet entry saved.');
      setShowAddForm(false);
      setTreatmentForm({
        drugName: '',
        drugDosage: '',
        notes: '',
        inventoryItemId: '',
        unitPrice: 0,
        dispensingUnit: 'Tablet',
        quantity: '1',
        sendToBilling: false,
        inStock: false,
        stockQty: 0,
      });
      await loadCharts();
      onRecordSaved?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save treatment entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post(`/clinical-charts/patient/${patientId}/referral`, {
        ...referralForm,
        unit: defaultUnit,
      });
      setFeedback(res.data?.message || 'Official Letter of Referral saved to patient EMR.');
      await loadCharts();
      onRecordSaved?.();
      if (res.data?.data) {
        printReferralLetter(res.data.data);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save referral letter.');
    } finally {
      setSaving(false);
    }
  };

  // ── Official A4 Print Templates (Faith Foundation Mission Hospital) ───────
  const printFluidChart = () => {
    const minRows = Math.max(18, fluidRecords.length + 5);
    const rows = Array.from({ length: minRows }).map((_, idx) => {
      const r = fluidRecords[idx];
      if (!r) return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
      return `<tr>
        <td>${fmtDate(r.recordedAt)}<br/>${fmtTime(r.recordedAt)}</td>
        <td>${r.fluidTypeQty || '—'}</td>
        <td>${r.intakeOralMl || 0}</td>
        <td>${r.intakeIvDripMl || 0}</td>
        <td>${r.dropsPerMin || '—'}</td>
        <td>${r.outputUrineMl || 0}</td>
        <td>${r.outputVomitAspirationMl || 0}</td>
        <td>${r.outputCountNo || '—'}</td>
        <td>${r.outputBowelOther || '—'}</td>
      </tr>`;
    }).join('');
    openPrintWindow(`Fluid Chart - ${pName}`, `
      ${hospitalHeaderHtml('FLUID CHART')}
      <div class="meta-row">
        <div>Ward: <span class="val">${pWard}</span></div>
        <div>Bed No: <span class="val">${pBed}</span></div>
        <div>Name: <span class="val">${pName}</span></div>
        <div>O.P. NO: <span class="val">${pFolder}</span></div>
      </div>
      <div style="font-size:11px;display:flex;justify-content:space-between;margin-bottom:4px;">
        <span>Total 7pm: Draw Single Line · 24hours Total 7am: Draw Double Line</span>
        <span><strong>24h Intake: ${fluid24h.totalIntakeMl} mL · 24h Output: ${fluid24h.totalOutputMl} mL · Net: ${fluid24h.netBalanceMl >= 0 ? '+' : ''}${fluid24h.netBalanceMl} mL</strong></span>
      </div>
      <table>
        <thead>
          <tr>
            <th rowspan="2">Date &amp; Time</th>
            <th colspan="4">INTAKE IN ML.</th>
            <th colspan="4">OUTPUT IN ML.</th>
          </tr>
          <tr>
            <th>Type &amp; Quantity Set Up</th>
            <th>Oral</th>
            <th>Subcut / Gastric / Drip</th>
            <th>Drops Per Min</th>
            <th>Urine</th>
            <th>Aspiration / Vomit</th>
            <th>No</th>
            <th>Bowels &amp; Other Routes</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Printed: ${new Date().toLocaleString('en-GB')}</span></div>
    `);
  };

  const printSugarChart = () => {
    const minRows = Math.max(22, sugarRecords.length + 5);
    const rows = Array.from({ length: minRows }).map((_, idx) => {
      const r = sugarRecords[idx];
      if (!r) return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>`;
      return `<tr><td>${fmtDate(r.recordedAt)}</td><td>${r.fbsValue || '—'}</td><td>${r.rbsValue || '—'}</td><td>${fmtTime(r.recordedAt)}</td><td>${r.signedBy || '—'}</td></tr>`;
    }).join('');
    openPrintWindow(`Sugar Check - ${pName}`, `
      ${hospitalHeaderHtml('SUGAR CHECK')}
      <div class="meta-row">
        <div>Patient Name: <span class="val">${pName}</span></div>
        <div>Folder / MRN: <span class="val">${pFolder}</span></div>
      </div>
      <table>
        <thead><tr><th style="width:18%">DATE</th><th style="width:18%">FBS</th><th style="width:18%">RBS</th><th style="width:16%">TIME</th><th style="width:30%">NAME / SIGN</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Printed: ${new Date().toLocaleString('en-GB')}</span></div>
    `);
  };

  const printInsulinChart = () => {
    const minRows = Math.max(20, insulinRecords.length + 5);
    const rows = Array.from({ length: minRows }).map((_, idx) => {
      const r = insulinRecords[idx];
      if (!r) return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>`;
      return `<tr><td>${fmtDate(r.recordedAt)}</td><td>${r.insulinType}</td><td>${r.route || 'S/C'}</td><td>${r.dose}</td><td>${fmtTime(r.recordedAt)}</td><td>${r.nurseName || '—'}</td></tr>`;
    }).join('');
    openPrintWindow(`Insulin Chart - ${pName}`, `
      ${hospitalHeaderHtml('INSULIN CHART')}
      <div class="meta-row">
        <div>Patient Name: <span class="val">${pName}</span></div>
        <div>Folder / MRN: <span class="val">${pFolder}</span></div>
      </div>
      <table>
        <thead><tr><th>Date</th><th>Type</th><th>Route (S/C)</th><th>Dose</th><th>Time</th><th>Nurse's Name</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Printed: ${new Date().toLocaleString('en-GB')}</span></div>
    `);
  };

  const printOxygenChart = () => {
    const minRows = Math.max(18, oxygenRecords.length + 5);
    const rows = Array.from({ length: minRows }).map((_, idx) => {
      const r = oxygenRecords[idx];
      if (!r) return `<tr><td>${idx + 1}</td><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
      return `<tr><td>${idx + 1}</td><td>${fmtDate(r.recordedAt)}</td><td>${r.patientName}</td><td>${r.folderNumber}</td><td>${r.oxygenUnitUsed}</td><td>${r.oxygenConcentrator}</td><td>${r.nurseName}</td><td>${r.signature || r.nurseName}</td></tr>`;
    }).join('');
    openPrintWindow(`Oxygen Chart - ${pName}`, `
      ${hospitalHeaderHtml('OXYGEN CHART')}
      <table>
        <thead><tr><th>S/N</th><th>DATE</th><th>NAME OF PATIENT</th><th>FOLDER NUMBER</th><th>OXYGEN UNIT USED</th><th>OXYGEN CONCENTRATOR</th><th>NAME OF NURSE ON DUTY</th><th>SIGNATURE</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Printed: ${new Date().toLocaleString('en-GB')}</span></div>
    `);
  };

  const printTreatmentChart = () => {
    const minRows = Math.max(20, treatmentRecords.length + 5);
    const rows = Array.from({ length: minRows }).map((_, idx) => {
      const r = treatmentRecords[idx];
      if (!r) return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>`;
      return `<tr>
        <td>${fmtDate(r.prescribedDate)}</td>
        <td style="text-align:left;font-weight:700;">${r.drugName}</td>
        <td>${r.drugDosage || '—'}</td>
        <td>${r.administeredAt ? fmtDate(r.administeredAt) : '—'}</td>
        <td>${r.administeredAt ? fmtTime(r.administeredAt) : '—'}</td>
        <td>${r.nurseSign || '—'}</td>
      </tr>`;
    }).join('');
    openPrintWindow(`Treatments Chart - ${pName}`, `
      ${hospitalHeaderHtml('TREATMENTS')}
      <div class="meta-row">
        <div>Name: <span class="val">${pName}</span></div>
        <div>O.P.N: <span class="val">${pFolder}</span></div>
        <div>Ward: <span class="val">${pWard}</span></div>
        <div>Bed No: <span class="val">${pBed}</span></div>
        <div>Date: <span class="val">${fmtDate(new Date().toISOString())}</span></div>
      </div>
      <table>
        <thead><tr><th style="width:12%">Date</th><th style="width:32%">Drug</th><th style="width:20%">Drug Dosage</th><th style="width:12%">Date</th><th style="width:10%">Time</th><th style="width:14%">Sign</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Printed: ${new Date().toLocaleString('en-GB')}</span></div>
    `);
  };

  const printReferralLetter = (ref: any) => {
    openPrintWindow(`Letter of Referral - ${ref.patientName || pName}`, `
      ${hospitalHeaderHtml('LETTER OF REFERRAL')}
      <div style="margin:12px 0;font-size:13px;line-height:1.5;">
        <div><strong>${ref.recipientName || 'The Medical Director / Consultant'}</strong></div>
        <div>${ref.recipientFacility || ''}</div>
        <div>${ref.recipientAddress || ''}</div>
      </div>
      <div class="ref-box">
        <div><strong>Re:</strong> ${ref.patientName || pName} (${ref.folderNumber || pFolder})</div>
        <div><strong>Sex:</strong> ${ref.sex || pSex}</div>
        <div><strong>Age:</strong> ${ref.age || pAge}</div>
      </div>
      <p style="font-size:13px;margin:10px 0;">I hereby refer the above named patient to you.</p>
      <div class="ref-field"><strong>Presenting Complaints:</strong><div class="ref-text">${ref.presentingComplaints || '—'}</div></div>
      <div class="ref-field"><strong>Clinical Findings:</strong><div class="ref-text">${ref.clinicalFindings || '—'}</div></div>
      <div class="ref-field"><strong>Impression:</strong><div class="ref-text">${ref.impression || '—'}</div></div>
      <div class="ref-field"><strong>Previous Medication:</strong><div class="ref-text">${ref.previousMedication || '—'}</div></div>
      <div class="ref-field"><strong>Reason for referral:</strong><div class="ref-text">${ref.reasonForReferral || '—'}</div></div>
      <p style="font-size:13px;margin-top:16px;">Thanks.</p>
      <div style="margin-top:18px;font-size:13px;line-height:1.8;">
        <div><strong>Doctor's Name:</strong> ${ref.doctorName || '—'}</div>
        <div><strong>Doctor's Sign:</strong> ____________________________</div>
        <div><strong>Date:</strong> ${fmtDate(ref.referralDate)} · <em>Ref No: ${ref.referralNumber || ''}</em></div>
      </div>
      <div class="footer"><span>Motto: Jehovah Rapha</span><span>Faith Foundation Mission Hospital, Nsukka</span></div>
    `);
  };

  const latestSugar = sugarRecords[0] || null;

  return (
    <Box>
      {/* Patient Clinical Demographics Strip (Age & Weight always visible for safe dosing) */}
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 1.25 }}>
        <Chip size="small" label={`Patient: ${pName} (${pFolder})`} sx={{ fontWeight: 800, bgcolor: '#e0f2fe', color: '#0369a1' }} />
        <Chip size="small" label={`Age: ${pAge}`} sx={{ fontWeight: 800, bgcolor: '#ede9fe', color: '#5b21b6' }} />
        <Chip
          size="small"
          label={`Weight: ${pWeight}`}
          sx={{
            fontWeight: 800,
            bgcolor: pWeight === 'Not Recorded' ? '#fef3c7' : '#dcfce7',
            color: pWeight === 'Not Recorded' ? '#92400e' : '#166534',
          }}
        />
        {pSex !== '—' && <Chip size="small" label={`Sex: ${pSex}`} variant="outlined" sx={{ fontWeight: 700 }} />}
      </Stack>

      {/* Top 7-Tab Clinical Forms Bar */}
      <Paper variant="outlined" sx={{ borderRadius: 2, mb: 2, overflow: 'hidden' }}>
        <Tabs
          value={tab}
          onChange={(_, v) => {
            setTab(v);
            setShowAddForm(false);
            setFeedback(null);
            setError(null);
          }}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            bgcolor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', minHeight: 46 },
          }}
        >
          <Tab value="vitals" icon={<VitalsIcon sx={{ fontSize: 17 }} />} iconPosition="start" label="Vital Signs" />
          <Tab value="fluid" icon={<FluidIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Fluid I/O (${fluidRecords.length})`} />
          <Tab value="sugar" icon={<SugarIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Sugar Check (${sugarRecords.length})`} />
          <Tab value="insulin" icon={<InsulinIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Insulin (${insulinRecords.length})`} />
          <Tab value="oxygen" icon={<OxygenIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Oxygen (${oxygenRecords.length})`} />
          <Tab value="treatment" icon={<TreatmentIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Treatments (${treatmentRecords.length})`} />
          <Tab value="referral" icon={<ReferralIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={`Referral Letter (${referralRecords.length})`} />
        </Tabs>

        <Box sx={{ p: 2 }}>
          {feedback && <Alert severity="success" onClose={() => setFeedback(null)} sx={{ mb: 1.5, borderRadius: 2 }}>{feedback}</Alert>}
          {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 1.5, borderRadius: 2 }}>{error}</Alert>}

          {/* TAB 1: VITAL SIGNS */}
          {tab === 'vitals' && (
            <VitalSignsChart
              patientId={patientId}
              patientName={pName}
              patientNumber={pFolder}
              defaultUnit={defaultUnit}
              onVitalLogged={onRecordSaved}
            />
          )}

          {/* TAB 2: FLUID CHART (I/O) */}
          {tab === 'fluid' && (
            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  <Typography variant="subtitle1" fontWeight={800}>Fluid Intake &amp; Output Chart</Typography>
                  <Chip size="small" label={`24h Intake: ${fluid24h.totalIntakeMl} mL`} color="info" sx={{ fontWeight: 700 }} />
                  <Chip size="small" label={`24h Output: ${fluid24h.totalOutputMl} mL`} color="warning" sx={{ fontWeight: 700 }} />
                  <Chip
                    size="small"
                    label={`Net Balance: ${fluid24h.netBalanceMl >= 0 ? '+' : ''}${fluid24h.netBalanceMl} mL`}
                    color={fluid24h.netBalanceMl >= 0 ? 'success' : 'error'}
                    sx={{ fontWeight: 800 }}
                  />
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setShowAddForm(v => !v)} sx={{ bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}>
                    Record Fluid I/O
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printFluidChart} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Print Fluid Sheet
                  </Button>
                  <Tooltip title="Refresh"><IconButton size="small" onClick={loadCharts}><RefreshIcon fontSize="small" /></IconButton></Tooltip>
                </Stack>
              </Box>

              <Collapse in={showAddForm}>
                <Paper component="form" onSubmit={handleSaveFluid} variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f0fdfa', borderRadius: 2 }}>
                  <Grid container spacing={1.5}>
                    <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="Type & Quantity Set Up (e.g. 500mL Normal Saline)" value={fluidForm.fluidTypeQty} onChange={e => setFluidForm({ ...fluidForm, fluidTypeQty: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" type="number" label="Oral Intake (mL)" value={fluidForm.intakeOralMl} onChange={e => setFluidForm({ ...fluidForm, intakeOralMl: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" type="number" label="IV / Drip (mL)" value={fluidForm.intakeIvDripMl} onChange={e => setFluidForm({ ...fluidForm, intakeIvDripMl: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" label="Drops/Min" value={fluidForm.dropsPerMin} onChange={e => setFluidForm({ ...fluidForm, dropsPerMin: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" type="number" label="Urine Output (mL)" value={fluidForm.outputUrineMl} onChange={e => setFluidForm({ ...fluidForm, outputUrineMl: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="Aspiration / Vomit (mL)" value={fluidForm.outputVomitAspirationMl} onChange={e => setFluidForm({ ...fluidForm, outputVomitAspirationMl: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" label="Count (No)" value={fluidForm.outputCountNo} onChange={e => setFluidForm({ ...fluidForm, outputCountNo: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={5}><TextField fullWidth size="small" label="Bowels & Other Routes" value={fluidForm.outputBowelOther} onChange={e => setFluidForm({ ...fluidForm, outputBowelOther: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={2}><Button fullWidth type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0f766e', height: 40, fontWeight: 700, textTransform: 'none' }}>{saving ? <CircularProgress size={18} color="inherit" /> : 'Save Row'}</Button></Grid>
                  </Grid>
                </Paper>
              </Collapse>

              {loading ? <CircularProgress size={24} /> : (
                <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 420 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.73rem' } }}>
                        <TableCell>Date &amp; Time</TableCell>
                        <TableCell>Type &amp; Qty Set Up</TableCell>
                        <TableCell>Oral (mL)</TableCell>
                        <TableCell>IV/Drip (mL)</TableCell>
                        <TableCell>Drops/Min</TableCell>
                        <TableCell>Urine (mL)</TableCell>
                        <TableCell>Vomit/Asp (mL)</TableCell>
                        <TableCell>Bowels/Other</TableCell>
                        <TableCell>Nurse</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {fluidRecords.length === 0 ? (
                        <TableRow><TableCell colSpan={9} align="center" sx={{ py: 3, color: '#64748b' }}>No fluid intake/output entries recorded yet.</TableCell></TableRow>
                      ) : fluidRecords.map((r: any) => (
                        <TableRow key={r.id} hover>
                          <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{fmtDate(r.recordedAt)} · {fmtTime(r.recordedAt)}</TableCell>
                          <TableCell sx={{ fontSize: '0.76rem' }}>{r.fluidTypeQty || '—'}</TableCell>
                          <TableCell>{r.intakeOralMl}</TableCell>
                          <TableCell sx={{ fontWeight: 700, color: '#1d4ed8' }}>{r.intakeIvDripMl}</TableCell>
                          <TableCell>{r.dropsPerMin || '—'}</TableCell>
                          <TableCell sx={{ fontWeight: 700, color: '#b45309' }}>{r.outputUrineMl}</TableCell>
                          <TableCell>{r.outputVomitAspirationMl}</TableCell>
                          <TableCell>{r.outputBowelOther || '—'}</TableCell>
                          <TableCell sx={{ fontSize: '0.73rem' }}>{r.nurseName || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          )}

          {/* TAB 3: SUGAR CHECK CHART */}
          {tab === 'sugar' && (
            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Typography variant="subtitle1" fontWeight={800}>Blood Sugar Check Chart (FBS / RBS)</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setShowAddForm(v => !v)} sx={{ bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}>
                    Record Sugar Check
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printSugarChart} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Print Sugar Sheet
                  </Button>
                </Stack>
              </Box>

              <Collapse in={showAddForm}>
                <Paper component="form" onSubmit={handleSaveSugar} variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f0fdfa', borderRadius: 2 }}>
                  <Grid container spacing={1.5}>
                    <Grid item xs={6} sm={3}><TextField fullWidth size="small" label="FBS (mg/dL)" placeholder="e.g. 95" value={sugarForm.fbsValue} onChange={e => setSugarForm({ ...sugarForm, fbsValue: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={3}><TextField fullWidth size="small" label="RBS (mg/dL)" placeholder="e.g. 142" value={sugarForm.rbsValue} onChange={e => setSugarForm({ ...sugarForm, rbsValue: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="Clinical Remark" value={sugarForm.notes} onChange={e => setSugarForm({ ...sugarForm, notes: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={2}><Button fullWidth type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0f766e', height: 40, fontWeight: 700, textTransform: 'none' }}>{saving ? <CircularProgress size={18} color="inherit" /> : 'Save & Sign'}</Button></Grid>
                  </Grid>
                </Paper>
              </Collapse>

              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.75rem' } }}>
                      <TableCell>DATE</TableCell>
                      <TableCell>FBS</TableCell>
                      <TableCell>RBS</TableCell>
                      <TableCell>TIME</TableCell>
                      <TableCell>NAME / SIGN</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {sugarRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={5} align="center" sx={{ py: 3, color: '#64748b' }}>No blood sugar checks recorded yet.</TableCell></TableRow>
                    ) : sugarRecords.map((r: any) => {
                      const fbsNum = parseFloat(r.fbsValue);
                      const rbsNum = parseFloat(r.rbsValue);
                      const fbsHigh = !Number.isNaN(fbsNum) && (fbsNum >= 126 || fbsNum < 70);
                      const rbsHigh = !Number.isNaN(rbsNum) && (rbsNum >= 200 || rbsNum < 70);
                      return (
                        <TableRow key={r.id} hover>
                          <TableCell sx={{ fontWeight: 700 }}>{fmtDate(r.recordedAt)}</TableCell>
                          <TableCell sx={{ fontWeight: 800, color: fbsHigh ? '#dc2626' : '#0f172a' }}>{r.fbsValue ? `${r.fbsValue} ${r.unit || ''}` : '—'}</TableCell>
                          <TableCell sx={{ fontWeight: 800, color: rbsHigh ? '#dc2626' : '#0f172a' }}>{r.rbsValue ? `${r.rbsValue} ${r.unit || ''}` : '—'}</TableCell>
                          <TableCell>{fmtTime(r.recordedAt)}</TableCell>
                          <TableCell sx={{ fontWeight: 600 }}>{r.signedBy || '—'}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {/* TAB 4: INSULIN CHART */}
          {tab === 'insulin' && (
            <Box>
              {latestSugar && (
                <Alert severity="info" sx={{ mb: 1.5, borderRadius: 2 }}>
                  <strong>Latest Blood Sugar Check ({fmtDate(latestSugar.recordedAt)} · {fmtTime(latestSugar.recordedAt)}):</strong>{' '}
                  {latestSugar.fbsValue ? `FBS: ${latestSugar.fbsValue} ${latestSugar.unit}` : ''}{' '}
                  {latestSugar.rbsValue ? `RBS: ${latestSugar.rbsValue} ${latestSugar.unit}` : ''} — verify before administering insulin.
                </Alert>
              )}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Typography variant="subtitle1" fontWeight={800}>Insulin Administration Chart</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setShowAddForm(v => !v)} sx={{ bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}>
                    Record Insulin Dose
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printInsulinChart} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Print Insulin Sheet
                  </Button>
                </Stack>
              </Box>

              <Collapse in={showAddForm}>
                <Paper component="form" onSubmit={handleSaveInsulin} variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f0fdfa', borderRadius: 2 }}>
                  <Grid container spacing={1.5}>
                    <Grid item xs={12} sm={4}><TextField fullWidth size="small" required label="Insulin Type" placeholder="e.g. Soluble, Humulin 70/30, Lantus" value={insulinForm.insulinType} onChange={e => setInsulinForm({ ...insulinForm, insulinType: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" label="Route" value={insulinForm.route} onChange={e => setInsulinForm({ ...insulinForm, route: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" required label="Dose (e.g. 10 IU)" value={insulinForm.dose} onChange={e => setInsulinForm({ ...insulinForm, dose: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={2}><TextField fullWidth size="small" label="Notes" value={insulinForm.notes} onChange={e => setInsulinForm({ ...insulinForm, notes: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={2}><Button fullWidth type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0f766e', height: 40, fontWeight: 700, textTransform: 'none' }}>{saving ? <CircularProgress size={18} color="inherit" /> : 'Save & Sign'}</Button></Grid>
                  </Grid>
                </Paper>
              </Collapse>

              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.75rem' } }}>
                      <TableCell>Date</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Route (S/C)</TableCell>
                      <TableCell>Dose</TableCell>
                      <TableCell>Time</TableCell>
                      <TableCell>Nurse's Name</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {insulinRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3, color: '#64748b' }}>No insulin doses recorded yet.</TableCell></TableRow>
                    ) : insulinRecords.map((r: any) => (
                      <TableRow key={r.id} hover>
                        <TableCell sx={{ fontWeight: 700 }}>{fmtDate(r.recordedAt)}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{r.insulinType}</TableCell>
                        <TableCell>{r.route || 'S/C'}</TableCell>
                        <TableCell sx={{ fontWeight: 800, color: '#1d4ed8' }}>{r.dose}</TableCell>
                        <TableCell>{fmtTime(r.recordedAt)}</TableCell>
                        <TableCell>{r.nurseName || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {/* TAB 5: OXYGEN CHART */}
          {tab === 'oxygen' && (
            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Typography variant="subtitle1" fontWeight={800}>Oxygen Therapy &amp; Concentrator Usage Chart</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setShowAddForm(v => !v)} sx={{ bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}>
                    Log Oxygen Usage
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printOxygenChart} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Print Oxygen Chart
                  </Button>
                </Stack>
              </Box>

              <Collapse in={showAddForm}>
                <Paper component="form" onSubmit={handleSaveOxygen} variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f0fdfa', borderRadius: 2 }}>
                  <Grid container spacing={1.5}>
                    <Grid item xs={12} sm={3}><TextField fullWidth size="small" required label="Oxygen Unit Used (e.g. 2 Cylinders / 4 hrs)" value={oxygenForm.oxygenUnitUsed} onChange={e => setOxygenForm({ ...oxygenForm, oxygenUnitUsed: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={3}><TextField fullWidth size="small" label="Oxygen Concentrator / Tank ID" value={oxygenForm.oxygenConcentrator} onChange={e => setOxygenForm({ ...oxygenForm, oxygenConcentrator: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" label="Flow Rate" value={oxygenForm.flowRate} onChange={e => setOxygenForm({ ...oxygenForm, flowRate: e.target.value })} /></Grid>
                    <Grid item xs={6} sm={2}><TextField fullWidth size="small" type="number" label="Duration (hrs)" value={oxygenForm.durationHours} onChange={e => setOxygenForm({ ...oxygenForm, durationHours: e.target.value })} /></Grid>
                    <Grid item xs={12} sm={2}><Button fullWidth type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0f766e', height: 40, fontWeight: 700, textTransform: 'none' }}>{saving ? <CircularProgress size={18} color="inherit" /> : 'Save & Sign'}</Button></Grid>
                  </Grid>
                </Paper>
              </Collapse>

              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.74rem' } }}>
                      <TableCell>S/N</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Oxygen Unit Used</TableCell>
                      <TableCell>Oxygen Concentrator</TableCell>
                      <TableCell>Flow / Duration</TableCell>
                      <TableCell>Nurse on Duty / Sign</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {oxygenRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3, color: '#64748b' }}>No oxygen usage logged for this patient yet.</TableCell></TableRow>
                    ) : oxygenRecords.map((r: any, idx: number) => (
                      <TableRow key={r.id} hover>
                        <TableCell sx={{ fontWeight: 700 }}>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{fmtDate(r.recordedAt)} · {fmtTime(r.recordedAt)}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: '#0369a1' }}>{r.oxygenUnitUsed}</TableCell>
                        <TableCell>{r.oxygenConcentrator || '—'}</TableCell>
                        <TableCell>{[r.flowRate, r.durationHours ? `${r.durationHours}h` : ''].filter(Boolean).join(' · ') || '—'}</TableCell>
                        <TableCell>{r.nurseName || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {/* TAB 6: LIVE TREATMENT CHART (Synced with eMAR + Prescriptions) */}
          {tab === 'treatment' && (
            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={800}>Hospital Treatment Sheet (Live eMAR + Prescriptions)</Typography>
                  <Typography variant="caption" color="text.secondary">Ward: {pWard} · Bed: {pBed} · Automatically reflects eMAR administrations, prescriptions &amp; migrated paper charts</Typography>
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setShowAddForm(v => !v)} sx={{ bgcolor: '#0f766e', textTransform: 'none', fontWeight: 700 }}>
                    Add Treatment Entry
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printTreatmentChart} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Print Treatment Sheet
                  </Button>
                </Stack>
              </Box>

              <Collapse in={showAddForm}>
                <Paper component="form" onSubmit={handleSaveTreatment} variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f0fdfa', borderRadius: 2 }}>
                  <Grid container spacing={1.5} alignItems="center">
                    <Grid item xs={12} sm={5}>
                      <Autocomplete
                        freeSolo
                        size="small"
                        loading={loadingDrugs}
                        options={drugCatalogOptions}
                        groupBy={(opt: any) => opt?.isPharmacyItem ? '🏥 Pharmacy Dispensary (Brand Name)' : '📚 Clinical Data Dictionary'}
                        getOptionLabel={(opt: any) => typeof opt === 'string' ? opt : (opt.brandName || opt.name || opt.genericName || '')}
                        filterOptions={(options, state) => {
                          const q = state.inputValue.trim().toLowerCase();
                          if (!q) return options.slice(0, 40);
                          return options.filter((o: any) =>
                            (o.brandName || '').toLowerCase().includes(q) ||
                            (o.name || '').toLowerCase().includes(q) ||
                            (o.genericName || '').toLowerCase().includes(q) ||
                            (o.category || '').toLowerCase().includes(q)
                          ).slice(0, 40);
                        }}
                        inputValue={treatmentForm.drugName}
                        onInputChange={(_, newInput) => {
                          setTreatmentForm((prev) => ({
                            ...prev,
                            drugName: newInput,
                            ...(newInput === '' ? { inventoryItemId: '', unitPrice: 0, sendToBilling: false, inStock: false, stockQty: 0 } : {}),
                          }));
                        }}
                        onChange={(_, val: any) => {
                          if (!val) {
                            setTreatmentForm((prev) => ({ ...prev, drugName: '', inventoryItemId: '', unitPrice: 0, sendToBilling: false, inStock: false, stockQty: 0 }));
                            return;
                          }
                          if (typeof val === 'string') {
                            setTreatmentForm((prev) => ({ ...prev, drugName: val, inventoryItemId: '', unitPrice: 0, sendToBilling: false }));
                          } else {
                            const label = val.brandName || val.name || val.genericName || '';
                            const isPharm = Boolean(val.isPharmacyItem);
                            const unitLbl = val.baseDispensingUnit || val.dosageForm || 'Tablet';
                            setTreatmentForm((prev) => ({
                              ...prev,
                              drugName: label,
                              inventoryItemId: isPharm ? val.id : '',
                              unitPrice: Number(val.unitPrice || 0),
                              dispensingUnit: unitLbl,
                              inStock: Boolean(val.inStock),
                              stockQty: Number(val.totalStock ?? val.stockQty ?? 0),
                              sendToBilling: isPharm && Number(val.unitPrice || 0) > 0,
                            }));
                          }
                        }}
                        renderOption={(props, opt: any) => (
                          <Box component="li" {...props} key={opt.id || opt.name} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 1 }}>
                            <Box>
                              <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.2 }}>
                                {opt.brandName || opt.name}
                              </Typography>
                              {opt.genericName && opt.genericName !== (opt.brandName || opt.name) && (
                                <Typography variant="caption" color="text.secondary">{opt.genericName}</Typography>
                              )}
                            </Box>
                            <Stack direction="row" spacing={0.5} alignItems="center">
                              {opt.isPharmacyItem ? (
                                <>
                                  <Chip
                                    size="small"
                                    label={opt.inStock ? `Stock: ${opt.totalStock ?? opt.stockQty}` : 'Out of Stock'}
                                    color={opt.inStock ? 'success' : 'warning'}
                                    sx={{ height: 19, fontSize: '0.62rem', fontWeight: 700 }}
                                  />
                                  <Chip
                                    size="small"
                                    variant="outlined"
                                    label={`₦${Number(opt.unitPrice || 0).toLocaleString()}/${opt.baseDispensingUnit || 'Unit'}`}
                                    sx={{ height: 19, fontSize: '0.62rem', fontWeight: 700 }}
                                  />
                                </>
                              ) : (
                                <Chip size="small" label="Dictionary" variant="outlined" sx={{ height: 19, fontSize: '0.62rem' }} />
                              )}
                            </Stack>
                          </Box>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            required
                            label="Drug Name (Pharmacy Brand First, or Type)"
                            placeholder="Search Pharmacy dispensary or type drug..."
                          />
                        )}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={STANDARD_DOSAGE_REGIMENS}
                        inputValue={treatmentForm.drugDosage}
                        onInputChange={(_, val) => {
                          const parsed = parseRegimenQuantity(val);
                          setTreatmentForm((prev) => ({
                            ...prev,
                            drugDosage: val,
                            quantity: String(parsed.qty),
                          }));
                        }}
                        onChange={(_, val) => {
                          const nextVal = typeof val === 'string' ? val : '';
                          const parsed = parseRegimenQuantity(nextVal);
                          setTreatmentForm((prev) => ({
                            ...prev,
                            drugDosage: nextVal,
                            quantity: String(parsed.qty),
                          }));
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label="Drug Dosage / Regimen"
                            placeholder="e.g. 2 BD × 5 days"
                          />
                        )}
                      />
                    </Grid>
                    <Grid item xs={6} sm={1.5}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        inputProps={{ min: 1 }}
                        label={`Qty (${treatmentForm.dispensingUnit}s)`}
                        value={treatmentForm.quantity}
                        onChange={(e) => setTreatmentForm((prev) => ({ ...prev, quantity: e.target.value }))}
                      />
                    </Grid>
                    <Grid item xs={6} sm={1.5}>
                      <Button fullWidth type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0f766e', height: 40, fontWeight: 700, textTransform: 'none' }}>
                        {saving ? <CircularProgress size={18} color="inherit" /> : 'Save & Sign'}
                      </Button>
                    </Grid>

                    {/* Second row: Remark + Live Auto-Costing & Cashier Billing Toggle */}
                    <Grid item xs={12} sm={4}>
                      <TextField fullWidth size="small" label="Remark / Instructions" placeholder="e.g. After meals" value={treatmentForm.notes} onChange={e => setTreatmentForm({ ...treatmentForm, notes: e.target.value })} />
                    </Grid>
                    <Grid item xs={12} sm={8}>
                      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                        {treatmentForm.inventoryItemId ? (
                          <>
                            <Chip
                              size="small"
                              color="primary"
                              sx={{ fontWeight: 800 }}
                              label={`Auto-Cost: ${Math.max(1, Number(treatmentForm.quantity || 1))} ${treatmentForm.dispensingUnit}(s) × ₦${treatmentForm.unitPrice.toLocaleString()} = ₦${(Math.max(1, Number(treatmentForm.quantity || 1)) * treatmentForm.unitPrice).toLocaleString()}`}
                            />
                            <FormControlLabel
                              sx={{ m: 0 }}
                              control={
                                <Checkbox
                                  size="small"
                                  checked={treatmentForm.sendToBilling}
                                  onChange={(e) => setTreatmentForm((prev) => ({ ...prev, sendToBilling: e.target.checked }))}
                                />
                              }
                              label={<Typography variant="caption" fontWeight={700}>Send bill to Cashier &amp; Pharmacy Dispensary</Typography>}
                            />
                          </>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Tip: Select a stocked <strong>🏥 Pharmacy Dispensary</strong> drug above to auto-calculate cost and send directly to Cashier.
                          </Typography>
                        )}
                      </Stack>
                    </Grid>
                  </Grid>
                </Paper>
              </Collapse>

              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.75rem' } }}>
                      <TableCell>Date</TableCell>
                      <TableCell>Drug</TableCell>
                      <TableCell>Drug Dosage</TableCell>
                      <TableCell>Given Date</TableCell>
                      <TableCell>Time</TableCell>
                      <TableCell>Sign</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {treatmentRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3, color: '#64748b' }}>No treatments recorded yet.</TableCell></TableRow>
                    ) : treatmentRecords.map((r: any) => (
                      <TableRow key={r.id} hover>
                        <TableCell sx={{ fontWeight: 700 }}>{fmtDate(r.prescribedDate)}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{r.drugName}</TableCell>
                        <TableCell>{r.drugDosage || '—'}</TableCell>
                        <TableCell>{r.administeredAt ? fmtDate(r.administeredAt) : 'Pending'}</TableCell>
                        <TableCell>{r.administeredAt ? fmtTime(r.administeredAt) : '—'}</TableCell>
                        <TableCell>
                          <Typography variant="caption" fontWeight={700} sx={{ display: 'block' }}>{r.nurseSign || '—'}</Typography>
                          <Chip size="small" label={r.source} sx={{ height: 17, fontSize: '0.6rem', fontWeight: 700 }} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}

          {/* TAB 7: OFFICIAL LETTER OF REFERRAL */}
          {tab === 'referral' && (
            <Box>
              <Paper component="form" onSubmit={handleSaveReferral} variant="outlined" sx={{ p: 2, mb: 2.5, borderRadius: 2, bgcolor: '#fafafa' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={800}>Issue Official Letter of Referral</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Re: <strong>{pName}</strong> ({pFolder}) · Sex: {pSex} · Age: {pAge} — Auto-populated from live EMR
                    </Typography>
                  </Box>
                  <Button size="small" variant="outlined" onClick={loadReferralPrefill} disabled={prefillingReferral} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    {prefillingReferral ? 'Refreshing EMR…' : 'Auto-Fill from EMR'}
                  </Button>
                </Box>
                <Grid container spacing={1.5}>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="Recipient / Consultant" value={referralForm.recipientName} onChange={e => setReferralForm({ ...referralForm, recipientName: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" required label="Receiving Hospital / Specialist Unit *" placeholder="e.g. UNTH Ituku-Ozalla (Surgery Dept)" value={referralForm.recipientFacility} onChange={e => setReferralForm({ ...referralForm, recipientFacility: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="Facility Address" value={referralForm.recipientAddress} onChange={e => setReferralForm({ ...referralForm, recipientAddress: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={6}><TextField fullWidth size="small" multiline rows={2} label="Presenting Complaints" value={referralForm.presentingComplaints} onChange={e => setReferralForm({ ...referralForm, presentingComplaints: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={6}><TextField fullWidth size="small" multiline rows={2} label="Clinical Findings (Vitals & Examination)" value={referralForm.clinicalFindings} onChange={e => setReferralForm({ ...referralForm, clinicalFindings: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={6}><TextField fullWidth size="small" label="Impression / Working Diagnosis" value={referralForm.impression} onChange={e => setReferralForm({ ...referralForm, impression: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={6}><TextField fullWidth size="small" label="Previous Medication" value={referralForm.previousMedication} onChange={e => setReferralForm({ ...referralForm, previousMedication: e.target.value })} /></Grid>
                  <Grid item xs={12} sm={6}><TextField fullWidth size="small" required label="Reason for Referral *" placeholder="e.g. Further specialist surgical evaluation & CT imaging" value={referralForm.reasonForReferral} onChange={e => setReferralForm({ ...referralForm, reasonForReferral: e.target.value })} /></Grid>
                  <Grid item xs={6} sm={3}><TextField fullWidth size="small" label="Doctor's Name" value={referralForm.doctorName} onChange={e => setReferralForm({ ...referralForm, doctorName: e.target.value })} /></Grid>
                  <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="date" label="Date" InputLabelProps={{ shrink: true }} value={referralForm.referralDate} onChange={e => setReferralForm({ ...referralForm, referralDate: e.target.value })} /></Grid>
                  <Grid item xs={12} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
                    <Button type="submit" variant="contained" startIcon={<PrintIcon />} disabled={saving} sx={{ bgcolor: '#1e3a8a', textTransform: 'none', fontWeight: 700 }}>
                      {saving ? <CircularProgress size={18} color="inherit" /> : 'Save Referral Letter & Print A4'}
                    </Button>
                  </Grid>
                </Grid>
              </Paper>

              <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>Issued Referral Letters History ({referralRecords.length})</Typography>
              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 800, fontSize: '0.74rem' } }}>
                      <TableCell>Ref No &amp; Date</TableCell>
                      <TableCell>Receiving Facility</TableCell>
                      <TableCell>Impression</TableCell>
                      <TableCell>Reason for Referral</TableCell>
                      <TableCell>Doctor</TableCell>
                      <TableCell align="right">Print</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {referralRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3, color: '#64748b' }}>No referral letters issued for this patient yet.</TableCell></TableRow>
                    ) : referralRecords.map((ref: any) => (
                      <TableRow key={ref.id} hover>
                        <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{ref.referralNumber}<br />{fmtDate(ref.referralDate)}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{ref.recipientFacility}</TableCell>
                        <TableCell>{ref.impression || '—'}</TableCell>
                        <TableCell>{ref.reasonForReferral || '—'}</TableCell>
                        <TableCell>{ref.doctorName || '—'}</TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={() => printReferralLetter(ref)} sx={{ textTransform: 'none', fontWeight: 700 }}>
                            Print
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </Box>
      </Paper>
    </Box>
  );
};

export interface ClinicalChartsHubDialogProps {
  open: boolean;
  onClose: () => void;
  patientId: string | null;
  patientName?: string;
  patientNumber?: string;
  defaultTab?: ClinicalChartTabKey;
  defaultUnit?: string;
  onRecordSaved?: () => void;
}

export const ClinicalChartsHubDialog: React.FC<ClinicalChartsHubDialogProps> = ({
  open,
  onClose,
  patientId,
  patientName,
  patientNumber,
  defaultTab = 'vitals',
  defaultUnit = 'OUTPATIENT',
  onRecordSaved,
}) => {
  return (
    <Dialog open={open && Boolean(patientId)} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1.25 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <VitalsIcon sx={{ color: '#0f766e' }} />
          <Typography variant="subtitle1" fontWeight={800}>
            Faith Foundation Clinical Charts &amp; Referral Suite — {patientName || 'Patient'}
          </Typography>
        </Stack>
        <IconButton size="small" onClick={onClose}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 2 }}>
        {patientId && (
          <ClinicalChartsHub
            patientId={patientId}
            patientName={patientName}
            patientNumber={patientNumber}
            defaultTab={defaultTab}
            defaultUnit={defaultUnit}
            onRecordSaved={onRecordSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ClinicalChartsHub;
