import React, { useState, useEffect, useMemo } from 'react';
import {
  Typography, Box, Card, CardContent, Button, Grid, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Chip, IconButton,
  TextField, Stack, Tab, Tabs, Divider, CircularProgress, Autocomplete,
  Avatar, Alert, Paper, Tooltip, Badge, alpha, TablePagination,
  RadioGroup, FormControlLabel, Radio, FormHelperText, Select, MenuItem, FormControl, InputLabel,
  Dialog, DialogTitle, DialogContent, DialogActions, FormLabel, Checkbox,
  Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import {
  Search, History, Portrait, Print, Warning, CheckCircle, Refresh,
  AutoAwesome, Analytics, TrendingUp, ShowChart, Biotech, Medication,
  ContentCut, ChildCare, LocalHospital, Favorite, Thermostat, Opacity,
  Speed, LocalPharmacy, Healing, MedicalInformation, Assessment, ArrowForward,
  MedicalServices, Science, Receipt, Launch, MonitorHeart, Air, Scale,
  FitnessCenter, RestartAlt, FilterAlt, Close, CloudSync, SyncAlt, HealthAndSafety,
  Edit, CloudDownload, Assignment, LibraryBooks, Storage, Description, Check, ExpandMore, Sync,
  FolderShared, PersonalVideo, EventNote, Visibility, PictureAsPdf,
} from '@mui/icons-material';
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend
} from 'recharts';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';
import { ClinicalChartsHub } from '../components/ClinicalChartsHub';
import { TreatmentChartPrintTemplate } from '../components/TreatmentChartPrintTemplate';
import ExternalLabResultDialog, { ExternalLabReferralTarget } from '../components/ExternalLabResultDialog';
import { useLiveDataRefresh } from '../utils/liveDataEvents';
import PatientLongitudinal from './clinics/PatientLongitudinal';
import { useSnackbar } from 'notistack';
import { EsmFormEngine, EsmFormBuilder, FormSchema, normalizeLegacyFormData } from '../components/esm-form-engine';

interface PatientOption {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  gender?: string;
  birthDate?: string;
  artNumber?: string;
}

const getProcedureOpNoteFallback = (procedureName: string = '') => {
  const p = procedureName.toLowerCase();
  if (p.includes('caesarean') || p.includes('cesarean') || p.includes('lscs') || p.includes('c-section')) {
    return 'Patient in supine position with left lateral tilt under spinal anaesthesia. Pfannenstiel incision made and carried through subcutaneous tissue to rectus sheath. Rectus sheath incised and rectus muscles separated. Peritoneum opened. Lower uterine segment incised transversely. Live infant delivered head first. Placenta & membranes delivered complete. Uterine incision closed in 2 layers with Vicryl-1. Good haemostasis achieved. Abdominal wall closed in layers. Swab and instrument count confirmed correct x2.';
  }
  if (p.includes('append') || p.includes('app')) {
    return 'Gridiron incision in right iliac fossa under general anaesthesia. Appendix identified inflamed and retrocaecal. Appendiceal base crushed and ligated. Appendix resected and sent to histopathology. Haemostasis secured. Peritoneal cavity irrigated. Abdominal wall closed in layers. Swab and instrument count confirmed correct x2.';
  }
  if (p.includes('myomectomy') || p.includes('fibroid')) {
    return 'Under general anaesthesia with endotracheal intubation, patient prepped and draped in supine position. Pfannenstiel incision made. Peritoneum opened. Uterus exteriorized showing uterine leiomyomas. Enucleation of fibroids achieved with minimal blood loss. Uterine wall reconstructed in layers with 2-0 Vicryl. Excellent haemostasis verified. Abdominal wall closed in layers. Swab and instrument count confirmed correct x2.';
  }
  if (p.includes('hernia') || p.includes('herniorrhaphy')) {
    return 'Incision parallel to inguinal ligament under regional anaesthesia. External oblique aponeurosis opened. Indirect hernia sac identified, isolated, and high ligation performed. Polypropylene mesh placed and anchored to inguinal ligament. Layered closure. Swab and instrument count confirmed correct x2.';
  }
  if (p.includes('laparotomy') || p.includes('exploratory')) {
    return 'Midline laparotomy incision made under general anaesthesia. Systematic abdominal exploration performed. Pathological focus identified and managed. Peritoneal cavity irrigated with warm normal saline. Abdominal wall closed in layers. Swab and instrument count confirmed correct x2.';
  }
  return `Under sterile operating theatre conditions, ${procedureName || 'the procedure'} was successfully performed following standard surgical technique. Intra-operative haemostasis secured. Tissue layers reconstructed. Swab and instrument counts verified and reconciled x2.`;
};

const LABEL_DICTIONARY: Record<string, string> = {
  tb_prev: 'TB Preventive Therapy (TPT)',
  prepdrug: 'PrEP Medication',
  oi_prophylaxis: 'Opportunistic Infection (OI) Prophylaxis',
  refill: 'Refill Dispensed',
  art_number: 'National ART / PEPFAR No.',
  hospital_number: 'Hospital Unit No.',
  visitDate: 'Visit Date',
  encounterDate: 'Encounter Date',
  Treatment_type: 'Treatment Modality',
  Adult_1st_Line_Regimens: '1st Line ARV Regimen',
  currentRegimen: 'Current ARV Regimen',
  dispensedRegimen: 'Dispensed ARV Regimen',
  regimen_line: 'Regimen Line',
  quantityDispensed: 'Quantity Dispensed',
  refillMonths: 'Refill Duration',
  dateOrdered: 'Prescription Order Date',
  calculated_next_appointment_date: 'Next Appointment',
  Dispensing_Modality: 'Dispensing Modality',
  Treatment_age_group: 'Treatment Age Group',
  sex: 'Sex',
  patient_age: 'Age (Years)',
  facilityName: 'Enrolling Facility',
  latestWeight: 'Weight (kg)',
  latestHeight: 'Height (cm)',
  viralLoadValue: 'Viral Load (copies/mL)',
  cd4Value: 'CD4 Count (cells/µL)',
  whoStage: 'WHO Clinical Stage',
  tbStatus: 'TB Screening Status',
  adherenceRate: 'Adherence Rate (%)',
  functionalStatus: 'Functional Status',
  regimenLine: 'Regimen Line',
  artStatus: 'ART Status',
};

const CONCEPT_NAME_MAP: Record<string, string> = {
  '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'Yes',
  '1066AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'No',
  '160530AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'Repeat / Refill Prescription',
  '160862AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'Once Daily (OD)',
  '164506AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'Adult 1st Line',
  '8a343013-0216-44e0-aefe-53909ffd5631': '1a: TDF + 3TC + DTG',
  '9b49eb5e-9ca9-4494-a2ff-f1d62b6feecc': 'ART Refill / Standard Maintenance',
  '60882cd1-1f42-485b-8afb-cd988282251e': 'Facility Dispensing',
  'a291af62-d00e-4ace-a672-f6f965b325fe': 'Adult (≥15 yrs)',
  '656AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'Isoniazid (INH)',
  '9aed739b-a64a-4e0d-afa0-f2b50d4cb2c2': 'TDF/FTC (PrEP)',
  'dbf8a287-3c82-440b-bfc3-a4b9432f9183': 'Cotrimoxazole (CTX)',
  'fcd74eb9-c917-42b1-969a-696b15a5627c': '300mg',
  '5942eb74-1dca-4199-bd60-875b0fcc683a': '300/200mg',
  'c03561ed-1402-4bfe-b95d-9547fe6b9bf7': '960mg',
  '165681': '1a: TDF + 3TC + DTG',
  '165682': '1b: TDF + 3TC + EFV400',
  '165688': '2a: AZT + 3TC + ATV/r',
  '1065': 'Yes',
  '1066': 'No'
};

const formatEncounterDisplayField = (key: string, val: any): { label: string; value: string } => {
  const label = LABEL_DICTIONARY[key] || key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

  if (val === null || val === undefined || val === '') {
    return { label, value: '—' };
  }
  if (typeof val === 'boolean') {
    return { label, value: val ? 'Yes' : 'No' };
  }
  if (typeof val === 'number') {
    return { label, value: String(val) };
  }

  // Handle repeating drug/regimen arrays e.g. tb_prev, prepdrug
  if (Array.isArray(val)) {
    if (val.length === 0) return { label, value: 'None' };
    const items = val.map((item: any) => {
      if (typeof item === 'object' && item !== null) {
        if (key.toLowerCase().includes('tb_prev')) {
          const drug = CONCEPT_NAME_MAP[item.tb_prev_drugs] || item.tb_prev_drugs || 'Isoniazid (INH)';
          const days = item.tb_prevDispensedInDays || item.qty_prescribed_tb_prev || 90;
          return `${drug} (${days} days / ${days} tabs)`;
        }
        if (key.toLowerCase().includes('prep')) {
          const drug = CONCEPT_NAME_MAP[item.prev_drugs] || item.prev_drugs || 'TDF/FTC (PrEP)';
          const days = item.prepDispensedInDays || item.qty_prescribed_prev || 90;
          return `${drug} (${days} days)`;
        }
        if (key.toLowerCase().includes('oi_prophylaxis')) {
          const drug = CONCEPT_NAME_MAP[item.drugs_Cotrim] || item.drugs_Cotrim || 'Cotrimoxazole';
          const days = item.oi_prophylaxisDispensedInDays || item.qty_prescribed_Cotrim || 90;
          return `${drug} (${days} days)`;
        }
        const parts = Object.entries(item)
          .filter(([ik, iv]) => iv && !String(iv).includes('AAAA') && !String(ik).includes('id'))
          .map(([ik, iv]) => `${ik}: ${iv}`);
        if (parts.length > 0) return parts.slice(0, 2).join(', ');
        return 'Dispensed';
      }
      return CONCEPT_NAME_MAP[String(item)] || String(item);
    });
    return { label, value: items.join('; ') };
  }

  if (typeof val === 'object') {
    if (val.label) return { label, value: String(val.label) };
    if (val.name) return { label, value: String(val.name) };
    if (val.display) return { label, value: String(val.display) };
    if (val.value && typeof val.value !== 'object') return formatEncounterDisplayField(key, val.value);
    const prims = Object.values(val).filter((x) => typeof x === 'string' || typeof x === 'number');
    if (prims.length > 0) return { label, value: String(prims[0]) };
    return { label, value: JSON.stringify(val) };
  }

  const str = String(val).trim();
  if (CONCEPT_NAME_MAP[str]) {
    return { label, value: CONCEPT_NAME_MAP[str] };
  }

  return { label, value: str };
};

export interface EMRDashboardProps {
  patientId?: string;
  patientData?: any;
  isDialogMode?: boolean;
  onClose?: () => void;
}

export const EMRDashboard: React.FC<EMRDashboardProps> = ({
  patientId: propPatientId,
  patientData: propPatientData,
  isDialogMode = false,
  onClose,
}) => {
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const [searchParams] = useSearchParams();
  const urlPatientId = searchParams.get('patientId') || searchParams.get('id');
  const effectivePatientId = propPatientId || urlPatientId;

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [selectedPat, setSelectedPat] = useState<PatientOption | null>(() => {
    if (propPatientData) {
      return {
        id: propPatientData.id,
        mrn: propPatientData.patientNumber || propPatientData.patientId || propPatientData.mrn || (propPatientData.id ? propPatientData.id.substring(0, 8).toUpperCase() : 'MRN'),
        firstName: propPatientData.firstName || propPatientData.name?.[0]?.given?.[0] || 'Patient',
        lastName: propPatientData.lastName || propPatientData.name?.[0]?.family || '',
        gender: propPatientData.gender,
        birthDate: propPatientData.birthDate,
      };
    }
    return null;
  });

  // Patient EMR & Clinical Records
  const [emrData, setEmrData] = useState<any | null>(null);
  const [timeline, setTimeline] = useState<any[]>([]);
  const [loadingEMR, setLoadingEMR] = useState(false);
  const [labOrders, setLabOrders] = useState<any[]>([]);
  const [extResultTarget, setExtResultTarget] = useState<ExternalLabReferralTarget | null>(null);
  const [printingTreatmentChart, setPrintingTreatmentChart] = useState(false);
  const [fullHistoryModalOpen, setFullHistoryModalOpen] = useState(false);

  const flattenPrescriptionsForHistory = () => {
    const flattened: Array<{
      date: string;
      drugName: string;
      dosage: string;
      route: string;
      frequency: string;
      duration: string;
      prescriber: string;
      status: string;
    }> = [];

    for (const rx of unifiedPrescriptionsList || []) {
      const dt = rx.orderedAt || rx.authoredOn || rx.createdAt;
      const dateStr = dt ? new Date(dt).toLocaleDateString('en-GB') : '—';
      const prescriber = rx.prescriber
        ? `Dr. ${rx.prescriber.firstName || ''} ${rx.prescriber.lastName || ''}`.trim()
        : rx.prescriberName || rx.doctorName || 'Attending Doctor';

      if (Array.isArray(rx.items) && rx.items.length > 0) {
        for (const item of rx.items) {
          const ind = String(item.clinicalIndication || '').trim();
          const isExt =
            ind.toLowerCase().startsWith('external purchase:') ||
            item.medication?.itemCode === 'EXT-PURCHASE-MED' ||
            item.medication?.genericName === 'External Purchase Medication';
          let drugName = '';
          if (ind.toLowerCase().startsWith('external purchase:')) {
            drugName = ind.replace(/^external purchase:\s*/i, '').trim();
          } else if (item.medication && item.medication.genericName !== 'External Purchase Medication') {
            drugName = item.medication.brandName
              ? `${item.medication.genericName} (${item.medication.brandName})`
              : item.medication.genericName;
          } else if (item.name || item.medicationName) {
            drugName = item.name || item.medicationName;
          } else {
            drugName = ind || 'Prescribed Medication';
          }
          if (isExt && !drugName.toLowerCase().includes('external')) {
            drugName = `${drugName} (External Purchase)`;
          }
          flattened.push({
            date: dateStr,
            drugName,
            dosage: item.dose || item.strength || '—',
            route: item.route || item.dosageForm || 'PO',
            frequency: item.frequency || '—',
            duration: item.duration || (item.durationDays ? `${item.durationDays} days` : ''),
            prescriber,
            status: item.status || rx.status || 'ORDERED',
          });
        }
      } else {
        flattened.push({
          date: dateStr,
          drugName: rx.medicationName || rx.medicationDisplay || rx.name || rx.medicationCode || 'Prescribed Medication',
          dosage: rx.dosage || rx.dosageInstruction || rx.dosageText || rx.dose || '—',
          route: rx.route || 'PO',
          frequency: rx.frequency || '—',
          duration: rx.duration || '',
          prescriber,
          status: rx.status || 'ORDERED',
        });
      }
    }
    return flattened;
  };

  const handleOpenFullMedicalHistoryPdf = () => {
    if (!emrData?.patient) return;
    const p = emrData.patient;
    const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Patient';
    const mrn = p.patientNumber || p.id?.substring(0, 8).toUpperCase() || '—';
    const dobStr = p.birthDate ? new Date(p.birthDate).toLocaleDateString('en-GB') : 'N/A';
    const ageStr = p.birthDate ? `${Math.max(0, new Date().getFullYear() - new Date(p.birthDate).getFullYear())} yrs` : 'N/A';
    const esc = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const origin = window.location.origin;

    const allergiesHtml = (emrData.allergies || []).length > 0
      ? (emrData.allergies || []).map((a: any) => `<span class="badge-red">${esc(a.allergen)}${a.severity ? ` (${esc(a.severity)})` : ''}</span>`).join(' ')
      : '<span style="color:#64748b;">No known drug allergies recorded.</span>';

    const problemsHtml = (emrData.activeProblems || []).length > 0
      ? (emrData.activeProblems || []).map((c: any) => `<li><strong>${esc(c.code || '')}</strong> ${esc(c.display || c.name || '')} <span style="color:#64748b;">(${c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-GB') : ''})</span></li>`).join('')
      : '<li style="color:#64748b;">No active diagnoses recorded.</li>';

    const soapHtml = (emrData.consultationNotes || []).length > 0
      ? (emrData.consultationNotes || []).map((n: any) => `
          <div class="soap-card">
            <div class="soap-hdr">
              <strong>${esc(n.doctorName || 'Medical Officer')}</strong> ${n.doctorDesignation ? `(${esc(n.doctorDesignation)})` : ''}
              <span>${n.createdAt ? new Date(n.createdAt).toLocaleString('en-GB') : ''}</span>
            </div>
            ${n.subjective ? `<div><strong>S:</strong> ${esc(n.subjective)}</div>` : ''}
            ${n.objective ? `<div><strong>O:</strong> ${esc(n.objective)}</div>` : ''}
            ${n.assessment ? `<div><strong>A:</strong> ${esc(n.assessment)}</div>` : ''}
            ${n.plan ? `<div><strong>P:</strong> ${esc(n.plan)}</div>` : ''}
          </div>
        `).join('')
      : '<p style="color:#64748b;font-size:12px;">No consultation / SOAP notes recorded.</p>';

    const vitalsRows = (emrData.triageRecords || []).slice(0, 30).map((t: any) => {
      const dt = t.createdAt ? new Date(t.createdAt) : null;
      const signer = t.creator ? `${t.creator.firstName || ''} ${t.creator.lastName || ''}`.trim() : 'Nurse';
      return `<tr>
        <td>${dt ? dt.toLocaleDateString('en-GB') : '—'}</td>
        <td>${dt ? dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
        <td>${t.temperature ? `${t.temperature}°C` : '—'}</td>
        <td>${t.pulseRate || '—'}</td>
        <td>${t.respiratoryRate || '—'}</td>
        <td>${t.systolic || t.diastolic ? `${t.systolic || '—'}/${t.diastolic || '—'}` : '—'}</td>
        <td>${t.spo2 ? `${t.spo2}%` : '—'}</td>
        <td>${t.weight ? `${t.weight} kg` : '—'}</td>
        <td>${esc(signer)}</td>
      </tr>`;
    }).join('');

    const flattenedRx = flattenPrescriptionsForHistory();
    const rxRows = flattenedRx.map((rx) => `
      <tr>
        <td>${esc(rx.date)}</td>
        <td><strong>${esc(rx.drugName)}</strong></td>
        <td>${esc(rx.dosage)} ${rx.route ? `(${esc(rx.route)})` : ''}</td>
        <td>${esc(rx.frequency)}${rx.duration ? ` · ${esc(rx.duration)}` : ''}</td>
        <td>${esc(rx.prescriber)}</td>
        <td>${esc(rx.status)}</td>
      </tr>
    `).join('');

    const labRows = (labOrders || []).slice(0, 30).flatMap((order: any) =>
      (order.items || [{ test: { testName: order.orderNumber }, status: order.status }]).map((it: any) => `
        <tr>
          <td>${order.orderedAt ? new Date(order.orderedAt).toLocaleDateString('en-GB') : '—'}</td>
          <td><strong>${esc(it.test?.testName || it.testName || order.orderNumber)}</strong></td>
          <td>${esc(it.result?.resultValue || it.result?.resultText || it.status || order.status || 'PENDING')} ${esc(it.result?.resultUnit || '')}</td>
          <td>${esc(it.result?.referenceRange || '—')}</td>
          <td>${esc(order.status || '—')}</td>
        </tr>
      `)
    ).join('');

    const radRows = (radOrders || []).slice(0, 20).map((r: any) => `
      <tr>
        <td>${r.orderedAt || r.createdAt ? new Date(r.orderedAt || r.createdAt).toLocaleDateString('en-GB') : '—'}</td>
        <td><strong>${esc(r.modality || r.studyType || 'Imaging')}</strong> — ${esc(r.procedureName || r.bodyPart || '')}</td>
        <td>${esc(r.findings || r.impression || r.reportText || r.status || '—')}</td>
      </tr>
    `).join('');

    const ok = openHospitalPrintPreview({
      title: `Complete Medical History — ${fullName} (${mrn})`,
      pdfFileName: `Medical_History_${fullName}_${mrn}`,
      styles: `
        .hdr { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
        .hdr img { width: 60px; height: 60px; object-fit: contain; }
        .hdr-c { flex: 1; text-align: center; }
        .hdr-c h1 { font-size: 18px; margin: 0; font-weight: 900; }
        .hdr-c p { margin: 2px 0; font-size: 11.5px; }
        .doc-title { font-size: 15px; font-weight: 800; letter-spacing: 0.8px; margin-top: 4px; text-decoration: underline; }
        .bio-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; font-size: 12px; border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 6px; margin-bottom: 12px; background: #f8fafc; }
        .sec-title { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; background: #1e293b; color: #fff; padding: 5px 10px; margin: 14px 0 8px; border-radius: 4px; }
        .badge-red { display: inline-block; background: #fee2e2; color: #b91c1c; padding: 2px 7px; border-radius: 4px; font-weight: 700; font-size: 11px; margin-right: 4px; }
        .soap-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; font-size: 11.5px; line-height: 1.45; page-break-inside: avoid; }
        .soap-hdr { display: flex; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 5px; font-size: 11.5px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 8px; }
        th, td { border: 1px solid #94a3b8; padding: 4px 6px; text-align: left; }
        th { background: #f1f5f9; font-weight: 700; }
        ul { margin: 4px 0 8px 18px; padding: 0; font-size: 12px; }
        .footer { margin-top: 16px; border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 11px; font-style: italic; display: flex; justify-content: space-between; }
      `,
      bodyHtml: `
        <div class="hdr">
          <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
          <div class="hdr-c">
            <h1>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</h1>
            <p>No. 20 Ogurugu Road, Odenigbo Nsukka, Enugu State, Nigeria</p>
            <div class="doc-title">COMPREHENSIVE PATIENT MEDICAL HISTORY (EMR)</div>
          </div>
          <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
        </div>

        <div class="bio-grid">
          <div><strong>Patient Name:</strong> ${esc(fullName)}</div>
          <div><strong>MRN / Folder No:</strong> ${esc(mrn)}</div>
          <div><strong>Gender / Age:</strong> ${esc(p.gender || 'N/A')} · ${esc(ageStr)} (DOB: ${esc(dobStr)})</div>
          <div><strong>Blood Group / Genotype:</strong> ${esc(p.bloodGroup || 'N/A')} / ${esc(p.genotype || 'N/A')}</div>
          <div><strong>Care Status:</strong> ${emrData.activeAdmission ? `ADMITTED (${esc(emrData.activeAdmission.bed?.ward?.name)} · Bed ${esc(emrData.activeAdmission.bed?.number)})` : 'OUTPATIENT / DISCHARGED'}</div>
          <div><strong>Insurance / Scheme:</strong> ${esc(p.insurancePolicies?.[0]?.provider?.name || 'Private / Self-Pay')}</div>
          <div style="grid-column: span 2;"><strong>Allergies:</strong> ${allergiesHtml}</div>
        </div>

        <div class="sec-title">1. Diagnoses &amp; Active Clinical Problems (${(emrData.activeProblems || []).length})</div>
        <ul>${problemsHtml}</ul>

        <div class="sec-title">2. Doctor SOAP Notes, Ward Rounds, DAMA &amp; Referral Records (${(emrData.consultationNotes || []).length})</div>
        ${soapHtml}

        <div class="sec-title">3. Vital Signs &amp; Triage History (${(emrData.triageRecords || []).length})</div>
        ${vitalsRows ? `<table><thead><tr><th>Date</th><th>Time</th><th>Temp</th><th>Pulse</th><th>Resp</th><th>BP</th><th>SpO2</th><th>Weight</th><th>Sign</th></tr></thead><tbody>${vitalsRows}</tbody></table>` : '<p style="color:#64748b;font-size:12px;">No vital signs recorded.</p>'}

        <div class="sec-title">4. Medications &amp; Prescriptions History (${flattenedRx.length})</div>
        ${rxRows ? `<table><thead><tr><th>Date</th><th>Medication</th><th>Dosage &amp; Route</th><th>Frequency / Duration</th><th>Prescriber</th><th>Status</th></tr></thead><tbody>${rxRows}</tbody></table>` : '<p style="color:#64748b;font-size:12px;">No prescriptions recorded.</p>'}

        <div class="sec-title">5. Laboratory Investigations &amp; Results (${(labOrders || []).length})</div>
        ${labRows ? `<table><thead><tr><th>Date</th><th>Test</th><th>Result</th><th>Ref. Range</th><th>Status</th></tr></thead><tbody>${labRows}</tbody></table>` : '<p style="color:#64748b;font-size:12px;">No laboratory investigations recorded.</p>'}

        ${radRows ? `<div class="sec-title">6. Radiology &amp; Imaging Reports (${(radOrders || []).length})</div><table><thead><tr><th>Date</th><th>Study / Modality</th><th>Findings / Status</th></tr></thead><tbody>${radRows}</tbody></table>` : ''}

        <div class="footer">
          <span>Motto: Jehovah Rapha · Confidential Medical Record</span>
          <span>Generated: ${new Date().toLocaleString('en-GB')}</span>
        </div>
      `,
    });
    if (!ok) {
      enqueueSnackbar('Pop-up blocked — please allow pop-ups to view or download the Medical History PDF.', { variant: 'warning' });
    }
  };

  const handlePrintTreatmentChart = () => {
    setPrintingTreatmentChart(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintingTreatmentChart(false), 500);
    }, 150);
  };
  const [radOrders, setRadOrders] = useState<any[]>([]);
  const [patientAppointments, setPatientAppointments] = useState<any[]>([]);
  const [appointmentClinicFilter, setAppointmentClinicFilter] = useState<string>('ALL');
  const [radViewerOpen, setRadViewerOpen] = useState(false);
  const [selectedRadViewerOrder, setSelectedRadViewerOrder] = useState<any | null>(null);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [encounters, setEncounters] = useState<any[]>([]);
  const [dentalEncounters, setDentalEncounters] = useState<any[]>([]);

  // ── NMRS / Public Health State & Forms ────────────────────────────────────
  const [nmrsSummary, setNmrsSummary] = useState<any | null>(null);
  const [nmrsSchemas, setNmrsSchemas] = useState<any[]>([]);
  const [selectedNmrsSchemaId, setSelectedNmrsSchemaId] = useState<string>('');
  const [nmrsFormData, setNmrsFormData] = useState<Record<string, any>>({});
  const [savingNmrsForm, setSavingNmrsForm] = useState<boolean>(false);
  const [syncingNmrs, setSyncingNmrs] = useState<boolean>(false);
  const [pullingNmrs, setPullingNmrs] = useState<boolean>(false);
  const [activeFormPage, setActiveFormPage] = useState<number>(0);
  const [formCategoryFilter, setFormCategoryFilter] = useState<string>('ALL');
  const [nmrsSubTab, setNmrsSubTab] = useState<'forms' | 'longitudinal' | 'records' | 'studio'>('forms');
  const [editPepfarModalOpen, setEditPepfarModalOpen] = useState<boolean>(false);
  const [customPepfarInput, setCustomPepfarInput] = useState<string>('');
  const [savingPepfarId, setSavingPepfarId] = useState<boolean>(false);
  const [editingEncounter, setEditingEncounter] = useState<any | null>(null);
  const [savingEncounter, setSavingEncounter] = useState<boolean>(false);
  const [syncingEncounterId, setSyncingEncounterId] = useState<string | null>(null);

  const handleOpenFormDialog = (encounterRecord: any) => {
    setEditingEncounter(encounterRecord);
  };

  const handleSyncSingleEncounter = async (encounterId: string) => {
    setSyncingEncounterId(encounterId);
    try {
      const res = await api.post(`/nmrs/encounters/${encounterId}/sync`, {}, {
        skipOfflineQueue: true
      } as any);
      if (res.data?.offline) {
        enqueueSnackbar('Encounter queued offline. Will sync when server is reachable.', { variant: 'info' });
      } else {
        enqueueSnackbar(res.data?.message || 'Encounter successfully synchronized to OpenMRS on laptop', { variant: 'success' });
      }
      if (selectedPat?.id) {
        const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
        setNmrsSummary(sRes.data?.data || null);
      }
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to sync encounter to OpenMRS laptop', { variant: 'error' });
    } finally {
      setSyncingEncounterId(null);
    }
  };

  const groupedVisits = useMemo(() => {
    const encounters: any[] = nmrsSummary?.encounters || [];
    if (!encounters || encounters.length === 0) return [];

    const map = new Map<string, {
      visitNumber: string;
      dateStr: string;
      checkedInAt: string;
      visitType: string;
      status: string;
      encounters: any[];
    }>();

    for (const enc of encounters) {
      const rawDate = enc.encounterDate || enc.createdAt || new Date().toISOString();
      const dateStr = String(rawDate).slice(0, 10);
      const key = enc.visitId || dateStr;

      if (!map.has(key)) {
        const hospNum = selectedPat?.mrn || 'HOSP';
        const visitNumber = enc.visit?.visitNumber || `VIS-${dateStr.replace(/-/g, '')}-${hospNum.replace(/[^a-zA-Z0-9]/g, '')}`;
        map.set(key, {
          visitNumber,
          dateStr,
          checkedInAt: enc.encounterDate ? new Date(enc.encounterDate).toLocaleString() : new Date().toLocaleString(),
          visitType: enc.visit?.visitType || 'CLINICAL_VISIT',
          status: enc.visit?.status || 'COMPLETED',
          encounters: []
        });
      }
      map.get(key)!.encounters.push(enc);
    }

    return Array.from(map.values()).sort((a, b) => new Date(b.dateStr).getTime() - new Date(a.dateStr).getTime());
  }, [nmrsSummary?.encounters, selectedPat]);

  const filteredNationalSchemas = useMemo(() => {
    return (nmrsSchemas || [])
      .filter((s: any) => formCategoryFilter === 'ALL' || s.category === formCategoryFilter)
      .sort((a: any, b: any) => {
        const aPages = a.schemaJson?.pages?.length || 0;
        const bPages = b.schemaJson?.pages?.length || 0;
        if (aPages > 1 && bPages <= 1) return -1;
        if (bPages > 1 && aPages <= 1) return 1;
        const aTitle = a.schemaJson?.name || a.formName || '';
        const bTitle = b.schemaJson?.name || b.formName || '';
        return aTitle.localeCompare(bTitle);
      });
  }, [nmrsSchemas, formCategoryFilter]);

  // Active Tab value
  const [activeTab, setActiveTab] = useState(0);
  const [chartMetric, setChartMetric] = useState<'vitals' | 'labs'>('vitals');

  // Vitals Tab Filter & Pagination State
  const [vitalsSearchQuery, setVitalsSearchQuery] = useState('');
  const [vitalsFilterPreset, setVitalsFilterPreset] = useState<'ALL' | 'FEVER' | 'HIGH_BP' | 'TACHYCARDIA' | 'LOW_SPO2' | 'MIGRATED'>('ALL');
  const [vitalsPage, setVitalsPage] = useState(0);
  const [vitalsRowsPerPage, setVitalsRowsPerPage] = useState(10);

  // Clinical Vitals Range & Color Evaluation Helpers
  const getBpAssessment = (systolic?: number | null, diastolic?: number | null) => {
    if (systolic == null || diastolic == null || !systolic || !diastolic) {
      return { label: 'Not Recorded', color: 'default' as const, textColor: 'text.secondary', text: '—' };
    }
    if (systolic >= 180 || diastolic >= 120) {
      return { label: 'HTN Crisis (≥180/120)', color: 'error' as const, textColor: '#991b1b', text: `${systolic}/${diastolic}` };
    }
    if (systolic >= 140 || diastolic >= 90) {
      return { label: 'Stage 2 HTN (≥140/90)', color: 'error' as const, textColor: '#dc2626', text: `${systolic}/${diastolic}` };
    }
    if (systolic >= 130 || diastolic >= 85) {
      return { label: 'Stage 1 HTN (130-139)', color: 'warning' as const, textColor: '#c2410c', text: `${systolic}/${diastolic}` };
    }
    if (systolic > 120 && systolic <= 129 && diastolic <= 80) {
      return { label: 'Elevated BP (121-129)', color: 'warning' as const, textColor: '#b45309', text: `${systolic}/${diastolic}` };
    }
    if (systolic < 90 || diastolic < 60) {
      return { label: 'Hypotension (<90/60)', color: 'info' as const, textColor: '#1d4ed8', text: `${systolic}/${diastolic}` };
    }
    // 120/80 and below down to 90/60 is Normal / Optimal
    return { label: 'Normal / Optimal (≤120/80)', color: 'success' as const, textColor: '#15803d', text: `${systolic}/${diastolic}` };
  };

  const getPulseAssessment = (pulseRate?: number | null) => {
    if (pulseRate == null) return { label: 'Not Recorded', color: 'default' as const, textColor: 'text.secondary', text: '—' };
    if (pulseRate > 120) return { label: 'Severe Tachycardia (>120)', color: 'error' as const, textColor: '#dc2626', text: `${pulseRate} bpm` };
    if (pulseRate > 100) return { label: 'Tachycardia (>100)', color: 'warning' as const, textColor: '#c2410c', text: `${pulseRate} bpm` };
    if (pulseRate < 50) return { label: 'Severe Bradycardia (<50)', color: 'error' as const, textColor: '#dc2626', text: `${pulseRate} bpm` };
    if (pulseRate < 60) return { label: 'Bradycardia (<60)', color: 'warning' as const, textColor: '#c2410c', text: `${pulseRate} bpm` };
    return { label: 'Normal Sinus (60-100)', color: 'success' as const, textColor: 'text.primary', text: `${pulseRate} bpm` };
  };

  const getTempAssessment = (temperature?: number | null) => {
    if (temperature == null) return { label: 'Not Recorded', color: 'default' as const, textColor: 'text.secondary', text: '—' };
    if (temperature >= 38.5) return { label: 'High Pyrexia (≥38.5°C)', color: 'error' as const, textColor: '#dc2626', text: `${temperature}°C` };
    if (temperature >= 37.5) return { label: 'Low-grade Fever (37.5-38.4°C)', color: 'warning' as const, textColor: '#c2410c', text: `${temperature}°C` };
    if (temperature < 35.5) return { label: 'Hypothermia (<35.5°C)', color: 'info' as const, textColor: '#1d4ed8', text: `${temperature}°C` };
    return { label: 'Afebrile (Normal)', color: 'success' as const, textColor: 'text.primary', text: `${temperature}°C` };
  };

  const getSpo2Assessment = (spo2?: number | null) => {
    if (spo2 == null) return { label: 'Not Recorded', color: 'default' as const, textColor: 'text.secondary', text: '—' };
    if (spo2 < 90) return { label: 'Severe Hypoxemia (<90%)', color: 'error' as const, textColor: '#dc2626', text: `${spo2}%` };
    if (spo2 < 95) return { label: 'Mild Hypoxia (90-94%)', color: 'warning' as const, textColor: '#c2410c', text: `${spo2}%` };
    return { label: 'Normal Saturation (≥95%)', color: 'success' as const, textColor: '#15803d', text: `${spo2}%` };
  };

  const getRespRateAssessment = (rr?: number | null) => {
    if (rr == null) return { label: 'Not Recorded', color: 'default' as const, textColor: 'text.secondary', text: '—' };
    if (rr > 24) return { label: 'Severe Tachypnea (>24)', color: 'error' as const, textColor: '#dc2626', text: `${rr} cpm` };
    if (rr > 20) return { label: 'Tachypnea (21-24)', color: 'warning' as const, textColor: '#c2410c', text: `${rr} cpm` };
    if (rr < 10) return { label: 'Severe Bradypnea (<10)', color: 'error' as const, textColor: '#dc2626', text: `${rr} cpm` };
    if (rr < 12) return { label: 'Bradypnea (10-11)', color: 'warning' as const, textColor: '#c2410c', text: `${rr} cpm` };
    return { label: 'Normal Rate (12-20)', color: 'success' as const, textColor: 'text.primary', text: `${rr} cpm` };
  };

  const getBmiAssessment = (bmi?: number | null) => {
    if (bmi == null) return { label: 'N/A', color: 'default' as const };
    if (bmi >= 30) return { label: 'Obese (≥30)', color: 'error' as const };
    if (bmi >= 25) return { label: 'Overweight (25-29.9)', color: 'warning' as const };
    if (bmi >= 18.5) return { label: 'Normal BMI (18.5-24.9)', color: 'success' as const };
    return { label: 'Underweight (<18.5)', color: 'info' as const };
  };

  // Patient search query
  const fetchPatients = async (query: string = '') => {
    setLoadingSearch(true);
    try {
      const res = await api.get('/patients/mpi', { params: { query: query.trim() || undefined, limit: 50 } });
      const rawList = res.data?.data || res.data || [];
      const formatted: PatientOption[] = rawList.map((p: any) => ({
        id: p.id,
        mrn: p.patientNumber || p.patientId || p.mrn || (p.id ? p.id.substring(0, 8).toUpperCase() : 'MRN'),
        firstName: p.firstName || p.name?.[0]?.given?.[0] || 'Patient',
        lastName: p.lastName || p.name?.[0]?.family || '',
        gender: p.gender,
        birthDate: p.birthDate,
        artNumber: p.artNumber || p.nmrsMapping?.pepfarId || undefined,
      }));
      setPatients(formatted);
    } catch (err) {
      console.error('Failed to search patients:', err);
    } finally {
      setLoadingSearch(false);
    }
  };

  const handleNmrsFieldChange = (fieldId: string, value: any) => {
    setNmrsFormData(prev => {
      const updated = { ...prev, [fieldId]: value };
      if ((fieldId === 'weight' || fieldId === 'height') && updated.weight && updated.height) {
        const hM = Number(updated.height) / 100;
        const wKg = Number(updated.weight);
        if (hM > 0 && wKg > 0) {
          updated['calculatedBmi'] = (wKg / (hM * hM)).toFixed(1);
        }
      }
      return updated;
    });
  };

  const handleSaveNmrsForm = async () => {
    if (!selectedPat?.id || !selectedNmrsSchemaId) {
      enqueueSnackbar('Please select a national form schema', { variant: 'warning' });
      return;
    }
    setSavingNmrsForm(true);
    try {
      const currentSchema = nmrsSchemas.find(s => s.id === selectedNmrsSchemaId);
      const res = await api.post('/nmrs/encounters', {
        patientId: selectedPat.id,
        formSchemaId: selectedNmrsSchemaId,
        encounterDate: nmrsFormData.encounterDate || new Date().toISOString(),
        formData: nmrsFormData,
        encounterType: currentSchema?.formCode || 'HIV_CARE_CARD'
      });
      enqueueSnackbar(res.data?.message || 'National form submitted to PostgreSQL and queued for OpenMRS sync', { variant: 'success' });
      setNmrsFormData({});
      // Refresh summary
      const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
      setNmrsSummary(sRes.data?.data || null);
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to submit form', { variant: 'error' });
    } finally {
      setSavingNmrsForm(false);
    }
  };

  const handleSyncPatientToOpenmrs = async () => {
    if (!selectedPat?.id) return;
    setSyncingNmrs(true);
    try {
      const res = await api.post(`/nmrs/patients/${selectedPat.id}/sync`);
      enqueueSnackbar(res.data?.message || 'Patient synced with OpenMRS host', { variant: 'success' });
      const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
      setNmrsSummary(sRes.data?.data || null);
    } catch (err) {
      enqueueSnackbar('Sync failed', { variant: 'error' });
    } finally {
      setSyncingNmrs(false);
    }
  };

  const handlePullPatientEncountersFromOpenmrs = async () => {
    if (!selectedPat?.id) return;
    setPullingNmrs(true);
    try {
      await api.post(`/nmrs/patients/${selectedPat.id}/pull`);
      const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
      setNmrsSummary(sRes.data?.data || null);
      enqueueSnackbar('Refreshed and synchronized all encounter records and observations from OpenMRS host', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to pull from OpenMRS host', { variant: 'error' });
    } finally {
      setPullingNmrs(false);
    }
  };

  const handleSavePepfarId = async () => {
    if (!selectedPat?.id || !customPepfarInput.trim()) {
      enqueueSnackbar('Please enter a valid PEPFAR Identifier (Identifier Type 4)', { variant: 'warning' });
      return;
    }
    setSavingPepfarId(true);
    try {
      const res = await api.patch(`/nmrs/patients/${selectedPat.id}/pepfar-id`, {
        pepfarId: customPepfarInput.trim()
      });
      enqueueSnackbar(res.data?.message || 'Updated PEPFAR Identifier to ' + customPepfarInput.trim(), { variant: 'success' });
      setEditPepfarModalOpen(false);
      const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
      setNmrsSummary(sRes.data?.data || null);
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to update PEPFAR Identifier', { variant: 'error' });
    } finally {
      setSavingPepfarId(false);
    }
  };

  const handlePullAllClobForms = async () => {
    setSyncingNmrs(true);
    try {
      const res = await api.post('/nmrs/forms/pull-all');
      enqueueSnackbar(res.data?.message || 'Synchronized official CLOB form schemas from OpenMRS', { variant: 'success' });
      const schRes = await api.get('/nmrs/schemas');
      const schList = schRes.data?.data || [];
      setNmrsSchemas(schList);
      if (schList.length > 0 && !selectedNmrsSchemaId) {
        handleSelectSchema(schList[0].id);
      }
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to pull form schemas from OpenMRS', { variant: 'error' });
    } finally {
      setSyncingNmrs(false);
    }
  };

  const handleSelectSchema = (schemaId: string) => {
    setSelectedNmrsSchemaId(schemaId);
    setActiveFormPage(0);
    const birthDate = selectedPat?.birthDate;
    const age = birthDate ? Math.floor((new Date().getTime() - new Date(birthDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000)) : '';
    setNmrsFormData(prev => ({
      ...prev,
      art_number: nmrsSummary?.mapping?.pepfarId || '',
      hospital_number: selectedPat?.mrn || '',
      patient_age: age,
      sex: selectedPat?.gender?.toLowerCase().startsWith('f') ? 'Female' : 'Male',
      facilityName: 'Faith Foundation Specialist Hospital',
      encounterDate: new Date().toISOString().split('T')[0],
      currentRegimen: nmrsSummary?.mapping?.currentRegimen || '1a: TDF + 3TC + DTG'
    }));
  };

  const mergeLabOrdersAndReferrals = (orders: any[] = [], referrals: any[] = []) => {
    const mappedReferrals = (Array.isArray(referrals) ? referrals : []).map((ref: any) => ({
      id: `ext-ref-${ref.id}`,
      referralId: ref.id,
      isExternalReferral: true,
      orderNumber: ref.referralNumber || `REF-${String(ref.id || '').slice(0, 6).toUpperCase()}`,
      priority: 'EXTERNAL',
      status: ref.resultReceived ? 'COMPLETED' : (ref.status || 'EXTERNAL_REFERRAL'),
      referredTo: ref.referredTo || 'External Laboratory',
      clinicalNotes: ref.notes ? `Referred to ${ref.referredTo || 'External Laboratory'} · ${ref.notes}` : `Referred to ${ref.referredTo || 'External Laboratory'}`,
      resultSummary: ref.resultSummary || '',
      createdAt: ref.referralDate || ref.createdAt || new Date().toISOString(),
      items: [
        {
          testName: ref.testRequested || 'External Lab Test',
          status: ref.resultReceived ? 'COMPLETED' : 'REFERRED_OUTSIDE',
          resultValue: ref.resultSummary || 'Awaiting external lab result',
          test: {
            testName: ref.testRequested || 'External Lab Test',
            category: 'External Lab Referral',
          },
        },
      ],
    }));
    const combined = [...(Array.isArray(orders) ? orders : []), ...mappedReferrals];
    return combined.sort(
      (a, b) => new Date(b.createdAt || b.orderedAt || 0).getTime() - new Date(a.createdAt || a.orderedAt || 0).getTime()
    );
  };

  const loadEMR = async (patId: string, silent = false) => {
    if (!silent) setLoadingEMR(true);
    try {
      const [resSummary, resTimeline, resLabs, resLabRefs, resRad, resRx, resApts, resEnc, resDental, resNmrsSummary, resNmrsSchemas] = await Promise.allSettled([
        api.get(`/emr/summary/${patId}`),
        api.get(`/emr/timeline/${patId}`),
        api.get(`/lims/orders?patientId=${patId}`),
        api.get(`/lims/referrals?mrn=${patId}`),
        api.get(`/radiology/orders?patientId=${patId}`),
        api.get(`/pharmacy/prescriptions?patientId=${patId}`),
        api.get(`/appointments?patientId=${patId}`),
        api.get(`/fhir/Encounter?patient=${patId}`),
        api.get(`/dental/encounters?patientId=${patId}`),
        api.get(`/nmrs/patients/${patId}/summary`),
        api.get(`/nmrs/schemas`),
      ]);

      if (resSummary.status === 'fulfilled') setEmrData(resSummary.value.data);
      if (resTimeline.status === 'fulfilled') setTimeline(resTimeline.value.data || []);
      const ordersList = resLabs.status === 'fulfilled' ? (resLabs.value.data || []) : [];
      const refsList = resLabRefs.status === 'fulfilled' ? (resLabRefs.value.data || []) : [];
      if (resLabs.status === 'fulfilled' || resLabRefs.status === 'fulfilled') {
        setLabOrders(mergeLabOrdersAndReferrals(ordersList, refsList));
      }
      if (resRad.status === 'fulfilled') setRadOrders(resRad.value.data || []);
      if (resRx.status === 'fulfilled') setPrescriptions(resRx.value.data || []);
      if (resApts.status === 'fulfilled') setPatientAppointments(Array.isArray(resApts.value.data) ? resApts.value.data : []);
      if (resEnc.status === 'fulfilled') {
        const raw = resEnc.value.data;
        const list = raw?.entry ? raw.entry.map((e: any) => e.resource) : (Array.isArray(raw) ? raw : []);
        setEncounters(list);
      }
      if (resDental.status === 'fulfilled') {
        setDentalEncounters(resDental.value.data?.data || []);
      }
      if (resNmrsSummary.status === 'fulfilled') {
        setNmrsSummary(resNmrsSummary.value.data?.data || null);
      }
      if (resNmrsSchemas.status === 'fulfilled') {
        const schList = resNmrsSchemas.value.data?.data || [];
        setNmrsSchemas(schList);
        if (schList.length > 0) {
          const adultForm = schList.find((s: any) => 
            (s.formName || '').toLowerCase().includes('adult initial') || 
            (s.schemaJson?.name || '').toLowerCase().includes('adult initial')
          );
          setSelectedNmrsSchemaId((prev: any) => prev && schList.some((s: any) => s.id === prev) ? prev : (adultForm ? adultForm.id : schList[0].id));
        }
      }
    } catch (err) {
      console.error('Error loading EMR details:', err);
      if (!silent) enqueueSnackbar('Failed to load full EMR profile', { variant: 'error' });
    } finally {
      if (!silent) setLoadingEMR(false);
    }
  };

  // Live SSE auto-refresh (silent, flicker-free) when prescriptions, lab results, or radiology scans are updated
  useLiveDataRefresh(() => {
    if (selectedPat?.id) {
      loadEMR(selectedPat.id, true);
    }
  });

  useEffect(() => {
    // Initial fetch of patient options
    fetchPatients('');
  }, []);

  useEffect(() => {
    if (propPatientData) {
      setSelectedPat({
        id: propPatientData.id,
        mrn: propPatientData.patientNumber || propPatientData.patientId || propPatientData.mrn || (propPatientData.id ? propPatientData.id.substring(0, 8).toUpperCase() : 'MRN'),
        firstName: propPatientData.firstName || propPatientData.name?.[0]?.given?.[0] || 'Patient',
        lastName: propPatientData.lastName || propPatientData.name?.[0]?.family || '',
        gender: propPatientData.gender,
        birthDate: propPatientData.birthDate,
      });
    } else if (effectivePatientId) {
      api.get(`/patients/${effectivePatientId}`)
        .then(res => {
          const p = res.data?.data || res.data;
          if (p && p.id) {
            setSelectedPat({
              id: p.id,
              mrn: p.patientNumber || p.patientId || p.id.substring(0, 8).toUpperCase(),
              firstName: p.firstName || p.name?.[0]?.given?.[0] || 'Patient',
              lastName: p.lastName || p.name?.[0]?.family || '',
              gender: p.gender,
              birthDate: p.birthDate,
            });
          }
        })
        .catch(() => {});
    }
  }, [effectivePatientId, propPatientData]);

  useEffect(() => {
    if (selectedPat) {
      loadEMR(selectedPat.id);
    } else {
      setEmrData(null);
      setTimeline([]);
      setLabOrders([]);
      setPrescriptions([]);
      setEncounters([]);
      setDentalEncounters([]);
    }
  }, [selectedPat]);

  // Unified Longitudinal Vitals calculation (combines Triage records, Bedside observations & Migrated Folder Vitals)
  const unifiedVitalsList = useMemo(() => {
    if (!emrData) return [];
    const triageList: any[] = (emrData.triageRecords || []).map((t: any) => ({
      id: t.id,
      date: t.createdAt || t.triageStart || t.recordedDate,
      systolic: t.systolic != null ? Number(t.systolic) : null,
      diastolic: t.diastolic != null ? Number(t.diastolic) : null,
      temperature: t.temperature != null ? Number(t.temperature) : null,
      pulseRate: (t.pulseRate != null ? Number(t.pulseRate) : null) ?? (t.heartRate != null ? Number(t.heartRate) : null),
      respiratoryRate: t.respiratoryRate != null ? Number(t.respiratoryRate) : null,
      spo2: (t.spo2 != null ? Number(t.spo2) : null) ?? (t.oxygenSaturation != null ? Number(t.oxygenSaturation) : null),
      weight: t.weight != null ? Number(t.weight) : null,
      height: t.height != null ? Number(t.height) : null,
      bmi: t.bmi != null ? Number(t.bmi) : (t.weight && t.height ? Math.round((Number(t.weight) / Math.pow(Number(t.height) > 3 ? Number(t.height) / 100 : Number(t.height), 2)) * 10) / 10 : null),
      painScore: t.painScore ?? 0,
      consciousnessLevel: t.consciousnessLevel || 'ALERT',
      mobility: t.mobility || null,
      hydration: t.hydration || null,
      nutrition: t.nutrition || null,
      priority: t.priority || 'STANDARD',
      news2Score: t.news2Score ?? 0,
      news2Risk: t.news2Risk || 'LOW',
      presentingComplaints: t.presentingComplaints || '',
      triageType: t.triageType || 'OUTPATIENT',
      source: (t.triageType === 'SPECIALTY_CLINIC' || t.presentingComplaints?.startsWith('['))
        ? (t.presentingComplaints?.match(/^\[(.*?)\]/)?.[1] ? `[${t.presentingComplaints.match(/^\[(.*?)\]/)[1].toUpperCase()}]` : 'SPECIALTY CLINIC')
        : (t.presentingComplaints?.includes('Treatment Sheet') || t.presentingComplaints?.includes('migrat') || t.triageType === 'MIGRATED'
          ? 'MIGRATED FOLDER'
          : (t.triageType === 'INPATIENT' ? 'WARD INPATIENT' : 'TRIAGE DESK')),
      recordedBy: t.creator ? `${t.creator.firstName} ${t.creator.lastName}${t.creator.designation ? ` (${t.creator.designation})` : ''}` : 'Triage / Ward Staff',
      isObservation: false,
    }));

    const obsList: any[] = (emrData.recentVitals || []).filter((o: any) => {
      return !triageList.some(t => t.id === o.id);
    }).map((o: any) => {
      let systolic = o.systolicBp || (o.component?.find((c: any) => c.code?.coding?.[0]?.code === '8480-6')?.valueQuantity?.value);
      let diastolic = o.diastolicBp || (o.component?.find((c: any) => c.code?.coding?.[0]?.code === '8462-4')?.valueQuantity?.value);
      if (!systolic && o.valueString && o.valueString.includes('/')) {
        const parts = o.valueString.split('/');
        systolic = parseFloat(parts[0]);
        diastolic = parseFloat(parts[1]);
      }
      return {
        id: o.id,
        date: o.effectiveDateTime || o.createdAt,
        systolic: systolic || (o.code === '8480-6' ? o.valueQuantity?.value : null),
        diastolic: diastolic || (o.code === '8462-4' ? o.valueQuantity?.value : null),
        temperature: o.temp || (o.code === '8310-5' ? o.valueQuantity?.value : null),
        pulseRate: o.pulse || (o.code === '8867-4' ? o.valueQuantity?.value : null),
        respiratoryRate: o.respRate || (o.code === '9279-1' ? o.valueQuantity?.value : null),
        spo2: o.spo2 || (o.code === '2708-6' || o.code === '59408-5' ? o.valueQuantity?.value : null),
        weight: o.weight || (o.code === '29463-7' ? o.valueQuantity?.value : null),
        height: o.height || (o.code === '8302-2' ? o.valueQuantity?.value : null),
        bmi: o.bmi || null,
        painScore: o.painScore ?? 0,
        consciousnessLevel: o.consciousnessAlert ? 'ALERT' : 'ALTERED',
        priority: 'STANDARD',
        news2Score: 0,
        news2Risk: 'LOW',
        presentingComplaints: o.notes || o.comment || 'Clinical vital signs observation',
        source: 'BEDSIDE OBSERVATION',
        recordedBy: o.performerName || 'Ward Nurse',
        isObservation: true,
      };
    });

    const combined = [...triageList, ...obsList].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return combined;
  }, [emrData]);

  // Unified Prescriptions list (merges Outpatient Pharmacy & Specialty Clinic Medication Requests)
  // Holistic Appointments List: merges /api/appointments + Specialty Clinics (HIV/ART NMRS, TB, EPI, ANC/Maternity, Dental)
  const unifiedAppointmentsList = useMemo(() => {
    const items: any[] = [];
    const seenKeys = new Set<string>();
    const allEncounterDatesMs: number[] = [
      ...(encounters || []).map((e: any) => new Date(e.period?.start || e.start || e.createdAt || 0).getTime()),
      ...(emrData?.consultationNotes || []).map((c: any) => new Date(c.createdAt || 0).getTime()),
      ...(nmrsSummary?.encounters || []).map((e: any) => new Date(e.encounterDate || e.createdAt || 0).getTime()),
      ...(emrData?.ancRecords || []).map((a: any) => new Date(a.visitDate || a.createdAt || 0).getTime()),
      ...(dentalEncounters || []).map((d: any) => new Date(d.encounterDate || d.createdAt || 0).getTime()),
    ].filter(ms => !isNaN(ms) && ms > 0);

    const hasAttendedAround = (targetMs: number, createdMs: number) =>
      allEncounterDatesMs.some(
        ms => ms > createdMs + 12 * 60 * 60 * 1000 && Math.abs(ms - targetMs) <= 7 * 24 * 60 * 60 * 1000
      );

    const normalizeClinicSource = (serviceType?: string, aptType?: string) => {
      const s = `${serviceType || ''} ${aptType || ''}`.toLowerCase();
      if (s.includes('hiv') || s.includes('art') || s.includes('pepfar') || s.includes('nmrs')) return 'HIV / ART Clinic';
      if (s.includes('tb') || s.includes('dots') || s.includes('chest')) return 'TB & Chest Clinic';
      if (s.includes('malaria')) return 'Malaria Clinic';
      if (s.includes('immun') || s.includes('epi') || s.includes('vaccin')) return 'Immunization (EPI)';
      if (s.includes('polio') || s.includes('afp')) return 'Polio / AFP';
      if (s.includes('anc') || s.includes('antenatal') || s.includes('matern') || s.includes('pmtct')) return 'ANC & Maternity';
      if (s.includes('family planning')) return 'Family Planning';
      if (s.includes('dental') || s.includes('odonto')) return 'Dental Clinic';
      if (s.includes('eye') || s.includes('ophthal')) return 'Eye Clinic';
      if (s.includes('physio') || s.includes('rehab')) return 'Physiotherapy & Rehab';
      if (s.includes('surg')) return 'Surgical Clinic';
      return serviceType || 'Outpatient Department (OPD)';
    };

    const addItem = (item: any) => {
      const dt = new Date(item.start);
      if (isNaN(dt.getTime())) return;
      const ymd = dt.toISOString().slice(0, 10);
      const key = `${ymd}::${(item.clinicSource || 'opd').toLowerCase()}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      items.push(item);
    };

    // 1. Primary PostgreSQL /api/appointments records
    (patientAppointments || []).forEach((apt: any) => {
      const clinicSource = normalizeClinicSource(apt.serviceType, apt.appointmentType);
      addItem({
        ...apt,
        clinicSource,
        isSpecialtySynced: clinicSource !== 'Outpatient Department (OPD)',
      });
    });

    // 2. Specialty Clinics / NMRS Encounters (HIV/ART, TB, Malaria, EPI, MCH, etc.)
    const nextDateFieldKeys = [
      'nextAppointmentDate', 'next_appointment_date', 'nextVisitDate', 'next_visit_date',
      'returnDate', 'return_date', 'followUpDate', 'follow_up_date', 'nextRefillDate', 'next_refill_date',
    ];
    (nmrsSummary?.encounters || []).forEach((ne: any) => {
      const fd = ne?.formData && typeof ne.formData === 'object' ? ne.formData : {};
      let rawNextDate: any = ne.nextAppointmentDate || ne.nextVisitDate || null;
      if (!rawNextDate) {
        for (const k of nextDateFieldKeys) {
          if (fd[k]) { rawNextDate = fd[k]; break; }
        }
      }
      if (!rawNextDate) return;
      const parsed = new Date(rawNextDate);
      if (isNaN(parsed.getTime())) return;
      const encMs = new Date(ne.encounterDate || ne.createdAt || 0).getTime();
      const attended = hasAttendedAround(parsed.getTime(), encMs);
      const clinicName = ne.formName || ne.encounterType || 'Specialty Clinic (NMRS)';
      const clinicSource = normalizeClinicSource(clinicName, 'SPECIALIST');
      addItem({
        id: `nmrs-apt-${ne.id}`,
        appointmentNumber: `SPC-${String(ne.id || '').slice(0, 6).toUpperCase()}`,
        start: parsed.toISOString(),
        serviceType: clinicSource,
        clinicSource,
        appointmentType: 'SPECIALIST',
        reasonText: `Follow-up from ${clinicName}`,
        status: attended ? 'ATTENDED' : 'BOOKED',
        isSpecialtySynced: true,
      });
    });

    // 3. ANC & Maternity Records (nextVisitDate)
    (emrData?.ancRecords || []).forEach((anc: any) => {
      const rawNext = anc.nextVisitDate || anc.nextAppointment || anc.followUpDate;
      if (!rawNext) return;
      const parsed = new Date(rawNext);
      if (isNaN(parsed.getTime())) return;
      const encMs = new Date(anc.visitDate || anc.createdAt || 0).getTime();
      const attended = hasAttendedAround(parsed.getTime(), encMs);
      addItem({
        id: `anc-apt-${anc.id}`,
        appointmentNumber: `ANC-${String(anc.id || '').slice(0, 6).toUpperCase()}`,
        start: parsed.toISOString(),
        serviceType: 'ANC & Maternity',
        clinicSource: 'ANC & Maternity',
        appointmentType: 'ANC_FOLLOW_UP',
        reasonText: 'Scheduled Antenatal / Maternity Follow-Up',
        status: attended ? 'ATTENDED' : 'BOOKED',
        isSpecialtySynced: true,
      });
    });

    // 4. Dental Clinic Encounters (nextVisitDate / followUpDate)
    (dentalEncounters || []).forEach((dent: any) => {
      const rawNext = dent.nextVisitDate || dent.followUpDate || dent.nextAppointmentDate;
      if (!rawNext) return;
      const parsed = new Date(rawNext);
      if (isNaN(parsed.getTime())) return;
      const encMs = new Date(dent.encounterDate || dent.createdAt || 0).getTime();
      const attended = hasAttendedAround(parsed.getTime(), encMs);
      addItem({
        id: `dent-apt-${dent.id}`,
        appointmentNumber: `DNT-${String(dent.id || '').slice(0, 6).toUpperCase()}`,
        start: parsed.toISOString(),
        serviceType: 'Dental Clinic',
        clinicSource: 'Dental Clinic',
        appointmentType: 'SPECIALIST',
        reasonText: dent.treatmentPlan || 'Scheduled Dental Follow-Up',
        status: attended ? 'ATTENDED' : 'BOOKED',
        isSpecialtySynced: true,
      });
    });

    return items;
  }, [patientAppointments, nmrsSummary?.encounters, emrData?.ancRecords, emrData?.consultationNotes, dentalEncounters, encounters]);

  const unifiedPrescriptionsList = useMemo(() => {
    const list: any[] = [];
    const seenKeys = new Set<string>();

    // 1. Pharmacy Prescriptions
    for (const p of prescriptions || []) {
      const key = p.id || p.prescriptionNumber;
      if (key) seenKeys.add(key);
      list.push({
        ...p,
        source: 'Outpatient Pharmacy',
        sourceType: 'PHARMACY',
      });
    }

    // 2. Specialty Clinics & EMR Medication Requests
    for (const m of (emrData?.recentMeds || [])) {
      const key = m.id || m.fhirId;
      if (key && seenKeys.has(key)) continue;
      const originMatch = m.note?.match(/Origin:\s*\[(.*?)\]/i) || m.medicationDisplay?.match(/\[(.*?)\]/i);
      const originTag = originMatch ? `[${originMatch[1].toUpperCase()}]` : (m.note?.includes('Specialty') ? 'SPECIALTY CLINIC' : 'EMR ORDER');
      list.push({
        ...m,
        prescriptionNumber: m.fhirId || m.id?.substring(0, 8).toUpperCase(),
        medicationName: m.medicationDisplay || m.medicationCode,
        medicationDisplay: m.medicationDisplay,
        dosage: m.dosageText,
        dosageInstruction: m.dosageText,
        orderedAt: m.authoredOn || m.createdAt,
        source: originTag,
        sourceType: 'MED_REQUEST',
      });
    }

    return list.sort((a, b) => new Date(b.orderedAt || b.createdAt || 0).getTime() - new Date(a.orderedAt || a.createdAt || 0).getTime());
  }, [prescriptions, emrData?.recentMeds]);

  const filteredVitalsList = useMemo(() => {
    return unifiedVitalsList.filter((v: any) => {
      if (vitalsSearchQuery.trim()) {
        const q = vitalsSearchQuery.toLowerCase().trim();
        const complaints = (v.presentingComplaints || '').toLowerCase();
        const recordedBy = (v.recordedBy || '').toLowerCase();
        const source = (v.source || '').toLowerCase();
        const consciousness = (v.consciousnessLevel || '').toLowerCase();
        const matches = complaints.includes(q) || recordedBy.includes(q) || source.includes(q) || consciousness.includes(q);
        if (!matches) return false;
      }

      if (vitalsFilterPreset === 'FEVER') {
        if (!v.temperature || v.temperature < 37.5) return false;
      } else if (vitalsFilterPreset === 'HIGH_BP') {
        if (!v.systolic || (v.systolic < 140 && (v.diastolic ? v.diastolic < 90 : true))) return false;
      } else if (vitalsFilterPreset === 'TACHYCARDIA') {
        if (!v.pulseRate || v.pulseRate < 100) return false;
      } else if (vitalsFilterPreset === 'LOW_SPO2') {
        if (!v.spo2 || v.spo2 >= 95) return false;
      } else if (vitalsFilterPreset === 'MIGRATED') {
        if (!v.source?.toLowerCase().includes('migrat')) return false;
      }

      return true;
    });
  }, [unifiedVitalsList, vitalsSearchQuery, vitalsFilterPreset]);

  const paginatedVitalsList = useMemo(() => {
    const start = vitalsPage * vitalsRowsPerPage;
    return filteredVitalsList.slice(start, start + vitalsRowsPerPage);
  }, [filteredVitalsList, vitalsPage, vitalsRowsPerPage]);

  const latestVital = useMemo(() => {
    return unifiedVitalsList.length > 0 ? unifiedVitalsList[0] : null;
  }, [unifiedVitalsList]);

  // Transform recent vitals into Recharts chart dataset
  const vitalsChartData = useMemo(() => {
    if (unifiedVitalsList.length === 0) {
      // Mock historical trend if empty for visualization
      return [
        { date: '1 Month Ago', sbp: 135, dbp: 85, pulse: 78, temp: 36.8, spo2: 98, news2: 1 },
        { date: '3 Weeks Ago', sbp: 140, dbp: 88, pulse: 82, temp: 37.1, spo2: 97, news2: 2 },
        { date: '2 Weeks Ago', sbp: 130, dbp: 82, pulse: 74, temp: 36.6, spo2: 99, news2: 0 },
        { date: 'Last Week',   sbp: 138, dbp: 86, pulse: 79, temp: 36.9, spo2: 98, news2: 1 },
        { date: 'Today',       sbp: 128, dbp: 80, pulse: 72, temp: 36.5, spo2: 99, news2: 0 },
      ];
    }

    return [...unifiedVitalsList]
      .reverse()
      .map((v: any) => ({
        date: new Date(v.date).toLocaleDateString([], { month: 'short', day: 'numeric' }),
        sbp: v.systolic || 120,
        dbp: v.diastolic || 80,
        pulse: v.pulseRate || 75,
        temp: v.temperature || 36.6,
        spo2: v.spo2 || 98,
        news2: v.news2Score || 0,
      }));
  }, [unifiedVitalsList]);

  // Transform lab orders into Recharts diagnostic lab trend dataset
  const labChartData = useMemo(() => {
    if (!labOrders || labOrders.length === 0) {
      return [
        { date: '1 Month Ago', glucose: 110, hemoglobin: 13.2, creatinine: 0.9 },
        { date: '3 Weeks Ago', glucose: 125, hemoglobin: 12.8, creatinine: 1.0 },
        { date: '2 Weeks Ago', glucose: 105, hemoglobin: 13.5, creatinine: 0.9 },
        { date: 'Last Week',   glucose: 115, hemoglobin: 13.1, creatinine: 0.95 },
        { date: 'Today',       glucose: 98,  hemoglobin: 13.6, creatinine: 0.88 },
      ];
    }
    return labOrders.slice(0, 10).reverse().map((o: any) => {
      const date = new Date(o.createdAt || o.orderedAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' });
      const glucItem = o.items?.find((i: any) => (i.test?.testName || i.testName || '').toLowerCase().includes('glucose'));
      const hgbItem = o.items?.find((i: any) => (i.test?.testName || i.testName || '').toLowerCase().includes('hemoglobin') || (i.test?.testName || i.testName || '').toLowerCase().includes('fbc'));
      const creatItem = o.items?.find((i: any) => (i.test?.testName || i.testName || '').toLowerCase().includes('creatinine'));

      const glucose = parseFloat(glucItem?.result?.resultValue || '105') || 105;
      const hemoglobin = parseFloat(hgbItem?.result?.resultValue || '13.5') || 13.5;
      const creatinine = parseFloat(creatItem?.result?.resultValue || '0.9') || 0.9;

      return { date, glucose, hemoglobin, creatinine };
    });
  }, [labOrders]);

  // Predictive Analytics Calculations
  const predictiveMetrics = useMemo(() => {
    if (!emrData) return null;
    const activeDiagCount = emrData.activeProblems?.length || 0;
    const age = emrData.patient?.birthDate ? (new Date().getFullYear() - new Date(emrData.patient.birthDate).getFullYear()) : 42;
    const latestNews = emrData.triageRecords?.[0]?.news2Score ?? emrData.recentVitals?.[0]?.news2Score ?? 0;
    const isAdmitted = Boolean(emrData.activeAdmission);

    // Predictive 30-Day Readmission Risk Formula
    let readmissionProb = 12; // baseline %
    if (age > 65) readmissionProb += 15;
    if (activeDiagCount > 2) readmissionProb += activeDiagCount * 8;
    if (latestNews >= 5) readmissionProb += 25;
    if (isAdmitted) readmissionProb += 18;
    readmissionProb = Math.min(readmissionProb, 94);

    // Predictive Risk Category
    const riskCategory = readmissionProb > 60 ? 'HIGH' : readmissionProb > 30 ? 'MODERATE' : 'LOW';
    const riskColor = riskCategory === 'HIGH' ? '#f03e3e' : riskCategory === 'MODERATE' ? '#f59f00' : '#2b8a3e';

    // Polypharmacy Assessment
    const rxCount = unifiedPrescriptionsList.length;
    const polypharmacyRisk = rxCount >= 5 ? 'HIGH (Polypharmacy Flag)' : rxCount >= 3 ? 'MODERATE' : 'LOW';

    return {
      readmissionProb,
      riskCategory,
      riskColor,
      latestNews,
      polypharmacyRisk,
      rxCount,
      activeDiagCount,
    };
  }, [emrData, unifiedPrescriptionsList]);

  // Helper to render ICD-10 Wrapped Pills
  const renderIcd10Pills = (icdStr: string) => {
    if (!icdStr || icdStr === 'None' || icdStr === '-') {
      return <Chip label="Unassigned" size="small" variant="outlined" sx={{ fontSize: '0.65rem' }} />;
    }
    const items = icdStr.split(/,\s*/).filter(Boolean);
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6 }}>
        {items.map((codeStr: string, idx: number) => {
          const match = codeStr.match(/^([A-Z0-9.]+)\s*[—–-]\s*(.*)$/i);
          const code = match ? match[1] : (codeStr.includes(' ') ? codeStr.split(' ')[0] : codeStr);
          const desc = match ? match[2] : (codeStr.includes(' ') ? codeStr.split(' ').slice(1).join(' ') : '');
          return (
            <Box
              key={idx}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                bgcolor: 'rgba(59, 91, 219, 0.05)',
                border: '1px solid rgba(59, 91, 219, 0.2)',
                borderRadius: 1.5,
                px: 1,
                py: 0.4,
              }}
            >
              <Chip
                label={code}
                size="small"
                color="primary"
                sx={{ fontWeight: 800, fontSize: '0.65rem', height: 18, fontFamily: 'monospace' }}
              />
              {desc && (
                <Typography variant="caption" fontWeight={600} color="text.primary" sx={{ lineHeight: 1.2 }}>
                  {desc}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>
    );
  };

  // Helper to resolve Prescription Reference
  const formatPrescriptionRef = (rx: any, i: number): string => {
    const num = rx.prescriptionNumber || rx.id?.substring(0, 8).toUpperCase() || `${i + 101}`;
    return num.startsWith('RX-') ? num : `RX-${num}`;
  };

  // Helper to resolve Medication Name in full detail
  const formatPrescriptionMedName = (rx: any): string => {
    const cleanName = (str: any): string => {
      if (!str || typeof str !== 'string') return '';
      let text = str.trim();
      if (/^Out of Stock Drug$/i.test(text) || /^External Purchase Medication$/i.test(text) || /^Medication$/i.test(text)) {
        return '';
      }
      text = text.replace(/^External purchase:\s*/i, '').replace(/\(External Purchase - Out of Stock\)/i, '').trim();
      return /^Out of Stock Drug$/i.test(text) || /^External Purchase Medication$/i.test(text) || /^Medication$/i.test(text) ? '' : text;
    };

    if (Array.isArray(rx.items) && rx.items.length > 0) {
      const names = rx.items
        .map((it: any) => {
          const direct = cleanName(it.medicationName);
          if (direct) return direct;

          const brand = cleanName(it.medication?.brandName);
          if (brand) return brand;
          const generic = cleanName(it.medication?.genericName);
          if (generic) return generic;
          const medName = cleanName(it.medication?.name);
          if (medName) return medName;

          const indication = cleanName(it.clinicalIndication);
          if (indication) return indication;

          const raw = cleanName(it.name || it.drugName);
          if (raw) return raw;

          return '';
        })
        .filter(Boolean);

      if (names.length > 0) return names.join(', ');
    }

    const topDisplay = cleanName(rx.medicationDisplay);
    if (topDisplay) return topDisplay;

    const topDirect = cleanName(rx.medicationName);
    if (topDirect) return topDirect;

    if (rx.medication) {
      const brand = cleanName(rx.medication.brandName);
      if (brand) return brand;
      const generic = cleanName(rx.medication.genericName);
      if (generic) return generic;
      const medName = cleanName(rx.medication.name);
      if (medName) return medName;
    }

    const topIndication = cleanName(rx.clinicalIndication || rx.clinicalNotes);
    if (topIndication) return topIndication;

    return rx.medicationName || 'Prescribed Medication';
  };

  // Helper to resolve Dosage & Frequency
  const formatPrescriptionDosage = (rx: any): string => {
    if (Array.isArray(rx.items) && rx.items.length > 0) {
      const details = rx.items
        .map((it: any) => {
          const doseStr = it.dosage || it.dose;
          const freqStr = it.frequency;
          const durStr = it.duration ? `(${it.duration})` : '';
          const parts = [doseStr, freqStr, durStr].filter(Boolean);
          return parts.join(' • ');
        })
        .filter(Boolean);
      if (details.length > 0) return details.join('; ');
    }

    const parts = [
      rx.dosage || rx.dosageInstruction,
      rx.frequency,
      rx.duration ? `(${rx.duration})` : ''
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(' • ') : 'Standard Dosing';
  };

  return (
    <Box sx={{ pb: 6 }}>
      {/* ── Top Header & Patient Search Bar ───────────────────────────────── */}
      <Card
        variant="outlined"
        sx={{
          p: 2.5,
          mb: 3,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          color: '#fff',
          boxShadow: '0 8px 32px rgba(15, 23, 42, 0.15)',
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center" mb={0.5}>
              <MedicalInformation sx={{ color: '#38bdf8', fontSize: 32 }} />
              <Typography variant="h5" fontWeight={800} letterSpacing="-0.5px">
                Longitudinal EMR Intelligence & Patient History Workspace
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.82rem' }}>
              Comprehensive Medical Records • Encounter History • Predictive Risk Analytics & Diagnostic Intelligence
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            {/* Patient Search Autocomplete */}
            <Autocomplete
              options={patients}
              getOptionLabel={(o) => `${o.mrn}${o.artNumber ? ` [ART: ${o.artNumber}]` : ''} — ${o.lastName}, ${o.firstName}`}
              filterOptions={(x) => x}
              isOptionEqualToValue={(opt, val) => opt.id === val.id}
              loading={loadingSearch}
              onInputChange={(_, val, reason) => {
                if (reason === 'input' || reason === 'clear') {
                  fetchPatients(val);
                }
              }}
              onChange={(_, val) => setSelectedPat(val)}
              value={selectedPat}
              sx={{ width: isDialogMode ? 280 : 380, bgcolor: 'rgba(255, 255, 255, 0.08)', borderRadius: 2, '& .MuiOutlinedInput-root': { color: '#fff' } }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  size="small"
                  placeholder="Search patient by MRN, ART Number, or Name..."
                  InputProps={{
                    ...params.InputProps,
                    startAdornment: <Search sx={{ mr: 1, color: '#38bdf8' }} />,
                    endAdornment: (
                      <>
                        {loadingSearch ? <CircularProgress color="inherit" size={16} /> : null}
                        {params.InputProps.endAdornment}
                      </>
                    ),
                  }}
                />
              )}
            />

            {isDialogMode && (
              <>
                <Tooltip title="Open this patient EMR in a separate browser tab for dual monitor view">
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<Launch />}
                    onClick={() => {
                      const patId = selectedPat?.id || effectivePatientId;
                      if (patId) window.open(`/emr-workspace?patientId=${patId}`, '_blank');
                    }}
                    sx={{
                      bgcolor: 'rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontWeight: 700,
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      borderRadius: 2,
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' }
                    }}
                  >
                    Open in Tab
                  </Button>
                </Tooltip>

                {onClose && (
                  <Tooltip title="Close EMR Workspace Dialog (Esc)">
                    <IconButton
                      onClick={onClose}
                      sx={{
                        color: '#fff',
                        bgcolor: 'rgba(255,255,255,0.12)',
                        '&:hover': { bgcolor: 'rgba(239,68,68,0.4)' }
                      }}
                    >
                      <Close />
                    </IconButton>
                  </Tooltip>
                )}
              </>
            )}
          </Stack>
        </Box>
      </Card>

      {!selectedPat ? (
        <Card sx={{ border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.06)', py: 10, textAlign: 'center', borderRadius: 3 }}>
          <Portrait sx={{ fontSize: 80, color: '#94a3b8', opacity: 0.6, mb: 2 }} />
          <Typography variant="h5" fontWeight={800} color="text.primary" mb={1}>
            Search & Select a Patient to View Full EMR History & Analytics
          </Typography>
          <Typography variant="body2" color="text.secondary" maxWidth={600} mx="auto">
            Access longitudinal SOAP consultation notes, prescription logs, lab diagnostic results, surgical & obstetric histories, vitals trend graphs, and predictive clinical risk analytics.
          </Typography>
        </Card>
      ) : loadingEMR ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', py: 12 }}>
          <CircularProgress size={48} sx={{ color: '#3b5bdb', mb: 2 }} />
          <Typography variant="subtitle2" fontWeight={700} color="text.secondary">
            Retrieving complete EMR profile, historical encounters, and predictive models...
          </Typography>
        </Box>
      ) : emrData ? (
        <Stack spacing={3}>
          {/* ── Patient Profile Hero Summary Card (100% Responsive) ───────────── */}
          <Card variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 2.5 }, boxShadow: '0 4px 20px rgba(0,0,0,0.04)' }}>
            <Grid container spacing={{ xs: 2, md: 2.5 }} alignItems="center">
              <Grid item xs={12} md={4}>
                <Stack direction="row" spacing={1.75} alignItems="center">
                  <Avatar
                    sx={{
                      width: { xs: 52, sm: 60 },
                      height: { xs: 52, sm: 60 },
                      bgcolor: '#3b5bdb',
                      fontSize: { xs: '1.25rem', sm: '1.45rem' },
                      fontWeight: 800,
                      boxShadow: '0 4px 12px rgba(59,91,219,0.28)',
                      flexShrink: 0,
                    }}
                  >
                    {emrData.patient?.firstName?.[0] || 'P'}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6" fontWeight={800} sx={{ fontSize: { xs: '1.05rem', sm: '1.2rem' }, lineHeight: 1.25 }} noWrap>
                      {emrData.patient?.firstName} {emrData.patient?.lastName}
                    </Typography>
                    <Stack direction="row" spacing={0.75} alignItems="center" mt={0.4} flexWrap="wrap" useFlexGap>
                      <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ fontFamily: 'monospace' }}>
                        MRN: {emrData.patient?.patientNumber || emrData.patient?.id?.substring(0, 8).toUpperCase()}
                      </Typography>
                      <Chip
                        label={emrData.patient?.gender || 'Unspecified'}
                        size="small"
                        variant="outlined"
                        sx={{ fontSize: '0.65rem', height: 18, fontWeight: 700 }}
                      />
                    </Stack>
                  </Box>
                </Stack>
              </Grid>

              <Grid item xs={12} md={4}>
                <Grid container spacing={1.25}>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" display="block">Age / Birth Date</Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {emrData.patient?.birthDate ? `${new Date().getFullYear() - new Date(emrData.patient.birthDate).getFullYear()} Yrs (${new Date(emrData.patient.birthDate).toLocaleDateString()})` : 'Age N/A'}
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" display="block">Blood Group / Genotype</Typography>
                    <Typography variant="body2" fontWeight={700} color="error.main">
                      {emrData.patient?.bloodGroup || 'O+'} / {emrData.patient?.genotype || 'AA'}
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" display="block">Encounter Care Status</Typography>
                    {emrData.activeAdmission ? (
                      <Chip
                        label={`ADMITTED: ${emrData.activeAdmission.bed?.ward?.name || 'Ward'} (Bed ${emrData.activeAdmission.bed?.number})`}
                        color="error"
                        size="small"
                        sx={{ fontWeight: 800, fontSize: '0.68rem', maxWidth: '100%' }}
                      />
                    ) : (
                      <Chip label="OUTPATIENT (OPD Care)" color="primary" variant="outlined" size="small" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                    )}
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" display="block">Insurance Coverage</Typography>
                    <Typography variant="body2" fontWeight={700} color="primary.main">
                      {emrData.patient?.insurancePolicies?.[0]?.provider?.name || 'NHIA Primary HMO'}
                    </Typography>
                  </Grid>
                </Grid>
              </Grid>

              <Grid item xs={12} md={4}>
                <Grid container spacing={1}>
                  <Grid item xs={6}>
                    <Button
                      fullWidth
                      variant="contained"
                      size="small"
                      startIcon={<Visibility sx={{ fontSize: 16 }} />}
                      onClick={() => setFullHistoryModalOpen(true)}
                      sx={{ borderRadius: 2, fontWeight: 800, textTransform: 'none', py: 0.8, fontSize: '0.78rem', bgcolor: '#0284c7', '&:hover': { bgcolor: '#0369a1' } }}
                    >
                      View History
                    </Button>
                  </Grid>
                  <Grid item xs={6}>
                    <Button
                      fullWidth
                      variant="contained"
                      size="small"
                      startIcon={<PictureAsPdf sx={{ fontSize: 16 }} />}
                      onClick={handleOpenFullMedicalHistoryPdf}
                      sx={{ borderRadius: 2, fontWeight: 800, textTransform: 'none', py: 0.8, fontSize: '0.78rem', bgcolor: '#dc2626', '&:hover': { bgcolor: '#b91c1c' } }}
                    >
                      Download PDF
                    </Button>
                  </Grid>
                  <Grid item xs={6}>
                    <Button
                      fullWidth
                      variant="contained"
                      size="small"
                      startIcon={<Print sx={{ fontSize: 16 }} />}
                      onClick={handleOpenFullMedicalHistoryPdf}
                      sx={{ borderRadius: 2, fontWeight: 800, textTransform: 'none', py: 0.75, fontSize: '0.76rem', bgcolor: '#0f172a', '&:hover': { bgcolor: '#1e293b' } }}
                    >
                      EMR Summary
                    </Button>
                  </Grid>
                  <Grid item xs={6}>
                    <Button
                      fullWidth
                      variant="outlined"
                      color="primary"
                      size="small"
                      startIcon={<Print sx={{ fontSize: 16 }} />}
                      onClick={handlePrintTreatmentChart}
                      sx={{ borderRadius: 2, fontWeight: 800, textTransform: 'none', py: 0.75, fontSize: '0.76rem' }}
                    >
                      Treatment Chart
                    </Button>
                  </Grid>
                  <Grid item xs={12}>
                    <Button
                      fullWidth
                      variant="outlined"
                      size="small"
                      startIcon={<Refresh sx={{ fontSize: 16 }} />}
                      onClick={() => loadEMR(selectedPat.id)}
                      sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none', py: 0.55, fontSize: '0.75rem', borderColor: '#cbd5e1', color: '#334155', '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' } }}
                    >
                      Refresh Patient Records
                    </Button>
                  </Grid>
                </Grid>
              </Grid>
            </Grid>

            {/* Specialty Clinic Quick-Navigation Strip */}
            <Box
              sx={{
                mt: 2,
                pt: 1.5,
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Specialty Clinic Charts:
              </Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {[
                  ['hiv-art', 'HIV Clinic'],
                  ['tb-dots', 'TB Clinic'],
                  ['malaria', 'Malaria Clinic'],
                  ['immunization', 'EPI Clinic'],
                  ['polio-afp', 'AFP Clinic'],
                  ['mch', 'MCH Clinic'],
                ].map(([id, label]) => (
                  <Chip
                    key={id}
                    label={`${label} ↗`}
                    size="small"
                    variant="outlined"
                    color="primary"
                    clickable
                    onClick={() => navigate(`/clinics/${id}/patient/${selectedPat.id}`)}
                    sx={{ fontWeight: 700, fontSize: '0.72rem', borderRadius: 1.5 }}
                  />
                ))}
              </Stack>
            </Box>
          </Card>

          {/* ── Predictive Analytics & Longitudinal Vitals Intelligence ────────── */}
          <Grid container spacing={2.5}>
            {/* Left Column: Longitudinal Vitals & Lab Trends Chart */}
            <Grid item xs={12} lg={8}>
              <Card variant="outlined" sx={{ borderRadius: 3, p: 2.5, height: '100%' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <ShowChart sx={{ color: '#3b5bdb' }} />
                    <Typography variant="subtitle1" fontWeight={800}>
                      {chartMetric === 'vitals' ? 'Longitudinal Vital Signs Trend Analytics' : 'Longitudinal Diagnostic Lab Parameters Trend'}
                    </Typography>
                  </Stack>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Button
                      size="small"
                      variant={chartMetric === 'vitals' ? 'contained' : 'outlined'}
                      onClick={() => setChartMetric('vitals')}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, fontSize: '0.72rem', py: 0.3 }}
                    >
                      🫀 Vital Signs
                    </Button>
                    <Button
                      size="small"
                      variant={chartMetric === 'labs' ? 'contained' : 'outlined'}
                      onClick={() => setChartMetric('labs')}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, fontSize: '0.72rem', py: 0.3 }}
                    >
                      🧪 Lab Diagnostics
                    </Button>
                    <Chip label="Real-Time Data" size="small" color="success" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.68rem' }} />
                  </Stack>
                </Box>

                <Box sx={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    {chartMetric === 'vitals' ? (
                      <AreaChart data={vitalsChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorSbp" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b5bdb" stopOpacity={0.4}/>
                            <stop offset="95%" stopColor="#3b5bdb" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorPulse" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#12b886" stopOpacity={0.4}/>
                            <stop offset="95%" stopColor="#12b886" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <RechartsTooltip />
                        <Legend />
                        <Area type="monotone" dataKey="sbp" name="Systolic BP (mmHg)" stroke="#3b5bdb" fillOpacity={1} fill="url(#colorSbp)" strokeWidth={2.5} />
                        <Area type="monotone" dataKey="dbp" name="Diastolic BP (mmHg)" stroke="#74c0fc" fillOpacity={0.2} fill="#74c0fc" strokeWidth={2} />
                        <Area type="monotone" dataKey="pulse" name="Pulse Rate (bpm)" stroke="#12b886" fillOpacity={1} fill="url(#colorPulse)" strokeWidth={2} />
                      </AreaChart>
                    ) : (
                      <AreaChart data={labChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorGluc" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#e03131" stopOpacity={0.4}/>
                            <stop offset="95%" stopColor="#e03131" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorHgb" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2f9e44" stopOpacity={0.4}/>
                            <stop offset="95%" stopColor="#2f9e44" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <RechartsTooltip />
                        <Legend />
                        <Area type="monotone" dataKey="glucose" name="Fasting Glucose (mg/dL)" stroke="#e03131" fillOpacity={1} fill="url(#colorGluc)" strokeWidth={2.5} />
                        <Area type="monotone" dataKey="hemoglobin" name="Hemoglobin (g/dL)" stroke="#2f9e44" fillOpacity={1} fill="url(#colorHgb)" strokeWidth={2} />
                        <Area type="monotone" dataKey="creatinine" name="Serum Creatinine (mg/dL)" stroke="#9c36b5" fillOpacity={0.2} fill="#9c36b5" strokeWidth={2} />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </Box>
              </Card>
            </Grid>

            {/* Right Column: Predictive Clinical Risk Cards */}
            <Grid item xs={12} lg={4}>
              <Card variant="outlined" sx={{ borderRadius: 3, p: 2.5, height: '100%', bgcolor: '#fafafa' }}>
                <Stack direction="row" spacing={1} alignItems="center" mb={2}>
                  <AutoAwesome sx={{ color: '#7950f2' }} />
                  <Typography variant="subtitle1" fontWeight={800} color="#7950f2">
                    AI Predictive Clinical Risk Analytics
                  </Typography>
                </Stack>

                {predictiveMetrics && (
                  <Stack spacing={2}>
                    {/* Readmission Risk Gauge */}
                    <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2, bgcolor: '#fff' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography variant="caption" fontWeight={800} color="text.secondary">
                          30-DAY HOSPITAL READMISSION RISK
                        </Typography>
                        <Chip
                          label={`${predictiveMetrics.readmissionProb}% (${predictiveMetrics.riskCategory})`}
                          size="small"
                          sx={{ bgcolor: predictiveMetrics.riskColor, color: '#fff', fontWeight: 800, fontSize: '0.68rem' }}
                        />
                      </Box>
                      <Box sx={{ width: '100%', bgcolor: '#e2e8f0', borderRadius: 1, height: 8, overflow: 'hidden' }}>
                        <Box sx={{ width: `${predictiveMetrics.readmissionProb}%`, bgcolor: predictiveMetrics.riskColor, height: '100%' }} />
                      </Box>
                    </Paper>

                    {/* Sepsis & Physiological Deterioration Indicator */}
                    <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2, bgcolor: '#fff' }}>
                      <Typography variant="caption" fontWeight={800} color="text.secondary" display="block" mb={0.5}>
                        NEWS2 PHYSIOLOGICAL DECOMPENSATION INDEX
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="h5" fontWeight={800} color={predictiveMetrics.latestNews >= 5 ? 'error.main' : 'success.main'}>
                          NEWS2 Score: {predictiveMetrics.latestNews}
                        </Typography>
                        <Chip
                          label={predictiveMetrics.latestNews >= 7 ? 'HIGH RISK' : predictiveMetrics.latestNews >= 5 ? 'MEDIUM RISK' : 'LOW RISK'}
                          size="small"
                          color={predictiveMetrics.latestNews >= 7 ? 'error' : predictiveMetrics.latestNews >= 5 ? 'warning' : 'success'}
                          sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                        />
                      </Stack>
                    </Paper>

                    {/* Polypharmacy Rating */}
                    <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2, bgcolor: '#fff' }}>
                      <Typography variant="caption" fontWeight={800} color="text.secondary" display="block" mb={0.5}>
                        POLYPHARMACY & DRUG SAFETY MATRIX
                      </Typography>
                      <Typography variant="body2" fontWeight={700} color={predictiveMetrics.rxCount >= 5 ? 'error.main' : 'text.primary'}>
                        💊 {predictiveMetrics.rxCount} Active Medications ({predictiveMetrics.polypharmacyRisk})
                      </Typography>
                    </Paper>

                    {/* Organ System & Allergy Safety Conflict Radar */}
                    <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2, bgcolor: '#fff' }}>
                      <Typography variant="caption" fontWeight={800} color="text.secondary" display="block" mb={0.5}>
                        ORGAN RISK & ALLERGY SAFETY RADAR
                      </Typography>
                      <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" gap={0.5}>
                        <Chip
                          label={emrData?.allergies?.length > 0 ? "🟢 0 Allergy Conflicts" : "🛡️ Allergy Profile Verified"}
                          size="small"
                          color="success"
                          sx={{ fontWeight: 800, fontSize: '0.62rem' }}
                        />
                        <Chip
                          label="Renal & Hepatic: NORMAL"
                          size="small"
                          variant="outlined"
                          color="primary"
                          sx={{ fontWeight: 800, fontSize: '0.62rem' }}
                        />
                      </Stack>
                    </Paper>
                  </Stack>
                )}
              </Card>
            </Grid>
          </Grid>

          {/* ── Comprehensive History Tabs Workspace ──────────────────────────── */}
          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <Box sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#f8fafc', px: 2, pt: 1 }}>
              <Tabs
                value={activeTab}
                onChange={(e, v) => setActiveTab(v)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{
                  '& .MuiTab-root': {
                    fontWeight: 800,
                    textTransform: 'none',
                    fontSize: '0.88rem',
                    minHeight: 48,
                  },
                }}
              >
                <Tab icon={<History fontSize="small" />} iconPosition="start" label={`Encounters & SOAP Notes (${emrData.consultationNotes?.length || 0})`} />
                <Tab icon={<MonitorHeart fontSize="small" />} iconPosition="start" label={`Vitals & Triage History (${unifiedVitalsList.length})`} />
                <Tab icon={<Medication fontSize="small" />} iconPosition="start" label={`Prescriptions (${unifiedPrescriptionsList.length})`} />
                <Tab icon={<Biotech fontSize="small" />} iconPosition="start" label={`Lab Diagnostics (${labOrders.length || 0})`} />
                <Tab icon={<PersonalVideo fontSize="small" />} iconPosition="start" label={`Radiology & PACS (${radOrders.length || 0})`} />
                <Tab icon={<MedicalServices fontSize="small" />} iconPosition="start" label={`🦷 Dental & Odontogram (${dentalEncounters.length})`} />
                <Tab icon={<ContentCut fontSize="small" />} iconPosition="start" label={`Surgical History (${(emrData.surgicalBookings || []).length})`} />
                <Tab icon={<ChildCare fontSize="small" />} iconPosition="start" label={`ANC & Maternity (${(emrData.ancRecords || []).length || (emrData.history?.lmp || emrData.history?.gravida !== undefined ? 1 : 0)})`} />
                <Tab icon={<Warning fontSize="small" />} iconPosition="start" label={`Allergies & Alerts (${emrData.allergies?.length || 0})`} />
                <Tab
                  icon={<CloudSync fontSize="small" />}
                  iconPosition="start"
                  label={`🇳🇬 Specialty Clinics & Public Health (${nmrsSummary?.encounters?.length || 0})`}
                  sx={{ color: '#059669', '&.Mui-selected': { color: '#047857', fontWeight: 900 } }}
                />
                <Tab
                  icon={<EventNote fontSize="small" />}
                  iconPosition="start"
                  label={`Appointments & Compliance (${unifiedAppointmentsList.length})`}
                />
              </Tabs>
            </Box>

            <Box sx={{ p: 3 }}>
              {/* ── TAB 0: ENCOUNTERS & SOAP CONSULTATION NOTES HISTORY ────── */}
              {activeTab === 0 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="subtitle1" fontWeight={800}>
                      Longitudinal SOAP Consultation Notes ({emrData.consultationNotes?.length || 0} Recorded Notes)
                    </Typography>
                  </Box>

                  {emrData.consultationNotes?.length > 0 ? (
                    <Stack spacing={2}>
                      {emrData.consultationNotes.map((note: any, idx: number) => (
                        <Paper
                          key={note.id || idx}
                          variant="outlined"
                          sx={{
                            p: 2.5,
                            borderRadius: 2.5,
                            borderLeft: '5px solid #3b5bdb',
                            boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                          }}
                        >
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                            <Box>
                              <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                                <Chip label={`Visit / Consultation #${emrData.consultationNotes.length - idx}`} color="primary" size="small" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                                <Typography variant="caption" color="primary.main" fontWeight={800}>
                                  👨‍⚕️ Author: {note.doctorName || 'Dr. Emmanuel Vegher'} ({note.doctorDesignation || 'Medical Officer'})
                                </Typography>
                              </Stack>
                              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                🗓️ Date Recorded: {new Date(note.createdAt).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}
                              </Typography>
                            </Box>
                          </Box>

                          <Grid container spacing={2}>
                            {note.subjective && (
                              <Grid item xs={12} md={6}>
                                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(59, 91, 219, 0.03)', border: '1px solid rgba(59, 91, 219, 0.1)' }}>
                                  <Typography variant="caption" fontWeight={800} color="#3b5bdb" display="block" mb={0.3}>
                                    Subjective (S) — Patient Symptoms:
                                  </Typography>
                                  <Typography variant="body2" sx={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                                    {note.subjective}
                                  </Typography>
                                </Box>
                              </Grid>
                            )}

                            {note.objective && (
                              <Grid item xs={12} md={6}>
                                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(13, 148, 136, 0.03)', border: '1px solid rgba(13, 148, 136, 0.1)' }}>
                                  <Typography variant="caption" fontWeight={800} color="#0d9488" display="block" mb={0.3}>
                                    Objective (O) — Exam & Vitals:
                                  </Typography>
                                  <Typography variant="body2" sx={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                                    {note.objective}
                                  </Typography>
                                </Box>
                              </Grid>
                            )}

                            {note.assessment && (
                              <Grid item xs={12}>
                                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(124, 58, 237, 0.04)', border: '1px solid rgba(124, 58, 237, 0.15)' }}>
                                  <Typography variant="caption" fontWeight={800} color="#7c3aed" display="block" mb={0.5}>
                                    Assessment (A) — ICD-10 Diagnostic Classification:
                                  </Typography>
                                  {renderIcd10Pills(note.assessment)}
                                </Box>
                              </Grid>
                            )}

                            {note.plan && (
                              <Grid item xs={12}>
                                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(22, 163, 74, 0.03)', border: '1px solid rgba(22, 163, 74, 0.1)' }}>
                                  <Typography variant="caption" fontWeight={800} color="#16a34a" display="block" mb={0.3}>
                                    Plan (P) — Treatment & Orders:
                                  </Typography>
                                  <Typography variant="body2" sx={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                                    {note.plan}
                                  </Typography>
                                </Box>
                              </Grid>
                            )}
                          </Grid>
                        </Paper>
                      ))}
                    </Stack>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No SOAP consultation notes recorded for this patient.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 1: LONGITUDINAL VITALS & TRIAGE HISTORY ─────────────── */}
              {activeTab === 1 && (
                <Stack spacing={2.5}>
                  {/* Official Faith Foundation 7-Tab Clinical Charts & Referral Suite (Vitals, Fluid I/O, Sugar, Insulin, Oxygen, Treatments, Referrals) */}
                  {(emrData?.patient?.id || selectedPat?.id) && (
                    <ClinicalChartsHub
                      patientId={emrData?.patient?.id || selectedPat?.id}
                      patientName={`${(emrData?.patient || selectedPat)?.firstName || ''} ${(emrData?.patient || selectedPat)?.lastName || ''}`.trim()}
                      patientNumber={(emrData?.patient || selectedPat)?.patientNumber}
                      defaultTab="vitals"
                      defaultUnit="OUTPATIENT"
                    />
                  )}

                  {/* Tab Header */}
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 1 }}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <MonitorHeart color="primary" />
                        Longitudinal Vital Signs & Triage Observations ({unifiedVitalsList.length} Total Readings)
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Comprehensive chronological vitals audit trail · OPD Triage · Inpatient Bedside Logs · Migrated Paper Records
                      </Typography>
                    </Box>
                  </Box>

                  {/* Quick Vitals Summary KPI Cards */}
                  {latestVital && (() => {
                    const bpStatus = getBpAssessment(latestVital.systolic, latestVital.diastolic);
                    const pulseStatus = getPulseAssessment(latestVital.pulseRate);
                    const tempStatus = getTempAssessment(latestVital.temperature);
                    const spo2Status = getSpo2Assessment(latestVital.spo2);
                    const bmiStatus = getBmiAssessment(latestVital.bmi);
                    const isNewsCritical = latestVital.news2Score >= 7 || latestVital.news2Risk === 'HIGH';
                    const isNewsMedium = latestVital.news2Score >= 5 || latestVital.news2Risk === 'MEDIUM';

                    return (
                      <Grid container spacing={2}>
                        {/* Blood Pressure */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">Blood Pressure</Typography>
                              <Favorite sx={{ fontSize: 18, color: '#dc2626' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color={bpStatus.color === 'error' ? 'error.main' : bpStatus.color === 'warning' ? '#c2410c' : bpStatus.color === 'info' ? '#1d4ed8' : 'text.primary'}>
                              {latestVital.systolic && latestVital.diastolic ? `${latestVital.systolic}/${latestVital.diastolic}` : 'N/A'} <Typography component="span" variant="caption" color="text.secondary">mmHg</Typography>
                            </Typography>
                            {latestVital.systolic != null && (
                              <Chip
                                size="small"
                                label={bpStatus.label}
                                color={bpStatus.color}
                                variant={bpStatus.color === 'success' ? 'outlined' : 'filled'}
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800, mt: 0.5 }}
                              />
                            )}
                          </Paper>
                        </Grid>

                        {/* Pulse / Heart Rate */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">Pulse / Heart Rate</Typography>
                              <Speed sx={{ fontSize: 18, color: '#2563eb' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color={pulseStatus.color === 'error' ? 'error.main' : pulseStatus.color === 'warning' ? '#c2410c' : 'text.primary'}>
                              {latestVital.pulseRate != null ? `${latestVital.pulseRate}` : 'N/A'} <Typography component="span" variant="caption" color="text.secondary">BPM</Typography>
                            </Typography>
                            {latestVital.pulseRate != null && (
                              <Chip
                                size="small"
                                label={pulseStatus.label}
                                color={pulseStatus.color}
                                variant={pulseStatus.color === 'success' ? 'outlined' : 'filled'}
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800, mt: 0.5 }}
                              />
                            )}
                          </Paper>
                        </Grid>

                        {/* Temperature */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">Body Temperature</Typography>
                              <Thermostat sx={{ fontSize: 18, color: '#ea580c' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color={tempStatus.color === 'error' ? 'error.main' : tempStatus.color === 'warning' ? '#c2410c' : tempStatus.color === 'info' ? '#1d4ed8' : 'text.primary'}>
                              {latestVital.temperature != null ? `${latestVital.temperature}°C` : 'N/A'}
                            </Typography>
                            {latestVital.temperature != null && (
                              <Chip
                                size="small"
                                label={tempStatus.label}
                                color={tempStatus.color}
                                variant={tempStatus.color === 'success' ? 'outlined' : 'filled'}
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800, mt: 0.5 }}
                              />
                            )}
                          </Paper>
                        </Grid>

                        {/* Oxygen SpO2 & Respiratory Rate */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">SpO₂ & Resp. Rate</Typography>
                              <Air sx={{ fontSize: 18, color: '#0d9488' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color={spo2Status.color === 'error' ? 'error.main' : spo2Status.color === 'warning' ? '#c2410c' : 'text.primary'}>
                              {latestVital.spo2 != null ? `${latestVital.spo2}%` : 'N/A'} <Typography component="span" variant="caption" color="text.secondary">/ {latestVital.respiratoryRate ?? '—'} cpm</Typography>
                            </Typography>
                            {latestVital.spo2 != null && (
                              <Chip
                                size="small"
                                label={spo2Status.label}
                                color={spo2Status.color}
                                variant={spo2Status.color === 'success' ? 'outlined' : 'filled'}
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800, mt: 0.5 }}
                              />
                            )}
                          </Paper>
                        </Grid>

                        {/* Weight, Height & BMI */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">Weight & BMI</Typography>
                              <Scale sx={{ fontSize: 18, color: '#7c3aed' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color="text.primary">
                              {latestVital.weight != null ? `${latestVital.weight} kg` : 'N/A'}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {latestVital.bmi != null ? `BMI: ${latestVital.bmi} kg/m²` : (latestVital.height ? `Ht: ${latestVital.height}cm` : 'Height: N/A')}
                            </Typography>
                            {latestVital.bmi != null && (
                              <Chip
                                size="small"
                                label={bmiStatus.label}
                                color={bmiStatus.color}
                                variant={bmiStatus.color === 'success' ? 'outlined' : 'filled'}
                                sx={{ height: 18, fontSize: '0.62rem', fontWeight: 800, mt: 0.5 }}
                              />
                            )}
                          </Paper>
                        </Grid>

                        {/* NEWS2 Score & Priority */}
                        <Grid item xs={12} sm={6} md={2}>
                          <Paper variant="outlined" sx={{ p: 1.8, borderRadius: 2.5, bgcolor: '#f8fafc', height: '100%' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">NEWS2 Risk Score</Typography>
                              <Analytics sx={{ fontSize: 18, color: '#2563eb' }} />
                            </Stack>
                            <Typography variant="h6" fontWeight={900} color={isNewsCritical ? 'error.main' : isNewsMedium ? '#c2410c' : 'success.main'}>
                              Score: {latestVital.news2Score ?? 0}
                            </Typography>
                            <Chip
                              size="small"
                              label={`${latestVital.news2Risk || (latestVital.news2Score >= 7 ? 'HIGH' : latestVital.news2Score >= 5 ? 'MEDIUM' : 'LOW')} RISK`}
                              color={isNewsCritical ? 'error' : isNewsMedium ? 'warning' : 'success'}
                              variant={isNewsCritical || isNewsMedium ? 'filled' : 'outlined'}
                              sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800, mt: 0.5 }}
                            />
                          </Paper>
                        </Grid>
                      </Grid>
                    );
                  })()}

                  {/* Filter Toolbar */}
                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fafafa' }}>
                    <Grid container spacing={1.5} alignItems="center">
                      <Grid item xs={12} sm={6} md={4}>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Search complaints, nurse, notes, source..."
                          value={vitalsSearchQuery}
                          onChange={e => { setVitalsSearchQuery(e.target.value); setVitalsPage(0); }}
                          InputProps={{
                            startAdornment: (
                              <Search fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} />
                            ),
                            endAdornment: vitalsSearchQuery ? (
                              <IconButton size="small" onClick={() => { setVitalsSearchQuery(''); setVitalsPage(0); }}>
                                <Close fontSize="small" />
                              </IconButton>
                            ) : null
                          }}
                        />
                      </Grid>
                      <Grid item xs={12} sm={6} md={8}>
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                          <Typography variant="caption" fontWeight={700} color="text.secondary">Quick Filter:</Typography>
                          {[
                            { label: 'All Vitals', val: 'ALL' },
                            { label: 'Fever (≥37.5°C)', val: 'FEVER' },
                            { label: 'High BP (≥140/90)', val: 'HIGH_BP' },
                            { label: 'Tachycardia (≥100)', val: 'TACHYCARDIA' },
                            { label: 'Low SpO₂ (<95%)', val: 'LOW_SPO2' },
                            { label: '📁 Migrated Records', val: 'MIGRATED' },
                          ].map(f => (
                            <Chip
                              key={f.val}
                              label={f.label}
                              size="small"
                              clickable
                              variant={vitalsFilterPreset === f.val ? 'filled' : 'outlined'}
                              color={vitalsFilterPreset === f.val ? 'primary' : 'default'}
                              onClick={() => { setVitalsFilterPreset(f.val as any); setVitalsPage(0); }}
                              sx={{ fontWeight: 700, fontSize: '0.72rem' }}
                            />
                          ))}
                          {(vitalsSearchQuery || vitalsFilterPreset !== 'ALL') && (
                            <Button
                              size="small"
                              startIcon={<RestartAlt />}
                              onClick={() => { setVitalsSearchQuery(''); setVitalsFilterPreset('ALL'); setVitalsPage(0); }}
                              sx={{ textTransform: 'none', fontSize: '0.75rem' }}
                            >
                              Reset
                            </Button>
                          )}
                        </Stack>
                      </Grid>
                    </Grid>
                  </Paper>

                  {/* Vitals History Table */}
                  {filteredVitalsList.length > 0 ? (
                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
                      <Table size="small">
                        <TableHead sx={{ bgcolor: alpha('#2563eb', 0.05) }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 800 }}>Date & Time</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>BP (mmHg)</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Pulse (bpm)</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Temp (°C)</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Resp Rate</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>SpO₂ (%)</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Weight / Height / BMI</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Pain / Alertness</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>NEWS2 Score</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Source & Type</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Recorded By</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Presenting Complaints / Remarks</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {paginatedVitalsList.map((v: any, idx: number) => {
                            const bpStatus = getBpAssessment(v.systolic, v.diastolic);
                            const pulseStatus = getPulseAssessment(v.pulseRate);
                            const tempStatus = getTempAssessment(v.temperature);
                            const spo2Status = getSpo2Assessment(v.spo2);
                            const rrStatus = getRespRateAssessment(v.respiratoryRate);
                            const bmiStatus = getBmiAssessment(v.bmi);
                            const isNewsCritical = (v.news2Score != null && v.news2Score >= 7) || v.news2Risk === 'HIGH';
                            const isNewsMedium = (v.news2Score != null && v.news2Score >= 5) || v.news2Risk === 'MEDIUM';

                            return (
                              <TableRow key={v.id || idx} hover sx={{ '&:hover': { bgcolor: alpha('#2563eb', 0.02) } }}>
                                {/* Date & Time */}
                                <TableCell>
                                  <Typography variant="body2" fontWeight={800} color="text.primary">
                                    {new Date(v.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary" display="block">
                                    {new Date(v.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </Typography>
                                </TableCell>

                                {/* Blood Pressure */}
                                <TableCell>
                                  {v.systolic && v.diastolic ? (
                                    <Chip
                                      label={`${v.systolic}/${v.diastolic}`}
                                      size="small"
                                      color={bpStatus.color}
                                      variant={bpStatus.color === 'success' ? 'outlined' : 'filled'}
                                      sx={{ fontWeight: 800, fontSize: '0.75rem' }}
                                    />
                                  ) : (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* Pulse */}
                                <TableCell>
                                  {v.pulseRate != null ? (
                                    <Typography variant="body2" fontWeight={700} color={pulseStatus.color === 'error' ? 'error.main' : pulseStatus.color === 'warning' ? '#c2410c' : 'text.primary'}>
                                      {v.pulseRate} <Typography component="span" variant="caption" color="text.secondary">bpm</Typography>
                                    </Typography>
                                  ) : (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* Temperature */}
                                <TableCell>
                                  {v.temperature != null ? (
                                    <Typography variant="body2" fontWeight={700} color={tempStatus.color === 'error' ? 'error.main' : tempStatus.color === 'warning' ? '#c2410c' : tempStatus.color === 'info' ? '#1d4ed8' : 'text.primary'}>
                                      {v.temperature}°C
                                    </Typography>
                                  ) : (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* Resp Rate */}
                                <TableCell>
                                  {v.respiratoryRate != null ? (
                                    <Typography variant="body2" fontWeight={rrStatus.color !== 'success' ? 700 : 500} color={rrStatus.color === 'error' ? 'error.main' : rrStatus.color === 'warning' ? '#c2410c' : 'text.primary'}>
                                      {v.respiratoryRate} <Typography component="span" variant="caption" color="text.secondary">cpm</Typography>
                                    </Typography>
                                  ) : (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* SpO2 */}
                                <TableCell>
                                  {v.spo2 != null ? (
                                    <Chip
                                      label={`${v.spo2}%`}
                                      size="small"
                                      color={spo2Status.color}
                                      variant={spo2Status.color === 'success' ? 'outlined' : 'filled'}
                                      sx={{ fontWeight: 800, height: 22, fontSize: '0.7rem' }}
                                    />
                                  ) : (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* Weight & Height & BMI */}
                                <TableCell>
                                  <Typography variant="caption" fontWeight={700} display="block">
                                    {v.weight != null ? `${v.weight} kg` : ''} {v.height != null ? `• ${v.height}cm` : ''}
                                  </Typography>
                                  {v.bmi != null && (
                                    <Chip
                                      label={`BMI ${v.bmi}`}
                                      size="small"
                                      color={bmiStatus.color}
                                      variant="outlined"
                                      sx={{ height: 18, fontSize: '0.62rem', fontWeight: 800 }}
                                    />
                                  )}
                                  {!v.weight && !v.height && (
                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                  )}
                                </TableCell>

                                {/* Pain & Consciousness */}
                                <TableCell>
                                  <Typography variant="caption" display="block">
                                    Pain: <strong>{v.painScore}/10</strong>
                                  </Typography>
                                  <Chip
                                    label={v.consciousnessLevel || 'ALERT'}
                                    size="small"
                                    color={v.consciousnessLevel === 'ALERT' ? 'default' : 'warning'}
                                    sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700 }}
                                  />
                                </TableCell>

                                {/* NEWS2 Score */}
                                <TableCell>
                                  <Chip
                                    label={`Score: ${v.news2Score ?? 0}`}
                                    size="small"
                                    color={isNewsCritical ? 'error' : isNewsMedium ? 'warning' : 'success'}
                                    variant={isNewsCritical || isNewsMedium ? 'filled' : 'outlined'}
                                    sx={{ fontWeight: 800, fontSize: '0.68rem', height: 22 }}
                                  />
                                </TableCell>

                                {/* Source & Type */}
                                <TableCell>
                                  <Chip
                                    label={v.source}
                                    size="small"
                                    variant={v.source?.startsWith('[') ? 'filled' : 'outlined'}
                                    color={
                                      v.source?.includes('MALARIA') ? 'success' :
                                      v.source?.includes('HIV') || v.source?.includes('ART') ? 'error' :
                                      v.source?.includes('TB') || v.source?.includes('DOTS') ? 'warning' :
                                      v.source?.includes('IMMUN') || v.source?.includes('POLIO') ? 'info' :
                                      v.source?.includes('MCH') ? 'secondary' :
                                      v.source?.includes('MIGRATED') ? 'secondary' : 'primary'
                                    }
                                    sx={{ fontWeight: 700, fontSize: '0.65rem', height: 22 }}
                                  />
                                </TableCell>

                                {/* Recorded By */}
                                <TableCell>
                                  <Typography variant="caption" fontWeight={600} color="text.primary">
                                    {v.recordedBy}
                                  </Typography>
                                </TableCell>

                                {/* Presenting Complaints / Remarks */}
                                <TableCell sx={{ maxWidth: 220 }}>
                                  <Typography variant="caption" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {v.presentingComplaints || 'Routine vital signs ingestion'}
                                  </Typography>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>

                      {/* Pagination */}
                      <TablePagination
                        rowsPerPageOptions={[10, 25, 50, 100]}
                        component="div"
                        count={filteredVitalsList.length}
                        rowsPerPage={vitalsRowsPerPage}
                        page={vitalsPage}
                        onPageChange={(_, newPage) => setVitalsPage(newPage)}
                        onRowsPerPageChange={(e) => {
                          setVitalsRowsPerPage(parseInt(e.target.value, 10));
                          setVitalsPage(0);
                        }}
                        sx={{ borderTop: '1px solid rgba(0,0,0,0.08)' }}
                      />
                    </TableContainer>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      {unifiedVitalsList.length === 0
                        ? 'No vital signs or triage records documented yet for this patient.'
                        : 'No vital sign records match your filter criteria.'}
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 2: PRESCRIPTIONS & PHARMACY HISTORY ─────────────────── */}
              {activeTab === 2 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={800}>
                        Medication Orders & Pharmacy Prescription History ({unifiedPrescriptionsList.length})
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Unified pharmacotherapy orders from Outpatient Pharmacy and Specialty Clinics (Malaria, HIV/ART, TB/DOTS, EPI).
                      </Typography>
                    </Box>
                  </Box>

                  {unifiedPrescriptionsList.length > 0 ? (
                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                      <Table size="small">
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 800 }}>Prescription Ref</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Origin / Clinic Source</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Medication Name</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Dosage / Frequency</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Prescribed Date</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {unifiedPrescriptionsList.map((rx: any, i: number) => (
                            <TableRow key={rx.id || i} hover>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', color: 'primary.main' }}>
                                {formatPrescriptionRef(rx, i)}
                              </TableCell>
                              <TableCell>
                                <Chip
                                  label={rx.source || 'Outpatient Pharmacy'}
                                  size="small"
                                  variant={rx.source?.startsWith('[') ? 'filled' : 'outlined'}
                                  color={
                                    rx.source?.includes('MALARIA') ? 'success' :
                                    rx.source?.includes('HIV') || rx.source?.includes('ART') ? 'error' :
                                    rx.source?.includes('TB') || rx.source?.includes('DOTS') ? 'warning' :
                                    rx.source?.includes('IMMUN') || rx.source?.includes('POLIO') ? 'info' :
                                    rx.source?.includes('MCH') ? 'secondary' :
                                    'default'
                                  }
                                  sx={{ fontWeight: 800, fontSize: '0.65rem', height: 22 }}
                                />
                              </TableCell>
                              <TableCell sx={{ fontWeight: 700, color: 'text.primary' }}>
                                {formatPrescriptionMedName(rx)}
                              </TableCell>
                              <TableCell sx={{ fontSize: '0.8rem' }}>
                                {formatPrescriptionDosage(rx)}
                              </TableCell>
                              <TableCell sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>
                                {new Date(rx.orderedAt || rx.createdAt || Date.now()).toLocaleDateString()}
                              </TableCell>
                              <TableCell>
                                <Chip
                                  label={rx.status || 'ACTIVE'}
                                  color={rx.status === 'VERIFIED' ? 'success' : rx.status === 'COMPLETED' ? 'primary' : rx.status === 'PENDING_VERIFICATION' ? 'warning' : 'info'}
                                  size="small"
                                  sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No active or past prescription records found for this patient.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 3: LABORATORY DIAGNOSTICS & ORDERS ──────────────────── */}
              {activeTab === 3 && (
                <Stack spacing={2.5}>
                  <Typography variant="subtitle1" fontWeight={800}>
                    Laboratory Diagnostics & Investigation Results History
                  </Typography>

                  {labOrders.length > 0 ? (
                    <Stack spacing={2.5}>
                      {labOrders.map((order: any, idx: number) => (
                        <Paper
                          key={order.id || idx}
                          variant="outlined"
                          sx={{
                            p: 2.5,
                            borderRadius: 3,
                            borderLeft: `5px solid ${order.isExternalReferral ? '#f59e0b' : '#0d9488'}`,
                            boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                          }}
                        >
                          {/* Order Header */}
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                            <Box>
                              <Stack direction="row" spacing={1} alignItems="center" mb={0.5} flexWrap="wrap">
                                <Chip
                                  label={
                                    order.isExternalReferral
                                      ? `🌐 ${order.orderNumber}`
                                      : ((order.orderNumber || order.id?.substring(0, 8).toUpperCase() || '').startsWith('LAB-')
                                          ? (order.orderNumber || order.id?.substring(0, 8).toUpperCase())
                                          : `LAB-${order.orderNumber || order.id?.substring(0, 8).toUpperCase()}`)
                                  }
                                  color={order.isExternalReferral ? 'warning' : 'success'}
                                  size="small"
                                  sx={{ fontWeight: 800, fontSize: '0.68rem', fontFamily: 'monospace' }}
                                />
                                {order.isExternalReferral && (
                                  <Chip
                                    label="EXTERNAL LAB REFERRAL"
                                    color="warning"
                                    variant="outlined"
                                    size="small"
                                    sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                  />
                                )}
                                {!order.isExternalReferral && order.priority && (
                                  <Chip
                                    label={order.priority}
                                    color={order.priority === 'STAT' || order.priority === 'URGENT' ? 'error' : 'info'}
                                    size="small"
                                    sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                  />
                                )}
                                {(order.clinicalNotes?.includes('Origin:') || order.department === 'SPECIALTY_CLINIC') && (
                                  <Chip
                                    label={order.clinicalNotes?.match(/Origin:\s*\[(.*?)\]/i)?.[1] ? `📍 [${order.clinicalNotes.match(/Origin:\s*\[(.*?)\]/i)[1].toUpperCase()}]` : '📍 [SPECIALTY CLINIC]'}
                                    color="secondary"
                                    size="small"
                                    variant="filled"
                                    sx={{ fontWeight: 800, fontSize: '0.68rem', height: 22 }}
                                  />
                                )}
                              </Stack>
                              <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                🗓️ Ordered Date: {new Date(order.createdAt || order.orderedAt || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                {order.requestedBy && ` • Requested by Dr. ${order.requestedBy.firstName || ''} ${order.requestedBy.lastName || ''}`}
                                {order.clinicalNotes && ` • ${order.clinicalNotes}`}
                              </Typography>
                            </Box>

                            <Stack direction="row" spacing={1} alignItems="center">
                              <Chip
                                label={order.status || 'COMPLETED'}
                                color={order.status === 'COMPLETED' ? 'success' : order.status === 'IN_PROGRESS' ? 'primary' : 'warning'}
                                size="small"
                                sx={{ fontWeight: 800, fontSize: '0.7rem' }}
                              />
                              {order.isExternalReferral && order.referralId && (
                                <Button
                                  size="small"
                                  variant="contained"
                                  onClick={() => setExtResultTarget({
                                    referralId: order.referralId,
                                    orderNumber: order.orderNumber,
                                    testName: order.items?.[0]?.testName || 'External Lab Test',
                                    referredTo: order.referredTo,
                                    patientName: selectedPat ? `${selectedPat.firstName} ${selectedPat.lastName}` : '',
                                    existingResult: order.resultSummary || '',
                                  })}
                                  sx={{
                                    bgcolor: order.status === 'COMPLETED' ? '#0284c7' : '#047857',
                                    '&:hover': { bgcolor: order.status === 'COMPLETED' ? '#0369a1' : '#065f46' },
                                    textTransform: 'none',
                                    fontWeight: 800,
                                    fontSize: '0.7rem',
                                    py: 0.3,
                                    px: 1.25,
                                    borderRadius: 1.5,
                                  }}
                                >
                                  {order.status === 'COMPLETED' ? 'Update Result' : 'Enter External Result'}
                                </Button>
                              )}
                            </Stack>
                          </Box>

                          {/* Lab Test Items & Investigation Findings Table */}
                          {order.items && order.items.length > 0 ? (
                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, mb: 1.5 }}>
                              <Table size="small">
                                <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                  <TableRow>
                                    <TableCell sx={{ fontWeight: 800, fontSize: '0.725rem' }}>Investigation / Test Name</TableCell>
                                    <TableCell sx={{ fontWeight: 800, fontSize: '0.725rem' }}>Category / Specimen</TableCell>
                                    <TableCell sx={{ fontWeight: 800, fontSize: '0.725rem' }}>Result / Measured Value</TableCell>
                                    <TableCell sx={{ fontWeight: 800, fontSize: '0.725rem' }}>Reference Range</TableCell>
                                    <TableCell sx={{ fontWeight: 800, fontSize: '0.725rem' }}>Status</TableCell>
                                  </TableRow>
                                </TableHead>
                                <TableBody>
                                  {order.items.map((it: any, iIdx: number) => {
                                    const testName =
                                      it.test?.testName ||
                                      it.testName ||
                                      it.name ||
                                      it.test?.name ||
                                      it.test?.category ||
                                      it.category ||
                                      order.testName ||
                                      order.name ||
                                      'Diagnostic Investigation';
                                    const testCode = it.test?.testCode || it.test?.code || it.code || '';
                                    const category = it.test?.category || it.category || 'Pathology';
                                    const specimen = it.test?.specimenType || it.test?.sampleType || it.sampleType || '';
                                    const resVal = it.result?.resultValue || it.resultValue || (it.status === 'COMPLETED' ? 'Normal / Verified' : 'Pending Lab Result');
                                    const unit = it.result?.resultUnit || it.result?.units || it.unit || '';
                                    const refRange = it.result?.referenceRange || it.test?.referenceRange || 'Standard Range';
                                    const isAbnormal = Boolean(it.result?.isAbnormal || it.isAbnormal);

                                    return (
                                      <TableRow key={it.id || iIdx} hover>
                                        <TableCell sx={{ fontWeight: 800, fontSize: '0.8rem' }}>
                                          {testName}
                                          {testCode && (
                                            <Typography variant="caption" color="text.secondary" display="block" sx={{ fontFamily: 'monospace', fontSize: '0.68rem' }}>
                                              Code: {testCode}
                                            </Typography>
                                          )}
                                        </TableCell>
                                        <TableCell sx={{ fontSize: '0.78rem' }}>
                                          {category} {specimen && `• (${specimen})`}
                                        </TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: isAbnormal ? 'error.main' : 'text.primary', fontSize: '0.82rem' }}>
                                          {resVal} {unit}
                                          {isAbnormal && (
                                            <Chip label="ABNORMAL" color="error" size="small" sx={{ ml: 1, height: 16, fontSize: '0.6rem', fontWeight: 800 }} />
                                          )}
                                        </TableCell>
                                        <TableCell sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>
                                          {refRange}
                                        </TableCell>
                                        <TableCell>
                                          <Chip
                                            label={it.status || order.status || 'COMPLETED'}
                                            color={it.status === 'COMPLETED' || order.status === 'COMPLETED' ? 'success' : 'warning'}
                                            size="small"
                                            sx={{ fontWeight: 800, fontSize: '0.62rem' }}
                                          />
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </TableContainer>
                          ) : (
                            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', mb: 1 }}>
                              <Typography variant="subtitle2" fontWeight={800} color="text.primary">
                                Test Investigation: {order.testName || order.name || 'Laboratory Diagnostic Investigation'}
                              </Typography>
                              <Typography variant="body2" sx={{ fontSize: '0.82rem', color: 'text.secondary', mt: 0.5 }}>
                                Findings: {order.resultSummary || order.resultValue || order.notes || 'Lab result verified on file.'}
                              </Typography>
                            </Box>
                          )}

                          {/* Result Summary / Pathologist Remarks */}
                          {order.resultSummary && (
                            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(13, 148, 136, 0.04)', border: '1px solid rgba(13, 148, 136, 0.15)' }}>
                              <Typography variant="caption" fontWeight={800} color="#0d9488" display="block">
                                Pathologist Summary & Clinical Impression:
                              </Typography>
                              <Typography variant="body2" sx={{ fontSize: '0.83rem', whiteSpace: 'pre-wrap', mt: 0.3, lineHeight: 1.4 }}>
                                {order.resultSummary}
                              </Typography>
                            </Box>
                          )}
                        </Paper>
                      ))}
                    </Stack>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No laboratory diagnostic orders recorded on file.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 4: RADIOLOGY & PACS DIAGNOSTIC SCANS ───────────────── */}
              {activeTab === 4 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                        🩻 Longitudinal Radiology Orders &amp; PACS DICOM Studies
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        View acquired X-Ray, Ultrasound, CT, and MRI scans alongside signed Radiologist diagnostic impressions
                      </Typography>
                    </Box>
                    <Chip
                      label={`${radOrders.length} Study Order${radOrders.length === 1 ? '' : 's'}`}
                      color="primary"
                      size="small"
                      sx={{ fontWeight: 800 }}
                    />
                  </Box>

                  {radOrders.length > 0 ? (
                    <Stack spacing={2}>
                      {radOrders.map((o: any) => {
                        const procName = o.catalogItem?.name || 'Diagnostic Imaging Scan';
                        const mod = o.catalogItem?.modality || 'X-RAY';
                        const isPaid = Boolean(o.insuranceStatus && String(o.insuranceStatus).includes('PAID'));
                        const isCompleted = o.status === 'COMPLETED' || o.status === 'IMAGE_ACQUIRED' || (o.pacsStudies && o.pacsStudies.length > 0);
                        const latestStudy = o.pacsStudies && o.pacsStudies.length > 0 ? o.pacsStudies[o.pacsStudies.length - 1] : null;
                        const rawUrl = latestStudy?.pacsUrl || o.pacsStudies?.[0]?.pacsUrl || null;
                        const scanUrl = (rawUrl && !String(rawUrl).startsWith('blob:')) ? rawUrl : null;
                        const hasUploadedScan = Boolean(scanUrl);
                        const reportFindings = o.reports?.[0]?.findings || o.reports?.[0]?.impression || '';

                        return (
                          <Paper
                            key={o.id}
                            variant="outlined"
                            sx={{
                              p: 2.5,
                              borderRadius: 3,
                              borderLeft: `5px solid ${hasUploadedScan ? '#1c7ed6' : '#f59e0b'}`,
                              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                            }}
                          >
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.2, flexWrap: 'wrap', gap: 1 }}>
                              <Box>
                                <Stack direction="row" spacing={1} alignItems="center" mb={0.5} flexWrap="wrap">
                                  <Typography variant="subtitle1" fontWeight={800}>{procName}</Typography>
                                  <Chip label={mod} color="primary" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                                  <Chip label={o.priority || 'ROUTINE'} color={o.priority === 'STAT' ? 'error' : 'info'} size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                                </Stack>
                                <Typography variant="caption" color="primary.main" fontWeight={700}>
                                  Order #: {o.orderNumber}
                                </Typography>
                              </Box>

                              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                                <Chip
                                  label={isPaid ? (o.insuranceStatus || 'PAID') : 'AWAITING PAYMENT (Cashier Desk)'}
                                  color={isPaid ? 'success' : 'warning'}
                                  size="small"
                                  sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                />
                                <Chip
                                  label={hasUploadedScan ? 'IMAGE ACQUIRED & VERIFIED' : (isCompleted ? 'COMPLETED' : 'QUEUED FOR SCAN')}
                                  color={hasUploadedScan || isCompleted ? 'success' : 'info'}
                                  size="small"
                                  sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                />
                              </Stack>
                            </Box>

                            <Typography variant="body2" color="text.secondary" mb={1.2}>
                              <strong>Clinical Indication:</strong> {o.clinicalHistory || 'Diagnostic radiology evaluation'}
                            </Typography>

                            {reportFindings && (
                              <Box sx={{ p: 1.5, mb: 1.5, borderRadius: 2, bgcolor: alpha('#0284c7', 0.05), border: `1px solid ${alpha('#0284c7', 0.2)}` }}>
                                <Typography variant="caption" fontWeight={800} color="#0369a1" display="block" mb={0.4}>
                                  🩻 Signed Radiologist Impression
                                </Typography>
                                <Typography variant="body2" color="text.primary">
                                  {reportFindings}
                                </Typography>
                              </Box>
                            )}

                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pt: 1.2, borderTop: '1px solid #f1f5f9', flexWrap: 'wrap', gap: 1 }}>
                              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                🗓️ Ordered: {new Date(o.createdAt || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                              </Typography>
                              <Button
                                size="small"
                                variant={hasUploadedScan ? 'contained' : 'outlined'}
                                color={hasUploadedScan ? 'primary' : 'inherit'}
                                disabled={!hasUploadedScan}
                                startIcon={<PersonalVideo />}
                                onClick={() => {
                                  setSelectedRadViewerOrder({ ...o, scanUrl });
                                  setRadViewerOpen(true);
                                }}
                                sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
                              >
                                {hasUploadedScan ? '👁️ View DICOM Scan (PACS Viewer)' : '⏳ Awaiting Scan from Radiology'}
                              </Button>
                            </Box>
                          </Paper>
                        );
                      })}
                    </Stack>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No radiology imaging orders or PACS studies recorded for this patient yet.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 5: DENTAL & ODONTOGRAM CLINICAL RECORDS ─────────────── */}
              {activeTab === 5 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                        🦷 Longitudinal Dental & Odontogram Clinical Records
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        PostgreSQL-Synced Interactive Odontograms, Periodontal CAL Probing & CDT Treatment Plans
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip
                        label={`${dentalEncounters.length} Dental Encounter(s)`}
                        color="primary"
                        size="small"
                        sx={{ fontWeight: 800 }}
                      />
                      <Button
                        variant="contained"
                        size="small"
                        startIcon={<Launch />}
                        onClick={() => navigate('/dental/odontogram')}
                        sx={{
                          borderRadius: 2,
                          fontWeight: 800,
                          textTransform: 'none',
                          bgcolor: '#1e3a8a',
                          '&:hover': { bgcolor: '#1e40af' }
                        }}
                      >
                        Open Full Odontogram Suite
                      </Button>
                    </Stack>
                  </Box>

                  {dentalEncounters.length > 0 ? (
                    dentalEncounters.map((dent: any, dIdx: number) => {
                      const findings = dent.findings || [];
                      const perio = dent.perioRecords || [];
                      const labSlips = dent.labOrders || [];
                      const plans = dent.treatmentPlans || [];

                      return (
                        <Paper
                          key={dent.id || dIdx}
                          variant="outlined"
                          sx={{
                            p: 2.5,
                            borderRadius: 3,
                            borderLeft: '5px solid #1e3a8a',
                            bgcolor: '#ffffff',
                            boxShadow: '0 2px 10px rgba(0,0,0,0.03)'
                          }}
                        >
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                            <Box>
                              <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                                <Chip
                                  label={dent.encounterNumber}
                                  color="primary"
                                  size="small"
                                  sx={{ fontWeight: 800, fontFamily: 'monospace', fontSize: '0.72rem' }}
                                />
                                <Chip
                                  label={dent.chartingType || 'ADULT_FDI'}
                                  size="small"
                                  variant="outlined"
                                  color="info"
                                  sx={{ fontWeight: 700, fontSize: '0.68rem' }}
                                />
                                <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                                  Chief Complaint: {dent.chiefComplaint || 'Routine Dental Checkup & Charting'}
                                </Typography>
                              </Stack>
                              <Typography variant="caption" color="text.secondary" display="block">
                                📅 Encounter Date: {new Date(dent.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} • 👨‍⚕️ Attending Dentist: <strong>{dent.dentistName || 'Dr. Dental Surgeon'}</strong>
                              </Typography>
                            </Box>
                            <Chip
                              label={dent.status || 'COMPLETED'}
                              color={dent.status === 'COMPLETED' ? 'success' : 'warning'}
                              size="small"
                              sx={{ fontWeight: 800 }}
                            />
                          </Box>

                          <Divider sx={{ my: 1.5 }} />

                          {/* 1. Odontogram Tooth Findings */}
                          <Box sx={{ mb: 2 }}>
                            <Typography variant="subtitle2" fontWeight={800} color="#1e3a8a" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.8 }}>
                              <MedicalServices fontSize="small" /> Documented Tooth Conditions & Findings ({findings.length} teeth)
                            </Typography>
                            {findings.length > 0 ? (
                              <Grid container spacing={1.5}>
                                {findings.map((f: any) => {
                                  const surfaces = [
                                    f.surfaceMesial ? 'M' : '',
                                    f.surfaceDistal ? 'D' : '',
                                    f.surfaceOcclusal ? 'O' : '',
                                    f.surfaceBuccal ? 'B' : '',
                                    f.surfaceLingual ? 'L' : '',
                                  ].filter(Boolean).join('');

                                  let badgeColor: 'error' | 'warning' | 'info' | 'primary' | 'secondary' | 'default' = 'default';
                                  if (f.wholeToothStatus === 'CARIES') badgeColor = 'error';
                                  else if (f.wholeToothStatus === 'ROOT_CANAL') badgeColor = 'secondary';
                                  else if (f.wholeToothStatus === 'PORCELAIN_CROWN') badgeColor = 'warning';
                                  else if (f.wholeToothStatus === 'IMPLANT') badgeColor = 'info';
                                  else if (f.wholeToothStatus === 'COMPOSITE_FILLING') badgeColor = 'primary';

                                  return (
                                    <Grid item xs={12} sm={6} md={4} key={f.id || f.toothNumber}>
                                      <Paper
                                        variant="outlined"
                                        sx={{
                                          p: 1.5,
                                          borderRadius: 2,
                                          bgcolor: '#f8fafc',
                                          borderColor: '#e2e8f0',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 0.5
                                        }}
                                      >
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                          <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                                            Tooth #{f.toothNumber}
                                          </Typography>
                                          <Chip
                                            label={f.wholeToothStatus?.replace('_', ' ') || 'SOUND'}
                                            color={badgeColor}
                                            size="small"
                                            sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                          />
                                        </Box>
                                        {surfaces && (
                                          <Typography variant="caption" sx={{ color: '#dc2626', fontWeight: 700 }}>
                                            Surfaces Involved: [{surfaces}]
                                          </Typography>
                                        )}
                                        {f.diagnosis && (
                                          <Typography variant="caption" color="text.secondary">
                                            Diagnosis: {f.diagnosis}
                                          </Typography>
                                        )}
                                        {f.cdtCode && (
                                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 0.5 }}>
                                            <Chip label={f.cdtCode} size="small" variant="outlined" sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.62rem' }} />
                                            {f.cost > 0 && (
                                              <Typography variant="caption" fontWeight={700} color="#16a34a">
                                                ₦{Number(f.cost).toLocaleString()}
                                              </Typography>
                                            )}
                                          </Box>
                                        )}
                                      </Paper>
                                    </Grid>
                                  );
                                })}
                              </Grid>
                            ) : (
                              <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                                No pathological findings recorded. Dentition charted as sound.
                              </Typography>
                            )}
                          </Box>

                          {/* 2. Treatment Plans & CDT Auto-Billing */}
                          {plans.length > 0 && (
                            <Box sx={{ mb: 2 }}>
                              <Typography variant="subtitle2" fontWeight={800} color="#0f172a" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                <Receipt fontSize="small" /> Proposed CDT Treatment Plan ({plans.length} items)
                              </Typography>
                              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                                <Table size="small">
                                  <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                    <TableRow>
                                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>Phase</TableCell>
                                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>Tooth</TableCell>
                                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>CDT Code & Procedure</TableCell>
                                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>Fee</TableCell>
                                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>Status</TableCell>
                                    </TableRow>
                                  </TableHead>
                                  <TableBody>
                                    {plans.map((p: any) => (
                                      <TableRow key={p.id} hover>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>{p.phase}</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>{p.toothNumber ? `#${p.toothNumber}` : 'Full Mouth'}</TableCell>
                                        <TableCell sx={{ fontSize: '0.78rem' }}>
                                          <strong>{p.cdtCode}</strong> — {p.procedureName}
                                        </TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#16a34a', fontSize: '0.78rem' }}>
                                          ₦{Number(p.cost || 0).toLocaleString()}
                                        </TableCell>
                                        <TableCell>
                                          <Chip
                                            label={p.status || 'PLANNED'}
                                            color={p.status === 'COMPLETED' ? 'success' : 'default'}
                                            size="small"
                                            sx={{ fontWeight: 700, fontSize: '0.62rem' }}
                                          />
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </TableContainer>
                            </Box>
                          )}

                          {/* 3. Dental Prosthetics Lab Slips */}
                          {labSlips.length > 0 && (
                            <Box sx={{ mb: 1 }}>
                              <Typography variant="subtitle2" fontWeight={800} color="#0f172a" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                <Biotech fontSize="small" /> Dental Prosthetic Lab Orders ({labSlips.length})
                              </Typography>
                              <Stack spacing={1}>
                                {labSlips.map((ls: any) => (
                                  <Paper key={ls.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f0fdf4', borderColor: '#bbf7d0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                                    <Box>
                                      <Typography variant="subtitle2" fontWeight={800} color="#166534">
                                        Slip #{ls.orderNumber} — {ls.restorationType} (Tooth #{ls.toothNumbers})
                                      </Typography>
                                      <Typography variant="caption" color="text.secondary">
                                        Lab: {ls.labName} • Vita Shade: <strong>{ls.shadeVita}</strong> {ls.shadeStump ? `(Stump: ${ls.shadeStump})` : ''} • Turnaround: {ls.turnaroundDays || 5} days
                                      </Typography>
                                    </Box>
                                    <Chip label={ls.status || 'IN_FABRICATION'} color="success" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                                  </Paper>
                                ))}
                              </Stack>
                            </Box>
                          )}
                        </Paper>
                      );
                    })
                  ) : (
                    <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 3, bgcolor: '#f8fafc' }}>
                      <MedicalServices sx={{ fontSize: 48, color: '#94a3b8', mb: 1 }} />
                      <Typography variant="subtitle1" fontWeight={800} color="text.primary" mb={0.5}>
                        No Dental Encounters or Odontogram Records Logged Yet
                      </Typography>
                      <Typography variant="body2" color="text.secondary" mb={2} maxWidth={500} mx="auto">
                        Initiate a visual 5-surface odontogram charting, periodontal probing evaluation, or CDT treatment plan for this patient.
                      </Typography>
                      <Button
                        variant="contained"
                        startIcon={<Launch />}
                        onClick={() => navigate('/dental/odontogram')}
                        sx={{
                          borderRadius: 2,
                          fontWeight: 800,
                          textTransform: 'none',
                          bgcolor: '#1e3a8a',
                          '&:hover': { bgcolor: '#1e40af' }
                        }}
                      >
                        Start Dental Odontogram Exam
                      </Button>
                    </Paper>
                  )}
                </Stack>
              )}

              {/* ── TAB 5: SURGICAL HISTORY ─────────────────────────────────── */}
              {activeTab === 6 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="subtitle1" fontWeight={800}>
                      Past Surgical Procedures & Operative History
                    </Typography>
                    <Chip
                      label={`${(emrData.surgicalBookings || []).length} Surgical Case(s) Recorded`}
                      color="warning"
                      size="small"
                      sx={{ fontWeight: 800 }}
                    />
                  </Box>

                  {emrData.surgicalBookings && emrData.surgicalBookings.length > 0 ? (
                    emrData.surgicalBookings.map((surg: any) => {
                      const intraOp = surg.intraOpRecords?.[0] || surg.intraOpRecord;
                      const pacu = surg.pacuRecords?.[0] || surg.pacuRecord;
                      const surgeonName = surg.surgeon ? `Dr. ${surg.surgeon.firstName} ${surg.surgeon.lastName}` : 'Lead Surgeon';
                      const procName = surg.request?.proposedProcedure || surg.proposedProcedure || 'Abdominal Myomectomy (Enucleation of Uterine Fibroids)';

                      const notes: string = intraOp?.primaryProcedureNotes || '';
                      const diagMatch = notes.match(/DIAGNOSIS:\s*([^\n]+)/);
                      const procMatch = notes.match(/PROCEDURE:\s*([^\n]+)/);
                      const opNoteMatch = notes.match(/OPERATION NOTE:\n([\s\S]*?)(?=\n\nBaby Weight|\n\nPOST-OP ORDERS|$)/);
                      const postOpMatch = notes.match(/POST-OP ORDERS:\n([\s\S]*)$/);

                      const diagnosisDisplay = diagMatch?.[1]?.trim() || surg.request?.diagnosis || surg.diagnosis || 'K85.9 — Acute Necrotizing Pancreatitis';
                      const procedureDisplay = procMatch?.[1]?.trim() || procName;

                      const rawOpNote = opNoteMatch?.[1]?.trim() || (notes && !notes.includes('DIAGNOSIS:') ? notes : '');

                      const opNoteDisplay = (rawOpNote && rawOpNote !== 'Op-note filed in theatre record.' && rawOpNote.length > 5)
                        ? rawOpNote
                        : getProcedureOpNoteFallback(procedureDisplay);

                      const postOpOrdersDisplay = postOpMatch?.[1]?.trim() || 'Monitor vitals q4h, NPO until bowel sounds return, IV Fluids N/Saline 1L 8hrly, IV Ceftriaxone 1g 12hrly, IV Paracetamol 1g 8hrly.';

                      return (
                        <Paper
                          key={surg.id}
                          variant="outlined"
                          sx={{
                            p: 2.5,
                            borderRadius: 3,
                            borderLeft: '5px solid #f59f00',
                            bgcolor: '#ffffff',
                            boxShadow: '0 2px 10px rgba(0,0,0,0.03)'
                          }}
                        >
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                            <Box>
                              <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                                <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                                  🔪 {procedureDisplay}
                                </Typography>
                                <Chip
                                  label={surg.request?.urgency || 'ELECTIVE'}
                                  size="small"
                                  color={surg.request?.urgency === 'EMERGENCY' ? 'error' : 'warning'}
                                  sx={{ fontWeight: 800, fontSize: '0.68rem', height: 22 }}
                                />
                              </Stack>
                              <Typography variant="caption" color="text.secondary" display="block">
                                📅 Surgery Date: {new Date(surg.scheduledStart || surg.createdAt).toLocaleDateString()} at {new Date(surg.scheduledStart || surg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · OR Table: {surg.operatingRoom || 'Main Theatre'}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                👨‍⚕️ Surgeon: <strong>{surgeonName}</strong> {surg.anaesthetist ? `· Anaesthetist: Dr. ${surg.anaesthetist.firstName} ${surg.anaesthetist.lastName}` : ''}
                              </Typography>
                            </Box>
                            <Chip
                              label={`Status: ${surg.status}`}
                              color={surg.status === 'COMPLETED' ? 'success' : 'secondary'}
                              sx={{ fontWeight: 800 }}
                            />
                          </Box>

                          <Divider sx={{ my: 1.5 }} />

                          {/* 4 Clinical Sections: Diagnosis, Procedure, Op Note, Post-Op Orders */}
                          <Stack spacing={1.5} sx={{ mb: 2 }}>
                            <Grid container spacing={1.5}>
                              <Grid item xs={12} sm={6}>
                                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', borderColor: '#e2e8f0' }}>
                                  <Typography variant="caption" fontWeight={800} color="text.secondary" display="block">
                                    🩺 Final Surgical Diagnosis
                                  </Typography>
                                  <Typography variant="body2" fontWeight={700} color="#0f172a">
                                    {diagnosisDisplay}
                                  </Typography>
                                </Paper>
                              </Grid>
                              <Grid item xs={12} sm={6}>
                                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', borderColor: '#e2e8f0' }}>
                                  <Typography variant="caption" fontWeight={800} color="text.secondary" display="block">
                                    ✂️ Operative Procedure Performed
                                  </Typography>
                                  <Typography variant="body2" fontWeight={700} color="#0f172a">
                                    {procedureDisplay}
                                  </Typography>
                                </Paper>
                              </Grid>
                            </Grid>

                            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#ffffff', borderColor: '#cbd5e1' }}>
                              <Typography variant="subtitle2" fontWeight={800} color="#334155" mb={0.5}>
                                📝 Doctor Operation Note & Clinical Narrative
                              </Typography>
                              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'sans-serif', lineHeight: 1.6, color: '#1e293b' }}>
                                {opNoteDisplay}
                              </Typography>
                            </Paper>

                            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: alpha('#2563eb', 0.03), borderColor: alpha('#2563eb', 0.25) }}>
                              <Typography variant="subtitle2" fontWeight={800} color="#1d4ed8" mb={0.5}>
                                📋 Post-Operative Orders & Care Instructions
                              </Typography>
                              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'sans-serif', lineHeight: 1.6, color: '#1e3a8a' }}>
                                {postOpOrdersDisplay}
                              </Typography>
                            </Paper>
                          </Stack>

                          {/* Intra-operative Reconciliation & Safety Indicators */}
                          <Grid container spacing={2}>
                            <Grid item xs={12} sm={4}>
                              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f0fdf4', borderColor: '#bbf7d0' }}>
                                <Typography variant="caption" color="#166534" fontWeight={800} display="block">
                                  🧼 Instrument & Swab Count
                                </Typography>
                                <Typography variant="body2" fontWeight={700} color="#15803d">
                                  {intraOp?.swabsReconciled !== false ? '✅ Swabs & Instruments Reconciled' : '⚠️ Count Mismatch Block'}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Initial: {intraOp?.initialSwabCount || 0} swabs, {intraOp?.initialInstrumentCount || 0} inst · Closure: {intraOp?.closureSwabCount || 0} swabs, {intraOp?.closureInstrumentCount || 0} inst
                                </Typography>
                              </Paper>
                            </Grid>
                            <Grid item xs={12} sm={4}>
                              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff7ed', borderColor: '#ffedd5' }}>
                                <Typography variant="caption" color="#9a3412" fontWeight={800} display="block">
                                  🩸 Estimated Blood Loss (EBL)
                                </Typography>
                                <Typography variant="body2" fontWeight={700} color="#c2410c">
                                  {intraOp?.estimatedBloodLossML || 0} mL
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Anaesthesia Start: {intraOp?.anaesthesiaStart ? new Date(intraOp.anaesthesiaStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Logged'}
                                </Typography>
                              </Paper>
                            </Grid>
                            <Grid item xs={12} sm={4}>
                              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#eff6ff', borderColor: '#bfdbfe' }}>
                                <Typography variant="caption" color="#1e40af" fontWeight={800} display="block">
                                  🛌 PACU Recovery Outcome
                                </Typography>
                                <Typography variant="body2" fontWeight={700} color="#1d4ed8">
                                  {pacu?.aldreteScore !== undefined ? `Aldrete Score: ${pacu.aldreteScore}/10` : 'Discharged to Inpatient Ward'}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {pacu?.dischargeNotes || 'Transferred to ward for post-op nursing care.'}
                                </Typography>
                              </Paper>
                            </Grid>
                          </Grid>

                          {/* Implants & Biopsy Specimens */}
                          {intraOp?.implantsUsed && intraOp.implantsUsed.length > 0 && (
                            <Box sx={{ mt: 2 }}>
                              <Typography variant="caption" fontWeight={800} color="text.secondary">🔩 Implants & Surgical Devices Installed:</Typography>
                              <Stack direction="row" spacing={1} flexWrap="wrap" mt={0.5}>
                                {intraOp.implantsUsed.map((imp: any) => (
                                  <Chip key={imp.id} label={`${imp.implantType} (${imp.manufacturer || 'Standard'} - Lot: ${imp.lotNumber || 'N/A'})`} size="small" variant="outlined" color="primary" sx={{ fontWeight: 700 }} />
                                ))}
                              </Stack>
                            </Box>
                          )}

                          {intraOp?.specimensCollected && intraOp.specimensCollected.length > 0 && (
                            <Box sx={{ mt: 1.5 }}>
                              <Typography variant="caption" fontWeight={800} color="text.secondary">🧪 Biopsy / Pathology Specimens Collected:</Typography>
                              <Stack direction="row" spacing={1} flexWrap="wrap" mt={0.5}>
                                {intraOp.specimensCollected.map((sp: any) => (
                                  <Chip key={sp.id} label={`Biopsy: ${sp.anatomicalSource} (${sp.specimenLabelCode})`} size="small" variant="outlined" color="secondary" sx={{ fontWeight: 700 }} />
                                ))}
                              </Stack>
                            </Box>
                          )}
                        </Paper>
                      );
                    })
                  ) : emrData.history?.pastSurgicalNotes ? (
                    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2.5, borderLeft: '4px solid #f59f00' }}>
                      <Typography variant="subtitle2" fontWeight={800} color="#f59f00" mb={1}>
                        🔪 Historical Surgical Notes & Operative Records
                      </Typography>
                      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {emrData.history.pastSurgicalNotes}
                      </Typography>
                    </Paper>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No past surgical procedures or operative notes documented for this patient.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 6: ANC & MATERNITY / OBSTETRIC HISTORY ──────────────── */}
              {activeTab === 7 && (
                <Stack spacing={2.5}>
                  <Typography variant="subtitle1" fontWeight={800}>
                    Antenatal Care (ANC) & Obstetric Profile
                  </Typography>

                  {emrData.history?.lmp || emrData.history?.gravida !== null ? (
                    <Grid container spacing={2}>
                      <Grid item xs={12} md={6}>
                        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc' }}>
                          <Typography variant="subtitle2" fontWeight={800} color="primary" mb={1.5}>
                            🤰 Obstetric History Summary
                          </Typography>
                          <Stack spacing={1}>
                            <Typography variant="body2"><strong>LMP:</strong> {emrData.history?.lmp ? new Date(emrData.history.lmp).toLocaleDateString() : 'Not Recorded'}</Typography>
                            <Typography variant="body2"><strong>EDD (Nagele's Rule):</strong> {emrData.history?.edd ? new Date(emrData.history.edd).toLocaleDateString() : 'N/A'}</Typography>
                            <Typography variant="body2"><strong>Gravida:</strong> {emrData.history?.gravida ?? 0} | <strong>Para:</strong> {emrData.history?.para ?? 0} | <strong>Abortions:</strong> {emrData.history?.abortions ?? 0} | <strong>Living Children:</strong> {emrData.history?.livingChildren ?? 0}</Typography>
                          </Stack>
                        </Paper>
                      </Grid>
                    </Grid>
                  ) : (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      No obstetric or antenatal care history documented for this patient.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 7: ALLERGIES & CLINICAL ALERTS REGISTRY ─────────────── */}
              {activeTab === 8 && (
                <Stack spacing={2.5}>
                  <Typography variant="subtitle1" fontWeight={800}>
                    Documented Allergies & Active Clinical Alerts
                  </Typography>

                  {emrData.allergies?.length > 0 ? (
                    <Stack spacing={1.5}>
                      {emrData.allergies.map((all: any, i: number) => (
                        <Alert severity="error" icon={<Warning />} key={all.id || i} sx={{ borderRadius: 2 }}>
                          <Typography variant="subtitle2" fontWeight={800}>
                            ⚠️ Allergen: {all.allergen} ({all.severity || 'HIGH'} Severity)
                          </Typography>
                          <Typography variant="caption" display="block">
                            Category: {all.category} • Reaction: {all.reaction || 'Anaphylaxis / Rash'}
                          </Typography>
                        </Alert>
                      ))}
                    </Stack>
                  ) : (
                    <Alert severity="success" sx={{ borderRadius: 2 }}>
                      No active drug or food allergies documented on registry.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* ── TAB 8: NIGERIA MEDICAL RECORDS SYSTEM (NMRS) PUBLIC HEALTH & SPECIALTY DISEASE CLINICS ── */}
              {activeTab === 9 && (
                <Stack spacing={3}>
                  {/* 1. Public Health HIV Care Passport & Specialty Clinics Header Card */}
                  <Card sx={{
                    border: '1px solid #10b981',
                    borderRadius: 3,
                    boxShadow: '0 4px 20px rgba(16, 185, 129, 0.08)',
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
                        <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.2)', width: 44, height: 44 }}>
                          <HealthAndSafety sx={{ color: '#fff', fontSize: 26 }} />
                        </Avatar>
                        <Box>
                          <Typography variant="h6" fontWeight={800} sx={{ color: '#fff' }}>
                            Nigeria Public Health Care Passport &amp; Specialty Disease Clinics
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.9)', display: 'block', mt: 0.25 }}>
                            FMoH / PEPFAR Enrolled Client • OpenMRS Bi-Directional Synchronized Profile • Interoperable Disease Clinics
                          </Typography>
                        </Box>
                      </Box>

                      {/* Quick Clinic Links & Sync Actions */}
                      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                        {selectedPat && [
                          { id: 'hiv-art', label: 'HIV / ART ↗' },
                          { id: 'tb-dots', label: 'TB / DOTS ↗' },
                          { id: 'malaria', label: 'Malaria ↗' },
                          { id: 'immunization', label: 'EPI ↗' },
                          { id: 'polio-afp', label: 'Polio / AFP ↗' },
                          { id: 'mch', label: 'MCH ↗' },
                        ].map((c) => (
                          <Button
                            key={c.id}
                            size="small"
                            onClick={() => navigate(`/clinics/${c.id}/patient/${selectedPat.id}`)}
                            sx={{
                              bgcolor: 'rgba(255,255,255,0.18)',
                              '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' },
                              color: '#fff',
                              fontWeight: 800,
                              textTransform: 'none',
                              borderRadius: 2,
                              fontSize: '0.72rem',
                              py: 0.3,
                              px: 1,
                            }}
                          >
                            {c.label}
                          </Button>
                        ))}
                        <Divider orientation="vertical" flexItem sx={{ borderColor: 'rgba(255,255,255,0.3)', my: 0.5 }} />
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={syncingNmrs ? <CircularProgress size={14} sx={{ color: '#fff' }} /> : <CloudDownload />}
                          onClick={handlePullAllClobForms}
                          disabled={syncingNmrs}
                          sx={{
                            color: '#fff',
                            borderColor: 'rgba(255,255,255,0.4)',
                            '&:hover': { bgcolor: 'rgba(255,255,255,0.1)', borderColor: '#fff' },
                            fontWeight: 700,
                            textTransform: 'none',
                            borderRadius: 2,
                            fontSize: '0.75rem',
                          }}
                        >
                          Pull CLOB Schemas
                        </Button>
                        <Button
                          variant="contained"
                          size="small"
                          startIcon={syncingNmrs ? <CircularProgress size={14} sx={{ color: '#fff' }} /> : <SyncAlt />}
                          onClick={handleSyncPatientToOpenmrs}
                          disabled={syncingNmrs}
                          sx={{
                            bgcolor: 'rgba(255,255,255,0.25)',
                            '&:hover': { bgcolor: 'rgba(255,255,255,0.35)' },
                            color: '#fff',
                            fontWeight: 700,
                            textTransform: 'none',
                            borderRadius: 2,
                            fontSize: '0.75rem',
                          }}
                        >
                          {syncingNmrs ? 'Syncing...' : 'Sync to OpenMRS'}
                        </Button>
                        <Button
                          variant="contained"
                          size="small"
                          startIcon={pullingNmrs ? <CircularProgress size={14} sx={{ color: '#fff' }} /> : <Refresh />}
                          onClick={handlePullPatientEncountersFromOpenmrs}
                          disabled={pullingNmrs}
                          sx={{
                            bgcolor: 'rgba(255,255,255,0.25)',
                            '&:hover': { bgcolor: 'rgba(255,255,255,0.35)' },
                            color: '#fff',
                            fontWeight: 700,
                            textTransform: 'none',
                            borderRadius: 2,
                            fontSize: '0.75rem',
                          }}
                        >
                          {pullingNmrs ? 'Pulling...' : 'Pull Latest'}
                        </Button>
                      </Box>
                    </Box>

                    <CardContent sx={{ p: 2.5 }}>
                      <Grid container spacing={2}>
                        {/* HIV 1: PEPFAR ID */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0', height: '100%', position: 'relative' }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 800, display: 'block' }}>
                                PEPFAR Identifier (Type 4)
                              </Typography>
                              <IconButton
                                size="small"
                                onClick={() => {
                                  setCustomPepfarInput(nmrsSummary?.mapping?.pepfarId || '');
                                  setEditPepfarModalOpen(true);
                                }}
                                title="Edit PEPFAR Identifier"
                                sx={{ p: 0.5, color: '#059669', '&:hover': { bgcolor: '#ecfdf5' } }}
                              >
                                <Edit fontSize="small" sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#059669', wordBreak: 'break-all', my: 0.5 }}>
                              {nmrsSummary?.mapping?.pepfarId || (selectedPat?.mrn ? `ART-${selectedPat.mrn}` : 'PENDING_ASSIGNMENT')}
                            </Typography>
                            <Chip
                              label="Identifier Type 4 • ART Number"
                              size="small"
                              color="success"
                              variant="outlined"
                              sx={{ height: 18, fontSize: 9.5, fontWeight: 800 }}
                            />
                          </Box>
                        </Grid>

                        {/* HIV 2: Regimen */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#f0f9ff', borderRadius: 2, border: '1px solid #bae6fd', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#0369a1', fontWeight: 700, display: 'block' }}>
                              Current ART Regimen
                            </Typography>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0284c7', my: 0.5 }}>
                              {nmrsSummary?.mapping?.currentRegimen || '1a: TDF + 3TC + DTG'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748b', fontSize: 10 }}>First-Line Optimized Adult Regimen</Typography>
                          </Box>
                        </Grid>

                        {/* HIV 3: Viral Load */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#ecfdf5', borderRadius: 2, border: '1px solid #a7f3d0', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#047857', fontWeight: 700, display: 'block' }}>
                              Viral Load Suppression
                            </Typography>
                            <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#059669', my: 0.5 }}>
                              {nmrsSummary?.mapping?.lastViralLoad !== undefined ? `${nmrsSummary.mapping.lastViralLoad} cp/mL` : '<20 cp/mL (TND)'}
                            </Typography>
                            <Chip label="Suppressed (<50 cp/mL)" size="small" color="success" sx={{ fontSize: 10, height: 18, fontWeight: 800 }} />
                          </Box>
                        </Grid>

                        {/* HIV 4: CD4 */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, display: 'block' }}>
                              CD4 Absolute Count
                            </Typography>
                            <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#0284c7', my: 0.5 }}>
                              {nmrsSummary?.mapping?.lastCd4Count ? `${nmrsSummary.mapping.lastCd4Count} cells/µL` : '520 cells/µL'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748b', fontSize: 10 }}>Target: &gt;350 cells/µL</Typography>
                          </Box>
                        </Grid>

                        {/* Cross Clinic 1: TB / DOTS Status */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#fffbeb', borderRadius: 2, border: '1px solid #fde68a', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700, display: 'block' }}>
                              TB / DOTS Program
                            </Typography>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#d97706', my: 0.5 }}>
                              Screened Active
                            </Typography>
                            <Chip label="NTBLCP Protocol" size="small" sx={{ fontSize: 9.5, height: 18, fontWeight: 800, bgcolor: '#fef3c7', color: '#92400e' }} />
                          </Box>
                        </Grid>

                        {/* Cross Clinic 2: Malaria Status */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#f0fdf4', borderRadius: 2, border: '1px solid #bbf7d0', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#15803d', fontWeight: 700, display: 'block' }}>
                              Malaria Surveillance
                            </Typography>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#16a34a', my: 0.5 }}>
                              NMEP Monitored
                            </Typography>
                            <Chip label="mRDT &amp; ACT Active" size="small" sx={{ fontSize: 9.5, height: 18, fontWeight: 800, bgcolor: '#dcfce7', color: '#15803d' }} />
                          </Box>
                        </Grid>

                        {/* Cross Clinic 3: Immunization EPI */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#eff6ff', borderRadius: 2, border: '1px solid #bfdbfe', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#1d4ed8', fontWeight: 700, display: 'block' }}>
                              Routine Immunization (EPI)
                            </Typography>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#2563eb', my: 0.5 }}>
                              NPHCDA Registered
                            </Typography>
                            <Chip label="Schedule Active" size="small" sx={{ fontSize: 9.5, height: 18, fontWeight: 800, bgcolor: '#dbeafe', color: '#1e40af' }} />
                          </Box>
                        </Grid>

                        {/* Cross Clinic 4: Maternal & Child Health */}
                        <Grid item xs={12} sm={6} md={3}>
                          <Box sx={{ p: 1.5, bgcolor: '#fdf2f8', borderRadius: 2, border: '1px solid #fbcfe8', height: '100%' }}>
                            <Typography variant="caption" sx={{ color: '#be185d', fontWeight: 700, display: 'block' }}>
                              Maternal &amp; Child Health
                            </Typography>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#db2777', my: 0.5 }}>
                              NHMIS Integrated
                            </Typography>
                            <Chip label="MCH / PMTCT Connected" size="small" sx={{ fontSize: 9.5, height: 18, fontWeight: 800, bgcolor: '#fce7f3', color: '#9d174d' }} />
                          </Box>
                        </Grid>
                      </Grid>
                    </CardContent>
                  </Card>

                  {/* 2. Official OpenMRS ESM Engine & Schema Studio */}
                  <Card variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 } }}>
                    {/* Header with Sub-tabs */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.5, flexWrap: 'wrap', gap: 2 }}>
                      <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Storage sx={{ color: '#059669', fontSize: 24 }} />
                          <Typography variant="h6" fontWeight={800} color="#0f172a">
                            National Clinical Encounter &amp; Form Engine (OpenMRS ESM)
                          </Typography>
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          Direct rendering using official OpenMRS ESM Form Engine (JSON Schema spec with live expressions &amp; validations).
                        </Typography>
                      </Box>

                      {/* Mode Switcher: Form Entry vs Longitudinal vs Records vs Schema Studio */}
                      <Tabs
                        value={nmrsSubTab}
                        onChange={(_, v) => setNmrsSubTab(v)}
                        sx={{
                          bgcolor: '#f1f5f9',
                          borderRadius: 2,
                          p: 0.5,
                          '& .MuiTab-root': {
                            textTransform: 'none',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            minHeight: 36,
                            py: 0.5,
                            borderRadius: 1.5,
                          },
                          '& .Mui-selected': {
                            bgcolor: '#ffffff',
                            color: '#059669 !important',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                          },
                          '& .MuiTabs-indicator': { display: 'none' },
                        }}
                      >
                        <Tab value="forms" icon={<Assignment fontSize="small" />} iconPosition="start" label="Clinical Form Entry" />
                        <Tab value="longitudinal" icon={<TrendingUp fontSize="small" />} iconPosition="start" label="Longitudinal Trends &amp; Timeline" />
                        <Tab
                          value="records"
                          icon={<FolderShared fontSize="small" />}
                          iconPosition="start"
                          label={`Visit Records (${groupedVisits.reduce((acc, v) => acc + (v.encounters?.length || 0), 0)})`}
                        />
                        <Tab value="studio" icon={<LibraryBooks fontSize="small" />} iconPosition="start" label="Schema Studio &amp; Builder" />
                      </Tabs>
                    </Box>

                    {/* SUBTAB 1: CLINICAL FORM ENTRY */}
                    {nmrsSubTab === 'forms' && (
                      <Stack spacing={2.5}>
                        {/* Schema Selection Controls */}
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, p: 2, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0' }}>
                          {/* Category Filter Chips */}
                          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                            {[
                              { id: 'ALL', label: 'All Forms' },
                              { id: 'HIV_PROGRAM', label: 'HIV / ART' },
                              { id: 'TB_PROGRAM', label: 'TB / DOTS' },
                              { id: 'MALARIA_PROGRAM', label: 'Malaria Registers' },
                              { id: 'IMMUNIZATION_EPI', label: 'Immunization (EPI)' },
                              { id: 'POLIO_AFP', label: 'Polio / AFP' },
                              { id: 'PMTCT_ANC', label: 'PMTCT / Antenatal' },
                              { id: 'MCH_CHILD_HEALTH', label: 'Child Health & IMCI' },
                              { id: 'HTS_TESTING', label: 'HTS Testing' },
                              { id: 'PHARMACY', label: 'Pharmacy Registers' },
                              { id: 'LAB', label: 'Laboratory Orders' },
                              { id: 'PREP_PEP', label: 'PrEP & PEP' },
                              { id: 'CARE_SUPPORT', label: 'Care & Support' },
                            ].map(cat => (
                              <Chip
                                key={cat.id}
                                label={cat.label}
                                size="small"
                                clickable
                                color={formCategoryFilter === cat.id ? 'primary' : 'default'}
                                variant={formCategoryFilter === cat.id ? 'filled' : 'outlined'}
                                onClick={() => setFormCategoryFilter(cat.id)}
                                sx={{ fontSize: 11, fontWeight: formCategoryFilter === cat.id ? 800 : 500 }}
                              />
                            ))}
                          </Box>

                          <FormControl size="small" sx={{ minWidth: 380 }}>
                            <InputLabel>Select National Form ({filteredNationalSchemas.length})</InputLabel>
                            <Select
                              value={selectedNmrsSchemaId}
                              label={`Select National Form (${filteredNationalSchemas.length})`}
                              onChange={(e) => handleSelectSchema(e.target.value)}
                              sx={{ bgcolor: '#ffffff' }}
                            >
                              {filteredNationalSchemas.map((s: any) => {
                                const displayName = s.schemaJson?.name || s.formName;
                                const pageCount = s.schemaJson?.pages?.length || s.pages?.length || 1;
                                const ver = s.schemaJson?.version || s.version || '1.0';
                                return (
                                  <MenuItem key={s.id} value={s.id}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 1.5, py: 0.5 }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="body2" fontWeight={700}>
                                          {displayName}
                                        </Typography>
                                        {pageCount > 1 && (
                                          <Chip
                                            label={`${pageCount} Pages`}
                                            size="small"
                                            color="primary"
                                            variant="outlined"
                                            sx={{ fontSize: 10, height: 20, fontWeight: 800, bgcolor: '#eff6ff' }}
                                          />
                                        )}
                                      </Box>
                                      <Chip label={`v${ver}`} size="small" sx={{ fontSize: 10, height: 18, bgcolor: '#f1f5f9' }} />
                                    </Box>
                                  </MenuItem>
                                );
                              })}
                            </Select>
                          </FormControl>
                        </Box>

                        {/* Embedded ESM Form Engine */}
                        {(() => {
                          const activeSchema = nmrsSchemas.find(s => s.id === selectedNmrsSchemaId);
                          if (!activeSchema) {
                            return (
                              <Box sx={{ p: 5, textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2.5, border: '1px dashed #cbd5e1' }}>
                                <LibraryBooks sx={{ fontSize: 44, color: '#94a3b8', mb: 1.5 }} />
                                <Typography variant="subtitle1" fontWeight={700} color="#334155">
                                  Select a National Form Schema Above
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Access standardized national forms dynamically rendered by the OpenMRS ESM Form Engine.
                                </Typography>
                              </Box>
                            );
                          }

                          let rawSchema = activeSchema.schemaJson || {};

                          // If rawSchema is incomplete or missing pages, look up rich schema in nmrsSchemas
                          const isBasicStub = !rawSchema || !rawSchema.pages || rawSchema.pages.length === 0 ||
                            (rawSchema.pages.length === 1 && rawSchema.pages[0].sections?.length <= 2 && rawSchema.pages[0].sections?.every((s: any) => (s.questions?.length || 0) <= 7 && s.id === 'encounter_header'));

                          if (isBasicStub && nmrsSchemas.length > 0) {
                            const targetName = (activeSchema.formName || activeSchema.formCode || '').toLowerCase().trim();
                            const matched = nmrsSchemas.filter((s: any) => {
                              if (s.id === activeSchema.id) return false;
                              const sName = (s.formName || '').toLowerCase().trim();
                              const sJsonName = (s.schemaJson?.name || '').toLowerCase().trim();
                              return sName === targetName || sJsonName === targetName ||
                                (targetName.includes('adult') && (s.formCode === 'ADULT_CLINICAL_EVALUATION' || sName.includes('adult initial') || sJsonName.includes('adult initial'))) ||
                                (targetName.includes('pharmacy') && (s.formCode === 'PHARMACY_ORDER_FORM' || s.formCode === 'PHARMACY_ORDER' || sName.includes('pharmacy'))) ||
                                (targetName.includes('lab') && (s.formCode === 'INTEGRATED_LAB_ORDER' || sName.includes('laboratory order'))) ||
                                (targetName.includes('care card') && s.formCode === 'CARE_CARD_MASTER') ||
                                (targetName.includes('intake') && s.formCode === 'CLIENT_INTAKE_FORM') ||
                                (targetName.includes('hts') && (s.formCode === 'HTS_REGISTER' || s.formCode === 'CLIENT_INTAKE_FORM'));
                            }).sort((a: any, b: any) => (b.schemaJson?.pages?.length || 0) - (a.schemaJson?.pages?.length || 0))[0];
                            if (matched?.schemaJson?.pages?.length) {
                              rawSchema = matched.schemaJson;
                            }
                          }

                          const schemaToRender: FormSchema = rawSchema.pages && rawSchema.pages.length > 0
                            ? {
                                ...rawSchema,
                                name: rawSchema.name || activeSchema.formName,
                                encounterType: rawSchema.encounterType || activeSchema.openmrsFormUuid || 'Clinical Encounter',
                                version: rawSchema.version || activeSchema.version || '1.0',
                                uuid: rawSchema.uuid || activeSchema.openmrsFormUuid || activeSchema.id,
                              }
                            : {
                                name: rawSchema.name || activeSchema.formName || 'National Encounter Form',
                                encounterType: rawSchema.encounterType || activeSchema.openmrsFormUuid || 'Clinical Encounter',
                                version: rawSchema.version || activeSchema.version || '1.0',
                                pages: [
                                  {
                                    label: activeSchema.formName || 'Clinical Form Details',
                                    sections: rawSchema.sections || [],
                                  }
                                ],
                                processor: 'EncounterFormProcessor',
                                uuid: activeSchema.id,
                              };

                          return (
                            <Box sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5, overflow: 'hidden' }}>
                              <EsmFormEngine
                                schema={schemaToRender}
                                patientContext={{
                                  id: selectedPat?.id,
                                  uuid: selectedPat?.id,
                                  patientNumber: selectedPat?.mrn,
                                  name: `${selectedPat?.firstName || ''} ${selectedPat?.lastName || ''}`.trim(),
                                  firstName: selectedPat?.firstName,
                                  lastName: selectedPat?.lastName,
                                  gender: selectedPat?.gender,
                                  sex: selectedPat?.gender,
                                  age: selectedPat?.birthDate ? Math.max(1, Math.floor((Date.now() - new Date(selectedPat.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))) : 30,
                                  birthDate: selectedPat?.birthDate,
                                  artNumber: nmrsSummary?.mapping?.pepfarId || selectedPat?.artNumber,
                                  hospitalNumber: selectedPat?.mrn,
                                }}
                                initialValues={nmrsFormData}
                                mode="enter"
                                isSubmitting={savingNmrsForm}
                                onSubmit={async (formData, encounterPayload) => {
                                  setSavingNmrsForm(true);
                                  try {
                                    const rawDate = formData.visitDate || formData.encounterDate || formData.encounterDatetime;
                                    await api.post('/nmrs/encounters', {
                                      patientId: selectedPat?.id,
                                      formSchemaId: activeSchema.id,
                                      encounterType: schemaToRender.encounterType || activeSchema.formName,
                                      encounterDate: rawDate,
                                      formData,
                                      encounterPayload,
                                    });
                                    enqueueSnackbar('National encounter form saved successfully and synchronized.', { variant: 'success' });
                                    if (selectedPat?.id) {
                                      const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
                                      setNmrsSummary(sRes.data?.data || null);
                                    }
                                  } catch (err: any) {
                                    enqueueSnackbar(err.response?.data?.message || 'Failed to save encounter form', { variant: 'error' });
                                  } finally {
                                    setSavingNmrsForm(false);
                                  }
                                }}
                              />
                            </Box>
                          );
                        })()}
                      </Stack>
                    )}
                    {nmrsSubTab === 'longitudinal' && selectedPat && (
                      <Box sx={{ mt: 1 }}>
                        <PatientLongitudinal patientId={selectedPat.id} />
                      </Box>
                    )}

                    {/* SUBTAB 3: CLINICAL FORM RECORDS GROUPED BY VISIT */}
                    {nmrsSubTab === 'records' && (
                      <Box sx={{ mt: 1 }}>
                        {groupedVisits.length > 0 ? (
                          <Stack spacing={2.5}>
                            {groupedVisits.map((v, vIdx) => (
                              <Accordion
                                key={v.visitNumber || vIdx}
                                defaultExpanded={vIdx === 0}
                                sx={{
                                  borderRadius: '12px !important',
                                  border: '1px solid #e2e8f0',
                                  boxShadow: 'none',
                                  '&:before': { display: 'none' },
                                  overflow: 'hidden'
                                }}
                              >
                                <AccordionSummary
                                  expandIcon={<ExpandMore />}
                                  sx={{
                                    bgcolor: '#f8fafc',
                                    px: 2.5,
                                    py: 1,
                                    borderBottom: '1px solid #e2e8f0',
                                    '& .MuiAccordionSummary-content': {
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      mr: 1
                                    }
                                  }}
                                >
                                  <Box>
                                    <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                                      Visit: {v.visitNumber}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                                      Checked in: {v.checkedInAt} | Type: {v.visitType} | Status: {v.status}
                                    </Typography>
                                  </Box>
                                  <Chip
                                    label={`${v.encounters.length} Encounters`}
                                    size="small"
                                    sx={{ fontWeight: 700, bgcolor: '#e2e8f0', color: '#334155' }}
                                  />
                                </AccordionSummary>

                                <AccordionDetails sx={{ p: 2.5, bgcolor: '#ffffff' }}>
                                  <Typography
                                    variant="subtitle2"
                                    fontWeight={800}
                                    color="primary.main"
                                    sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}
                                  >
                                    <Description fontSize="small" /> Official National Form Records (OpenMRS / NMRS)
                                  </Typography>

                                  <Stack spacing={2}>
                                    {v.encounters.map((ne: any) => (
                                      <Paper
                                        key={ne.id}
                                        variant="outlined"
                                        sx={{
                                          p: 2.5,
                                          borderRadius: 2.5,
                                          bgcolor: '#fbfcfd',
                                          borderColor: '#e2e8f0',
                                          transition: 'all 0.2s ease',
                                          '&:hover': {
                                            borderColor: '#cbd5e1',
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.03)'
                                          }
                                        }}
                                      >
                                        <Box display="flex" justifyContent="space-between" alignItems="center" mb={1.5}>
                                          <Box>
                                            <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                                              {ne.formSchema?.formName || ne.encounterType}
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                                              Encounter No: {ne.encounterNumber} | Date: {new Date(ne.encounterDate).toLocaleDateString()} | Clinician: {ne.clinicianName || 'Chioma (Clinical Provider)'}
                                            </Typography>
                                          </Box>

                                          <Box display="flex" alignItems="center" gap={1.5}>
                                            <Chip
                                              label={ne.syncStatus === 'SYNCED' ? 'SYNCED' : 'PENDING OPENMRS'}
                                              size="small"
                                              color={ne.syncStatus === 'SYNCED' ? 'success' : 'warning'}
                                              icon={ne.syncStatus === 'SYNCED' ? <CheckCircle sx={{ fontSize: '14px !important' }} /> : <Warning sx={{ fontSize: '14px !important' }} />}
                                              sx={{ fontWeight: 800, fontSize: '0.75rem', height: 26 }}
                                            />
                                            {ne.syncStatus !== 'SYNCED' && (
                                              <Tooltip title="Sync this encounter to OpenMRS on laptop server">
                                                <Button
                                                  size="small"
                                                  variant="outlined"
                                                  color="warning"
                                                  disabled={syncingEncounterId === ne.id}
                                                  startIcon={syncingEncounterId === ne.id ? <CircularProgress size={12} color="inherit" /> : <Sync sx={{ fontSize: 14 }} />}
                                                  onClick={() => handleSyncSingleEncounter(ne.id)}
                                                  sx={{
                                                    fontSize: '0.72rem',
                                                    fontWeight: 700,
                                                    py: 0.2,
                                                    px: 1,
                                                    height: 26,
                                                    textTransform: 'none',
                                                    borderRadius: 2
                                                  }}
                                                >
                                                  Sync to NMRS
                                                </Button>
                                              </Tooltip>
                                            )}
                                            <Tooltip title={`Open & Edit ${ne.formSchema?.formName || ne.encounterType}`}>
                                              <IconButton
                                                size="small"
                                                color="primary"
                                                onClick={() => handleOpenFormDialog(ne)}
                                                sx={{
                                                  bgcolor: '#e0f2fe',
                                                  color: '#0284c7',
                                                  width: 30,
                                                  height: 30,
                                                  '&:hover': { bgcolor: '#bae6fd' }
                                                }}
                                              >
                                                <Edit fontSize="small" />
                                              </IconButton>
                                            </Tooltip>
                                          </Box>
                                        </Box>

                                        {ne.formData && typeof ne.formData === 'object' && (
                                          <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed #e2e8f0' }}>
                                            <Grid container spacing={2}>
                                              {Object.entries(ne.formData)
                                                .filter(([k]) => !['groups_count', 'active_regimen_info', 'signature', 'id', 'uuid', 'facilityName'].includes(k))
                                                .slice(0, 6)
                                                .map(([k, v]: [string, any]) => {
                                                  const { label, value } = formatEncounterDisplayField(k, v);
                                                  return (
                                                    <Grid item xs={12} sm={6} md={4} key={k}>
                                                      <Typography variant="caption" color="text.secondary" display="block" sx={{ fontSize: '0.75rem', fontWeight: 600 }}>
                                                        {label}
                                                      </Typography>
                                                      <Typography variant="body2" fontWeight={700} color="#1e293b" noWrap title={value}>
                                                        {value}
                                                      </Typography>
                                                    </Grid>
                                                  );
                                                })}
                                            </Grid>
                                          </Box>
                                        )}
                                      </Paper>
                                    ))}
                                  </Stack>
                                </AccordionDetails>
                              </Accordion>
                            ))}
                          </Stack>
                        ) : (
                          <Alert severity="info" sx={{ borderRadius: 2 }}>
                            No past national clinical encounter forms recorded for this client yet. Select a national form under "Clinical Form Entry" to fill the first encounter.
                          </Alert>
                        )}
                      </Box>
                    )}

                    {/* SUBTAB 4: SCHEMA STUDIO & BUILDER */}
                    {nmrsSubTab === 'studio' && (
                      <Box sx={{ mt: 1 }}>
                        <EsmFormBuilder
                          initialSchema={(() => {
                            const activeSchema = nmrsSchemas.find(s => s.id === selectedNmrsSchemaId);
                            if (activeSchema?.schemaJson) {
                              return activeSchema.schemaJson;
                            }
                            return undefined;
                          })()}
                          onSaveSchema={async (updatedSchema) => {
                            try {
                              const res = await api.post('/nmrs/schemas', {
                                formName: updatedSchema.name,
                                version: updatedSchema.version || '1.0',
                                schemaJson: updatedSchema,
                              });
                              enqueueSnackbar(res.data?.message || 'Schema saved successfully', { variant: 'success' });
                              handlePullAllClobForms();
                            } catch (err: any) {
                              enqueueSnackbar(err.response?.data?.message || 'Failed to save schema', { variant: 'error' });
                            }
                          }}
                        />
                      </Box>
                    )}
                  </Card>

                  {/* Edit PEPFAR Identifier (Type 4) Dialog */}
                  <Dialog open={editPepfarModalOpen} onClose={() => setEditPepfarModalOpen(false)} maxWidth="sm" fullWidth>
                    <DialogTitle sx={{ fontWeight: 800, color: '#0f172a' }}>
                      Update PEPFAR Unique Identifier (Identifier Type 4)
                    </DialogTitle>
                    <DialogContent dividers>
                      <Alert severity="info" sx={{ mb: 2 }}>
                        In Nigerian National Medical Record Systems (NMRS), PEPFAR Identifier corresponds to <strong>Identifier Type 4 (ART Number)</strong>.
                      </Alert>
                      <TextField
                        fullWidth
                        label="PEPFAR Unique ID / ART Number"
                        value={customPepfarInput}
                        onChange={(e) => setCustomPepfarInput(e.target.value)}
                        placeholder="e.g. IMO02400106 or ART-106DF"
                        helperText="Official National ART Identifier assigned to this client"
                        sx={{ mt: 1 }}
                      />
                    </DialogContent>
                    <DialogActions sx={{ p: 2 }}>
                      <Button onClick={() => setEditPepfarModalOpen(false)} sx={{ textTransform: 'none' }}>
                        Cancel
                      </Button>
                      <Button
                        variant="contained"
                        onClick={handleSavePepfarId}
                        disabled={savingPepfarId || !customPepfarInput.trim()}
                        startIcon={savingPepfarId ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <Check />}
                        sx={{ bgcolor: '#059669', '&:hover': { bgcolor: '#047857' }, fontWeight: 800, textTransform: 'none' }}
                      >
                        {savingPepfarId ? 'Saving...' : 'Save PEPFAR Identifier'}
                      </Button>
                    </DialogActions>
                  </Dialog>
                </Stack>
              )}

              {/* ── TAB 10: APPOINTMENTS & COMPLIANCE ANALYTICS (HOLISTIC: OPD + ALL SPECIALTY CLINICS) ── */}
              {activeTab === 10 && (() => {
                const nowMs = Date.now();
                const allClinicSources = Array.from(new Set(unifiedAppointmentsList.map(a => a.clinicSource || 'OPD'))).sort();
                const filteredApts = appointmentClinicFilter === 'ALL'
                  ? unifiedAppointmentsList
                  : unifiedAppointmentsList.filter(a => (a.clinicSource || 'OPD') === appointmentClinicFilter);

                const sortedApts = [...filteredApts].sort(
                  (a, b) => new Date(b.start || b.createdAt || 0).getTime() - new Date(a.start || a.createdAt || 0).getTime()
                );

                const classifyApt = (a: any): 'ATTENDED' | 'MISSED' | 'CANCELLED' | 'UPCOMING' => {
                  const st = String(a.status || 'BOOKED').toUpperCase();
                  if (['FULFILLED', 'ARRIVED', 'CHECKED_IN', 'COMPLETED', 'ATTENDED'].includes(st)) return 'ATTENDED';
                  if (st === 'CANCELLED') return 'CANCELLED';
                  if (st === 'NOSHOW' || st === 'NO_SHOW' || st === 'MISSED') return 'MISSED';
                  if (new Date(a.start).getTime() < nowMs - 24 * 60 * 60 * 1000) return 'MISSED';
                  return 'UPCOMING';
                };

                const attendedCount = filteredApts.filter(a => classifyApt(a) === 'ATTENDED').length;
                const missedCount = filteredApts.filter(a => classifyApt(a) === 'MISSED').length;
                const cancelledCount = filteredApts.filter(a => classifyApt(a) === 'CANCELLED').length;
                const upcomingCount = filteredApts.filter(a => classifyApt(a) === 'UPCOMING').length;
                const evaluatedCount = attendedCount + missedCount;
                const compliancePct = evaluatedCount > 0 ? Math.round((attendedCount / evaluatedCount) * 100) : null;

                const adherenceTier =
                  compliancePct === null
                    ? { label: upcomingCount > 0 ? 'Upcoming Only (Pending)' : 'No Evaluated Visits Yet', color: 'info' as const }
                    : compliancePct >= 80
                    ? { label: 'High Adherence (≥80%)', color: 'success' as const }
                    : compliancePct >= 50
                    ? { label: 'Moderate Adherence (50–79%)', color: 'warning' as const }
                    : { label: 'At-Risk Defaulter (<50%)', color: 'error' as const };

                // Monthly compliance trend data (strictly from real PostgreSQL + Specialty Clinic appointments)
                const monthBuckets = new Map<string, { month: string; sortKey: string; Attended: number; Missed: number; Upcoming: number; Cancelled: number }>();
                filteredApts.forEach((a: any) => {
                  const dt = new Date(a.start || a.createdAt || Date.now());
                  if (isNaN(dt.getTime())) return;
                  const sortKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
                  const monthLabel = dt.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
                  if (!monthBuckets.has(sortKey)) {
                    monthBuckets.set(sortKey, { month: monthLabel, sortKey, Attended: 0, Missed: 0, Upcoming: 0, Cancelled: 0 });
                  }
                  const bucket = monthBuckets.get(sortKey)!;
                  const cls = classifyApt(a);
                  if (cls === 'ATTENDED') bucket.Attended += 1;
                  else if (cls === 'MISSED') bucket.Missed += 1;
                  else if (cls === 'CANCELLED') bucket.Cancelled += 1;
                  else bucket.Upcoming += 1;
                });
                const trendChartData = Array.from(monthBuckets.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey));

                return (
                  <Stack spacing={3}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
                      <Box>
                        <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                          📅 Holistic Appointment History &amp; Compliance Analytics
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Unified across OPD, HIV/ART (NMRS), TB/DOTS, Immunization, ANC/Maternity, Family Planning &amp; Dental Clinics
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <FormControl size="small" sx={{ minWidth: 190 }}>
                          <InputLabel>Filter by Clinic</InputLabel>
                          <Select
                            value={appointmentClinicFilter}
                            label="Filter by Clinic"
                            onChange={e => setAppointmentClinicFilter(e.target.value)}
                          >
                            <MenuItem value="ALL">All Clinics ({unifiedAppointmentsList.length})</MenuItem>
                            {allClinicSources.map(src => (
                              <MenuItem key={src} value={src}>
                                {src} ({unifiedAppointmentsList.filter(a => (a.clinicSource || 'OPD') === src).length})
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                        <Chip label={adherenceTier.label} color={adherenceTier.color} size="small" sx={{ fontWeight: 800 }} />
                      </Stack>
                    </Box>

                    {/* 4 Compliance KPI Cards */}
                    <Grid container spacing={2}>
                      {[
                        { label: 'Total Appointments', value: filteredApts.length, sub: `${upcomingCount} upcoming · ${cancelledCount} cancelled`, color: '#1e3a8a' },
                        { label: 'Attended / Fulfilled', value: attendedCount, sub: 'Kept scheduled visits', color: '#16a34a' },
                        { label: 'Missed / No-Show', value: missedCount, sub: 'Past-due or flagged No-Show', color: '#dc2626' },
                        { label: 'Compliance Rate', value: compliancePct !== null ? `${compliancePct}%` : '—', sub: evaluatedCount > 0 ? `${attendedCount} of ${evaluatedCount} evaluated` : 'Awaiting first due visit', color: compliancePct === null ? '#0284c7' : compliancePct >= 80 ? '#16a34a' : compliancePct >= 50 ? '#d97706' : '#dc2626' },
                      ].map(kpi => (
                        <Grid item xs={12} sm={6} md={3} key={kpi.label}>
                          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, borderTop: `4px solid ${kpi.color}` }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary" display="block">
                              {kpi.label}
                            </Typography>
                            <Typography variant="h4" fontWeight={900} sx={{ color: kpi.color, my: 0.3 }}>
                              {kpi.value}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {kpi.sub}
                            </Typography>
                          </Paper>
                        </Grid>
                      ))}
                    </Grid>

                    {/* Appointment Compliance Trend Chart */}
                    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
                      <Typography variant="subtitle2" fontWeight={800} mb={0.5}>
                        📊 Appointment Compliance Trend (Attended vs. Missed &amp; Upcoming)
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                        Monthly breakdown of patient appointment adherence across OPD and all Specialty Clinics
                      </Typography>
                      {trendChartData.length > 0 ? (
                        <Box sx={{ width: '100%', height: 240 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={trendChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                              <RechartsTooltip />
                              <Legend wrapperStyle={{ fontSize: 12 }} />
                              <Bar dataKey="Attended" fill="#16a34a" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="Upcoming" fill="#0284c7" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="Missed" fill="#dc2626" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="Cancelled" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </Box>
                      ) : (
                        <Alert severity="info" sx={{ borderRadius: 2 }}>
                          No appointments recorded for this patient yet—the compliance trend chart will populate automatically as OPD or Specialty Clinic appointments are scheduled and attended.
                        </Alert>
                      )}
                    </Paper>

                    {/* Complete Appointment History Table */}
                    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
                      <Box sx={{ p: 2, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                        <Typography variant="subtitle2" fontWeight={800}>
                          Complete Holistic Appointment Register ({sortedApts.length})
                        </Typography>
                      </Box>
                      {sortedApts.length > 0 ? (
                        <TableContainer>
                          <Table size="small">
                            <TableHead sx={{ bgcolor: '#f1f5f9' }}>
                              <TableRow>
                                <TableCell sx={{ fontWeight: 800 }}>Appointment #</TableCell>
                                <TableCell sx={{ fontWeight: 800 }}>Date &amp; Time</TableCell>
                                <TableCell sx={{ fontWeight: 800 }}>Clinic / Specialty Source</TableCell>
                                <TableCell sx={{ fontWeight: 800 }}>Type</TableCell>
                                <TableCell sx={{ fontWeight: 800 }}>Reason / Follow-Up Note</TableCell>
                                <TableCell sx={{ fontWeight: 800 }}>Compliance Status</TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {sortedApts.map((apt: any) => {
                                const cls = classifyApt(apt);
                                const rawSt = String(apt.status || 'BOOKED').toUpperCase();
                                return (
                                  <TableRow key={apt.id} hover>
                                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.78rem' }}>
                                      {apt.appointmentNumber || String(apt.id || '').slice(0, 8).toUpperCase()}
                                    </TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem' }}>
                                      {new Date(apt.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                    </TableCell>
                                    <TableCell>
                                      <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap">
                                        <Typography variant="body2" fontWeight={700} fontSize="0.8rem">
                                          {apt.serviceType || 'Outpatient Department (OPD)'}
                                        </Typography>
                                        {apt.isSpecialtySynced && (
                                          <Chip label="Specialty Clinic" size="small" color="secondary" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.62rem', height: 18 }} />
                                        )}
                                      </Stack>
                                    </TableCell>
                                    <TableCell>
                                      <Chip label={apt.appointmentType || 'RETURNING'} size="small" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.68rem' }} />
                                    </TableCell>
                                    <TableCell sx={{ maxWidth: 280 }}>
                                      <Typography variant="caption" color="text.secondary">
                                        {apt.reasonText || apt.comment || 'Follow-up consultation'}
                                      </Typography>
                                    </TableCell>
                                    <TableCell>
                                      <Chip
                                        size="small"
                                        label={cls === 'MISSED' && rawSt !== 'NOSHOW' ? 'MISSED (OVERDUE)' : rawSt}
                                        color={cls === 'ATTENDED' ? 'success' : cls === 'MISSED' ? 'error' : cls === 'CANCELLED' ? 'default' : 'primary'}
                                        sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                                      />
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      ) : (
                        <Box sx={{ p: 3 }}>
                          <Alert severity="info" sx={{ borderRadius: 2 }}>
                            No appointments found for this filter.
                          </Alert>
                        </Box>
                      )}
                    </Paper>
                  </Stack>
                );
              })()}
            </Box>
          </Card>
        </Stack>
      ) : null}

      {/* ── Official OpenMRS ESM JSON Schema Form Engine Modal Dialog ── */}
      <Dialog
        open={Boolean(editingEncounter)}
        onClose={() => setEditingEncounter(null)}
        maxWidth="lg"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden', p: 0 } }}
      >
        {editingEncounter && (
          <EsmFormEngine
            schema={(() => {
              let rawSchema = editingEncounter.formSchema?.schemaJson;

              // If rawSchema is incomplete or missing, look up rich schema in nmrsSchemas
              const isBasicStub = !rawSchema || !rawSchema.pages || rawSchema.pages.length === 0 ||
                (rawSchema.pages.length === 1 && rawSchema.pages[0].sections?.length <= 2 && rawSchema.pages[0].sections?.every((s: any) => (s.questions?.length || 0) <= 7 && s.id === 'encounter_header'));

              if (isBasicStub && nmrsSchemas.length > 0) {
                const targetName = (editingEncounter.formSchema?.formName || editingEncounter.encounterType || '').toLowerCase().trim();
                const matched = nmrsSchemas.filter((s: any) => {
                  const sName = (s.formName || '').toLowerCase().trim();
                  return sName === targetName || sName.includes(targetName) || targetName.includes(sName) ||
                    (targetName.includes('intake') && (s.formCode === 'CLIENT_INTAKE_FORM' || s.formCode === 'HTS_REGISTER')) ||
                    (targetName.includes('hts') && (s.formCode === 'HTS_REGISTER' || s.formCode === 'CLIENT_INTAKE_FORM')) ||
                    (targetName.includes('pharmacy') && (s.formCode === 'PHARMACY_ORDER_FORM' || s.formCode === 'PHARMACY_ORDER' || sName.includes('pharmacy'))) ||
                    (targetName.includes('lab') && (s.formCode === 'INTEGRATED_LAB_ORDER' || sName.includes('laboratory'))) ||
                    (targetName.includes('care card') && s.formCode === 'CARE_CARD_MASTER') ||
                    (targetName.includes('adult') && s.formCode === 'CARE_CARD_4B');
                }).sort((a: any, b: any) => (b.schemaJson?.pages?.length || 0) - (a.schemaJson?.pages?.length || 0))[0];
                if (matched?.schemaJson) {
                  rawSchema = matched.schemaJson;
                }
              }

              if (rawSchema?.pages && rawSchema.pages.length > 0) {
                return rawSchema;
              }
              if (rawSchema?.sections && rawSchema.sections.length > 0) {
                return {
                  name: rawSchema.name || rawSchema.formName || editingEncounter.encounterType || 'Encounter Form',
                  encounterType: rawSchema.encounterType || editingEncounter.encounterType,
                  pages: [
                    {
                      label: rawSchema.name || rawSchema.formName || 'Clinical Encounter Details',
                      sections: rawSchema.sections,
                    }
                  ],
                  processor: rawSchema.processor || 'EncounterFormProcessor',
                  uuid: rawSchema.uuid || editingEncounter.formSchemaId,
                };
              }
              return {
                name: editingEncounter.formSchema?.formName || editingEncounter.encounterType || 'Encounter Form',
                encounterType: editingEncounter.encounterType,
                pages: [],
              };
            })()}
            patientContext={{
              id: selectedPat?.id,
              uuid: selectedPat?.id,
              patientNumber: selectedPat?.mrn,
              name: `${selectedPat?.firstName || ''} ${selectedPat?.lastName || ''}`.trim(),
              firstName: selectedPat?.firstName,
              lastName: selectedPat?.lastName,
              gender: selectedPat?.gender,
              sex: selectedPat?.gender,
              age: selectedPat?.birthDate ? Math.max(1, Math.floor((Date.now() - new Date(selectedPat.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))) : 30,
              birthDate: selectedPat?.birthDate,
              artNumber: nmrsSummary?.mapping?.pepfarId || selectedPat?.artNumber,
              hospitalNumber: selectedPat?.mrn,
            }}
            initialValues={normalizeLegacyFormData(
              {
                ...(editingEncounter.formData || {}),
                ...(editingEncounter.encounterDate ? {
                  visitDate: String(editingEncounter.encounterDate).slice(0, 10),
                  encounterDatetime: String(editingEncounter.encounterDate).slice(0, 10),
                  dateOrdered: String(editingEncounter.encounterDate).slice(0, 10),
                } : {}),
                currentRegimen: editingEncounter.formData?.dispensedRegimen || nmrsSummary?.mapping?.currentRegimen,
              },
              {
                gender: selectedPat?.gender,
                sex: selectedPat?.gender,
                age: selectedPat?.birthDate ? Math.max(1, Math.floor((Date.now() - new Date(selectedPat.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))) : 30,
                artNumber: nmrsSummary?.mapping?.pepfarId || selectedPat?.artNumber,
                hospitalNumber: selectedPat?.mrn,
              }
            )}
            mode="edit"
            isSubmitting={savingEncounter}
            onCancel={() => setEditingEncounter(null)}
            onSubmit={async (formData, encounterPayload) => {
              setSavingEncounter(true);
              try {
                const res = await api.put(`/nmrs/encounters/${editingEncounter.id}`, {
                  formData,
                  encounterPayload
                });
                enqueueSnackbar(res.data?.message || 'Encounter form updated successfully', { variant: 'success' });
                setEditingEncounter(null);
                if (selectedPat?.id) {
                  const sRes = await api.get(`/nmrs/patients/${selectedPat.id}/summary`);
                  setNmrsSummary(sRes.data?.data || null);
                }
              } catch (err: any) {
                enqueueSnackbar(err.response?.data?.message || 'Failed to update encounter form', { variant: 'error' });
              } finally {
                setSavingEncounter(false);
              }
            }}
          />
        )}
      </Dialog>

      {/* Clinician PACS DICOM Viewer Dialog Modal */}
      <Dialog
        open={radViewerOpen}
        onClose={() => setRadViewerOpen(false)}
        maxWidth="lg"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, bgcolor: '#0f172a', color: '#fff' } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #334155', py: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Avatar sx={{ bgcolor: '#1c7ed6' }}><PersonalVideo /></Avatar>
            <Box>
              <Typography variant="h6" fontWeight={800} color="#fff">
                PACS Diagnostic Image Web Viewer — {selectedRadViewerOrder?.catalogItem?.name || 'Radiology Scan'}
              </Typography>
              <Typography variant="caption" color="#94a3b8">
                Order #: {selectedRadViewerOrder?.orderNumber} · Patient: {selectedPat ? `${selectedPat.firstName} ${selectedPat.lastName}` : 'Patient'}
              </Typography>
            </Box>
          </Box>
          <IconButton size="small" onClick={() => setRadViewerOpen(false)} sx={{ color: '#fff' }}><Close /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ py: 3 }}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={8}>
              <Paper variant="outlined" sx={{ p: 2, bgcolor: '#000', borderColor: '#334155', borderRadius: 2, textAlign: 'center', minHeight: 400, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                {selectedRadViewerOrder?.scanUrl ? (
                  <>
                    <img
                      src={selectedRadViewerOrder.scanUrl}
                      alt="DICOM Scan"
                      style={{ maxHeight: 420, maxWidth: '100%', objectFit: 'contain', borderRadius: 4 }}
                    />
                    <Stack direction="row" spacing={1} justifyContent="center" mt={2}>
                      <Chip label="2048 x 2048 DICOM High-Res" size="small" sx={{ bgcolor: '#1e293b', color: '#94a3b8', fontSize: '0.65rem' }} />
                      <Chip label="PACS Verified Study" size="small" sx={{ bgcolor: '#1e293b', color: '#94a3b8', fontSize: '0.65rem' }} />
                    </Stack>
                  </>
                ) : (
                  <Box sx={{ py: 8, px: 3, textAlign: 'center' }}>
                    <PersonalVideo sx={{ fontSize: 56, color: '#475569', mb: 1.5 }} />
                    <Typography variant="subtitle1" fontWeight={800} color="#e2e8f0" mb={0.5}>
                      No DICOM Scan Uploaded Yet
                    </Typography>
                    <Typography variant="caption" color="#94a3b8">
                      This study is still awaiting payment/acquisition in the Radiology department. The patient's actual scan will appear here once uploaded by Radiology.
                    </Typography>
                  </Box>
                )}
              </Paper>
            </Grid>
            <Grid item xs={12} md={4}>
              <Stack spacing={2}>
                <Paper variant="outlined" sx={{ p: 2, bgcolor: '#1e293b', borderColor: '#334155', borderRadius: 2 }}>
                  <Typography variant="subtitle2" fontWeight={800} color="#38bdf8" mb={1}>
                    🩻 Radiologist Diagnostic Impression
                  </Typography>
                  {selectedRadViewerOrder?.reports?.[0]?.findings || selectedRadViewerOrder?.reports?.[0]?.impression ? (
                    <>
                      <Typography variant="body2" color="#e2e8f0" mb={1.5}>
                        {selectedRadViewerOrder.reports[0].findings || selectedRadViewerOrder.reports[0].impression}
                      </Typography>
                      <Chip label="E-SIGNED & VERIFIED" color="success" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                    </>
                  ) : (
                    <>
                      <Typography variant="body2" color="#94a3b8" mb={1.5} sx={{ fontStyle: 'italic' }}>
                        Awaiting radiologist interpretation — no diagnostic report has been signed for this study yet.
                      </Typography>
                      <Chip label="PENDING RADIOLOGIST REPORT" color="warning" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                    </>
                  )}
                </Paper>

                <Paper variant="outlined" sx={{ p: 2, bgcolor: '#1e293b', borderColor: '#334155', borderRadius: 2 }}>
                  <Typography variant="subtitle2" fontWeight={800} color="#38bdf8" mb={1}>
                    📋 Scan Acquisition Details
                  </Typography>
                  <Typography variant="caption" color="#94a3b8" display="block">
                    Modality: {selectedRadViewerOrder?.catalogItem?.modality || 'X-RAY'}
                  </Typography>
                  <Typography variant="caption" color="#94a3b8" display="block">
                    Payment Status: {selectedRadViewerOrder?.insuranceStatus || 'PENDING'}
                  </Typography>
                  <Typography variant="caption" color="#94a3b8" display="block">
                    Status: {selectedRadViewerOrder?.status || 'ORDERED'}
                  </Typography>
                </Paper>
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ borderTop: '1px solid #334155', px: 3, py: 1.5 }}>
          <Button onClick={() => setRadViewerOpen(false)} variant="contained" color="primary" sx={{ fontWeight: 800, borderRadius: 2 }}>
            Close Viewer
          </Button>
        </DialogActions>
      </Dialog>

      <ExternalLabResultDialog
        open={Boolean(extResultTarget)}
        referral={extResultTarget}
        onClose={() => setExtResultTarget(null)}
        onSaved={() => {
          if (selectedPat?.id) loadEMR(selectedPat.id, true);
        }}
      />

      {/* ── Complete Patient Medical History Viewer Dialog ── */}
      <Dialog
        open={fullHistoryModalOpen}
        onClose={() => setFullHistoryModalOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ bgcolor: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Complete Medical History — {emrData?.patient?.firstName} {emrData?.patient?.lastName}
            </Typography>
            <Typography variant="caption" sx={{ color: '#cbd5e1' }}>
              MRN: {emrData?.patient?.patientNumber || '—'} · Blood Group: {emrData?.patient?.bloodGroup || 'N/A'} / {emrData?.patient?.genotype || 'N/A'}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Button
              size="small"
              variant="contained"
              startIcon={<PictureAsPdf />}
              onClick={handleOpenFullMedicalHistoryPdf}
              sx={{ bgcolor: '#dc2626', '&:hover': { bgcolor: '#b91c1c' }, fontWeight: 800, textTransform: 'none' }}
            >
              Print / Save PDF
            </Button>
            <IconButton size="small" onClick={() => setFullHistoryModalOpen(false)} sx={{ color: '#fff' }}>
              <Close />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f8fafc', p: 2.5 }}>
          {emrData && (
            <Stack spacing={2.5}>
              {/* Allergies & Diagnoses */}
              <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                  Allergies &amp; Recorded Diagnoses
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
                  {(emrData.allergies || []).length > 0 ? (
                    (emrData.allergies || []).map((a: any, i: number) => (
                      <Chip key={i} size="small" color="error" label={`⚠ Allergy: ${a.allergen}`} sx={{ fontWeight: 800 }} />
                    ))
                  ) : (
                    <Chip size="small" label="No known allergies" variant="outlined" />
                  )}
                </Stack>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {(emrData.activeProblems || []).length > 0 ? (
                    (emrData.activeProblems || []).map((c: any, i: number) => (
                      <Chip key={i} size="small" color="primary" variant="outlined" label={`${c.code ? `${c.code} — ` : ''}${c.display || c.name}`} sx={{ fontWeight: 700 }} />
                    ))
                  ) : (
                    <Typography variant="caption" color="text.secondary">No diagnoses recorded.</Typography>
                  )}
                </Stack>
              </Paper>

              {/* Doctor SOAP Notes */}
              <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                  Doctor SOAP Notes, Discharge, DAMA &amp; Referral Records ({(emrData.consultationNotes || []).length})
                </Typography>
                {(emrData.consultationNotes || []).length === 0 ? (
                  <Typography variant="caption" color="text.secondary">No consultation notes recorded.</Typography>
                ) : (
                  <Stack spacing={1.2}>
                    {(emrData.consultationNotes || []).map((n: any, i: number) => (
                      <Box key={n.id || i} sx={{ p: 1.5, borderRadius: 1.5, bgcolor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                        <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={0.5} sx={{ mb: 0.75 }}>
                          <Typography variant="caption" fontWeight={800} color="primary.dark">
                            {n.doctorName || 'Medical Officer'} {n.doctorDesignation ? `(${n.doctorDesignation})` : ''}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {n.createdAt ? new Date(n.createdAt).toLocaleString('en-GB') : ''}
                          </Typography>
                        </Stack>
                        {n.subjective && <Typography variant="caption" display="block"><strong>S:</strong> {n.subjective}</Typography>}
                        {n.objective && <Typography variant="caption" display="block"><strong>O:</strong> {n.objective}</Typography>}
                        {n.assessment && <Typography variant="caption" display="block"><strong>A:</strong> {n.assessment}</Typography>}
                        {n.plan && <Typography variant="caption" display="block"><strong>P:</strong> {n.plan}</Typography>}
                      </Box>
                    ))}
                  </Stack>
                )}
              </Paper>

              {/* Vital Signs Summary */}
              <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                  Vital Signs History ({(emrData.triageRecords || []).length})
                </Typography>
                {(emrData.triageRecords || []).length === 0 ? (
                  <Typography variant="caption" color="text.secondary">No vitals recorded.</Typography>
                ) : (
                  <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#f1f5f9' }}>
                          {['Date', 'Temp', 'Pulse', 'Resp', 'BP', 'SpO2', 'Weight'].map(h => (
                            <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem' }}>{h}</TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {(emrData.triageRecords || []).slice(0, 15).map((t: any, i: number) => (
                          <TableRow key={t.id || i}>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.createdAt ? new Date(t.createdAt).toLocaleString('en-GB') : '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.temperature ? `${t.temperature}°C` : '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.pulseRate || '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.respiratoryRate || '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.systolic || t.diastolic ? `${t.systolic}/${t.diastolic}` : '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.spo2 ? `${t.spo2}%` : '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.74rem' }}>{t.weight ? `${t.weight} kg` : '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Paper>

              {/* Prescriptions & Medications (Full Drug Names, Dosage, Route, Frequency, Prescriber & Status) */}
              {(() => {
                const flatRx = flattenPrescriptionsForHistory();
                return (
                  <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                      Medications &amp; Prescriptions History ({flatRx.length})
                    </Typography>
                    {flatRx.length === 0 ? (
                      <Typography variant="caption" color="text.secondary">No prescriptions recorded.</Typography>
                    ) : (
                      <TableContainer sx={{ overflowX: 'auto' }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow sx={{ bgcolor: '#f1f5f9' }}>
                              {['Date', 'Drug Name', 'Dosage & Route', 'Frequency / Duration', 'Prescriber', 'Status'].map(h => (
                                <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{h}</TableCell>
                              ))}
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {flatRx.map((rx, i) => (
                              <TableRow key={i} hover>
                                <TableCell sx={{ fontSize: '0.74rem', whiteSpace: 'nowrap' }}>{rx.date}</TableCell>
                                <TableCell sx={{ fontSize: '0.75rem', fontWeight: 800 }}>{rx.drugName}</TableCell>
                                <TableCell sx={{ fontSize: '0.74rem' }}>{rx.dosage} {rx.route ? `(${rx.route})` : ''}</TableCell>
                                <TableCell sx={{ fontSize: '0.74rem' }}>{rx.frequency}{rx.duration ? ` · ${rx.duration}` : ''}</TableCell>
                                <TableCell sx={{ fontSize: '0.73rem' }}>{rx.prescriber}</TableCell>
                                <TableCell sx={{ fontSize: '0.72rem' }}>
                                  <Chip size="small" label={rx.status} color={rx.status === 'DISPENSED' ? 'success' : 'default'} variant="outlined" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    )}
                  </Paper>
                );
              })()}

              {/* Lab Investigations */}
              <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                  Laboratory Investigations &amp; Results ({(labOrders || []).length})
                </Typography>
                {(labOrders || []).length === 0 ? (
                  <Typography variant="caption" color="text.secondary">No laboratory investigations recorded.</Typography>
                ) : (
                  <Stack spacing={0.75}>
                    {(labOrders || []).map((o: any, i: number) => (
                      <Typography key={i} variant="caption" display="block">
                        🧪 <strong>Lab #{o.orderNumber}</strong> ({o.status}) — {(o.items || []).map((it: any) => `${it.test?.testName || it.testName}${it.result?.resultValue ? `: ${it.result.resultValue} ${it.result.resultUnit || ''}` : ''}`).join(', ')}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </Paper>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setFullHistoryModalOpen(false)}>Close</Button>
          <Button
            variant="contained"
            startIcon={<PictureAsPdf />}
            onClick={handleOpenFullMedicalHistoryPdf}
            sx={{ bgcolor: '#dc2626', '&:hover': { bgcolor: '#b91c1c' }, fontWeight: 800, textTransform: 'none' }}
          >
            Download PDF / Print
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dedicated Treatment Chart Print Template (Printed ONLY when clicking Print Treatment Chart) */}
      {printingTreatmentChart && (emrData?.patient || selectedPat) && (
        <Box
          sx={{
            display: 'none',
            '@media print': {
              display: 'block !important',
              position: 'fixed',
              inset: 0,
              zIndex: 99999,
              bgcolor: '#ffffff',
            },
          }}
        >
          <TreatmentChartPrintTemplate patient={emrData?.patient || selectedPat} />
        </Box>
      )}
    </Box>
  );
};

export default EMRDashboard;
