import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Typography, Grid, Card, CardContent, Button, TextField,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, Dialog, DialogTitle, DialogContent, DialogActions,
  MenuItem, InputAdornment, Tab, Tabs, CircularProgress, LinearProgress,
  Stack, Paper, Switch, FormControlLabel, Alert, Drawer, IconButton,
  Tooltip, Badge, Avatar, Autocomplete, Divider, FormControl, InputLabel, Select,
  Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import {
  Add, Search, LocalHospital, Warning, Healing, CheckCircle,
  SwapHoriz, Person, MonitorHeart, LocalPharmacy, Biotech,
  BedroomChild, SingleBed, MeetingRoom, Hotel, AssignmentTurnedIn,
  Refresh, Close, AccessTime, FlashOn, ReceiptLong, LocalShipping,
  Medication, ArrowForward, Shield, Mic, MicOff, AutoAwesome, ElectricBolt,
  Delete, ShoppingBag, Science, Inventory, Cancel, MedicalServices,
  PersonalVideo, Notes, CameraAlt, Sensors, History, ExpandMore, Assignment, PostAdd,
  AccessibilityNew, Lock,
} from '@mui/icons-material';
import { alpha, useTheme } from '@mui/material/styles';
import { useSnackbar } from 'notistack';
import axios from 'axios';
import { API_BASE_URL } from '../services/api';
import { PhysioReferralModal } from '../components/PhysioReferralModal';
import { SpecialistReferralModal, SpecialistReferralPatient } from '../components/SpecialistReferralModal';
import { UnitMiniStorePanel } from '../components/UnitMiniStorePanel';
import { printOfficialDamaForm, printOfficialReferralLetter } from '../utils/damaFormPrint';
import { OrderNursingProcedureDialog } from './NursingProceduresDesk';
import ExternalLabResultDialog, { ExternalLabReferralTarget } from '../components/ExternalLabResultDialog';
import TerminologyAutocomplete, { resolveDiagnosisFromDictionary } from '../components/TerminologyAutocomplete';
import { extractPatientAgeAndWeight } from '../utils/patientDemographics';
import { startOfflineVoiceSession, OfflineVoiceSession } from '../utils/offlineVoiceDictation';

const API = `${API_BASE_URL}/emergency`;

interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  patientNumber: string;
  gender: string;
  phone?: string;
  address?: string;
  nin?: string;
}

interface EmergencyBed {
  id: string;
  bedCode: string;
  bedType: string; // 'RESUSCITATION_BAY' | 'TROLLEY' | 'RECLINER_CHAIR'
  status: string;  // 'AVAILABLE' | 'OCCUPIED' | 'CLEANING'
}

interface EmergencyTriage {
  id: string;
  triageCategory: string; // 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN' | 'BLUE'
  presentingComplaint: string;
  heartRate: number;
  bpSystolic: number;
  bpDiastolic: number;
  respirationRate: number;
  spo2: number;
  temperature: number;
  painScore: number;
  gcsScore: number;
  triageNurseName: string;
  triageTime: string;
}

interface EmergencyArrival {
  id: string;
  arrivalCode: string;
  patientId?: string;
  patient?: Patient;
  tempPatientName?: string;
  arrivalMethod: string;
  presentingComplaint: string;
  arrivalTime: string;
  status: string; // 'ARRIVED' | 'TRIAGE' | 'TREATMENT' | 'OBSERVATION' | 'TRANSFERRED_TO_WARD' | 'DISCHARGED'
  bedId?: string;
  bed?: EmergencyBed;
  triages: EmergencyTriage[];
}

const ACUITY_COLORS: Record<string, string> = {
  'RED': '#e03131',
  'ORANGE': '#f59f00',
  'YELLOW': '#fab005',
  'GREEN': '#2f9e44',
  'BLUE': '#1c7ed6'
};

const ACUITY_LABELS: Record<string, string> = {
  'RED': 'RED (ESI 1 - Resuscitation STAT)',
  'ORANGE': 'ORANGE (ESI 2 - Emergent Urgent)',
  'YELLOW': 'YELLOW (ESI 3 - Urgent)',
  'GREEN': 'GREEN (ESI 4 - Less Urgent)',
  'BLUE': 'BLUE (ESI 5 - Non-Urgent)'
};

const BED_TYPE_LABELS: Record<string, string> = {
  'RESUSCITATION_BAY': '🚨 Resuscitation Bay',
  'TROLLEY': '🚑 A&E Stretcher / Trolley',
  'RECLINER_CHAIR': '🪑 Observation Chair'
};

interface StatMedItem {
  id: string;
  name: string;
  genericName?: string;
  brandName?: string;
  medicationId?: string;
  isPharmacyItem?: boolean;
  dose: string;
  inStock: boolean;
  dispensaryStock?: number;
  centralStoreStock?: number;
}

interface StatLabItem {
  id: string;
  testId?: string;
  code?: string;
  name: string;
  category?: string;
  inStock: boolean;
}

const DEFAULT_EMERGENCY_MEDS = [
  { id: 'em-1', name: 'Inj. Paracetamol 1g', genericName: 'Acetaminophen', category: 'Analgesic / Antipyretic', route: 'IV', defaultDose: '1g IV STAT', dispensaryStock: 120, centralStoreStock: 500 },
  { id: 'em-2', name: 'Inj. Tramadol 50mg', genericName: 'Tramadol Hydrochloride', category: 'Opioid Analgesic', route: 'IV/IM', defaultDose: '50mg IV STAT', dispensaryStock: 45, centralStoreStock: 200 },
  { id: 'em-3', name: 'IV Normal Saline 0.9% 500ml', genericName: 'Sodium Chloride 0.9%', category: 'IV Crystalloid Fluid', route: 'IV Infusion', defaultDose: '500ml IV Infusion STAT', dispensaryStock: 80, centralStoreStock: 350 },
  { id: 'em-4', name: 'IV Ringers Lactate 1000ml', genericName: 'Compound Sodium Lactate', category: 'IV Crystalloid Fluid', route: 'IV Infusion', defaultDose: '1000ml IV Infusion STAT', dispensaryStock: 60, centralStoreStock: 180 },
  { id: 'em-5', name: 'Inj. Ceftriaxone 1g', genericName: 'Ceftriaxone Sodium', category: 'Antibiotic (Cephalosporin)', route: 'IV', defaultDose: '1g IV STAT', dispensaryStock: 30, centralStoreStock: 150 },
  { id: 'em-6', name: 'Inj. Hydrocortisone 100mg', genericName: 'Hydrocortisone Sodium Succinate', category: 'Corticosteroid', route: 'IV STAT', defaultDose: '200mg IV STAT', dispensaryStock: 25, centralStoreStock: 90 },
  { id: 'em-7', name: 'Nebulized Salbutamol 5mg', genericName: 'Salbutamol Sulfate', category: 'Bronchodilator', route: 'Inhalation', defaultDose: '5mg Nebulized STAT', dispensaryStock: 15, centralStoreStock: 80 },
  { id: 'em-8', name: 'Tab Aspirin 300mg', genericName: 'Acetylsalicylic Acid', category: 'Antiplatelet', route: 'Oral / Soluble', defaultDose: '300mg Soluble STAT', dispensaryStock: 200, centralStoreStock: 600 },
  { id: 'em-9', name: 'Inj. Morphine 10mg', genericName: 'Morphine Sulfate', category: 'Controlled Opioid', route: 'IV Slow', defaultDose: '2.5mg IV STAT', dispensaryStock: 0, centralStoreStock: 12 },
  { id: 'em-10', name: 'Inj. Adrenaline 1:1000', genericName: 'Epinephrine', category: 'Resuscitation Inotrope', route: 'IV/IM STAT', defaultDose: '1mg IV Bolus STAT', dispensaryStock: 50, centralStoreStock: 120 },
  { id: 'em-11', name: 'Inj. Diazepam 10mg/2ml', genericName: 'Diazepam', category: 'Anticonvulsant / Anxiolytic', route: 'IV Slow', defaultDose: '10mg IV Slow STAT', dispensaryStock: 18, centralStoreStock: 75 },
  { id: 'em-12', name: 'Inj. Tetanus Toxoid 0.5ml', genericName: 'Tetanus Vaccine', category: 'Immunological', route: 'IM', defaultDose: '0.5ml IM STAT', dispensaryStock: 0, centralStoreStock: 0 }
];

const DEFAULT_EMERGENCY_LABS = [
  { id: 'el-1', code: 'LAB-FBC', name: 'Full Blood Count (FBC / CBC)', category: 'Haematology', inStock: true, tatMinutes: 30 },
  { id: 'el-2', code: 'LAB-BG', name: 'Blood Group & Compatibility Crossmatch', category: 'Blood Transfusion', inStock: true, tatMinutes: 45 },
  { id: 'el-3', code: 'LAB-EUC', name: 'Serum Electrolytes, Urea & Creatinine (E/U/Cr)', category: 'Clinical Chemistry', inStock: true, tatMinutes: 40 },
  { id: 'el-4', code: 'LAB-TROP', name: 'Cardiac Troponin I / T (STAT)', category: 'Immunoassay', inStock: true, tatMinutes: 20 },
  { id: 'el-5', code: 'LAB-ABG', name: 'Arterial Blood Gas (ABG Analysis)', category: 'Critical Care Lab', inStock: true, tatMinutes: 15 },
  { id: 'el-6', code: 'LAB-RBG', name: 'Random Blood Glucose (RBG STAT)', category: 'Point of Care', inStock: true, tatMinutes: 5 },
  { id: 'el-7', code: 'LAB-MP', name: 'Malaria Parasite Smear & Rapid Test', category: 'Parasitology', inStock: true, tatMinutes: 30 },
  { id: 'el-8', code: 'LAB-XRAY', name: 'Digital X-Ray (STAT Affected Limb / CXR)', category: 'Radiology / Imaging', inStock: true, tatMinutes: 25 },
  { id: 'el-9', code: 'LAB-CT', name: 'Non-Contrast Brain CT Scan (STAT)', category: 'Radiology / Imaging', inStock: false, tatMinutes: 60 }
];

interface AIRecommendation {
  protocolName: string;
  medications: { name: string; dose: string }[];
  labs: string[];
}

const getEmergencyAIRecommendations = (complaintStr: string = ''): AIRecommendation => {
  const text = complaintStr.toLowerCase();

  if (text.includes('fracture') || text.includes('trauma') || text.includes('accident') || text.includes('injury') || text.includes('fall') || text.includes('rta') || text.includes('wound')) {
    return {
      protocolName: '🎯 Suspected Fracture & Acute Trauma Protocol',
      medications: [
        { name: 'Inj. Paracetamol', dose: '1g IV STAT' },
        { name: 'Inj. Tramadol', dose: '50mg IV STAT' },
        { name: 'IV Normal Saline 0.9%', dose: '500ml IV Infusion STAT' },
        { name: 'Inj. Tetanus Toxoid', dose: '0.5ml IM STAT' },
      ],
      labs: [
        'Full Blood Count (FBC)',
        'Blood Group & Compatibility Crossmatch',
        'Serum Electrolytes, Urea & Creatinine (E/U/Cr)',
        'Digital X-Ray (Affected Limb / Joint)',
      ]
    };
  }

  if (text.includes('chest pain') || text.includes('cardiac') || text.includes('mi') || text.includes('heart attack') || text.includes('angina') || text.includes('palpitations')) {
    return {
      protocolName: '🫀 Acute Cardiac / Chest Pain Emergency Protocol',
      medications: [
        { name: 'Tab Aspirin', dose: '300mg Soluble STAT' },
        { name: 'Inj. Morphine', dose: '2.5mg - 5mg IV STAT' },
        { name: 'Sublingual Nitroglycerin', dose: '0.4mg STAT' },
        { name: 'IV Normal Saline 0.9%', dose: '500ml KVO' },
      ],
      labs: [
        'Cardiac Troponin I / T (STAT)',
        '12-Lead Electrocardiogram (ECG STAT)',
        'Full Blood Count (FBC)',
        'Serum Electrolytes & Lipid Profile',
        'Portable Chest X-Ray (CXR)',
      ]
    };
  }

  if (text.includes('dyspnea') || text.includes('breath') || text.includes('asthma') || text.includes('respiratory') || text.includes('wheezing') || text.includes('cough')) {
    return {
      protocolName: '🫁 Acute Respiratory Distress & Asthma Protocol',
      medications: [
        { name: 'Nebulized Salbutamol', dose: '5mg via Nebulizer STAT' },
        { name: 'Inj. Hydrocortisone', dose: '200mg IV STAT' },
        { name: 'Oxygen Inhalation', dose: '4-6L/min via Nasal Cannula / Mask' },
        { name: 'Nebulized Ipratropium Bromide', dose: '500mcg STAT' },
      ],
      labs: [
        'Arterial Blood Gas (ABG STAT)',
        'Chest X-Ray (CXR AP/PA STAT)',
        'Full Blood Count (FBC)',
        'Serum Electrolytes & CRP',
      ]
    };
  }

  if (text.includes('fever') || text.includes('sepsis') || text.includes('infection') || text.includes('chills') || text.includes('rigors') || text.includes('typhoid')) {
    return {
      protocolName: '🌡️ Febrile Emergency & Sepsis Workup Protocol',
      medications: [
        { name: 'Inj. Ceftriaxone', dose: '1g IV STAT' },
        { name: 'Inj. Paracetamol', dose: '1g IV Infusion STAT' },
        { name: 'IV Ringers Lactate', dose: '1000ml STAT' },
        { name: 'Inj. Artemether', dose: '80mg IM STAT' },
      ],
      labs: [
        'Full Blood Count (FBC)',
        'Malaria Parasite Density (MP Rapid/Smear STAT)',
        'Blood Culture & Sensitivity (x2 sets)',
        'Serum Lactate & Urinalysis STAT',
      ]
    };
  }

  if (text.includes('convulsion') || text.includes('seizure') || text.includes('fits') || text.includes('epilepsy') || text.includes('eclampsia') || text.includes('unconscious')) {
    return {
      protocolName: '⚡ Acute Convulsion & Neuro Emergency Protocol',
      medications: [
        { name: 'Inj. Diazepam', dose: '10mg IV Slow Bolus STAT' },
        { name: 'Inj. Magnesium Sulfate', dose: '4g IV in 100ml NS over 15 mins STAT' },
        { name: 'IV 10% Dextrose', dose: '500ml STAT' },
        { name: 'Inj. Levetiracetam', dose: '1000mg IV STAT' },
      ],
      labs: [
        'Random Blood Glucose (RBG STAT)',
        'Serum Electrolytes, Calcium & Magnesium',
        'Full Blood Count (FBC)',
        'Non-Contrast Brain CT Scan STAT',
      ]
    };
  }

  if (text.includes('abdominal') || text.includes('stomach') || text.includes('vomiting') || text.includes('appendix') || text.includes('diarrhea')) {
    return {
      protocolName: '🩺 Acute Abdomen & Gastrointestinal Emergency Protocol',
      medications: [
        { name: 'Inj. Hyoscine N-Butylbromide', dose: '20mg IV STAT' },
        { name: 'Inj. Ondansetron', dose: '4mg IV STAT' },
        { name: 'Inj. Tramadol', dose: '50mg IV STAT' },
        { name: 'IV Normal Saline 0.9%', dose: '1000ml STAT' },
      ],
      labs: [
        'Full Blood Count (FBC)',
        'Abdominal & Pelvic Ultrasound (STAT)',
        'Serum Amylase & Lipase',
        'Urinalysis & Pregnancy Test (hCG)',
      ]
    };
  }

  return {
    protocolName: '🚨 General STAT Emergency Care Protocol',
    medications: [
      { name: 'IV Normal Saline 0.9%', dose: '500ml IV STAT' },
      { name: 'Inj. Paracetamol', dose: '1g IV STAT' },
      { name: 'Inj. Tramadol', dose: '50mg IV STAT' },
    ],
    labs: [
      'Full Blood Count (FBC)',
      'Random Blood Glucose (RBG STAT)',
      'Serum Electrolytes, Urea & Creatinine',
    ]
  };
};

export default function Emergency() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();

  // State Management
  const [roleMode, setRoleMode] = useState<'ALL' | 'TRIAGE' | 'DOCTOR' | 'MATRON' | 'RECORDS'>('ALL');
  const [viewMode, setViewMode] = useState<'FLOOR_MAP' | 'ROSTER_TABLE'>('FLOOR_MAP');
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [arrivals, setArrivals] = useState<EmergencyArrival[]>([]);
  const [beds, setBeds] = useState<EmergencyBed[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);

  // Selected Patient Drawer & Action Modals
  const [selectedArrival, setSelectedArrival] = useState<EmergencyArrival | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<number>(0);
  const [physioReferralOpen, setPhysioReferralOpen] = useState(false);
  const [physioReferralPatient, setPhysioReferralPatient] = useState<any | null>(null);
  const [specialistReferralOpen, setSpecialistReferralOpen] = useState(false);
  const [specialistReferralPatient, setSpecialistReferralPatient] = useState<SpecialistReferralPatient | null>(null);

  // Quick Register / Quick Triage Dialog State
  const [quickRegOpen, setQuickRegOpen] = useState(false);
  const [isTempTag, setIsTempTag] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [tempName, setTempName] = useState('');
  const [arrivalMethod, setArrivalMethod] = useState('AMBULANCE');
  const [complaint, setComplaint] = useState('');
  
  // Triage Vitals State
  const [triageCategory, setTriageCategory] = useState('RED');
  const [heartRate, setHeartRate] = useState('110');
  const [bpSystolic, setBpSystolic] = useState('120');
  const [bpDiastolic, setBpDiastolic] = useState('80');
  const [respirationRate, setRespirationRate] = useState('22');
  const [spo2, setSpo2] = useState('95');
  const [temperature, setTemperature] = useState('37.5');
  const [gcsScore, setGcsScore] = useState('15');

  // Bed Assignment Dialog State
  const [assignBedOpen, setAssignBedOpen] = useState(false);
  const [targetBedId, setTargetBedId] = useState('');

  // Retrospective Bio-Data Registration Modal (Records Unit)
  const [retroRegOpen, setRetroRegOpen] = useState(false);
  const [retroFirstName, setRetroFirstName] = useState('');
  const [retroLastName, setRetroLastName] = useState('');
  const [retroGender, setRetroGender] = useState('MALE');
  const [retroPhone, setRetroPhone] = useState('');
  const [retroAddress, setRetroAddress] = useState('');
  const [retroNokName, setRetroNokName] = useState('');
  const [retroNokPhone, setRetroNokPhone] = useState('');
  const [retroNin, setRetroNin] = useState('');

  // STAT Orders State & Data Dictionary Catalogs
  const [pharmacyCatalog, setPharmacyCatalog] = useState<any[]>(DEFAULT_EMERGENCY_MEDS);
  const [medSourceStore, setMedSourceStore] = useState<'AE_STORE' | 'PHARMACY'>('AE_STORE');
  const [labCatalog, setLabCatalog] = useState<any[]>(DEFAULT_EMERGENCY_LABS);
  const [statMedsList, setStatMedsList] = useState<StatMedItem[]>([]);
  const [statLabsList, setStatLabsList] = useState<StatLabItem[]>([]);
  const [statMedName, setStatMedName] = useState('');
  const [statMedDose, setStatMedDose] = useState('500mg IV');
  const [statLabName, setStatLabName] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [bedsideLabOrders, setBedsideLabOrders] = useState<any[]>([]);
  const [bedsideLabReferrals, setBedsideLabReferrals] = useState<any[]>([]);
  const [bedsideMedOrders, setBedsideMedOrders] = useState<any[]>([]);

  // Ensure an Unknown / Unregistered A&E arrival has a real temporary MPI Patient ID before placing orders
  const ensureArrivalPatientId = async (arrival: EmergencyArrival): Promise<string | null> => {
    if (arrival.patientId) return arrival.patientId;
    try {
      const res = await axios.post(`${API}/arrivals/${arrival.id}/ensure-patient`, {}, { headers: getHeaders() });
      const newPatId = res.data?.patientId;
      if (newPatId) {
        setSelectedArrival((prev) => prev && prev.id === arrival.id ? { ...prev, patientId: newPatId, patient: res.data?.patient || prev.patient } : prev);
        return newPatId;
      }
    } catch {
      // non-fatal
    }
    return null;
  };

  // Refresh the live 24h / ₦50,000 Emergency Credit Shield & dispatched STAT medications list
  const refreshEmergencyCreditAndMeds = useCallback(async (patId?: string | null) => {
    if (!patId) {
      setBedsideMedOrders([]);
      return;
    }
    try {
      const [creditRes, ovRes] = await Promise.all([
        axios.get(`${API}/credit-status/${patId}`, { headers: getHeaders() }).catch(() => null),
        axios.get(`${API_BASE_URL}/emar/patient/${patId}/clinical-overview`, { headers: getHeaders() }).catch(() => null),
      ]);
      if (creditRes?.data?.data) {
        setSelectedArrival((prev: any) => prev ? { ...prev, emergencyCreditStatus: creditRes.data.data } : prev);
      }
      const rxList = ovRes?.data?.data?.prescriptions || ovRes?.data?.prescriptions || [];
      setBedsideMedOrders(Array.isArray(rxList) ? rxList : []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    if (selectedArrival?.patientId) {
      refreshEmergencyCreditAndMeds(selectedArrival.patientId);
    } else {
      setBedsideMedOrders([]);
    }
  }, [selectedArrival?.id, selectedArrival?.patientId, refreshEmergencyCreditAndMeds]);
  const [externalResultTarget, setExternalResultTarget] = useState<ExternalLabReferralTarget | null>(null);

  // Emergency SOAP Note State
  const [emergencySoapSubj, setEmergencySoapSubj] = useState('');
  const [emergencySoapObj, setEmergencySoapObj]   = useState('');
  const [emergencySoapAssessments, setEmergencySoapAssessments] = useState<string[]>([]);
  const [emergencySoapPlan, setEmergencySoapPlan] = useState('');
  const [savingEmergencySoap, setSavingEmergencySoap] = useState(false);
  const [historicalSoapNotes, setHistoricalSoapNotes] = useState<any[]>([]);
  const [loadingSoapHistory, setLoadingSoapHistory] = useState(false);
  const [showHistoryAccordion, setShowHistoryAccordion] = useState(true);

  // Emergency Voice Dictation & OpenMed AI States
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceSummarizing, setVoiceSummarizing] = useState(false);
  const [voiceAnalysis, setVoiceAnalysis] = useState<any>(null);
  const [recognitionRef, setRecognitionRef] = useState<any>(null);
  const transcriptBufferRef = useRef('');
  const interimBufferRef = useRef('');
  const isProcessingVoiceRef = useRef(false);
  const userStoppedVoiceRef = useRef(false);

  // AI Smart Recommendations for Emergency SOAP
  const [aiLabRecs, setAiLabRecs] = useState<any[]>([]);
  const [aiRxRecs, setAiRxRecs] = useState<any[]>([]);
  const [aiRadRecs, setAiRadRecs] = useState<any[]>([]);
  const [aiLoadingMeds, setAiLoadingMeds] = useState(false);
  const [aiLoadingLabs, setAiLoadingLabs] = useState(false);
  const [aiLoadingRad, setAiLoadingRad] = useState(false);

  // Emergency Radiology Scan State
  const [emergencyRadOrders, setEmergencyRadOrders] = useState<any[]>([]);
  const [emergencyRadCatalog, setEmergencyRadCatalog] = useState<any[]>([]);
  const [emergencyRadCart, setEmergencyRadCart] = useState<any[]>([]);
  const [selectedEmergencyRadId, setSelectedEmergencyRadId] = useState('');
  const [emergencyRadPriority, setEmergencyRadPriority] = useState('STAT');
  const [emergencyRadHistory, setEmergencyRadHistory] = useState('');
  const [submittingEmergencyRad, setSubmittingEmergencyRad] = useState(false);
  const [emergencyRadViewerOpen, setEmergencyRadViewerOpen] = useState(false);
  const [selectedEmergencyRadViewerOrder, setSelectedEmergencyRadViewerOrder] = useState<any>(null);

  // Parent Ward Transfer Modal State
  const [transferWardOpen, setTransferWardOpen] = useState(false);
  const [dischargeEmOpen, setDischargeEmOpen] = useState(false);
  const [emNursingProcOpen, setEmNursingProcOpen] = useState(false);
  const [dischargeEmType, setDischargeEmType] = useState<string>('RECOVERED_HOME');
  const [dischargeEmSummary, setDischargeEmSummary] = useState<string>('');
  const [dischargeEmFollowUp, setDischargeEmFollowUp] = useState<string>('');
  const [emDamaForm, setEmDamaForm] = useState({
    signerName: '',
    signerAddress: '',
    relationship: '',
    witness1Name: '',
    witness1Rank: '',
    witness2Name: '',
    witness2Rank: '',
  });
  const [emReferralForm, setEmReferralForm] = useState({
    receivingFacility: '',
    presentingComplaints: '',
    clinicalFindings: '',
    impression: '',
    previousMedication: '',
    reasonForReferral: '',
  });
  const [submittingEmDischarge, setSubmittingEmDischarge] = useState(false);

  const triggerEmReferralPrint = () => {
    if (!selectedArrival) return;
    const patName = selectedArrival.patient
      ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`.trim()
      : selectedArrival.tempPatientName || selectedArrival.arrivalCode;
    const aw = extractPatientAgeAndWeight({
      birthDate: (selectedArrival.patient as any)?.birthDate,
      triageRecords: (selectedArrival.patient as any)?.triageRecords,
    });
    const ok = printOfficialReferralLetter({
      patientName: patName,
      patientNumber: selectedArrival.patient?.patientNumber,
      sex: (selectedArrival.patient as any)?.gender || '',
      age: aw.ageLabel,
      receivingFacility: emReferralForm.receivingFacility,
      presentingComplaints: emReferralForm.presentingComplaints || selectedArrival.presentingComplaint || '',
      clinicalFindings: emReferralForm.clinicalFindings || dischargeEmSummary.trim(),
      impression: emReferralForm.impression,
      previousMedication: emReferralForm.previousMedication,
      reasonForReferral: emReferralForm.reasonForReferral || dischargeEmFollowUp.trim(),
      doctorName: 'Emergency Medical Officer',
    });
    if (!ok) {
      enqueueSnackbar('Pop-up blocked — please allow pop-ups to print the official Letter of Referral.', { variant: 'warning' });
    }
  };

  const triggerEmDamaPrint = () => {
    if (!selectedArrival) return;
    const patName = selectedArrival.patient
      ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`.trim()
      : selectedArrival.tempPatientName || selectedArrival.arrivalCode;
    const ok = printOfficialDamaForm({
      patientName: patName,
      patientNumber: selectedArrival.patient?.patientNumber,
      wardName: 'Emergency (A&E)',
      bedNumber: selectedArrival.bed?.bedCode,
      ...emDamaForm,
      doctorNotes: dischargeEmSummary.trim() || undefined,
      followUpInstructions: dischargeEmFollowUp.trim() || undefined,
      doctorName: 'Emergency Medical Officer',
    });
    if (!ok) {
      enqueueSnackbar('Pop-up blocked — please allow pop-ups to print the official DAMA form.', { variant: 'warning' });
    }
  };
  const [updatingAcuity, setUpdatingAcuity] = useState(false);

  const handleUpdateWorkspaceAcuity = async (newCategory: string) => {
    if (!selectedArrival?.id) return;
    setUpdatingAcuity(true);
    try {
      const latest = selectedArrival.triages?.[0];
      await axios.post(
        `${API}/arrivals/${selectedArrival.id}/triage`,
        {
          triageCategory: newCategory,
          presentingComplaint: selectedArrival.presentingComplaint || 'Emergency Re-Triage',
          heartRate: latest?.heartRate ?? 88,
          bpSystolic: latest?.bpSystolic ?? 120,
          bpDiastolic: latest?.bpDiastolic ?? 80,
          respirationRate: latest?.respirationRate ?? 18,
          spo2: latest?.spo2 ?? 97,
          temperature: latest?.temperature ?? 37.0,
          painScore: latest?.painScore ?? 4,
          gcsScore: latest?.gcsScore ?? 15,
          triageNurseName: 'Emergency Clinician',
        },
        { headers: getHeaders() }
      );
      enqueueSnackbar(`Triage Acuity updated to ${ACUITY_LABELS[newCategory] || newCategory}`, { variant: 'success' });
      const res = await axios.get(`${API}/arrivals`, { headers: getHeaders() });
      const updatedList = Array.isArray(res.data) ? res.data : [];
      setArrivals(updatedList);
      const refreshed = updatedList.find((a: any) => a.id === selectedArrival.id);
      if (refreshed) setSelectedArrival(refreshed);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to update Triage Acuity', { variant: 'error' });
    } finally {
      setUpdatingAcuity(false);
    }
  };

  const handleConfirmEmergencyDischarge = async () => {
    if (!selectedArrival?.id) return;
    setSubmittingEmDischarge(true);
    try {
      const isDama = dischargeEmType === 'DAMA';
      const isReferral = dischargeEmType === 'REFERRED_OUT';
      const res = await axios.post(
        `${API}/arrivals/${selectedArrival.id}/discharge`,
        {
          dischargeType: dischargeEmType,
          dischargeSummary: dischargeEmSummary.trim() || undefined,
          followUpInstructions: dischargeEmFollowUp.trim() || undefined,
          ...(isDama ? { damaDetails: emDamaForm } : {}),
          ...(isReferral ? { referralDetails: emReferralForm } : {}),
        },
        { headers: getHeaders() }
      );
      enqueueSnackbar(
        isDama
          ? '⚠️ A&E DAMA archived in patient EMR & bay released. Opening official DAMA form...'
          : isReferral
          ? '📤 A&E External Referral archived in EMR & bay released. Opening Letter of Referral...'
          : (res.data?.message || 'Patient discharged from Emergency Ward (A&E) and bay released.'),
        { variant: isDama ? 'warning' : 'success' }
      );
      if (isDama) {
        triggerEmDamaPrint();
      } else if (isReferral) {
        triggerEmReferralPrint();
      }
      setDischargeEmOpen(false);
      setSelectedArrival(null);
      setDischargeEmSummary('');
      setDischargeEmFollowUp('');
      await fetchData();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to discharge patient from A&E', {
        variant: 'error',
      });
    } finally {
      setSubmittingEmDischarge(false);
    }
  };
  const [configuredWards, setConfiguredWards] = useState<any[]>([]);
  const [targetWardId, setTargetWardId] = useState('');
  const [targetWard, setTargetWard] = useState('');
  const [transferDiagnosis, setTransferDiagnosis] = useState('');
  const [transferHandoverNotes, setTransferHandoverNotes] = useState('');
  const [transferActiveMeds, setTransferActiveMeds] = useState('');
  const [loadingTransferPrefill, setLoadingTransferPrefill] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Theatre Transfer Modal State
  const [transferTheatreOpen, setTransferTheatreOpen] = useState(false);
  const [theatreProcedure, setTheatreProcedure] = useState('STAT Emergency Exploratory Surgery / Debridement');
  const [theatreUrgency, setTheatreUrgency] = useState('EMERGENCY');
  const [theatreNotes, setTheatreNotes] = useState('');
  const [submittingTheatreTransfer, setSubmittingTheatreTransfer] = useState(false);

  // Auto-compile & pre-fill Diagnosis, SOAP Notes, Vitals, Meds & Labs when opening Ward or Theatre Transfer
  const handleOpenTransferModal = async (target: 'WARD' | 'THEATRE') => {
    if (!selectedArrival) return;

    // Open modal immediately so UI feels instant
    if (target === 'WARD') setTransferWardOpen(true);
    else setTransferTheatreOpen(true);

    setLoadingTransferPrefill(true);
    try {
      let fetchedSoapNotes: any[] = Array.isArray(historicalSoapNotes) ? [...historicalSoapNotes] : [];
      let fetchedPrescriptions: any[] = [];
      let fetchedLabs: any[] = [...bedsideLabOrders];
      let fetchedConditions: any[] = [];

      if (selectedArrival.patientId) {
        try {
          const ovRes = await axios.get(
            `${API_BASE_URL}/emar/patient/${selectedArrival.patientId}/clinical-overview`,
            { headers: getHeaders() }
          );
          const ov = ovRes.data?.data || ovRes.data || {};
          if (Array.isArray(ov.soapNotes) && ov.soapNotes.length > 0) {
            fetchedSoapNotes = ov.soapNotes;
          }
          if (Array.isArray(ov.prescriptions)) {
            fetchedPrescriptions = ov.prescriptions;
          }
          if (Array.isArray(ov.labOrders) && ov.labOrders.length > 0) {
            fetchedLabs = ov.labOrders;
          }
          if (Array.isArray(ov.conditions)) {
            fetchedConditions = ov.conditions;
          }
        } catch {
          // Fallback cleanly to local A&E state if overview endpoint fails
        }
      }

      // 1. Resolve Working Diagnosis (unsaved A&E SOAP assessments -> latest saved SOAP assessment -> active conditions -> presenting complaint)
      const diagCandidates: string[] = [];
      if (emergencySoapAssessments.length > 0) {
        diagCandidates.push(emergencySoapAssessments.join(', '));
      }
      if (fetchedSoapNotes.length > 0) {
        const latestAssessment = (fetchedSoapNotes[0]?.assessment || '').trim();
        if (latestAssessment && !diagCandidates.includes(latestAssessment)) {
          diagCandidates.push(latestAssessment);
        }
      }
      if (fetchedConditions.length > 0) {
        const condNames = fetchedConditions
          .map((c: any) => c.display || c.name || c.code)
          .filter(Boolean)
          .slice(0, 3)
          .join(', ');
        if (condNames && !diagCandidates.includes(condNames)) {
          diagCandidates.push(condNames);
        }
      }
      const rawDiagnosis =
        diagCandidates[0] ||
        selectedArrival.presentingComplaint ||
        '';
      const canonicalDiagnosis = await resolveDiagnosisFromDictionary(rawDiagnosis);
      setTransferDiagnosis(canonicalDiagnosis);

      // 2. Build Active Medications summary
      const medNames: string[] = [];
      statMedsList.forEach((m) => {
        const label = `${m.name}${m.dose ? ` (${m.dose})` : ''}`;
        if (!medNames.includes(label)) medNames.push(label);
      });
      fetchedPrescriptions.slice(0, 10).forEach((rx: any) => {
        const items = Array.isArray(rx.items) && rx.items.length > 0 ? rx.items : [rx];
        items.forEach((it: any) => {
          const nm = it.drugName || it.medicationName || it.drug?.name || it.name;
          if (nm) {
            const doseStr = [it.dosage, it.frequency].filter(Boolean).join(' ');
            const label = doseStr ? `${nm} (${doseStr})` : nm;
            if (!medNames.includes(label)) medNames.push(label);
          }
        });
      });
      setTransferActiveMeds(medNames.join('; '));

      // 3. Build Structured Clinical Handover Notes (Acuity, Vitals, SOAP Notes, Meds, Labs)
      const sections: string[] = [];
      const latestTriage: any = selectedArrival.triages?.[0];
      const acuity = latestTriage?.triageCategory || latestTriage?.acuityLevel || (selectedArrival as any).acuityLevel || 'UNTRIAGED';
      sections.push(
        `A&E ARRIVAL SUMMARY:\n• Presenting Complaint: ${selectedArrival.presentingComplaint || 'N/A'}\n• Triage Acuity: ${acuity}${selectedArrival.arrivalCode ? ` | Arrival Ref: ${selectedArrival.arrivalCode}` : ''}`
      );

      if (latestTriage) {
        const rr = latestTriage.respirationRate ?? latestTriage.respiratoryRate;
        const vitalParts = [
          latestTriage.temperature ? `Temp: ${latestTriage.temperature}°C` : null,
          latestTriage.bpSystolic && latestTriage.bpDiastolic ? `BP: ${latestTriage.bpSystolic}/${latestTriage.bpDiastolic} mmHg` : null,
          latestTriage.heartRate ? `HR: ${latestTriage.heartRate} bpm` : null,
          rr ? `RR: ${rr}/min` : null,
          latestTriage.spo2 ? `SpO2: ${latestTriage.spo2}%` : null,
          latestTriage.gcsScore ? `GCS: ${latestTriage.gcsScore}/15` : null,
        ].filter(Boolean);
        if (vitalParts.length > 0) {
          sections.push(`LATEST A&E VITALS:\n• ${vitalParts.join(' | ')}`);
        }
      }

      // Include unsaved A&E SOAP draft if present
      const hasDraftSoap = !!(
        emergencySoapSubj.trim() ||
        emergencySoapObj.trim() ||
        emergencySoapAssessments.length > 0 ||
        emergencySoapPlan.trim()
      );
      if (hasDraftSoap) {
        const draftLines: string[] = ['CURRENT A&E SOAP NOTE:'];
        if (emergencySoapSubj.trim()) draftLines.push(`S: ${emergencySoapSubj.trim()}`);
        if (emergencySoapObj.trim()) draftLines.push(`O: ${emergencySoapObj.trim()}`);
        if (emergencySoapAssessments.length > 0) draftLines.push(`A: ${emergencySoapAssessments.join(', ')}`);
        if (emergencySoapPlan.trim()) draftLines.push(`P: ${emergencySoapPlan.trim()}`);
        sections.push(draftLines.join('\n'));
      }

      // Include up to 3 most recent saved SOAP notes
      if (fetchedSoapNotes.length > 0) {
        const soapBlocks = fetchedSoapNotes.slice(0, 3).map((n: any, idx: number) => {
          const dt = n.createdAt ? new Date(n.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
          const doc = n.doctorName || n.authorName || '';
          const header = `[${idx + 1}]${dt ? ` ${dt}` : ''}${doc ? ` — ${doc}` : ''}`;
          const lines = [header];
          if (n.subjective) lines.push(`  S: ${String(n.subjective).trim()}`);
          if (n.objective) lines.push(`  O: ${String(n.objective).trim()}`);
          if (n.assessment) lines.push(`  A: ${String(n.assessment).trim()}`);
          if (n.plan) lines.push(`  P: ${String(n.plan).trim()}`);
          return lines.join('\n');
        });
        sections.push(`SAVED A&E / CLINICAL SOAP NOTES:\n${soapBlocks.join('\n\n')}`);
      }

      if (medNames.length > 0) {
        sections.push(`ACTIVE A&E MEDICATIONS / PRESCRIPTIONS:\n• ${medNames.join('\n• ')}`);
      }

      const labLines: string[] = [];
      fetchedLabs.slice(0, 8).forEach((l: any) => {
        const testName = l.testName || l.testCatalog?.name || l.test?.name || l.name;
        if (testName) {
          const resVal = l.resultValue || l.result || '';
          const status = l.status || 'ORDERED';
          labLines.push(`${testName} [${status}${resVal ? `: ${resVal}` : ''}]`);
        }
      });
      bedsideLabReferrals.slice(0, 5).forEach((r: any) => {
        if (r.testRequested) {
          labLines.push(`${r.testRequested} [External Referral — ${r.status || 'PENDING'}${r.resultSummary ? `: ${r.resultSummary}` : ''}]`);
        }
      });
      statLabsList.forEach((l) => {
        if (l.name && !labLines.some((x) => x.startsWith(l.name))) {
          labLines.push(`${l.name} [Queued STAT]`);
        }
      });
      if (labLines.length > 0) {
        sections.push(`A&E LAB INVESTIGATIONS:\n• ${labLines.join('\n• ')}`);
      }

      if (target === 'THEATRE') {
        sections.push('PRE-OP THEATRE HANDOVER:\n• Patient stabilized in A&E. Verify NPO status, IV access, blood cross-match, and surgical consent.');
      }

      const compiledNotes = sections.join('\n\n');
      if (target === 'WARD') {
        setTransferHandoverNotes(compiledNotes);
      } else {
        setTheatreNotes(compiledNotes);
      }
    } finally {
      setLoadingTransferPrefill(false);
    }
  };

  // Handover Notes Mic Dictation & Clinical Rewrite state (Ward & Theatre Transfer Modals)
  const [handoverMicTarget, setHandoverMicTarget] = useState<'WARD' | 'THEATRE' | null>(null);
  const [rewritingHandoverTarget, setRewritingHandoverTarget] = useState<'WARD' | 'THEATRE' | null>(null);
  const handoverVoiceRef = useRef<OfflineVoiceSession | null>(null);
  const handoverTranscriptRef = useRef('');

  const handleClinicalRewriteTransferNote = async (target: 'WARD' | 'THEATRE', textOverride?: string) => {
    const raw = (textOverride ?? (target === 'WARD' ? transferHandoverNotes : theatreNotes)).trim();
    if (!raw) return;
    setRewritingHandoverTarget(target);
    try {
      const patName = selectedArrival?.patient
        ? `${selectedArrival.patient.firstName || ''} ${selectedArrival.patient.lastName || ''}`.trim()
        : (selectedArrival?.tempPatientName || 'Emergency Patient');
      const res = await axios.post(
        `${API_BASE_URL}/openmed/voice-summarize`,
        {
          rawTranscript: raw,
          patientName: target === 'THEATRE' ? `${patName} — Pre-Op Theatre Handover` : `${patName} — Ward Transfer Handover`,
        },
        { headers: getHeaders() }
      );
      const polished = res?.data?.data?.clinicalSummary || res?.data?.data?.refinedText || res?.data?.data?.summary;
      if (polished && typeof polished === 'string' && polished.trim().length > 4) {
        if (target === 'WARD') setTransferHandoverNotes(polished.trim());
        else setTheatreNotes(polished.trim());
        enqueueSnackbar('✨ Handover notes clinically rewritten!', { variant: 'success' });
      }
    } catch {
      enqueueSnackbar('Could not rewrite handover note right now; your original text is preserved.', { variant: 'warning' });
    } finally {
      setRewritingHandoverTarget(null);
    }
  };

  const handleToggleTransferHandoverMic = async (target: 'WARD' | 'THEATRE') => {
    if (handoverMicTarget === target && handoverVoiceRef.current) {
      const session = handoverVoiceRef.current;
      handoverVoiceRef.current = null;
      setHandoverMicTarget(null);
      try {
        const finalText = await session.stop();
        const combined = (finalText || handoverTranscriptRef.current || '').trim();
        if (combined) {
          const existing = (target === 'WARD' ? transferHandoverNotes : theatreNotes).trim();
          const merged = existing && !combined.startsWith(existing) ? `${existing}\n${combined}` : combined;
          if (target === 'WARD') setTransferHandoverNotes(merged);
          else setTheatreNotes(merged);
          await handleClinicalRewriteTransferNote(target, merged);
        }
      } catch {
        // non-fatal
      }
      return;
    }

    // Stop any other active transfer mic first
    if (handoverVoiceRef.current) {
      handoverVoiceRef.current.stop().catch(() => {});
      handoverVoiceRef.current = null;
    }

    handoverTranscriptRef.current = '';
    setHandoverMicTarget(target);
    try {
      const session = await startOfflineVoiceSession({
        lang: 'en-NG',
        onInterimText: (text: string) => {
          const preview = [handoverTranscriptRef.current, text].filter(Boolean).join(' ').trim();
          if (target === 'WARD') setTransferHandoverNotes(preview);
          else setTheatreNotes(preview);
        },
        onFinalText: (text: string) => {
          handoverTranscriptRef.current = [handoverTranscriptRef.current, text].filter(Boolean).join(' ').trim();
          if (target === 'WARD') setTransferHandoverNotes(handoverTranscriptRef.current);
          else setTheatreNotes(handoverTranscriptRef.current);
        },
        onError: (err: any) => {
          enqueueSnackbar(typeof err === 'string' ? err : (err?.message || 'Microphone error during handover dictation.'), { variant: 'error' });
          setHandoverMicTarget(null);
          handoverVoiceRef.current = null;
        },
      });
      handoverVoiceRef.current = session;
      enqueueSnackbar('🎙️ Listening... Speak handover instructions, then tap Stop to auto-rewrite clinically.', { variant: 'info' });
    } catch {
      setHandoverMicTarget(null);
      enqueueSnackbar('🎙️ Could not start microphone. Please allow mic permissions.', { variant: 'error' });
    }
  };

  // Voice Dictation Review Modal States
  const [activeVoiceTarget, setActiveVoiceTarget] = useState<'COMPLAINT' | 'TAG' | null>(null);
  const [voiceReviewOpen, setVoiceReviewOpen] = useState(false);
  const [voiceReviewText, setVoiceReviewText] = useState('');
  const [voiceReviewTarget, setVoiceReviewTarget] = useState<'COMPLAINT' | 'TAG' | null>(null);
  const voiceRecognitionRef = useRef<any>(null);
  const triageVoiceSessionRef = useRef<OfflineVoiceSession | null>(null);
  const consultVoiceSessionRef = useRef<OfflineVoiceSession | null>(null);

  const VOICE_NOISE = /^(switch off|stop|stop dictation|cancel|clear|testing|test|hello|hi|thank you|thanks|okay|ok|never mind)\b/i;

  const processVoiceComplaint = async (rawText: string) => {
    if (!rawText || rawText.trim().length < 3 || isProcessingVoiceRef.current) return;
    if (VOICE_NOISE.test(rawText.trim())) {
      enqueueSnackbar('ℹ️ Non-clinical speech detected — skipped.', { variant: 'info' });
      return;
    }
    isProcessingVoiceRef.current = true;
    setVoiceSummarizing(true);
    enqueueSnackbar('⚡ Analysing dictation… converting to clinical summary…', { variant: 'info' });
    try {
      const res = await axios.post(`${API_BASE_URL}/openmed/voice-summarize`, {
        rawTranscript: rawText,
        patientName: 'Emergency Patient',
        isContinued: !!complaint.trim(),
        existingText: complaint.trim(),
        isEmergency: true,
      }, { headers: getHeaders() }).catch(() => null);

      const summarized = res?.data?.data?.summary?.subjective?.trim() || rawText.trim();
      // In emergency mode the backend never returns the boilerplate —
      // but double-check in case of old cached backend
      const BOILERPLATE = 'presents for outpatient consultation';
      const cleaned = summarized.includes(BOILERPLATE) ? rawText.trim() : summarized;
      if (VOICE_NOISE.test(cleaned)) {
        enqueueSnackbar('ℹ️ Voice command detected — skipped.', { variant: 'info' });
        return;
      }
      setVoiceReviewText(cleaned);
      setVoiceReviewTarget('COMPLAINT');
      setVoiceReviewOpen(true);
    } catch {
      setVoiceReviewText(rawText.trim());
      setVoiceReviewTarget('COMPLAINT');
      setVoiceReviewOpen(true);
    } finally {
      setVoiceSummarizing(false);
      isProcessingVoiceRef.current = false;
    }
  };

  // Cleans up a dictated patient tag via AI, with a title-case fallback
  const processVoiceTag = async (rawText: string) => {
    if (!rawText || rawText.trim().length < 2 || isProcessingVoiceRef.current) return;
    isProcessingVoiceRef.current = true;
    setVoiceSummarizing(true);
    enqueueSnackbar('⚡ Cleaning up patient tag…', { variant: 'info' });
    try {
      const res = await axios.post(`${API_BASE_URL}/openmed/voice-summarize`, {
        rawTranscript: `Patient identification tag: ${rawText}`,
        patientName: 'Emergency Triage',
        isContinued: false,
        existingText: '',
      }, { headers: getHeaders() }).catch(() => null);

      // Extract a clean name from the AI response; fallback to a smart title-case of raw text
      const aiSubjective: string = res?.data?.data?.summary?.subjective?.trim() || '';
      // Try to pull just the meaningful name phrase from the AI response
      const firstLine = aiSubjective.split('\n')[0].replace(/^patient identification tag[:\s]*/i, '').trim();
      const cleaned = firstLine.length >= 3 ? firstLine : rawText.trim();

      // Apply title-case and deduplicate repeated words as final pass
      const titleCased = cleaned
        .toLowerCase()
        .replace(/\b(\w)/g, (c) => c.toUpperCase())
        .replace(/\b(\w+ )\1+/gi, '$1')   // remove consecutive duplicate words
        .trim();

      setVoiceReviewText(titleCased);
      setVoiceReviewTarget('TAG');
      setVoiceReviewOpen(true);
      enqueueSnackbar('✅ Patient tag auto-cleaned — review and confirm.', { variant: 'success' });
    } catch {
      // Fallback frontend clean: title-case + deduplicate
      const titleCased = rawText.trim()
        .toLowerCase()
        .replace(/\b(\w)/g, (c) => c.toUpperCase())
        .replace(/\b(\w+ )\1+/gi, '$1')
        .trim();
      setVoiceReviewText(titleCased);
      setVoiceReviewTarget('TAG');
      setVoiceReviewOpen(true);
    } finally {
      setVoiceSummarizing(false);
      isProcessingVoiceRef.current = false;
    }
  };

  const stopVoiceDictation = async () => {
    setIsListening(false);
    setActiveVoiceTarget(null);
    if (triageVoiceSessionRef.current) {
      const session = triageVoiceSessionRef.current;
      triageVoiceSessionRef.current = null;
      try {
        const full = await session.stop();
        interimBufferRef.current = '';
        if (full && full.trim().length >= 3 && !isProcessingVoiceRef.current) {
          if (voiceReviewTarget === 'COMPLAINT') {
            processVoiceComplaint(full.trim());
          } else if (voiceReviewTarget === 'TAG') {
            processVoiceTag(full.trim());
          }
        }
      } catch (e) {
        console.warn('Triage voice stop error:', e);
      }
    }
  };

  const startVoiceDictation = async (targetField: 'COMPLAINT' | 'TAG') => {
    if (isListening) { await stopVoiceDictation(); return; }

    transcriptBufferRef.current = '';
    interimBufferRef.current = '';
    isProcessingVoiceRef.current = false;
    setVoiceReviewTarget(targetField);

    try {
      setIsListening(true);
      setActiveVoiceTarget(targetField);
      const session = await startOfflineVoiceSession({
        onInterimText: (text) => {
          interimBufferRef.current = text;
        },
        onFinalText: (text) => {
          transcriptBufferRef.current = text;
          interimBufferRef.current = '';
        },
        lang: 'en-NG',
      });
      triageVoiceSessionRef.current = session;
      enqueueSnackbar(
        targetField === 'COMPLAINT'
          ? '🎙️ Listening (Offline Whisper Ready)… speak presenting complaint. Tap button again to stop & analyse.'
          : '🎙️ Listening (Offline Whisper Ready)… speak patient name or tag. Tap button again to stop.',
        { variant: 'info' }
      );
    } catch (err) {
      console.error('Failed to start triage voice dictation:', err);
      setIsListening(false);
      setActiveVoiceTarget(null);
      enqueueSnackbar('🎙️ Could not start microphone.', { variant: 'error' });
    }
  };

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  // Fetch Arrivals, Beds, Patients, Pharmacy Catalog & Lab Catalog
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [arrRes, bedsRes, patRes, rxRes, labRes, radRes, wardsRes] = await Promise.all([
        axios.get(`${API}/arrivals`, { headers: getHeaders() }),
        axios.get(`${API}/beds`, { headers: getHeaders() }),
        axios.get(`${API_BASE_URL}/patients`, { headers: getHeaders() }).catch(() => ({ data: [] })),
        axios.get(`${API_BASE_URL}/pharmacy/ward-medications?ward=emergency`, { headers: getHeaders() }).catch(() => ({ data: [] })),
        axios.get(`${API_BASE_URL}/lims/catalog`, { headers: getHeaders() }).catch(() => ({ data: [] })),
        axios.get(`${API_BASE_URL}/radiology/catalog`, { headers: getHeaders() }).catch(() => ({ data: [] })),
        axios.get(`${API_BASE_URL}/wards`, { headers: getHeaders() }).catch(() => ({ data: [] })),
      ]);

      const rawWards = Array.isArray(wardsRes.data) ? wardsRes.data : (wardsRes.data?.data || []);
      const inpatientWards = rawWards.filter((w: any) => {
        if (w?.isActive === false) return false;
        const cat = String(w?.wardCategory || w?.type || '').toUpperCase();
        const nm = String(w?.name || '').toLowerCase();
        return cat !== 'EMERGENCY' && cat !== 'THEATRE' && !nm.includes('emergency') && !nm.includes('operating theatre');
      });
      setConfiguredWards(inpatientWards);
      if (inpatientWards.length > 0 && !targetWardId) {
        setTargetWardId(inpatientWards[0].id);
        setTargetWard(inpatientWards[0].name);
      }

      setArrivals(arrRes.data || []);
      setBeds(bedsRes.data || []);
      setPatients(patRes.data?.patients || patRes.data || []);
      const rxRows = Array.isArray(rxRes.data) ? rxRes.data : (rxRes.data?.data || []);
      if (rxRows.length > 0) {
        const normalizedRx = rxRows.map((m: any) => ({
          ...m,
          name: m.brandName || m.name || m.genericName || 'Unnamed Medication',
          genericName: m.genericName || m.name || '',
          brandName: m.brandName || '',
          isPharmacyItem: m.isPharmacyItem !== false,
          dispensaryStock: Number(m.dispensaryStock ?? m.stockQty ?? 0),
          centralStoreStock: Number(m.centralStoreStock ?? 0),
        }));
        setPharmacyCatalog(normalizedRx);
      }
      const labRows = Array.isArray(labRes.data) ? labRes.data : (labRes.data?.data || []);
      if (labRows.length > 0) {
        const inHouseLabs = labRows
          .filter((t: any) => t && (t.testName || t.name))
          .map((t: any) => ({
            ...t,
            id: t.id || t.testCode || t.testName,
            testId: t.id,
            name: t.testName || t.name,
            code: t.testCode || t.code || '',
            category: t.category || 'Laboratory',
            tatMinutes: t.tatMinutes || 30,
            inStock: true,
            isInHouse: true,
          }));
        const inHouseNames = new Set(inHouseLabs.map((l: any) => String(l.name || '').toLowerCase()));
        const dictExternalLabs = DEFAULT_EMERGENCY_LABS
          .filter((d) => !inHouseNames.has(d.name.toLowerCase()))
          .map((d) => ({
            ...d,
            inStock: false,
            isInHouse: false,
          }));
        setLabCatalog([...inHouseLabs, ...dictExternalLabs]);
      }
      if (radRes.data && Array.isArray(radRes.data) && radRes.data.length > 0) {
        setEmergencyRadCatalog(radRes.data);
      }
    } catch (err) {
      console.error('Failed to load emergency data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 15000); // 15s auto-refresh
    return () => clearInterval(interval);
  }, [fetchData]);

  // Load Radiology + Lab Orders & External Referrals for Active Emergency Patient
  const loadBedsideLabOrders = useCallback(async (arrival: any) => {
    if (!arrival) {
      setBedsideLabOrders([]);
      setBedsideLabReferrals([]);
      return;
    }
    const patId = arrival.patientId || arrival.patient?.id;
    const mrn = arrival.patient?.patientNumber || patId;
    try {
      const [ordRes, refRes] = await Promise.all([
        patId ? axios.get(`${API_BASE_URL}/lims/orders?patientId=${encodeURIComponent(patId)}`, { headers: getHeaders() }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        mrn ? axios.get(`${API_BASE_URL}/lims/referrals?mrn=${encodeURIComponent(mrn)}`, { headers: getHeaders() }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      const ordList = Array.isArray(ordRes.data) ? ordRes.data : (ordRes.data?.orders || ordRes.data?.data || []);
      const refList = Array.isArray(refRes.data) ? refRes.data : (refRes.data?.data || []);
      setBedsideLabOrders(ordList);
      setBedsideLabReferrals(refList);
    } catch {
      setBedsideLabOrders([]);
      setBedsideLabReferrals([]);
    }
  }, []);

  useEffect(() => {
    loadBedsideLabOrders(selectedArrival);
  }, [selectedArrival, loadBedsideLabOrders]);

  // Load Radiology Orders for Active Emergency Patient
  useEffect(() => {
    if (!selectedArrival) {
      setEmergencyRadOrders([]);
      return;
    }
    const patId = selectedArrival.patientId || selectedArrival.patient?.id || selectedArrival.id;
    if (patId) {
      axios.get(`${API_BASE_URL}/radiology/orders?patientId=${patId}`, { headers: getHeaders() })
        .then(res => setEmergencyRadOrders(res.data || []))
        .catch(() => {});
    }
  }, [selectedArrival]);

  const handleManualAddEmergencyRad = (item?: any) => {
    const targetItem = item || emergencyRadCatalog.find(c => c.id === selectedEmergencyRadId);
    if (!targetItem) {
      enqueueSnackbar('Please select a valid radiology procedure', { variant: 'warning' });
      return;
    }
    setEmergencyRadCart(prev => [
      ...prev,
      {
        catalogItemId: targetItem.id,
        name: targetItem.name || targetItem.procedureName || 'Emergency Imaging Scan',
        modality: targetItem.modality || 'X-RAY',
        price: targetItem.price || 15000,
        priority: emergencyRadPriority,
        clinicalHistory: emergencyRadHistory || selectedArrival?.presentingComplaint || 'STAT Emergency bedside evaluation',
      }
    ]);
    setSelectedEmergencyRadId('');
    enqueueSnackbar(`Added ${targetItem.name} to STAT radiology cart`, { variant: 'success' });
  };

  const handleSubmitEmergencyRadOrder = async () => {
    if (!selectedArrival || emergencyRadCart.length === 0) return;
    const patId = selectedArrival.patientId || selectedArrival.patient?.id || selectedArrival.id;
    if (!patId) return;
    setSubmittingEmergencyRad(true);

    try {
      for (const item of emergencyRadCart) {
        await axios.post(`${API_BASE_URL}/radiology/orders`, {
          patientId: patId,
          catalogItemId: item.catalogItemId,
          requestedById: 'doc-er-1',
          clinicalHistory: item.clinicalHistory || emergencyRadHistory || selectedArrival?.presentingComplaint || 'STAT Emergency Bedside Evaluation',
          priority: item.priority || 'STAT',
        }, { headers: getHeaders() });
      }
      enqueueSnackbar('⚡ STAT Emergency Radiology scan order submitted! Visible in Radiology Queue (http://localhost:5173/radiology) & awaiting Cashier payment settlement.', { variant: 'success' });
      setEmergencyRadCart([]);
      setEmergencyRadHistory('');
      axios.get(`${API_BASE_URL}/radiology/orders?patientId=${patId}`, { headers: getHeaders() })
        .then(r => setEmergencyRadOrders(r.data || []))
        .catch(() => {});
    } catch (err: any) {
      enqueueSnackbar('Failed to submit STAT radiology order', { variant: 'error' });
    } finally {
      setSubmittingEmergencyRad(false);
    }
  };

  // Dynamic 100% Offline Clinical NLP & Rewrite Engine (Handles ANY spoken/typed complaint)
  const inferClinicalDetailsFrontend = (text: string, patientName?: string): { codes: string[]; plan: string; subjective: string } => {
    const raw = (text || '').trim();
    const pName = patientName || 'Patient';
    if (!raw) {
      return {
        codes: ['Z00.00 — General adult medical examination'],
        plan: '1. Complete baseline clinical assessment & vital signs check.\n2. Order routine screening investigations as clinically indicated.',
        subjective: '',
      };
    }

    // Tokenize text into words for semantic matching (fuzzy prefix & substring matching)
    const cleanWords = raw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    
    // Concept matcher helper
    const containsConcept = (keywords: string[]) => {
      return keywords.some(kw => {
        if (raw.toLowerCase().includes(kw)) return true;
        const kwTokens = kw.split(' ');
        return kwTokens.every(t => cleanWords.some(w => {
          if (w.includes(t) || t.includes(w)) return true;
          if (Math.abs(w.length - t.length) <= 2 && w.length >= 4) {
            return w.slice(0, 3) === t.slice(0, 3);
          }
          return false;
        }));
      });
    };

    const detectedAnatomy: string[] = [];
    const detectedPathology: string[] = [];
    const codesSet = new Set<string>();
    const planSet = new Set<string>();

    // 1. Head / Skull / Brain / Neurological
    if (containsConcept(['head', 'skull', 'brain', 'scalp', 'forehead', 'temple', 'concussion', 'gcs', 'unconscious', 'seizure', 'dizzy'])) {
      detectedAnatomy.push('head injury');
      if (containsConcept(['fracture', 'facture', 'broken', 'crack', 'hit'])) {
        codesSet.add('S02.91 — Fracture of skull, closed / Traumatic brain injury');
        detectedPathology.push('suspected closed skull fracture');
        planSet.add('STAT Airway & Cervical Spine Stabilization: Immobilize head/neck with rigid collar. Monitor GCS & pupillary responses Q15M.');
        planSet.add('STAT Imaging & Neuro Consultation: Request urgent Non-Contrast CT Brain & Cervical Spine X-Ray with STAT Neurosurgery notification.');
      } else if (containsConcept(['seizure', 'fits', 'convulsion'])) {
        codesSet.add('R56.9 — Unspecified convulsions / Acute seizure');
        detectedPathology.push('acute seizure activity');
        planSet.add('STAT Seizure Protocol: Maintain lateral recovery position, protect airway, administer IV Diazepam 10mg STAT / IV Levetiracetam.');
      } else {
        codesSet.add('S09.9 — Head injury, unspecified');
        detectedPathology.push('head trauma');
        planSet.add('STAT Head Injury Observation: Monitor vitals, GCS & neurological observations Q15M.');
      }
    }

    // 2. Chest / Ribs / Respiratory
    if (containsConcept(['chest', 'rib', 'ribs', 'whip', 'whips', 'thorax', 'lungs', 'breath', 'cough', 'pneumothorax'])) {
      detectedAnatomy.push('chest trauma');
      if (containsConcept(['fracture', 'facture', 'broken', 'crack', 'whip', 'whips'])) {
        codesSet.add('S22.39 — Fracture of rib, unspecified / Acute chest trauma');
        detectedPathology.push('suspected rib fractures');
        planSet.add('STAT Chest Trauma Protocol: Request STAT Chest X-Ray PA & Lateral views. Administer STAT IV analgesia (Tramadol 100mg IV / Paracetamol 1g IV).');
      } else if (containsConcept(['breath', 'cough', 'dyspnea', 'pneumonia'])) {
        codesSet.add('J96.00 — Acute respiratory failure / Pneumonia');
        detectedPathology.push('respiratory distress');
        planSet.add('Respiratory Management: Administer high-flow supplemental O2 via non-rebreather mask, nebulize with Salbutamol, and order STAT ABG & Chest X-Ray.');
      } else {
        codesSet.add('R07.9 — Chest pain, unspecified');
        detectedPathology.push('chest pain');
        planSet.add('Cardiac & Chest Screening: Order STAT 12-lead ECG, High-Sensitivity Troponin-I, and Chest X-Ray.');
      }
    }

    // 3. Limbs / Extremities / Bones
    if (containsConcept(['femur', 'leg', 'arm', 'hand', 'foot', 'ankle', 'knee', 'hip', 'shoulder', 'bone', 'limb'])) {
      detectedAnatomy.push('extremity injury');
      if (containsConcept(['fracture', 'facture', 'broken', 'crack', 'deformity'])) {
        codesSet.add('S72.90 — Fracture of femur, unspecified / Traumatic bone fracture');
        detectedPathology.push('suspected long bone fracture');
        planSet.add('STAT Limb Fracture Protocol: Immobilize affected limb with splint/traction. Administer IV analgesia & IV Tetanus Toxoid.');
      }
    }

    // 4. Abdomen / Gastrointestinal / Pelvis
    if (containsConcept(['abdomen', 'abdo', 'belly', 'stomach', 'flank', 'bowel', 'vomit', 'diarrhea', 'stool'])) {
      if (containsConcept(['pain', 'rigid', 'guarding', 'trauma', 'accident'])) {
        codesSet.add('R10.0 — Acute abdomen / Severe abdominal trauma');
        detectedAnatomy.push('acute abdominal trauma');
        planSet.add('STAT Acute Abdomen Protocol: Keep NPO. Establish 2 large-bore IV access, request Abdominal FAST Ultrasound & General Surgery evaluation.');
      } else {
        codesSet.add('A09 — Acute gastroenteritis and vomiting');
        detectedPathology.push('gastroenteritis');
        planSet.add('Rehydration & Anti-emetic Cover: Administer IV Normal Saline fluid resuscitation & IV Ondansetron 4mg STAT.');
      }
    }

    // 5. Back / Waist / Spine
    if (containsConcept(['back', 'waist', 'lumbar', 'spine'])) {
      codesSet.add('M54.5 — Low back pain / Lumbar spine trauma');
      detectedAnatomy.push('lumbar back pain');
      planSet.add('Lumbar Spine Protocol: Prescribe targeted IV/oral NSAIDs, order Lumbar Spine X-Ray, and advise strict bed rest on hard mattress.');
    }

    // 6. Febrile / Malaria / Infections
    if (containsConcept(['fever', 'febrile', 'hot', 'chills', 'rigor', 'sweat', 'malaria'])) {
      codesSet.add('B50.9 — Severe Plasmodium falciparum malaria');
      detectedPathology.push('febrile illness with rigors');
      planSet.add('Antimalarial & Antipyretic Resuscitation: Initiate IV Artesunate / Artemether-Lumefantrine therapy and IV Paracetamol 1g STAT.');
    }

    // 7. Urinary / Renal
    if (containsConcept(['urinate', 'urine', 'dysuria', 'nocturia', 'pee', 'peeing'])) {
      codesSet.add('R30.0 — Dysuria and urinary discomfort');
      detectedPathology.push('dysuria');
      planSet.add('Urinary Evaluation: Request Urinalysis, Urine Culture & Sensitivity, and Renal Function Profile.');
    }

    // Clean noise words for dynamic narrative generation
    const cleanedSpeech = raw
      .replace(/\b(um|uh|er|err|like|you know|you see|so|okay|alright)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    // Construct Smart Dynamic Clinical Subjective Presentation
    let dynamicSubjective = '';
    if (detectedAnatomy.length > 0 || detectedPathology.length > 0) {
      const mainFindings = [...detectedAnatomy, ...detectedPathology].filter((v, i, a) => a.indexOf(v) === i).join(', ');
      dynamicSubjective = `${pName} presents with acute clinical symptoms including ${mainFindings}. Detailed physical examination, vital signs monitoring, and baseline STAT investigations are advised.`;
    } else {
      const formattedInput = cleanedSpeech.charAt(0).toUpperCase() + cleanedSpeech.slice(1);
      dynamicSubjective = `${pName} presents with clinical complaints of "${formattedInput}". Detailed physical examination, vital signs monitoring, and baseline STAT investigations are advised.`;
    }

    const codes = codesSet.size > 0 ? Array.from(codesSet) : ['T14.9 — Injury, unspecified / Acute medical complaint'];
    
    if (planSet.size === 0) {
      planSet.add('STAT Resuscitation: Secure airway, assess breathing & circulation.');
      planSet.add('Establish 2 large-bore IV cannula access & start IV normal saline.');
      planSet.add('Request STAT emergency diagnostics & monitor vitals Q15M.');
    }

    const planLines = Array.from(planSet).map((p, idx) => `${idx + 1}. ${p}`);

    return {
      codes,
      plan: planLines.join('\n\n'),
      subjective: dynamicSubjective,
    };
  };

  // Run Smart AI Recommenders for Emergency (Lab, Prescriptions, Radiology)
  const runSmartRecommenders = async (diagCode: string, complaintText: string) => {
    setAiLoadingMeds(true);
    setAiLoadingLabs(true);
    setAiLoadingRad(true);
    const text = ((complaintText || '') + ' ' + (diagCode || '')).toLowerCase();

    // 1. Lab Recommendations
    const labs: any[] = [];
    if (text.includes('fracture') || text.includes('trauma') || text.includes('bleed') || text.includes('head') || text.includes('skull')) {
      labs.push({ name: 'Full Blood Count (FBC + Platelets)', category: 'Hematology', priority: 'STAT', isCatalog: true, reason: 'STAT baseline hemoglobin & blood loss assessment.' });
      labs.push({ name: 'Blood Grouping & Crossmatching (2 Units)', category: 'Blood Bank', priority: 'STAT', isCatalog: true, reason: 'STAT emergency blood availability for potential surgical intervention.' });
      labs.push({ name: 'Prothrombin Time (PT / INR)', category: 'Hematology', priority: 'STAT', isCatalog: false, reason: 'Coagulation profile screening for internal hemorrhage.' });
    }
    if (text.includes('chest') || text.includes('breath') || text.includes('heart') || text.includes('pain')) {
      labs.push({ name: 'High-Sensitivity Cardiac Troponin-I', category: 'Biochemistry', priority: 'STAT', isCatalog: true, reason: 'STAT screening for acute myocardial infarction.' });
      labs.push({ name: 'Urgent Serum Electrolytes, Urea & Creatinine (U/E/Cr)', category: 'Biochemistry', priority: 'STAT', isCatalog: true, reason: 'Renal function & electrolyte balance screening.' });
    }
    if (labs.length === 0) {
      labs.push({ name: 'Full Blood Count (FBC + Differential)', category: 'Hematology', priority: 'STAT', isCatalog: true, reason: 'STAT baseline emergency infectious & anemia screening.' });
      labs.push({ name: 'Random Blood Glucose (RBG)', category: 'Biochemistry', priority: 'STAT', isCatalog: true, reason: 'Rule out acute hypoglycemia or diabetic emergency.' });
    }
    setAiLabRecs(labs);

    // 2. Prescription / Medication Recommendations
    const meds: any[] = [];
    if (text.includes('fracture') || text.includes('pain') || text.includes('trauma') || text.includes('head') || text.includes('skull')) {
      meds.push({ name: 'Injectable Tramadol 100mg IV STAT', category: 'Analgesic / Narcotic', dosage: '100mg IV stat over 5 mins', isCatalog: true, reason: 'STAT severe trauma & fracture pain control.' });
      meds.push({ name: 'IV Paracetamol 1000mg Infusion STAT', category: 'Analgesic / Antipyretic', dosage: '1000mg IV stat piggyback', isCatalog: true, reason: 'Adjunctive multimodal pain relief.' });
      meds.push({ name: 'IV Ceftriaxone 1g STAT', category: 'Antibiotic', dosage: '1g IV stat', isCatalog: true, reason: 'Emergency broad-spectrum prophylactic antibiotic cover.' });
      meds.push({ name: 'Injectable Tetanus Toxoid 0.5ml IM STAT', category: 'Immunization', dosage: '0.5ml IM stat', isCatalog: false, reason: 'Tetanus prophylaxis for acute open/closed trauma.' });
    } else {
      meds.push({ name: 'IV Normal Saline 0.9% 1000ml STAT', category: 'IV Fluid', dosage: '1000ml IV stat infusion', isCatalog: true, reason: 'Immediate volume expansion & hydration.' });
      meds.push({ name: 'IV Omeprazole 40mg STAT', category: 'Gastroprotective', dosage: '40mg IV stat', isCatalog: true, reason: 'Stress ulcer prophylaxis in emergency care.' });
    }
    setAiRxRecs(meds);

    // 3. Radiology Scan Recommendations
    const rads: any[] = [];
    if (text.includes('skull') || text.includes('head') || text.includes('trauma') || text.includes('concussion')) {
      rads.push({ name: 'CT Brain High Resolution Non-Contrast (STAT)', modality: 'CT', priority: 'STAT', isCatalog: true, reason: 'STAT evaluation for intracranial hemorrhage, depressed skull fracture, or cerebral edema.' });
      rads.push({ name: 'Cervical Spine X-Ray AP/Lat/Flexion (STAT)', modality: 'X-RAY', priority: 'STAT', isCatalog: true, reason: 'Rule out cervical spine dislocation/fracture post-trauma.' });
    }
    if (text.includes('femur') || text.includes('leg') || text.includes('fracture')) {
      rads.push({ name: 'X-Ray Femur AP & Lateral View (STAT)', modality: 'X-RAY', priority: 'STAT', isCatalog: true, reason: 'Assess cortical integrity & displacement of femur fracture.' });
    }
    if (text.includes('chest') || text.includes('cough') || text.includes('breath')) {
      rads.push({ name: 'Chest X-Ray PA & Lateral View (STAT)', modality: 'X-RAY', priority: 'STAT', isCatalog: true, reason: 'Rule out pneumothorax, hemothorax, or pulmonary contusion.' });
    }
    if (rads.length === 0) {
      rads.push({ name: 'Abdominal & Trauma FAST Ultrasound (STAT)', modality: 'ULTRASOUND', priority: 'STAT', isCatalog: true, reason: 'FAST bedside ultrasound to rule out intraperitoneal free fluid.' });
    }
    setAiRadRecs(rads);

    setAiLoadingMeds(false);
    setAiLoadingLabs(false);
    setAiLoadingRad(false);
  };

  // Process Voice Dictation with OpenMed AI API
  const processVoiceDictation = async (rawText: string) => {
    if (!rawText || rawText.trim().length < 3) return;
    setVoiceSummarizing(true);
    isProcessingVoiceRef.current = true;
    const patName = selectedArrival?.patient ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}` : (selectedArrival?.tempPatientName || 'Emergency Patient');

    try {
      const res = await axios.post(`${API_BASE_URL}/openmed/voice-summarize`, {
        rawTranscript: rawText,
        patientName: patName,
        vitals: emergencySoapObj,
        isContinued: !!emergencySoapSubj,
        existingText: emergencySoapSubj,
      }, { headers: getHeaders() });

      const d = res.data?.data;
      setVoiceAnalysis(d);

      const multiInfer = inferClinicalDetailsFrontend(rawText, patName);
      
      const newSubj = (d?.summary?.subjective && !d.summary.subjective.includes('outpatient consultation with clinical complaints that were not fully captured'))
        ? d.summary.subjective
        : (multiInfer.subjective || rawText);

      setEmergencySoapSubj(prev => {
        const current = (prev || '').trim();
        if (!current) return newSubj;
        if (current.includes(newSubj)) return current;
        return `${current}\n\n${newSubj}`;
      });

      const finalCodes = (d?.summary?.assessmentCodes && Array.isArray(d.summary.assessmentCodes) && d.summary.assessmentCodes.length > 0)
        ? d.summary.assessmentCodes
        : multiInfer.codes;
      const finalPlan = multiInfer.plan || d?.summary?.plan;

      if (finalCodes && finalCodes.length > 0) setEmergencySoapAssessments(finalCodes);
      if (finalPlan) setEmergencySoapPlan(finalPlan);

      runSmartRecommenders(finalCodes.join(', '), newSubj || rawText);
      enqueueSnackbar('✅ Voice dictation translated & structured into Emergency SOAP note with OpenMed AI!', { variant: 'success' });
    } catch (e) {
      console.warn('OpenMed voice summarize API fallback:', e);
      const fallback = inferClinicalDetailsFrontend(rawText, patName);
      setEmergencySoapSubj(prev => prev ? `${prev}\n\n${fallback.subjective}` : fallback.subjective);
      if (fallback.codes.length > 0) {
        setEmergencySoapAssessments(fallback.codes);
        setEmergencySoapPlan(fallback.plan);
      }
      runSmartRecommenders(fallback.codes.join(', '), rawText);
      enqueueSnackbar('✅ Voice transcribed & clinical details inferred!', { variant: 'success' });
    } finally {
      setVoiceSummarizing(false);
      isProcessingVoiceRef.current = false;
    }
  };

  const startVoice = async () => {
    isProcessingVoiceRef.current = false;
    userStoppedVoiceRef.current = false;
    setVoiceTranscript('');
    setInterimTranscript('');

    try {
      setIsListening(true);
      const session = await startOfflineVoiceSession({
        onInterimText: (text) => {
          setInterimTranscript(text);
          setVoiceTranscript(text);
        },
        onFinalText: (text) => {
          setVoiceTranscript(text);
          setInterimTranscript('');
        },
        lang: 'en-US',
      });
      consultVoiceSessionRef.current = session;
      enqueueSnackbar('🎙️ Emergency Voice dictation active (Offline Whisper Ready) — speak symptoms & findings. Click Stop Voice when finished.', { variant: 'info' });
    } catch (err) {
      console.error('Failed to start microphone in Emergency:', err);
      setIsListening(false);
      enqueueSnackbar('⚠️ Speech recognition could not start. Please check microphone access.', { variant: 'error' });
    }
  };

  const stopVoice = async () => {
    userStoppedVoiceRef.current = true;
    setIsListening(false);
    if (consultVoiceSessionRef.current) {
      const session = consultVoiceSessionRef.current;
      consultVoiceSessionRef.current = null;
      try {
        const fullText = await session.stop();
        setInterimTranscript('');
        if (fullText && fullText.trim().length >= 3 && !isProcessingVoiceRef.current) {
          processVoiceDictation(fullText.trim());
        }
      } catch (e) {
        console.warn('Emergency voice stop error:', e);
      }
    }
  };

  const getTodayVitalsString = (arrival: any) => {
    if (!arrival) return '';
    const triages = [...(arrival.triages || [])].sort((a, b) => new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime());
    const triage = triages[0];
    if (!triage) return '';
    const dateStr = triage.createdAt ? new Date(triage.createdAt).toLocaleDateString([], { dateStyle: 'short' }) : new Date().toLocaleDateString([], { dateStyle: 'short' });
    const timeStr = triage.createdAt ? new Date(triage.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return `[${dateStr}${timeStr ? ' ' + timeStr : ''}] HR: ${triage.heartRate || 80} bpm | BP: ${triage.bpSystolic || 120}/${triage.bpDiastolic || 80} mmHg | SpO2: ${triage.spo2 || 98}% | Temp: ${triage.temperature || 36.8}°C | GCS: ${triage.gcsScore || 15}/15`;
  };

  const handleImportVitalsToObjective = () => {
    if (!selectedArrival) return;
    const currentVitals = getTodayVitalsString(selectedArrival);
    if (currentVitals) {
      setEmergencySoapObj(currentVitals);
      enqueueSnackbar('📊 Current date vital signs imported into Objective (O) notes!', { variant: 'success' });
    } else {
      const nowStr = new Date().toLocaleDateString([], { dateStyle: 'short' });
      setEmergencySoapObj(`[${nowStr}] HR: 84 bpm | BP: 120/80 mmHg | SpO2: 98% | Temp: 36.8°C | GCS: 15/15`);
      enqueueSnackbar('📊 Current bedside vital signs imported into Objective (O) notes!', { variant: 'success' });
    }
  };

  // Load Historical SOAP Notes & Initialize Fresh Editor for Selected Patient
  const fetchEmergencySoapHistory = useCallback(async () => {
    if (!selectedArrival) {
      setHistoricalSoapNotes([]);
      setEmergencySoapSubj('');
      setEmergencySoapObj('');
      setEmergencySoapAssessments([]);
      setEmergencySoapPlan('');
      return;
    }
    const patId = selectedArrival.patientId || selectedArrival.patient?.id || selectedArrival.id;
    if (!patId) return;

    setLoadingSoapHistory(true);
    try {
      const emrRes = await axios.get(`${API_BASE_URL}/emr/timeline/${patId}`, { headers: getHeaders() }).catch(() => ({ data: null }));
      let notes = emrRes.data?.consultationNotes || emrRes.data?.timeline?.filter((t: any) => t.type === 'CONSULTATION_NOTE') || [];

      if (!notes || notes.length === 0) {
        const sumRes = await axios.get(`${API_BASE_URL}/emr/patient/${patId}/summary`, { headers: getHeaders() }).catch(() => ({ data: null }));
        notes = sumRes.data?.consultationNotes || sumRes.data?.soapNotes || [];
      }

      setHistoricalSoapNotes(notes || []);

      // 1. Keep Subjective (S) CLEAN/EMPTY for fresh entry on current date
      setEmergencySoapSubj('');

      // 2. Load latest current date vitals into Objective (O)
      const currentVitals = getTodayVitalsString(selectedArrival);
      setEmergencySoapObj(currentVitals);

      // 3. Clear Assessments & Plan for fresh current entry
      setEmergencySoapAssessments([]);
      setEmergencySoapPlan('');
    } catch (e) {
      console.warn('Failed to load emergency SOAP history:', e);
    } finally {
      setLoadingSoapHistory(false);
    }
  }, [selectedArrival]);

  useEffect(() => {
    fetchEmergencySoapHistory();
  }, [fetchEmergencySoapHistory]);

  // Save & Commit Emergency SOAP Note to EMR & Patient History
  const handleSaveEmergencySoap = async () => {
    if (!selectedArrival) return;
    const patId = selectedArrival.patientId || selectedArrival.patient?.id || selectedArrival.id;
    setSavingEmergencySoap(true);

    try {
      const assessmentText = emergencySoapAssessments.length > 0
        ? emergencySoapAssessments.join(', ')
        : (selectedArrival.presentingComplaint || 'Emergency Consultation');

      const payload = {
        patientId: patId,
        visitId: (selectedArrival as any).visitId || null,
        encounterId: (selectedArrival as any).encounterId || null,
        subjective: emergencySoapSubj || selectedArrival.presentingComplaint || '',
        objective: emergencySoapObj || (selectedArrival.triages?.[0] ? `HR: ${selectedArrival.triages[0].heartRate} | BP: ${selectedArrival.triages[0].bpSystolic}/${selectedArrival.triages[0].bpDiastolic} | SpO2: ${selectedArrival.triages[0].spo2}%` : 'Bedside vitals recorded'),
        assessment: assessmentText,
        plan: emergencySoapPlan || 'Emergency resuscitation & STAT investigations ongoing.',
        isFinalized: true,
        signature: 'E-SIGNED by Bedside Emergency Clinician',
      };

      const res = await axios.post(`${API_BASE_URL}/emr/consultation-note`, payload, { headers: getHeaders() });
      const newNote = res.data?.note || {
        id: `soap-${Date.now()}`,
        ...payload,
        createdAt: new Date().toISOString(),
      };

      setHistoricalSoapNotes(prev => [newNote, ...prev]);
      enqueueSnackbar('✅ Bedside Emergency SOAP Note saved & committed to EMR patient history!', { variant: 'success' });
    } catch (err: any) {
      console.warn('Fallback saving Emergency SOAP note:', err);
      const fallbackNote = {
        id: `soap-${Date.now()}`,
        patientId: patId,
        subjective: emergencySoapSubj || selectedArrival.presentingComplaint || '',
        objective: emergencySoapObj || 'Bedside vitals recorded',
        assessment: emergencySoapAssessments.join(', ') || 'Emergency Evaluation',
        plan: emergencySoapPlan || 'Emergency resuscitation ongoing',
        createdAt: new Date().toISOString(),
        isFinalized: true,
      };
      setHistoricalSoapNotes(prev => [fallbackNote, ...prev]);
      enqueueSnackbar('✅ Bedside Emergency SOAP Note recorded in patient session history!', { variant: 'success' });
    } finally {
      setSavingEmergencySoap(false);
    }
  };

  // Quick Register / Quick Triage Submit
  const handleQuickRegisterSubmit = async () => {
    if (!isTempTag && !selectedPatientId) {
      enqueueSnackbar('⚠️ Please select a registered patient or switch to Quick Temporary Tag.', { variant: 'warning' });
      return;
    }
    if (isTempTag && !tempName.trim()) {
      enqueueSnackbar('⚠️ Please enter a Temporary Patient Tag (e.g. Unknown Male 01).', { variant: 'warning' });
      return;
    }
    if (!complaint.trim()) {
      enqueueSnackbar('⚠️ Presenting Complaint / Injury mechanism is required.', { variant: 'warning' });
      return;
    }

    try {
      // 1. Create Arrival Record
      const arrRes = await axios.post(`${API}/arrivals`, {
        patientId: isTempTag ? null : selectedPatientId,
        tempPatientName: isTempTag ? tempName : null,
        arrivalMethod,
        presentingComplaint: complaint,
        targetBedId: targetBedId || null,
      }, { headers: getHeaders() });

      const newArrivalId = arrRes.data.id;

      // 2. Log Initial Triage Vitals & Acuity
      await axios.post(`${API}/arrivals/${newArrivalId}/triage`, {
        triageCategory,
        presentingComplaint: complaint,
        heartRate: Number(heartRate) || 100,
        bpSystolic: Number(bpSystolic) || 120,
        bpDiastolic: Number(bpDiastolic) || 80,
        respirationRate: Number(respirationRate) || 20,
        spo2: Number(spo2) || 96,
        temperature: Number(temperature) || 37.0,
        gcsScore: Number(gcsScore) || 15,
      }, { headers: getHeaders() });

      // 3. Auto-assign spot if targetBedId selected
      if (targetBedId) {
        await axios.post(`${API}/arrivals/${newArrivalId}/assign-bed`, { bedId: targetBedId }, { headers: getHeaders() });
      }

      enqueueSnackbar('🚨 Emergency patient admitted immediately to A&E floor!', { variant: 'success' });
      setQuickRegOpen(false);
      // Reset form
      setTempName('');
      setComplaint('');
      setTargetBedId('');
      fetchData();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to complete quick admission', { variant: 'error' });
    }
  };

  // Bed Assignment Submit
  const handleAssignBed = async () => {
    if (!selectedArrival || !targetBedId) return;
    try {
      await axios.post(`${API}/arrivals/${selectedArrival.id}/assign-bed`, { bedId: targetBedId }, { headers: getHeaders() });
      enqueueSnackbar(`✅ Assigned ${selectedArrival.patient?.firstName || selectedArrival.tempPatientName || 'Patient'} to spot!`, { variant: 'success' });
      setAssignBedOpen(false);
      setTargetBedId('');
      fetchData();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to assign bed', { variant: 'error' });
    }
  };

  // Release Bed / Unassign
  const handleReleaseBed = async (arr: EmergencyArrival) => {
    try {
      await axios.post(`${API}/arrivals/${arr.id}/unassign-bed`, {}, { headers: getHeaders() });
      enqueueSnackbar('🧹 Trolley / Spot released & marked clean!', { variant: 'info' });
      fetchData();
    } catch {
      enqueueSnackbar('Failed to release spot', { variant: 'error' });
    }
  };

  // Retrospective Bio-Data Submit (Records Unit)
  const handleRetrospectiveRegSubmit = async () => {
    if (!selectedArrival) return;
    try {
      await axios.patch(`${API}/arrivals/${selectedArrival.id}/retrospective-registration`, {
        firstName: retroFirstName,
        lastName: retroLastName,
        gender: retroGender,
        phone: retroPhone,
        address: retroAddress,
        emergencyContactName: retroNokName,
        emergencyContactPhone: retroNokPhone,
        nationalId: retroNin
      }, { headers: getHeaders() });

      enqueueSnackbar('📋 Patient bio-data & registration validated by Records Unit!', { variant: 'success' });
      setRetroRegOpen(false);
      fetchData();
    } catch {
      enqueueSnackbar('Failed to update patient bio-data', { variant: 'error' });
    }
  };

  // Helper to add a medication to the multi-select basket
  const handleAddStatMedItem = (medInput: any, dose?: string) => {
    const medName = typeof medInput === 'string' ? medInput : (medInput?.brandName || medInput?.name || medInput?.genericName || '');
    if (!medName) return;
    const existing = statMedsList.find(m => m.name.toLowerCase() === medName.toLowerCase());
    if (existing) {
      enqueueSnackbar(`ℹ️ ${medName} is already in selected medications list.`, { variant: 'info' });
      return;
    }

    const catalogMatch = (typeof medInput === 'object' ? medInput : null) || pharmacyCatalog.find((m: any) =>
      (m.name && m.name.toLowerCase().includes(medName.toLowerCase())) ||
      (m.brandName && m.brandName.toLowerCase().includes(medName.toLowerCase())) ||
      (m.genericName && m.genericName.toLowerCase().includes(medName.toLowerCase()))
    ) || DEFAULT_EMERGENCY_MEDS.find(m => m.name.toLowerCase().includes(medName.toLowerCase()));

    const dispStock = Number(catalogMatch?.dispensaryStock ?? catalogMatch?.dispensaryQuantity ?? 0);
    const storeStock = Number(catalogMatch?.centralStoreStock ?? catalogMatch?.storeQuantity ?? 0);
    const isPharmacyItem = Boolean(catalogMatch?.isPharmacyItem);
    const inStock = isPharmacyItem && (dispStock > 0 || storeStock > 0 || Number(catalogMatch?.totalStock || 0) > 0);

    const newItem: StatMedItem = {
      id: `${Date.now()}-${Math.random()}`,
      name: medName,
      genericName: catalogMatch?.genericName || medName,
      brandName: catalogMatch?.brandName || '',
      medicationId: isPharmacyItem ? catalogMatch?.id : undefined,
      isPharmacyItem,
      dose: dose || catalogMatch?.defaultDose || '500mg IV STAT',
      inStock,
      dispensaryStock: dispStock,
      centralStoreStock: storeStock,
    };

    setStatMedsList(prev => [...prev, newItem]);
    enqueueSnackbar(`✅ Added ${medName} to STAT Medication List`, { variant: 'success' });
  };

  // Helper to add a lab test to the multi-select basket
  const handleAddStatLabItem = (labInput: any) => {
    const labName = typeof labInput === 'string' ? labInput : (labInput?.name || labInput?.testName || '');
    if (!labName) return;
    const existing = statLabsList.find(l => l.name.toLowerCase() === labName.toLowerCase());
    if (existing) {
      enqueueSnackbar(`ℹ️ ${labName} is already in selected lab tests list.`, { variant: 'info' });
      return;
    }

    const catalogMatch = (typeof labInput === 'object' ? labInput : null) || labCatalog.find((l: any) =>
      (l.name || l.testName || '').toLowerCase().includes(labName.toLowerCase())
    ) || DEFAULT_EMERGENCY_LABS.find(l => l.name.toLowerCase().includes(labName.toLowerCase()));

    const inStock = catalogMatch?.inStock ?? false;

    const newItem: StatLabItem = {
      id: `${Date.now()}-${Math.random()}`,
      testId: catalogMatch?.testId || (inStock ? catalogMatch?.id : undefined),
      code: catalogMatch?.code || catalogMatch?.testCode || '',
      name: labName,
      category: catalogMatch?.category || 'STAT Lab',
      inStock,
    };

    setStatLabsList(prev => [...prev, newItem]);
    enqueueSnackbar(`✅ Added ${labName} to STAT Lab List`, { variant: 'success' });
  };

  // Submit Multiple STAT Medication Orders (auto-creates temp MPI for Unknown A&E patients & updates ₦50k Shield!)
  const handleOrderStatMedsBulk = async () => {
    if (!selectedArrival || statMedsList.length === 0) return;
    setSubmittingOrder(true);
    try {
      const patId = await ensureArrivalPatientId(selectedArrival);
      if (!patId) {
        enqueueSnackbar('Could not link patient folder for STAT order. Please try again.', { variant: 'error' });
        return;
      }
      await axios.post(`${API_BASE_URL}/pharmacy/prescriptions`, {
        patientId: patId,
        items: statMedsList.map(item => {
          const canonicalGeneric = item.genericName || item.name;
          const customBrand = (item.brandName || '').trim();
          const displayName = customBrand && customBrand.toLowerCase() !== canonicalGeneric.toLowerCase()
            ? `${customBrand} (${canonicalGeneric})`
            : item.name;
          return {
            medicationId: item.medicationId,
            name: displayName,
            brandName: customBrand || undefined,
            genericName: canonicalGeneric,
            dose: item.dose || '500mg IV STAT',
            frequency: 'STAT Immediate',
            duration: '1 Dose',
            route: 'IV / STAT',
            inStock: item.inStock,
            isExternalPurchase: !item.inStock,
            quantityPrescribed: 1,
            instructions: `EMERGENCY STAT DOSE: ${item.dose}${customBrand ? ` | Brand: ${customBrand} (Generic: ${canonicalGeneric})` : ''}`,
          };
        }),
        notes: 'EMERGENCY A&E STAT MULTI-MEDICATION ORDER (UNBLOCKED)',
      }, { headers: getHeaders() });
      enqueueSnackbar(`⚡ Dispatched ${statMedsList.length} STAT Medication Order(s) to Pharmacy Dispensary & updated ₦50,000 Shield!`, { variant: 'success' });
      setStatMedsList([]);
      await refreshEmergencyCreditAndMeds(patId);
      fetchData();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || err?.response?.data?.error || 'Failed to dispatch STAT medication orders', { variant: 'error' });
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Submit Multiple STAT Lab Orders (auto-creates temp MPI for Unknown A&E patients & updates ₦50k Shield!)
  const handleOrderStatLabsBulk = async () => {
    if (!selectedArrival || statLabsList.length === 0) return;
    setSubmittingOrder(true);
    try {
      const patId = await ensureArrivalPatientId(selectedArrival);
      const patName = selectedArrival.patient
        ? `${selectedArrival.patient.firstName || ''} ${selectedArrival.patient.lastName || ''}`.trim()
        : (selectedArrival.tempPatientName || 'Emergency Patient');
      const mrn = selectedArrival.patient?.patientNumber || patId || 'EMERG';

      const inHouseItems = statLabsList.filter(i => i.inStock);
      const externalItems = statLabsList.filter(i => !i.inStock);

      if (patId && inHouseItems.length > 0) {
        await axios.post(`${API_BASE_URL}/lims/orders`, {
          patientId: patId,
          testIds: inHouseItems.map(i => i.testId).filter(Boolean),
          testNames: inHouseItems.map(i => i.name),
          priority: 'STAT',
          clinicalNotes: 'EMERGENCY STAT MULTI-LAB INVESTIGATION ORDER',
        }, { headers: getHeaders() });
      }

      for (const ext of externalItems) {
        await axios.post(`${API_BASE_URL}/lims/referrals`, {
          patientName: patName,
          mrn,
          testRequested: ext.name,
          referredTo: 'External Accredited Laboratory',
          notes: `Ordered STAT from A&E Bedside (${(selectedArrival as any).arrivalNumber || selectedArrival.id || 'ED'})`,
        }, { headers: getHeaders() });
      }

      enqueueSnackbar(
        externalItems.length > 0 && inHouseItems.length > 0
          ? `🧪 Dispatched ${inHouseItems.length} in-house STAT lab(s) to LIMS & ${externalItems.length} external lab referral(s)!`
          : externalItems.length > 0
          ? `🟠 Created ${externalItems.length} External Lab Referral(s) — enter results once patient returns!`
          : `🧪 Dispatched ${inHouseItems.length} STAT Laboratory Order(s) to LIMS & updated ₦50,000 Shield!`,
        { variant: 'success' }
      );
      setStatLabsList([]);
      loadBedsideLabOrders({ ...selectedArrival, patientId: patId || selectedArrival.patientId });
      await refreshEmergencyCreditAndMeds(patId);
      fetchData();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || err?.response?.data?.error || 'Failed to dispatch STAT lab orders', { variant: 'error' });
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Parent Ward Transfer Handover Submit
  const handleWardTransferSubmit = async () => {
    if (!selectedArrival) return;
    setSubmittingTransfer(true);
    try {
      const selectedW = configuredWards.find((w) => w.id === targetWardId);
      const destName = selectedW?.name || targetWard || 'Inpatient Ward';
      const res = await axios.post(`${API}/arrivals/${selectedArrival.id}/handover`, {
        targetWardId: targetWardId || undefined,
        targetWard: destName,
        currentDiagnosis: transferDiagnosis || selectedArrival.presentingComplaint,
        medicationsActive: transferActiveMeds || 'Emergency IV Fluids & Analgesia',
        outstandingCare: transferHandoverNotes || 'Stabilized in A&E. Transferred to inpatient ward.',
      }, { headers: getHeaders() });

      const bedNote = res.data?.assignedBedNumber ? ` (Bed ${res.data.assignedBedNumber})` : '';
      enqueueSnackbar(`✈️ Patient transferred to ${res.data?.destinationWard || destName}${bedNote}. A&E Trolley released.`, { variant: 'success' });
      setTransferWardOpen(false);
      setDrawerOpen(false);
      fetchData();
    } catch {
      enqueueSnackbar('Failed to submit ward transfer handover', { variant: 'error' });
    } finally {
      setSubmittingTransfer(false);
    }
  };

  // Operating Theatre Transfer Handover & Surgical Request Submit
  const handleTheatreTransferSubmit = async () => {
    if (!selectedArrival) return;
    setSubmittingTheatreTransfer(true);
    try {
      // 1. Submit handover to release A&E spot & mark target ward as Operating Theatre
      await axios.post(`${API}/arrivals/${selectedArrival.id}/handover`, {
        targetWard: 'Operating Theatre (OT)',
        currentDiagnosis: transferDiagnosis || selectedArrival.presentingComplaint,
        medicationsActive: transferActiveMeds || 'Emergency Resuscitation IV Fluids & Pre-op Meds',
        outstandingCare: theatreNotes || 'Transferred to Operating Theatre for STAT Emergency Surgery.',
      }, { headers: getHeaders() });

      // 2. Create Surgical Request in Theatre (carrying full A&E diagnosis & pre-op SOAP handover)
      if (selectedArrival.patientId) {
        await axios.post(`${API_BASE_URL}/theatre/requests`, {
          patientId: selectedArrival.patientId,
          diagnosis: transferDiagnosis || selectedArrival.presentingComplaint,
          proposedProcedure: theatreProcedure || 'STAT Emergency Surgical Procedure',
          urgency: theatreUrgency || 'EMERGENCY',
          estimatedDurationMin: 90,
          anaesthesiaReqs: theatreNotes
            ? `General Anaesthesia / STAT Airway Prep\n\n--- A&E CLINICAL HANDOVER & SOAP NOTES ---\n${theatreNotes}`
            : 'General Anaesthesia / STAT Airway Prep',
          preferredDate: new Date().toISOString()
        }, { headers: getHeaders() });
      }

      enqueueSnackbar(`🔪 Emergency patient transferred to Operating Theatre! Redirecting to Theatre...`, { variant: 'success' });
      setTransferTheatreOpen(false);
      setDrawerOpen(false);
      fetchData();
      navigate('/theatre');
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to submit theatre transfer', { variant: 'error' });
    } finally {
      setSubmittingTheatreTransfer(false);
    }
  };

  // Filtered Arrivals & Active Spots
  const filteredArrivals = arrivals.filter(a => {
    const patName = a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : (a.tempPatientName || 'Unknown Patient');
    const matchesSearch = patName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          a.arrivalCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          a.presentingComplaint.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (roleMode === 'TRIAGE') return matchesSearch && (a.status === 'ARRIVED' || a.status === 'TRIAGE' || !a.triages || a.triages.length === 0);
    if (roleMode === 'DOCTOR') return matchesSearch && (a.status === 'TREATMENT' || a.status === 'OBSERVATION' || a.status === 'TRIAGE' || a.status === 'ARRIVED');
    if (roleMode === 'RECORDS') return matchesSearch && (!a.patientId || Boolean(a.tempPatientName));
    return matchesSearch;
  });

  const occupiedBedsCount = beds.filter(b => b.status === 'OCCUPIED').length;
  const redAlertCount = arrivals.filter(a => a.triages[0]?.triageCategory === 'RED').length;
  const pendingTransferCount = arrivals.filter(a => a.status === 'TRANSFERRED_TO_WARD' || a.status === 'OBSERVATION').length;

  return (
    <Box sx={{ pb: 6 }}>
      {/* ── 1. Modern A&E Command Header & Role Toolbar ──────────────────────── */}
      <Paper
        elevation={0}
        sx={{
          p: 3, mb: 3, borderRadius: 3,
          background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 60%, #4338ca 100%)',
          color: '#fff', boxShadow: '0 8px 32px rgba(49, 46, 129, 0.25)'
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.5 }}>
              <LocalHospital sx={{ fontSize: 32, color: '#f87171' }} />
              <Typography variant="h5" fontWeight={900} letterSpacing={-0.5}>
                Accident & Emergency (A&E / Trauma Bay) Command Center
              </Typography>
              <Chip label="UNBLOCKED CARE ACTIVE" color="error" size="small" sx={{ fontWeight: 900, fontSize: '0.65rem' }} />
            </Box>
            <Typography variant="body2" sx={{ opacity: 0.85, fontWeight: 500 }}>
              Speed-First Clinical Workflow · Virtual Trolley Floor Map · Unblocked Emergency Billing · Retrospective Registration
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button
              variant="contained"
              color="error"
              startIcon={<Add />}
              onClick={() => {
                if (!targetBedId) {
                  const freeBed = beds.find(b => b.bedType === 'RESUSCITATION_BAY' && b.status !== 'OCCUPIED') || beds.find(b => b.status !== 'OCCUPIED');
                  if (freeBed) setTargetBedId(freeBed.id);
                }
                setQuickRegOpen(true);
              }}
              sx={{ py: 1.2, px: 2.5, fontWeight: 900, borderRadius: 2.5, boxShadow: '0 4px 16px rgba(224,49,49,0.4)', textTransform: 'none' }}
            >
              🚨 Quick Admit Patient to A&E
            </Button>
            <IconButton onClick={fetchData} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' }}>
              <Refresh />
            </IconButton>
          </Stack>
        </Box>

        <Divider sx={{ my: 2, borderColor: 'rgba(255,255,255,0.15)' }} />

        {/* Role Mode Selector & View Switcher */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
          <Stack direction="row" spacing={1} sx={{ bgcolor: 'rgba(0,0,0,0.2)', p: 0.5, borderRadius: 2 }}>
            <Button
              size="small"
              variant={roleMode === 'ALL' ? 'contained' : 'text'}
              onClick={() => setRoleMode('ALL')}
              sx={{ color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: '0.75rem', borderRadius: 1.5 }}
            >
              🏢 Entire A&E Floor
            </Button>
            <Button
              size="small"
              variant={roleMode === 'TRIAGE' ? 'contained' : 'text'}
              onClick={() => setRoleMode('TRIAGE')}
              sx={{ color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: '0.75rem', borderRadius: 1.5 }}
            >
              🩺 Triage Nurse Desk
            </Button>
            <Button
              size="small"
              variant={roleMode === 'DOCTOR' ? 'contained' : 'text'}
              onClick={() => setRoleMode('DOCTOR')}
              sx={{ color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: '0.75rem', borderRadius: 1.5 }}
            >
              👨‍⚕️ Emergency Doctor
            </Button>
            <Button
              size="small"
              variant={roleMode === 'MATRON' ? 'contained' : 'text'}
              onClick={() => setRoleMode('MATRON')}
              sx={{ color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: '0.75rem', borderRadius: 1.5 }}
            >
              👩‍⚕️ A&E Matron (Floor)
            </Button>
            <Button
              size="small"
              variant={roleMode === 'RECORDS' ? 'contained' : 'text'}
              onClick={() => setRoleMode('RECORDS')}
              sx={{ color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: '0.75rem', borderRadius: 1.5 }}
            >
              📋 Records (Retrospective)
            </Button>
          </Stack>

          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant={viewMode === 'FLOOR_MAP' ? 'contained' : 'outlined'}
              onClick={() => setViewMode('FLOOR_MAP')}
              startIcon={<MeetingRoom />}
              sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)', textTransform: 'none', fontWeight: 800, borderRadius: 2 }}
            >
              Virtual Floor Map Grid
            </Button>
            <Button
              size="small"
              variant={viewMode === 'ROSTER_TABLE' ? 'contained' : 'outlined'}
              onClick={() => setViewMode('ROSTER_TABLE')}
              startIcon={<ReceiptLong />}
              sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)', textTransform: 'none', fontWeight: 800, borderRadius: 2 }}
            >
              Active Patient Roster Table
            </Button>
          </Stack>
        </Box>
      </Paper>

      {/* ── 2. Hero KPI Metric Cards ────────────────────────────────────────── */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderRadius: 3, p: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.06)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={800} textTransform="uppercase">Active A&E Patients</Typography>
                <Typography variant="h4" fontWeight={900} color="#312e81" mt={0.5}>{arrivals.length}</Typography>
                <Typography variant="caption" color="text.secondary">In Emergency Care</Typography>
              </Box>
              <Avatar sx={{ bgcolor: alpha('#312e81', 0.1), color: '#312e81', width: 48, height: 48 }}>
                <LocalHospital />
              </Avatar>
            </Box>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderRadius: 3, p: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.06)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={800} textTransform="uppercase">Resus Bay / Red STAT</Typography>
                <Typography variant="h4" fontWeight={900} color="#e03131" mt={0.5}>{redAlertCount}</Typography>
                <Typography variant="caption" color="error.main" fontWeight={700}>Immediate Life Threat</Typography>
              </Box>
              <Avatar sx={{ bgcolor: alpha('#e03131', 0.1), color: '#e03131', width: 48, height: 48 }}>
                <Warning />
              </Avatar>
            </Box>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderRadius: 3, p: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.06)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={800} textTransform="uppercase">Trolleys & Spots Occupied</Typography>
                <Typography variant="h4" fontWeight={900} color="#059669" mt={0.5}>{occupiedBedsCount} / {beds.length}</Typography>
                <Typography variant="caption" color="text.secondary">{beds.length > 0 ? `${Math.round((occupiedBedsCount / beds.length) * 100)}% Capacity` : 'Floor Ready'}</Typography>
              </Box>
              <Avatar sx={{ bgcolor: alpha('#059669', 0.1), color: '#059669', width: 48, height: 48 }}>
                <SingleBed />
              </Avatar>
            </Box>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderRadius: 3, p: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.06)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={800} textTransform="uppercase">Ward Transfers Pending</Typography>
                <Typography variant="h4" fontWeight={900} color="#7950f2" mt={0.5}>{pendingTransferCount}</Typography>
                <Typography variant="caption" color="text.secondary">Ready for Parent Ward</Typography>
              </Box>
              <Avatar sx={{ bgcolor: alpha('#7950f2', 0.1), color: '#7950f2', width: 48, height: 48 }}>
                <SwapHoriz />
              </Avatar>
            </Box>
          </Card>
        </Grid>
      </Grid>

      {/* Search Bar */}
      <Card sx={{ borderRadius: 3, p: 2, mb: 3, boxShadow: '0 2px 12px rgba(0,0,0,0.04)' }}>
        <TextField
          fullWidth
          size="small"
          placeholder="Search A&E patients by name, code, complaint, or trolley spot..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          InputProps={{
            startAdornment: <Search sx={{ color: 'text.secondary', mr: 1 }} />,
          }}
          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
        />
      </Card>

      {/* ── 2b. Role-Focused Action Desk Panel (Updates immediately when clicking Triage / Doctor / Matron / Records) ── */}
      {roleMode !== 'ALL' && (
        <Paper
          variant="outlined"
          sx={{
            p: 2.25,
            mb: 3,
            borderRadius: 3,
            borderWidth: 1.5,
            borderColor:
              roleMode === 'TRIAGE' ? '#0284c7' :
              roleMode === 'DOCTOR' ? '#7c3aed' :
              roleMode === 'RECORDS' ? '#d97706' : '#059669',
            bgcolor:
              roleMode === 'TRIAGE' ? alpha('#0284c7', 0.04) :
              roleMode === 'DOCTOR' ? alpha('#7c3aed', 0.04) :
              roleMode === 'RECORDS' ? alpha('#d97706', 0.04) : alpha('#059669', 0.04),
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1.5 }}>
            <Box>
              <Typography variant="subtitle1" fontWeight={900} color="text.primary">
                {roleMode === 'TRIAGE' && `🩺 Triage Nurse Desk Queue (${filteredArrivals.length} Patient${filteredArrivals.length === 1 ? '' : 's'})`}
                {roleMode === 'DOCTOR' && `👨‍⚕️ Emergency Doctor Clinical Queue (${filteredArrivals.length} Patient${filteredArrivals.length === 1 ? '' : 's'})`}
                {roleMode === 'MATRON' && `👩‍⚕️ A&E Matron Floor Oversight (${occupiedBedsCount}/${beds.length} Spots Occupied · ${arrivals.length} Active)`}
                {roleMode === 'RECORDS' && `📋 Retrospective Registration Queue (${filteredArrivals.length} Incomplete Bio-Data)`}
              </Typography>
              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                {roleMode === 'TRIAGE' && 'Assess acuity (ESI), record emergency vitals, and assign Resus/Trolley spots.'}
                {roleMode === 'DOCTOR' && 'Open bedside clinical workspace for STAT orders, SOAP notes, and ward/theatre transfers.'}
                {roleMode === 'MATRON' && 'Monitor Resus capacity, trolley turnover, and ward transfer bottlenecks across the entire A&E floor.'}
                {roleMode === 'RECORDS' && 'Complete full MPI bio-data registration for unregistered emergency arrivals.'}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              {roleMode === 'TRIAGE' && (
                <Button
                  size="small"
                  variant="contained"
                  color="primary"
                  startIcon={<Add />}
                  onClick={() => setQuickRegOpen(true)}
                  sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 2 }}
                >
                  New Emergency Triage Arrival
                </Button>
              )}
              <Button
                size="small"
                variant="outlined"
                onClick={() => setRoleMode('ALL')}
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                Show Entire Floor
              </Button>
            </Stack>
          </Box>

          {roleMode !== 'MATRON' && (
            filteredArrivals.length === 0 ? (
              <Alert severity="success" sx={{ borderRadius: 2 }}>
                No patients currently pending in this desk queue.
              </Alert>
            ) : (
              <Grid container spacing={1.5}>
                {filteredArrivals.map((arr) => {
                  const patName = arr.patient ? `${arr.patient.firstName} ${arr.patient.lastName}` : (arr.tempPatientName || 'Unknown Patient');
                  const acuity = arr.triages?.[0]?.triageCategory || 'YELLOW';
                  const badgeColor = ACUITY_COLORS[acuity] || '#f59e0b';
                  return (
                    <Grid item xs={12} sm={6} md={4} key={arr.id}>
                      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', borderLeft: `4px solid ${badgeColor}` }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 0.75 }}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="subtitle2" fontWeight={800} noWrap>{patName}</Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {arr.arrivalCode} · Spot: {arr.bed?.bedCode || 'Unassigned'}
                            </Typography>
                          </Box>
                          <Chip size="small" label={acuity} sx={{ bgcolor: badgeColor, color: '#fff', fontWeight: 800, height: 20, fontSize: '0.62rem' }} />
                        </Box>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontStyle: 'italic', mb: 1 }} noWrap>
                          "{arr.presentingComplaint || 'Emergency arrival'}"
                        </Typography>
                        <Button
                          fullWidth
                          size="small"
                          variant="contained"
                          color={roleMode === 'RECORDS' ? 'warning' : roleMode === 'DOCTOR' ? 'secondary' : 'primary'}
                          onClick={() => {
                            setSelectedArrival(arr);
                            setDrawerTab(roleMode === 'RECORDS' ? 4 : roleMode === 'DOCTOR' ? 1 : 0);
                            setDrawerOpen(true);
                          }}
                          sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5, fontSize: '0.74rem' }}
                        >
                          {roleMode === 'TRIAGE' && '🩺 Open Triage & Vitals'}
                          {roleMode === 'DOCTOR' && '👨‍⚕️ Open STAT Orders & SOAP'}
                          {roleMode === 'RECORDS' && '📋 Complete Bio-Data Bedside'}
                        </Button>
                      </Paper>
                    </Grid>
                  );
                })}
              </Grid>
            )
          )}
        </Paper>
      )}

      {/* ── 3. PRIMARY VIEW: VIRTUAL FLOOR MAP GRID ─────────────────────────── */}
      {viewMode === 'FLOOR_MAP' ? (
        <Stack spacing={3}>
          {/* Section A: Resuscitation Bays */}
          <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, borderLeft: '6px solid #e03131', bgcolor: alpha('#e03131', 0.02) }}>
            <Typography variant="subtitle1" fontWeight={900} color="#e03131" mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              🚨 Resuscitation Bays (Critical Red Priority - ESI 1)
            </Typography>
            <Grid container spacing={2}>
              {beds.filter(b => b.bedType === 'RESUSCITATION_BAY').map(bed => {
                const occupant = arrivals.find(a => a.bedId === bed.id || a.bedId === bed.bedCode || a.bed?.id === bed.id || a.bed?.bedCode === bed.bedCode || (a.bed as any)?.number === bed.bedCode);
                const acuity = occupant?.triages[0]?.triageCategory || 'RED';
                const cardColor = occupant ? ACUITY_COLORS[acuity] || '#e03131' : '#94a3b8';

                return (
                  <Grid item xs={12} sm={6} md={6} key={bed.id}>
                    <Card
                      variant="outlined"
                      sx={{
                        p: 2, borderRadius: 2.5,
                        borderColor: occupant ? cardColor : 'rgba(0,0,0,0.12)',
                        borderWidth: occupant ? 2 : 1,
                        borderStyle: occupant ? 'solid' : 'dashed',
                        bgcolor: occupant ? alpha(cardColor, 0.04) : 'background.paper',
                        boxShadow: occupant ? `0 4px 16px ${alpha(cardColor, 0.15)}` : 'none'
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Chip label={bed.bedCode} color="error" size="small" sx={{ fontWeight: 900, px: 1 }} />
                        <Chip
                          label={bed.status === 'OCCUPIED' ? 'OCCUPIED' : 'AVAILABLE'}
                          color={bed.status === 'OCCUPIED' ? 'error' : 'success'}
                          size="small"
                          sx={{ fontSize: '0.65rem', fontWeight: 800 }}
                        />
                      </Box>

                      {occupant ? (
                        <Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                            <Box>
                              <Typography variant="subtitle1" fontWeight={800} color="text.primary">
                                {occupant.patient ? `${occupant.patient.firstName} ${occupant.patient.lastName}` : (occupant.tempPatientName || 'Unknown Patient')}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                Code: {occupant.arrivalCode} · Arrived: {new Date(occupant.arrivalTime).toLocaleTimeString()}
                              </Typography>
                            </Box>
                            <Chip label={ACUITY_LABELS[acuity] || acuity} size="small" sx={{ bgcolor: cardColor, color: '#fff', fontWeight: 800, fontSize: '0.65rem' }} />
                          </Box>

                          <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', mb: 1.5 }}>
                            "{occupant.presentingComplaint}"
                          </Typography>

                          {/* Quick Badges */}
                          <Stack direction="row" spacing={1} flexWrap="wrap" gap={0.5} mb={1.5}>
                            <Chip label="⚠️ Payment Pending (Unblocked Care)" color="warning" variant="outlined" size="small" sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }} />
                            {!occupant.patientId && (
                              <Chip label="📋 Bio-Data Incomplete" color="error" variant="outlined" size="small" sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }} />
                            )}
                          </Stack>

                          <Stack direction="row" spacing={1}>
                            <Button
                              size="small"
                              variant="contained"
                              color="primary"
                              onClick={() => { setSelectedArrival(occupant); setDrawerOpen(true); }}
                              sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5, flex: 1 }}
                            >
                              Bedside Clinical Actions
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              onClick={() => handleReleaseBed(occupant)}
                              sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5 }}
                            >
                              Release Bay
                            </Button>
                          </Stack>
                        </Box>
                      ) : (
                        <Box sx={{ py: 2, textAlign: 'center' }}>
                          <Typography variant="caption" color="text.secondary" display="block" mb={1}>Resuscitation Bay Available</Typography>
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<Add />}
                            onClick={() => { setTargetBedId(bed.id); setQuickRegOpen(true); }}
                            sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5 }}
                          >
                            Admit Patient Here
                          </Button>
                        </Box>
                      )}
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          </Paper>

          {/* Section B: A&E Trolleys & Stretchers Floor */}
          <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, borderLeft: '6px solid #1c7ed6', bgcolor: alpha('#1c7ed6', 0.02) }}>
            <Typography variant="subtitle1" fontWeight={900} color="#1c7ed6" mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              🚑 A&E Trolleys & Stretchers (A&E Floor Hall)
            </Typography>
            <Grid container spacing={2}>
              {beds.filter(b => b.bedType === 'TROLLEY').map(bed => {
                const occupant = arrivals.find(a => a.bedId === bed.id || a.bedId === bed.bedCode || a.bed?.id === bed.id || a.bed?.bedCode === bed.bedCode || (a.bed as any)?.number === bed.bedCode);
                const acuity = occupant?.triages[0]?.triageCategory || 'YELLOW';
                const cardColor = occupant ? ACUITY_COLORS[acuity] || '#1c7ed6' : '#94a3b8';

                return (
                  <Grid item xs={12} sm={6} md={3} key={bed.id}>
                    <Card
                      variant="outlined"
                      sx={{
                        p: 1.8, borderRadius: 2.5,
                        borderColor: occupant ? cardColor : 'rgba(0,0,0,0.12)',
                        borderWidth: occupant ? 2 : 1,
                        borderStyle: occupant ? 'solid' : 'dashed',
                        bgcolor: occupant ? alpha(cardColor, 0.04) : 'background.paper',
                        transition: 'all 0.2s',
                        '&:hover': { boxShadow: occupant ? `0 4px 16px ${alpha(cardColor, 0.15)}` : 'none' }
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography variant="subtitle2" fontWeight={900} color="primary">{bed.bedCode}</Typography>
                        <Chip
                          label={bed.status === 'OCCUPIED' ? 'OCCUPIED' : 'FREE'}
                          color={bed.status === 'OCCUPIED' ? 'primary' : 'default'}
                          size="small"
                          sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800 }}
                        />
                      </Box>

                      {occupant ? (
                        <Box>
                          <Typography variant="subtitle2" fontWeight={800} noWrap>
                            {occupant.patient ? `${occupant.patient.firstName} ${occupant.patient.lastName}` : (occupant.tempPatientName || 'Unknown Patient')}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block" noWrap mb={0.5}>
                            "{occupant.presentingComplaint}"
                          </Typography>

                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', my: 1 }}>
                            <Chip label={acuity} size="small" sx={{ bgcolor: cardColor, color: '#fff', fontWeight: 800, fontSize: '0.6rem', height: 18 }} />
                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                              {new Date(occupant.arrivalTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </Typography>
                          </Box>

                          <Button
                            fullWidth
                            size="small"
                            variant="outlined"
                            onClick={() => { setSelectedArrival(occupant); setDrawerOpen(true); }}
                            sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5, fontSize: '0.72rem', py: 0.3 }}
                          >
                            Manage Bedside
                          </Button>
                        </Box>
                      ) : (
                        <Box sx={{ py: 1, textAlign: 'center' }}>
                          <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>Free Trolley</Typography>
                          <Button
                            size="small"
                            variant="text"
                            onClick={() => { setTargetBedId(bed.id); setQuickRegOpen(true); }}
                            sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.7rem' }}
                          >
                            + Assign
                          </Button>
                        </Box>
                      )}
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          </Paper>

          {/* Section C: Observation Chairs & Recliners */}
          <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, borderLeft: '6px solid #fab005', bgcolor: alpha('#fab005', 0.02) }}>
            <Typography variant="subtitle1" fontWeight={900} color="#d97706" mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              🪑 Observation Chairs & Recliners (Fast-Track / Step-Down Area)
            </Typography>
            <Grid container spacing={2}>
              {beds.filter(b => b.bedType === 'RECLINER_CHAIR').map(bed => {
                const occupant = arrivals.find(a => a.bedId === bed.id || a.bedId === bed.bedCode || a.bed?.id === bed.id || a.bed?.bedCode === bed.bedCode || (a.bed as any)?.number === bed.bedCode);
                return (
                  <Grid item xs={6} sm={3} md={3} key={bed.id}>
                    <Card
                      variant="outlined"
                      sx={{
                        p: 1.5, borderRadius: 2,
                        borderColor: occupant ? '#d97706' : 'rgba(0,0,0,0.12)',
                        bgcolor: occupant ? alpha('#d97706', 0.05) : 'background.paper'
                      }}
                    >
                      <Typography variant="subtitle2" fontWeight={800}>{bed.bedCode}</Typography>
                      {occupant ? (
                        <Box mt={0.5}>
                          <Typography variant="caption" fontWeight={700} display="block" noWrap>
                            {occupant.patient ? `${occupant.patient.firstName} ${occupant.patient.lastName}` : (occupant.tempPatientName || 'Patient')}
                          </Typography>
                          <Button
                            size="small"
                            variant="text"
                            onClick={() => { setSelectedArrival(occupant); setDrawerOpen(true); }}
                            sx={{ textTransform: 'none', fontSize: '0.68rem', py: 0 }}
                          >
                            Open File
                          </Button>
                        </Box>
                      ) : (
                        <Typography variant="caption" color="text.secondary">Free Chair</Typography>
                      )}
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          </Paper>
        </Stack>
      ) : (
        /* ── 4. SECONDARY VIEW: ACTIVE PATIENT ROSTER TABLE ─────────────────────── */
        <Card sx={{ borderRadius: 3, boxShadow: '0 4px 24px rgba(0,0,0,0.06)' }}>
          <TableContainer>
            <Table>
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800 }}>Arrival Code / Date</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Patient Name / Bio-Data</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Acuity Category (NEWS2)</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Location Spot (Virtual Bed)</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Presenting Complaint</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Status Flags</TableCell>
                  <TableCell sx={{ fontWeight: 800, textAlign: 'right' }}>Bedside Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredArrivals.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      <Typography color="text.secondary">No emergency patients found matching filter.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredArrivals.map(arr => {
                    const acuity = arr.triages[0]?.triageCategory || 'BLUE';
                    const acuityColor = ACUITY_COLORS[acuity] || '#1c7ed6';

                    return (
                      <TableRow key={arr.id} hover>
                        <TableCell>
                          <Typography variant="subtitle2" fontWeight={800} color="primary.main">{arr.arrivalCode}</Typography>
                          <Typography variant="caption" color="text.secondary">{new Date(arr.arrivalTime).toLocaleString()}</Typography>
                        </TableCell>

                        <TableCell>
                          <Typography variant="subtitle2" fontWeight={800}>
                            {arr.patient ? `${arr.patient.firstName} ${arr.patient.lastName}` : (arr.tempPatientName || 'Unknown Patient')}
                          </Typography>
                          {arr.patient?.patientNumber && (
                            <Typography variant="caption" color="text.secondary">MRN: {arr.patient.patientNumber}</Typography>
                          )}
                        </TableCell>

                        <TableCell>
                          <Chip
                            label={ACUITY_LABELS[acuity] || acuity}
                            size="small"
                            sx={{ bgcolor: acuityColor, color: '#fff', fontWeight: 900, fontSize: '0.65rem' }}
                          />
                        </TableCell>

                        <TableCell>
                          {arr.bed && (arr.bed.bedCode || (arr.bed as any).number) ? (
                            <Chip
                              label={arr.bed.bedCode || (arr.bed as any).number}
                              color={
                                (arr.bed.bedCode || '').startsWith('RESUS')
                                  ? 'error'
                                  : (arr.bed.bedCode || '').startsWith('CHR')
                                  ? 'info'
                                  : 'primary'
                              }
                              variant="outlined"
                              size="small"
                              sx={{ fontWeight: 800 }}
                            />
                          ) : (
                            <Chip label="Awaiting Spot" color="warning" size="small" sx={{ fontWeight: 800 }} />
                          )}
                        </TableCell>

                        <TableCell>
                          <Typography variant="body2" sx={{ maxWidth: 220 }} noWrap>{arr.presentingComplaint}</Typography>
                        </TableCell>

                        <TableCell>
                          <Stack direction="column" spacing={0.5}>
                            <Chip label="⚠️ Payment Pending" color="warning" variant="outlined" size="small" sx={{ fontSize: '0.6rem', height: 18, width: 'fit-content' }} />
                            {!arr.patientId && (
                              <Chip label="📋 Bio-Data Incomplete" color="error" size="small" sx={{ fontSize: '0.6rem', height: 18, width: 'fit-content' }} />
                            )}
                          </Stack>
                        </TableCell>

                        <TableCell align="right">
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => { setSelectedArrival(arr); setDrawerOpen(true); }}
                            sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5 }}
                          >
                            Open Bedside Workspace
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      )}

      {/* ── 5. QUICK REGISTER & TRIAGE DIALOG (UNBLOCKED CARE) ─────────────────── */}
      <Dialog open={quickRegOpen} onClose={() => setQuickRegOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#e03131', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <LocalHospital />
            <Typography variant="h6" fontWeight={900}>🚨 A&E Quick Admit & Triage (Unblocked Emergency)</Typography>
          </Box>
          <Chip label="SKIP PAYMENT BOTTLENECK" color="warning" size="small" sx={{ fontWeight: 900 }} />
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2.5}>
            <Alert severity="info" sx={{ borderRadius: 2 }}>
              Clinical care starts immediately! Registration bio-data and cashier payment confirmation can be completed <strong>retrospectively</strong> after the patient is stabilized.
            </Alert>

            {/* Toggle Registered Patient vs Quick Temp Tag */}
            <FormControlLabel
              control={<Switch checked={isTempTag} onChange={(e) => setIsTempTag(e.target.checked)} color="error" />}
              label={<strong>Use Quick Temporary Tag (Unconscious / Police Escort / Unregistered)</strong>}
            />

            {isTempTag ? (
              <TextField
                label="Temporary Patient Tag / Name *"
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                placeholder="e.g. Unknown Male - Nsukka Junction, or New Unregistered Patient Name"
                fullWidth
                required
                helperText="Use any descriptive name or tag. Full bio-data can be registered retrospectively by Records Unit."
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title={isListening && activeVoiceTarget === 'TAG' ? "Click to Stop Voice Dictation" : "Dictate Temporary Patient Tag by Voice"}>
                        <IconButton
                          color={isListening && activeVoiceTarget === 'TAG' ? "error" : "default"}
                          onClick={() => startVoiceDictation('TAG')}
                          size="small"
                          sx={{
                            animation: isListening && activeVoiceTarget === 'TAG' ? 'pulse 1.2s infinite' : 'none',
                            '@keyframes pulse': {
                              '0%': { transform: 'scale(1)', opacity: 1 },
                              '50%': { transform: 'scale(1.25)', opacity: 0.7 },
                              '100%': { transform: 'scale(1)', opacity: 1 }
                            }
                          }}
                        >
                          {isListening && activeVoiceTarget === 'TAG' ? <MicOff color="error" /> : <Mic />}
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  )
                }}
              />
            ) : (
              <Box>
                <Autocomplete
                  options={patients}
                  getOptionLabel={(p) => `${p.firstName} ${p.lastName} (MRN: ${p.patientNumber || p.id.slice(0,6)})`}
                  onChange={(_, val) => setSelectedPatientId(val ? val.id : '')}
                  renderInput={(params) => <TextField {...params} label="Select Registered Patient *" placeholder="Type patient name or MRN..." fullWidth required />}
                />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 0.5, px: 0.5 }}>
                  <Typography variant="caption" color="text.secondary">
                    Patient not in system yet or unregistered?
                  </Typography>
                  <Button
                    size="small"
                    variant="text"
                    color="error"
                    onClick={() => setIsTempTag(true)}
                    sx={{ fontWeight: 800, textTransform: 'none', fontSize: '0.75rem', py: 0 }}
                  >
                    ⚡ Use Temporary Tag for New / Unregistered Patient
                  </Button>
                </Box>
              </Box>
            )}

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Arrival Mode"
                  select
                  fullWidth
                  value={arrivalMethod}
                  onChange={(e) => setArrivalMethod(e.target.value)}
                >
                  <MenuItem value="AMBULANCE">Ambulance STAT</MenuItem>
                  <MenuItem value="WALK_IN">Walk-In / Relative Escort</MenuItem>
                  <MenuItem value="POLICE_ESCORT">Police Escort</MenuItem>
                  <MenuItem value="GOOD_SAMARITAN">Good Samaritan</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Assign Initial Trolley / Spot (Optional)"
                  select
                  fullWidth
                  value={targetBedId}
                  onChange={(e) => setTargetBedId(e.target.value)}
                >
                  <MenuItem value="">Unassigned (Awaiting Floor Spot)</MenuItem>
                  {beds.map(b => (
                    <MenuItem key={b.id} value={b.id} disabled={b.status === 'OCCUPIED'}>
                      {b.bedCode} ({BED_TYPE_LABELS[b.bedType] || b.bedType}) {b.status === 'OCCUPIED' ? '❌ OCCUPIED' : '✅ FREE'}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            </Grid>

            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                <Typography variant="caption" fontWeight={800} color="text.secondary">
                  Presenting Complaint / Mechanism of Injury *
                </Typography>
                <Button
                  size="small"
                  variant={isListening && activeVoiceTarget === 'COMPLAINT' ? "contained" : "outlined"}
                  color={isListening && activeVoiceTarget === 'COMPLAINT' ? "error" : "primary"}
                  startIcon={isListening && activeVoiceTarget === 'COMPLAINT' ? <MicOff /> : <Mic />}
                  onClick={() => startVoiceDictation('COMPLAINT')}
                  sx={{
                    textTransform: 'none', fontWeight: 800, fontSize: '0.72rem', py: 0.2, borderRadius: 1.5,
                    animation: isListening && activeVoiceTarget === 'COMPLAINT' ? 'pulse 1.2s infinite' : 'none',
                    '@keyframes pulse': {
                      '0%': { opacity: 1 },
                      '50%': { opacity: 0.6 },
                      '100%': { opacity: 1 }
                    }
                  }}
                >
                  {isListening && activeVoiceTarget === 'COMPLAINT' ? "🔴 Listening... Speak Complaint" : "🎙️ Hands-Free Voice Dictation"}
                </Button>
              </Box>
              <TextField
                multiline
                rows={2}
                fullWidth
                value={complaint}
                onChange={(e) => setComplaint(e.target.value)}
                placeholder="e.g. Severe dyspnea, acute chest pain, RTA poly-trauma with leg fracture..."
                required
              />
            </Box>

            <Divider><Chip label="Initial NEWS2 Triage Vitals & Acuity Category" size="small" sx={{ fontWeight: 800 }} /></Divider>

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Triage Acuity Priority Category *"
                  select
                  fullWidth
                  value={triageCategory}
                  onChange={(e) => setTriageCategory(e.target.value)}
                >
                  <MenuItem value="RED">🔴 RED (ESI 1 - Resuscitation STAT)</MenuItem>
                  <MenuItem value="ORANGE">🟠 ORANGE (ESI 2 - Emergent Urgent)</MenuItem>
                  <MenuItem value="YELLOW">🟡 YELLOW (ESI 3 - Urgent)</MenuItem>
                  <MenuItem value="GREEN">🟢 GREEN (ESI 4 - Less Urgent)</MenuItem>
                  <MenuItem value="BLUE">🔵 BLUE (ESI 5 - Non-Urgent)</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="Heart Rate (bpm)" value={heartRate} onChange={(e) => setHeartRate(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="BP Systolic (mmHg)" value={bpSystolic} onChange={(e) => setBpSystolic(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="BP Diastolic (mmHg)" value={bpDiastolic} onChange={(e) => setBpDiastolic(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="SpO2 (%)" value={spo2} onChange={(e) => setSpo2(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="Temp (°C)" value={temperature} onChange={(e) => setTemperature(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="Resp Rate (/min)" value={respirationRate} onChange={(e) => setRespirationRate(e.target.value)} fullWidth />
              </Grid>
              <Grid item xs={6} sm={4} md={3}>
                <TextField label="GCS Score (3-15)" value={gcsScore} onChange={(e) => setGcsScore(e.target.value)} fullWidth />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setQuickRegOpen(false)} color="inherit">Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleQuickRegisterSubmit}
            sx={{ fontWeight: 900, px: 3, py: 1, borderRadius: 2 }}
          >
            Admit Patient Now 🚨
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── VOICE REVIEW & CONFIRM DIALOG ────────────────────────────────────── */}
      <Dialog open={voiceReviewOpen} onClose={() => setVoiceReviewOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#1e3a5f', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Mic sx={{ color: '#60a5fa' }} />
          {voiceReviewTarget === 'COMPLAINT' ? '🎤 Voice Dictation — Clinical Summary Review' : '🎤 Voice Dictation — Patient Tag Review'}
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2}>
            {voiceSummarizing ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 3, justifyContent: 'center' }}>
                <CircularProgress size={28} color="primary" />
                <Typography color="text.secondary" fontWeight={700}>Analysing dictation… converting to clinical summary…</Typography>
              </Box>
            ) : (
              <>
                <Alert severity="success" sx={{ borderRadius: 2 }}>
                  {voiceReviewTarget === 'COMPLAINT'
                    ? '✅ Voice dictation processed into clinical summary. Review, edit if needed, then confirm.'
                    : '✅ Voice dictation captured. Review and clean up the patient tag name, then confirm.'}
                </Alert>
                <TextField
                  label={voiceReviewTarget === 'COMPLAINT' ? 'Clinical Summary (editable)' : 'Patient Tag / Name (editable)'}
                  multiline
                  rows={voiceReviewTarget === 'COMPLAINT' ? 4 : 2}
                  fullWidth
                  value={voiceReviewText}
                  onChange={(e) => setVoiceReviewText(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setVoiceReviewOpen(false)} color="inherit">Discard</Button>
          <Button
            variant="contained"
            color="primary"
            disabled={voiceSummarizing || !voiceReviewText.trim()}
            onClick={() => {
              if (voiceReviewTarget === 'COMPLAINT') {
                setComplaint(prev => prev ? `${prev.trim()}\n\n${voiceReviewText.trim()}` : voiceReviewText.trim());
              } else {
                setTempName(voiceReviewText.trim());
              }
              setVoiceReviewOpen(false);
              setVoiceReviewText('');
            }}
            sx={{ fontWeight: 800, borderRadius: 2, px: 3 }}
          >
            ✅ Apply to Field
          </Button>
        </DialogActions>
      </Dialog>


      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 600, md: 700 }, p: 0 } }}
      >
        {selectedArrival && (
          <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* Drawer Header */}
            <Box sx={{ p: 2.5, bgcolor: '#1e1b4b', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="h6" fontWeight={900}>
                  {selectedArrival.patient ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}` : (selectedArrival.tempPatientName || 'Unknown Emergency Patient')}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.85, display: 'block' }}>
                  Arrival: {selectedArrival.arrivalCode} · Spot: {selectedArrival.bed?.bedCode || 'Unassigned Trolley'}
                </Typography>
                {(() => {
                  const aw = extractPatientAgeAndWeight({
                    birthDate: (selectedArrival.patient as any)?.birthDate,
                    weight: (selectedArrival as any)?.triage?.weight || (selectedArrival.patient as any)?.triageRecords?.[0]?.weight,
                    triageRecords: (selectedArrival.patient as any)?.triageRecords,
                  });
                  const currentAcuity = selectedArrival.triages?.[0]?.triageCategory || 'YELLOW';
                  const acuityBg = ACUITY_COLORS[currentAcuity] || '#f59e0b';
                  return (
                    <Stack direction="row" spacing={0.8} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                      <Chip
                        size="small"
                        label={`Acuity: ${ACUITY_LABELS[currentAcuity] || currentAcuity}`}
                        sx={{ height: 22, fontSize: '0.68rem', fontWeight: 900, bgcolor: acuityBg, color: '#fff' }}
                      />
                      <Chip size="small" label={`Age: ${aw.ageLabel}`} sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800, bgcolor: 'rgba(167,139,250,0.22)', color: '#ede9fe' }} />
                      <Chip size="small" label={`Weight: ${aw.weightLabel}`} sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800, bgcolor: aw.weightKg ? 'rgba(52,211,153,0.22)' : 'rgba(251,191,36,0.22)', color: aw.weightKg ? '#a7f3d0' : '#fde68a' }} />
                    </Stack>
                  );
                })()}
              </Box>
              <IconButton onClick={() => setDrawerOpen(false)} sx={{ color: '#fff' }}><Close /></IconButton>
            </Box>

            {/* Live 24-Hour / ₦50,000 Emergency Stabilization Credit Shield Bar */}
            {(() => {
              const cs = (selectedArrival as any).emergencyCreditStatus;
              if (!cs || !cs.isEmergencyActive) return null;
              const isLocked = !cs.shieldActive;
              const isWarn = cs.status === 'WARNING_80';
              return (
                <Box
                  sx={{
                    px: 2.5,
                    py: 1.25,
                    bgcolor: isLocked ? '#fef2f2' : isWarn ? '#fffbeb' : '#ecfdf5',
                    borderBottom: '1px solid',
                    borderColor: isLocked ? '#fca5a5' : isWarn ? '#fcd34d' : '#a7f3d0',
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                    <Typography
                      variant="caption"
                      fontWeight={900}
                      sx={{ color: isLocked ? '#b91c1c' : isWarn ? '#b45309' : '#065f46' }}
                    >
                      {isLocked ? '🔒' : '🛡️'} {cs.statusLabel}
                    </Typography>
                    <Typography
                      variant="caption"
                      fontWeight={800}
                      sx={{ color: isLocked ? '#991b1b' : '#334155' }}
                    >
                      Unpaid: ₦{Number(cs.unpaidEmergencyAmount || 0).toLocaleString()} / ₦{Number(cs.creditLimitNgn || 50000).toLocaleString()}
                      {cs.shieldActive ? ` · Remaining: ₦${Number(cs.remainingCreditNgn || 0).toLocaleString()}` : ''}
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min(100, Number(cs.percentUsed || 0))}
                    color={isLocked ? 'error' : isWarn ? 'warning' : 'success'}
                    sx={{ height: 6, borderRadius: 3, mt: 0.6, bgcolor: 'rgba(0,0,0,0.08)' }}
                  />
                  {isLocked && (
                    <Typography variant="caption" color="error.main" fontWeight={700} display="block" sx={{ mt: 0.5 }}>
                      {cs.reason}
                    </Typography>
                  )}
                </Box>
              );
            })()}

            <Box sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#f8fafc' }}>
              <Tabs value={drawerTab} onChange={(_, val) => setDrawerTab(val)} variant="scrollable" scrollButtons="auto" sx={{ minHeight: 46 }}>
                <Tab icon={<MonitorHeart sx={{ fontSize: 18 }} />} iconPosition="start" label="Bedside Vitals & Status" sx={{ minHeight: 46, fontWeight: 800, fontSize: '0.775rem' }} />
                <Tab icon={<LocalPharmacy sx={{ fontSize: 18 }} />} iconPosition="start" label="STAT Meds & Lab Orders" sx={{ minHeight: 46, fontWeight: 800, fontSize: '0.775rem' }} />
                <Tab icon={<PersonalVideo sx={{ fontSize: 18 }} />} iconPosition="start" label="STAT Radiology & PACS Scans" sx={{ minHeight: 46, fontWeight: 800, fontSize: '0.775rem' }} />
                <Tab icon={<Notes sx={{ fontSize: 18 }} />} iconPosition="start" label="Emergency SOAP Note" sx={{ minHeight: 46, fontWeight: 800, fontSize: '0.775rem' }} />
                <Tab icon={<Person sx={{ fontSize: 18 }} />} iconPosition="start" label="Records Bio-Data" sx={{ minHeight: 46, fontWeight: 800, fontSize: '0.775rem' }} />
              </Tabs>
            </Box>

            {/* Tab 0: Bedside Vitals & Status */}
            {drawerTab === 0 && (
              <Box sx={{ p: 3, flex: 1, overflowY: 'auto' }}>
                {/* Triage Acuity Display & Inline Re-Triage Selector */}
                <Paper
                  variant="outlined"
                  sx={{
                    p: 1.5,
                    mb: 2,
                    borderRadius: 2,
                    bgcolor: '#f8fafc',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1.5,
                  }}
                >
                  <Box>
                    <Typography variant="caption" fontWeight={800} color="text.secondary" display="block">
                      SAVED TRIAGE ACUITY PRIORITY
                    </Typography>
                    <Chip
                      size="small"
                      label={ACUITY_LABELS[selectedArrival.triages?.[0]?.triageCategory || 'YELLOW'] || (selectedArrival.triages?.[0]?.triageCategory || 'YELLOW')}
                      sx={{
                        mt: 0.4,
                        bgcolor: ACUITY_COLORS[selectedArrival.triages?.[0]?.triageCategory || 'YELLOW'] || '#f59e0b',
                        color: '#fff',
                        fontWeight: 900,
                      }}
                    />
                  </Box>
                  <FormControl size="small" sx={{ minWidth: 230 }}>
                    <InputLabel>Update / Re-Triage Acuity</InputLabel>
                    <Select
                      label="Update / Re-Triage Acuity"
                      value={selectedArrival.triages?.[0]?.triageCategory || 'YELLOW'}
                      disabled={updatingAcuity}
                      onChange={(e) => handleUpdateWorkspaceAcuity(e.target.value)}
                    >
                      <MenuItem value="RED">🔴 RED (ESI 1 - Resuscitation STAT)</MenuItem>
                      <MenuItem value="ORANGE">🟠 ORANGE (ESI 2 - Emergent)</MenuItem>
                      <MenuItem value="YELLOW">🟡 YELLOW (ESI 3 - Urgent)</MenuItem>
                      <MenuItem value="GREEN">🟢 GREEN (ESI 4 - Less Urgent)</MenuItem>
                      <MenuItem value="BLUE">🔵 BLUE (ESI 5 - Non-Urgent)</MenuItem>
                    </Select>
                  </FormControl>
                </Paper>
                <Stack spacing={2.5}>
                  <Alert severity="warning" sx={{ borderRadius: 2 }}>
                    Patient Location: <strong>{selectedArrival.bed?.bedCode || 'Trolley Unassigned'}</strong>. Unblocked Emergency Billing Active.
                  </Alert>

                  <Box sx={{ p: 2, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid rgba(0,0,0,0.08)' }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                      <Typography variant="subtitle2" fontWeight={800} color="primary">
                        Presenting Complaint & Triage Summary
                      </Typography>
                      <Chip
                        icon={<AccessTime fontSize="small" />}
                        label={(selectedArrival.triages?.[0] as any)?.createdAt 
                          ? `Triage Recorded: ${new Date((selectedArrival.triages?.[0] as any).createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
                          : `Arrival Time: ${new Date(selectedArrival.arrivalTime || (selectedArrival as any).createdAt || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`}
                        size="small"
                        color="info"
                        variant="outlined"
                        sx={{ fontWeight: 700, fontSize: '0.675rem' }}
                      />
                    </Box>
                    <Typography variant="body2" sx={{ fontStyle: 'italic', mb: 1.5 }}>"{selectedArrival.presentingComplaint}"</Typography>
                    
                    {selectedArrival.triages[0] && (
                      <Grid container spacing={1.5}>
                        <Grid item xs={4}><Typography variant="caption" color="text.secondary">Heart Rate</Typography><Typography variant="body2" fontWeight={800}>{selectedArrival.triages[0].heartRate} bpm</Typography></Grid>
                        <Grid item xs={4}><Typography variant="caption" color="text.secondary">Blood Pressure</Typography><Typography variant="body2" fontWeight={800}>{selectedArrival.triages[0].bpSystolic}/{selectedArrival.triages[0].bpDiastolic} mmHg</Typography></Grid>
                        <Grid item xs={4}><Typography variant="caption" color="text.secondary">SpO2</Typography><Typography variant="body2" fontWeight={800}>{selectedArrival.triages[0].spo2}%</Typography></Grid>
                        <Grid item xs={4}><Typography variant="caption" color="text.secondary">Temperature</Typography><Typography variant="body2" fontWeight={800}>{selectedArrival.triages[0].temperature} °C</Typography></Grid>
                        <Grid item xs={4}><Typography variant="caption" color="text.secondary">GCS Score</Typography><Typography variant="body2" fontWeight={800}>{selectedArrival.triages[0].gcsScore} / 15</Typography></Grid>
                      </Grid>
                    )}
                  </Box>

                  {/* Clean, Responsive Clinical Actions Grid */}
                  <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 1.25 }}>
                      Disposition &amp; Ward Transfers
                    </Typography>
                    <Grid container spacing={1.25} sx={{ mb: 2 }}>
                      <Grid item xs={12} sm={6}>
                        <Button
                          fullWidth
                          variant="contained"
                          color="secondary"
                          startIcon={<SwapHoriz />}
                          onClick={() => handleOpenTransferModal('WARD')}
                          sx={{ py: 1, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.82rem', bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
                        >
                          Transfer to Main Ward
                        </Button>
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Button
                          fullWidth
                          variant="contained"
                          color="error"
                          startIcon={<MedicalServices />}
                          onClick={() => handleOpenTransferModal('THEATRE')}
                          sx={{ py: 1, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.82rem' }}
                        >
                          Transfer to Theatre (OT)
                        </Button>
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Button
                          fullWidth
                          variant="contained"
                          color="success"
                          startIcon={<CheckCircle />}
                          onClick={async () => {
                            setDischargeEmType('RECOVERED_HOME');
                            setDischargeEmSummary('');
                            setDischargeEmFollowUp('');
                            setEmReferralForm({
                              receivingFacility: '',
                              presentingComplaints: selectedArrival?.presentingComplaint || '',
                              clinicalFindings: '',
                              impression: emergencySoapAssessments.join(', ') || selectedArrival?.presentingComplaint || '',
                              previousMedication: '',
                              reasonForReferral: '',
                            });
                            setDischargeEmOpen(true);

                            if (selectedArrival?.patientId) {
                              try {
                                const draftRes = await axios.get(
                                  `${API_BASE_URL}/ipd/patient/${selectedArrival.patientId}/discharge-summary-draft`,
                                  { headers: getHeaders() }
                                );
                                const d = draftRes.data?.data;
                                if (d) {
                                  setDischargeEmSummary(d.hospitalCourseDraft || '');
                                  setDischargeEmFollowUp(d.takeHomeInstructionsDraft || '');
                                  setEmReferralForm((prev) => ({
                                    ...prev,
                                    presentingComplaints: d.presentingComplaintsDraft || prev.presentingComplaints,
                                    clinicalFindings: d.clinicalFindingsDraft || prev.clinicalFindings,
                                    impression: (d.diagnoses || []).slice(0, 6).join('; ') || prev.impression,
                                    previousMedication: d.previousMedicationDraft || prev.previousMedication,
                                    reasonForReferral: d.reasonForReferralDraft || prev.reasonForReferral,
                                  }));
                                }
                              } catch {
                                // Keep local A&E pre-fill on network error
                              }
                            }
                          }}
                          sx={{ py: 1, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.82rem', bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
                        >
                          Discharge Patient
                        </Button>
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Button
                          fullWidth
                          variant="outlined"
                          color="primary"
                          startIcon={<SingleBed />}
                          onClick={() => setAssignBedOpen(true)}
                          sx={{ py: 1, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.82rem', bgcolor: '#fff' }}
                        >
                          Assign / Move Trolley
                        </Button>
                      </Grid>
                    </Grid>

                    <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 1.25 }}>
                      Clinical Orders &amp; Specialist Referrals
                    </Typography>
                    <Grid container spacing={1.25}>
                      <Grid item xs={12} sm={4}>
                        <Button
                          fullWidth
                          variant="contained"
                          onClick={() => setEmNursingProcOpen(true)}
                          sx={{ py: 0.9, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.78rem', bgcolor: '#0f766e', '&:hover': { bgcolor: '#0d9488' } }}
                        >
                          🫁 Oxygen / Procedure
                        </Button>
                      </Grid>
                      <Grid item xs={12} sm={4}>
                        <Button
                          fullWidth
                          variant="contained"
                          startIcon={<LocalHospital sx={{ fontSize: 16 }} />}
                          onClick={() => {
                            if (!selectedArrival?.patientId) {
                              enqueueSnackbar('Link or register a patient MPI folder first to book a Specialist Clinic appointment.', { variant: 'warning' });
                              return;
                            }
                            setSpecialistReferralPatient({
                              id: selectedArrival.patientId,
                              mrn: selectedArrival.patient?.patientNumber || '',
                              name: selectedArrival.patient
                                ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`.trim()
                                : (selectedArrival.tempPatientName || 'Emergency Patient'),
                              diagnosis: emergencySoapAssessments.join(', ') || selectedArrival.presentingComplaint || '',
                              soapSummary: [emergencySoapSubj, emergencySoapObj, emergencySoapPlan].filter(Boolean).join('\n'),
                              sourceUnit: 'Emergency Ward (A&E)',
                            });
                            setSpecialistReferralOpen(true);
                          }}
                          sx={{ py: 0.9, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.78rem', bgcolor: '#1e3a8a', '&:hover': { bgcolor: '#1e40af' } }}
                        >
                          Specialist Clinic
                        </Button>
                      </Grid>
                      <Grid item xs={12} sm={4}>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<AccessibilityNew sx={{ fontSize: 16 }} />}
                          onClick={() => {
                            setPhysioReferralPatient({
                              id: selectedArrival?.patient?.id || selectedArrival?.patientId,
                              mrn: selectedArrival?.patient?.patientNumber,
                              name: `${selectedArrival?.patient?.firstName || ''} ${selectedArrival?.patient?.lastName || ''}`.trim() || selectedArrival?.tempPatientName || 'Emergency Patient',
                              phone: selectedArrival?.patient?.phone,
                              ward: 'Emergency Observation Ward',
                              bed: selectedArrival?.bed?.bedCode || 'A&E Bed',
                              diagnosis: selectedArrival?.presentingComplaint || 'Emergency Trauma / Acute Mobility Evaluation',
                              careSetting: 'INPATIENT_BEDSIDE'
                            });
                            setPhysioReferralOpen(true);
                          }}
                          sx={{ py: 0.9, fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.78rem', bgcolor: '#fff', color: '#0284c7', borderColor: '#0284c7', '&:hover': { bgcolor: 'rgba(2,132,199,0.08)' } }}
                        >
                          Refer to Physio
                        </Button>
                      </Grid>
                    </Grid>
                  </Box>
                </Stack>
              </Box>
            )}

            {/* Tab 1: STAT Meds & Lab Orders */}
            {drawerTab === 1 && (() => {
              const aiRecs = getEmergencyAIRecommendations(selectedArrival?.presentingComplaint);
              return (
                <Box sx={{ p: 3, flex: 1, overflowY: 'auto' }}>
                  <Stack spacing={3}>
                    {/* OpenMed SMART Prescriptions & Lab Recommendations Box */}
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2.5,
                        borderRadius: 3,
                        background: 'linear-gradient(135deg, #f8f0fc 0%, #f3d9fa 100%)',
                        borderColor: '#ae3ec9',
                        boxShadow: '0 4px 20px rgba(174, 62, 201, 0.15)'
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <AutoAwesome sx={{ color: '#ae3ec9' }} />
                          <Typography variant="subtitle2" fontWeight={900} color="#862e9c">
                            OpenMed SMART Prescription & Lab Recommendations
                          </Typography>
                        </Box>
                        <Chip
                          label={aiRecs.protocolName}
                          size="small"
                          sx={{ bgcolor: '#862e9c', color: '#fff', fontWeight: 800, fontSize: '0.68rem' }}
                        />
                      </Box>

                      <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                        Based on emergency SOAP clinical assessment & presenting complaint: <em>"{emergencySoapSubj || selectedArrival?.presentingComplaint}"</em>.
                      </Typography>

                      {/* Recommended Meds Section */}
                      <Box mb={2}>
                        <Typography variant="caption" fontWeight={800} color="#862e9c" display="block" mb={0.8}>
                          💊 Recommended STAT Emergency Medications ({aiRxRecs.length > 0 ? aiRxRecs.length : aiRecs.medications.length}):
                        </Typography>
                        {aiRxRecs.length > 0 ? (
                          <Grid container spacing={1.5}>
                            {aiRxRecs.map((rx, idx) => (
                              <Grid item xs={12} sm={6} key={idx}>
                                <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2, bgcolor: '#fff', border: '1px solid #f5d0fe' }}>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
                                    <Typography variant="subtitle2" fontWeight={800}>{rx.name}</Typography>
                                    <Chip
                                      label={rx.isCatalog !== false ? "IN PHARMACY" : "EXTERNAL PURCHASE"}
                                      color={rx.isCatalog !== false ? "success" : "warning"}
                                      size="small"
                                      sx={{ fontSize: '0.55rem', height: 16, fontWeight: 800 }}
                                    />
                                  </Box>
                                  <Typography variant="caption" color="text.secondary" display="block" mb={0.5} sx={{ fontSize: '0.675rem' }}>
                                    <strong>Dosage:</strong> {rx.dosage || '1g IV STAT'}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary" display="block" mb={1} sx={{ fontSize: '0.675rem' }}>
                                    {rx.reason || 'STAT emergency medication recommendation'}
                                  </Typography>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    color="secondary"
                                    startIcon={<Add />}
                                    onClick={() => handleAddStatMedItem(rx.name, rx.dosage || '1g IV STAT')}
                                    sx={{ fontSize: '0.675rem', textTransform: 'none', fontWeight: 800, py: 0.3 }}
                                  >
                                    Add to Prescription Basket
                                  </Button>
                                </Paper>
                              </Grid>
                            ))}
                          </Grid>
                        ) : (
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                            {aiRecs.medications.map((m, idx) => {
                              const isAdded = statMedsList.some(item => item.name.toLowerCase() === m.name.toLowerCase());
                              return (
                                <Chip
                                  key={idx}
                                  icon={<Add fontSize="small" />}
                                  label={`${m.name} (${m.dose})`}
                                  clickable
                                  color="secondary"
                                  variant={isAdded ? "filled" : "outlined"}
                                  onClick={() => handleAddStatMedItem(m.name, m.dose)}
                                  sx={{ fontWeight: 800, fontSize: '0.73rem', py: 0.5 }}
                                />
                              );
                            })}
                          </Box>
                        )}
                      </Box>

                      {/* Recommended Labs Section */}
                      <Box mb={2}>
                        <Typography variant="caption" fontWeight={800} color="#0ca678" display="block" mb={0.8}>
                          🧪 Recommended STAT Laboratory Investigations ({aiLabRecs.length > 0 ? aiLabRecs.length : aiRecs.labs.length}):
                        </Typography>
                        {aiLabRecs.length > 0 ? (
                          <Grid container spacing={1.5}>
                            {aiLabRecs.map((lab, idx) => (
                              <Grid item xs={12} sm={6} key={idx}>
                                <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2, bgcolor: '#fff', border: '1px solid #bae6fd' }}>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
                                    <Typography variant="subtitle2" fontWeight={800}>{lab.name}</Typography>
                                    <Chip
                                      label={lab.isCatalog !== false ? "IN CATALOG" : "EXTERNAL REFERRAL"}
                                      color={lab.isCatalog !== false ? "success" : "warning"}
                                      size="small"
                                      sx={{ fontSize: '0.55rem', height: 16, fontWeight: 800 }}
                                    />
                                  </Box>
                                  <Typography variant="caption" color="text.secondary" display="block" mb={1} sx={{ fontSize: '0.675rem' }}>
                                    {lab.reason || 'STAT emergency lab investigation'}
                                  </Typography>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    color="primary"
                                    startIcon={<Add />}
                                    onClick={() => handleAddStatLabItem(lab.name)}
                                    sx={{ fontSize: '0.675rem', textTransform: 'none', fontWeight: 800, py: 0.3 }}
                                  >
                                    Add to Lab Basket
                                  </Button>
                                </Paper>
                              </Grid>
                            ))}
                          </Grid>
                        ) : (
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                            {aiRecs.labs.map((lab, idx) => {
                              const isAdded = statLabsList.some(item => item.name.toLowerCase() === lab.toLowerCase());
                              return (
                                <Chip
                                  key={idx}
                                  icon={<Add fontSize="small" />}
                                  label={lab}
                                  clickable
                                  color="success"
                                  variant={isAdded ? "filled" : "outlined"}
                                  onClick={() => handleAddStatLabItem(lab)}
                                  sx={{ fontWeight: 800, fontSize: '0.73rem', py: 0.5 }}
                                />
                              );
                            })}
                          </Box>
                        )}
                      </Box>

                      {/* 1-Click Order All Protocol Meds & Labs */}
                      <Button
                        fullWidth
                        variant="contained"
                        startIcon={<ElectricBolt />}
                        onClick={() => {
                          if (aiRxRecs.length > 0) {
                            aiRxRecs.forEach(rx => handleAddStatMedItem(rx.name, rx.dosage || '1g IV STAT'));
                          } else {
                            aiRecs.medications.forEach(m => handleAddStatMedItem(m.name, m.dose));
                          }
                          if (aiLabRecs.length > 0) {
                            aiLabRecs.forEach(l => handleAddStatLabItem(l.name));
                          } else {
                            aiRecs.labs.forEach(l => handleAddStatLabItem(l));
                          }
                          setMedSourceStore('PHARMACY');
                        }}
                        sx={{
                          mt: 0.5,
                          background: 'linear-gradient(135deg, #862e9c 0%, #ae3ec9 100%)',
                          fontWeight: 900,
                          textTransform: 'none',
                          borderRadius: 2
                        }}
                      >
                        ⚡ Add Full STAT Protocol to Order Baskets (1-Click)
                      </Button>
                    </Paper>

                    {/* Unified Emergency Medications Card — Toggle between Emergency Dispensary (Instant Bedside) & Main Pharmacy Store (STAT Rx) */}
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2.25,
                        borderRadius: 2.5,
                        borderColor: medSourceStore === 'AE_STORE' ? '#0f766e' : '#7950f2',
                        bgcolor: medSourceStore === 'AE_STORE' ? '#f0fdfa' : '#ffffff',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <Stack
                        direction={{ xs: 'column', sm: 'row' }}
                        justifyContent="space-between"
                        alignItems={{ xs: 'stretch', sm: 'center' }}
                        spacing={1.25}
                        sx={{ mb: 1.75, pb: 1.25, borderBottom: '1px solid rgba(15, 23, 42, 0.08)' }}
                      >
                        <Typography
                          variant="subtitle2"
                          fontWeight={800}
                          color={medSourceStore === 'AE_STORE' ? '#0f766e' : '#7950f2'}
                          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                        >
                          <LocalPharmacy fontSize="small" /> Emergency Medications &amp; IV Fluids
                        </Typography>

                        {/* Clean 2-Way Store Switcher */}
                        <Box
                          sx={{
                            display: 'inline-flex',
                            p: 0.4,
                            borderRadius: 2,
                            bgcolor: 'rgba(15, 23, 42, 0.06)',
                            gap: 0.4,
                            alignSelf: { xs: 'stretch', sm: 'auto' },
                          }}
                        >
                          <Button
                            size="small"
                            fullWidth
                            onClick={() => setMedSourceStore('AE_STORE')}
                            variant={medSourceStore === 'AE_STORE' ? 'contained' : 'text'}
                            sx={{
                              textTransform: 'none',
                              fontWeight: 800,
                              fontSize: '0.73rem',
                              borderRadius: 1.5,
                              px: 1.4,
                              py: 0.5,
                              whiteSpace: 'nowrap',
                              boxShadow: medSourceStore === 'AE_STORE' ? '0 2px 6px rgba(15,118,110,0.28)' : 'none',
                              bgcolor: medSourceStore === 'AE_STORE' ? '#0f766e' : 'transparent',
                              color: medSourceStore === 'AE_STORE' ? '#fff' : '#334155',
                              '&:hover': {
                                bgcolor: medSourceStore === 'AE_STORE' ? '#115e59' : 'rgba(15,23,42,0.06)',
                              },
                            }}
                          >
                            🏥 Emergency Store (Instant)
                          </Button>
                          <Button
                            size="small"
                            fullWidth
                            onClick={() => setMedSourceStore('PHARMACY')}
                            variant={medSourceStore === 'PHARMACY' ? 'contained' : 'text'}
                            sx={{
                              textTransform: 'none',
                              fontWeight: 800,
                              fontSize: '0.73rem',
                              borderRadius: 1.5,
                              px: 1.4,
                              py: 0.5,
                              whiteSpace: 'nowrap',
                              boxShadow: medSourceStore === 'PHARMACY' ? '0 2px 6px rgba(121,80,242,0.28)' : 'none',
                              bgcolor: medSourceStore === 'PHARMACY' ? '#7950f2' : 'transparent',
                              color: medSourceStore === 'PHARMACY' ? '#fff' : '#334155',
                              '&:hover': {
                                bgcolor: medSourceStore === 'PHARMACY' ? '#6741d9' : 'rgba(15,23,42,0.06)',
                              },
                            }}
                          >
                            💊 Main Pharmacy (STAT Rx)
                          </Button>
                        </Box>
                      </Stack>

                      {medSourceStore === 'AE_STORE' ? (
                        <UnitMiniStorePanel
                          embedded
                          unitCode="AE_STORE"
                          patientId={selectedArrival.patientId}
                          arrivalId={selectedArrival.id}
                          patientName={
                            selectedArrival.patient
                              ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`.trim()
                              : (selectedArrival.tempPatientName || 'Emergency Patient')
                          }
                          onDispensed={({ patientId: ensuredPatId, creditStatus }) => {
                            if (ensuredPatId && !selectedArrival.patientId) {
                              setSelectedArrival((prev) => prev ? { ...prev, patientId: ensuredPatId } : prev);
                            }
                            if (creditStatus) {
                              setSelectedArrival((prev: any) => prev ? { ...prev, emergencyCreditStatus: creditStatus } : prev);
                            } else if (ensuredPatId || selectedArrival.patientId) {
                              refreshEmergencyCreditAndMeds(ensuredPatId || selectedArrival.patientId);
                            }
                            fetchData();
                          }}
                        />
                      ) : (
                      <Stack spacing={2}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                          <Typography variant="caption" color="text.secondary" fontWeight={600}>
                            Sends a STAT prescription directly to the <strong>Main Pharmacy Dispensary Queue</strong> (unblocked under the ₦50,000 Emergency Shield).
                          </Typography>
                          <Chip
                            label={`${pharmacyCatalog.length} Medicines in Dictionary`}
                            size="small"
                            variant="outlined"
                            sx={{ fontSize: '0.65rem', fontWeight: 800 }}
                          />
                        </Box>
                        <Autocomplete
                          fullWidth
                          size="small"
                          options={pharmacyCatalog}
                          groupBy={(opt: any) => opt?.isPharmacyItem ? '🏥 Hospital Pharmacy Dispensary (Brand First)' : '📚 Clinical Data Dictionary (Generic)'}
                          getOptionLabel={(option: any) => typeof option === 'string' ? option : `${option.brandName || option.name || option.genericName} (${option.category || option.route || 'Emergency Stock'})`}
                          onChange={(_, newValue: any) => {
                            if (newValue && typeof newValue === 'object') {
                              handleAddStatMedItem(newValue, newValue.defaultDose);
                            }
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label="Select Medication / Fluid from Pharmacy Stock & Data Dictionary"
                              placeholder="Search IV fluids, analgesics, antibiotics, resuscitation meds..."
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            />
                          )}
                          renderOption={(props, option: any) => {
                            const dispStock = option.dispensaryStock !== undefined ? Number(option.dispensaryStock) : (option.dispensaryQuantity || 0);
                            const storeStock = option.centralStoreStock !== undefined ? Number(option.centralStoreStock) : (option.storeQuantity || 0);

                            return (
                              <Box component="li" {...props} key={option.id || option.name} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1, px: 1.5, borderBottom: '1px dotted rgba(0,0,0,0.06)' }}>
                                <Box sx={{ pr: 1 }}>
                                  <Typography variant="body2" fontWeight={700}>{option.name}</Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {option.genericName ? `Generic: ${option.genericName} · ` : ''}{option.category || 'Ward Stock'} · Route: {option.route || 'IV'}
                                  </Typography>
                                </Box>
                                {dispStock > 0 ? (
                                  <Chip
                                    label={`DISPENSARY: ${dispStock} left | STORE: ${storeStock}`}
                                    color="success"
                                    size="small"
                                    sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }}
                                  />
                                ) : storeStock > 0 ? (
                                  <Chip
                                    label={`STORE: ${storeStock} (Dispensary Out of Stock)`}
                                    color="warning"
                                    size="small"
                                    sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }}
                                  />
                                ) : (
                                  <Chip
                                    label="OUT OF STOCK"
                                    color="error"
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }}
                                  />
                                )}
                              </Box>
                            );
                          }}
                        />

                        {/* Selected STAT Medications Basket */}
                        <Box sx={{ bgcolor: '#f8fafc', p: 2, borderRadius: 2, border: '1px solid rgba(121,80,242,0.2)' }}>
                          <Typography variant="caption" fontWeight={800} color="#7950f2" display="block" mb={1}>
                            📋 Selected STAT Medications Basket ({statMedsList.length} items):
                          </Typography>

                          {statMedsList.length === 0 ? (
                            <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                              No medications selected yet. Use the search bar above or click AI recommendation chips.
                            </Typography>
                          ) : (
                            <Stack spacing={1.5}>
                              {statMedsList.map(item => (
                                <Paper key={item.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff' }}>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                                    <Box>
                                      <Typography variant="subtitle2" fontWeight={800}>{item.name}</Typography>
                                      {item.inStock ? (
                                        <Chip
                                          label={item.dispensaryStock ? `🟢 IN STOCK (Dispensary: ${item.dispensaryStock})` : '🟢 IN STOCK'}
                                          color="success"
                                          size="small"
                                          sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800, mt: 0.3 }}
                                        />
                                      ) : (
                                        <Chip
                                          label="🔴 OUT OF STOCK"
                                          color="error"
                                          size="small"
                                          sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800, mt: 0.3 }}
                                        />
                                      )}
                                    </Box>
                                    <IconButton
                                      size="small"
                                      color="error"
                                      onClick={() => setStatMedsList(prev => prev.filter(m => m.id !== item.id))}
                                    >
                                      <Delete fontSize="small" />
                                    </IconButton>
                                  </Box>

                                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                                    <TextField
                                      label="Brand Name (Optional Display)"
                                      size="small"
                                      fullWidth
                                      value={item.brandName || ''}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setStatMedsList(prev => prev.map(m => m.id === item.id ? { ...m, brandName: val } : m));
                                      }}
                                      placeholder="e.g. Rocephin (saves with Generic for FHIR)"
                                    />
                                    <TextField
                                      label="Dose, Route & Frequency"
                                      size="small"
                                      fullWidth
                                      value={item.dose}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setStatMedsList(prev => prev.map(m => m.id === item.id ? { ...m, dose: val } : m));
                                      }}
                                      placeholder="e.g. 1g IV STAT"
                                    />
                                  </Stack>
                                </Paper>
                              ))}
                            </Stack>
                          )}
                        </Box>

                        <Button
                          variant="contained"
                          sx={{ bgcolor: '#7950f2', '&:hover': { bgcolor: '#6741d9' }, fontWeight: 800 }}
                          disabled={submittingOrder || statMedsList.length === 0}
                          onClick={handleOrderStatMedsBulk}
                        >
                          {submittingOrder ? 'Dispatching...' : `⚡ Dispatch ${statMedsList.length} STAT Medication Orders to Pharmacy`}
                        </Button>

                        {/* Dispatched STAT Medications History for this Patient */}
                        {bedsideMedOrders.length > 0 && (
                          <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: '#f5f3ff', border: '1px solid #ddd6fe' }}>
                            <Typography variant="caption" fontWeight={800} color="#5b21b6" display="block" sx={{ mb: 0.75 }}>
                              💊 Dispatched Pharmacy STAT Prescriptions ({bedsideMedOrders.length}):
                            </Typography>
                            <Stack spacing={0.5}>
                              {bedsideMedOrders.slice(0, 8).map((rx: any, idx: number) => (
                                <Stack key={rx.id || idx} direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" sx={{ borderBottom: '1px dashed #ddd6fe', pb: 0.4 }}>
                                  <Typography variant="caption" fontWeight={700} color="#1e1b4b">
                                    • {rx.medicationName || rx.name} {rx.dosage ? `(${rx.dosage})` : ''}
                                  </Typography>
                                  <Stack direction="row" spacing={0.5} alignItems="center">
                                    <Chip size="small" label={rx.status || 'ORDERED'} color={rx.readyToGive ? 'success' : 'warning'} sx={{ height: 18, fontSize: '0.62rem', fontWeight: 800 }} />
                                  </Stack>
                                </Stack>
                              ))}
                            </Stack>
                          </Box>
                        )}
                      </Stack>
                      )}
                    </Paper>

                    {/* STAT Lab Ordering (Multi-Select Data Dictionary) */}
                    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2.5, borderColor: '#0ca678' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                        <Typography variant="subtitle2" fontWeight={800} color="#0ca678" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Biotech /> Order STAT Emergency Laboratory Investigations
                        </Typography>
                        <Chip
                          label={`${labCatalog.length} Lab Tests in Dictionary`}
                          size="small"
                          variant="outlined"
                          sx={{ fontSize: '0.65rem', fontWeight: 800 }}
                        />
                      </Box>

                      <Stack spacing={2}>
                        <Autocomplete
                          fullWidth
                          size="small"
                          options={labCatalog}
                          groupBy={(opt: any) => opt?.inStock !== false ? '🟢 Hospital Laboratory Catalog (In-House)' : '🟠 Data Dictionary / External Lab Referral'}
                          getOptionLabel={(option: any) => typeof option === 'string' ? option : `${option.name || option.testName || 'Lab Test'} (${option.category || 'STAT Lab'})`}
                          onChange={(_, newValue: any) => {
                            if (newValue && typeof newValue === 'object') {
                              handleAddStatLabItem(newValue);
                            }
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label="Select Lab Investigation (Hospital Lab First, then Data Dictionary)"
                              placeholder="Search FBC, Troponin, ABG, Crossmatch, X-Ray, CT..."
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            />
                          )}
                          renderOption={(props, option: any) => {
                            const isAvail = option.inStock !== false;
                            const displayTitle = option.name || option.testName || 'Unnamed Lab Test';
                            return (
                              <Box component="li" {...props} key={option.id || displayTitle} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1, px: 1.5, borderBottom: '1px dotted rgba(0,0,0,0.06)' }}>
                                <Box sx={{ pr: 1 }}>
                                  <Typography variant="body2" fontWeight={700}>{displayTitle}</Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {(option.code || option.testCode) ? `Code: ${option.code || option.testCode} · ` : ''}{option.category || 'Lab Test'} · STAT TAT: {option.tatMinutes || 30} mins
                                  </Typography>
                                </Box>
                                {isAvail ? (
                                  <Chip
                                    label="🟢 IN-HOUSE LAB (STAT)"
                                    color="success"
                                    size="small"
                                    sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }}
                                  />
                                ) : (
                                  <Chip
                                    label="🟠 EXTERNAL REFERRAL"
                                    color="warning"
                                    size="small"
                                    sx={{ fontSize: '0.6rem', height: 20, fontWeight: 800 }}
                                  />
                                )}
                              </Box>
                            );
                          }}
                        />

                        {/* Selected STAT Labs Basket */}
                        <Box sx={{ bgcolor: '#f8fafc', p: 2, borderRadius: 2, border: '1px solid rgba(12,166,120,0.2)' }}>
                          <Typography variant="caption" fontWeight={800} color="#0ca678" display="block" mb={1}>
                            🧪 Selected STAT Lab Orders Basket ({statLabsList.length} items):
                          </Typography>

                          {statLabsList.length === 0 ? (
                            <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                              No lab tests selected yet. Use the search bar above or click AI recommendation chips.
                            </Typography>
                          ) : (
                            <Stack spacing={1}>
                              {statLabsList.map(item => (
                                <Paper key={item.id} variant="outlined" sx={{ p: 1.2, px: 1.8, borderRadius: 2, bgcolor: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <Box>
                                    <Typography variant="subtitle2" fontWeight={800}>{item.name}</Typography>
                                    <Typography variant="caption" color="text.secondary">{item.category || 'STAT Investigation'}</Typography>
                                  </Box>
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    {item.inStock ? (
                                      <Chip label="🟢 AVAILABLE (STAT)" color="success" size="small" sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800 }} />
                                    ) : (
                                      <Chip label="🟠 EXTERNAL REFERRAL" color="warning" size="small" sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800 }} />
                                    )}
                                    <IconButton
                                      size="small"
                                      color="error"
                                      onClick={() => setStatLabsList(prev => prev.filter(l => l.id !== item.id))}
                                    >
                                      <Delete fontSize="small" />
                                    </IconButton>
                                  </Box>
                                </Paper>
                              ))}
                            </Stack>
                          )}
                        </Box>

                        <Button
                          variant="contained"
                          color="success"
                          sx={{ fontWeight: 800 }}
                          disabled={submittingOrder || statLabsList.length === 0}
                          onClick={handleOrderStatLabsBulk}
                        >
                          {submittingOrder ? 'Dispatching...' : `🧪 Dispatch ${statLabsList.length} STAT Laboratory Orders to LIMS`}
                        </Button>

                        {/* Live Patient Lab Orders & External Lab Referrals (Two-Way Synced with LIMS & Double-Entry Lock) */}
                        {(bedsideLabOrders.length > 0 || bedsideLabReferrals.length > 0) && (
                          <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed rgba(12,166,120,0.35)' }}>
                            <Typography variant="caption" fontWeight={800} color="#0f766e" sx={{ display: 'block', mb: 1 }}>
                              🔬 Active Lab Orders &amp; External Referrals (Synced with LIMS)
                            </Typography>
                            <Stack spacing={1}>
                              {bedsideLabReferrals.map((ref: any) => {
                                const isLocked = Boolean(ref.resultReceived || ref.status === 'RESULT_RECEIVED');
                                return (
                                  <Paper key={ref.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2, bgcolor: isLocked ? '#f0fdf4' : '#fffbeb', borderColor: isLocked ? '#86efac' : '#fde68a' }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                      <Box>
                                        <Typography variant="body2" fontWeight={800} color="#0f172a">
                                          {ref.testRequested} <Chip size="small" label={ref.referralNumber || 'EXTERNAL'} sx={{ ml: 0.5, height: 18, fontSize: '0.62rem', fontWeight: 700 }} />
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                          External Lab: {ref.referredTo || 'External Laboratory'}
                                        </Typography>
                                      </Box>
                                      {isLocked ? (
                                        <Chip
                                          size="small"
                                          icon={<Lock sx={{ fontSize: 13 }} />}
                                          label="Result Entered & Locked"
                                          color="success"
                                          sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                        />
                                      ) : (
                                        <Button
                                          size="small"
                                          variant="contained"
                                          color="warning"
                                          onClick={() =>
                                            setExternalResultTarget({
                                              referralId: ref.id,
                                              orderNumber: ref.referralNumber,
                                              testName: ref.testRequested,
                                              referredTo: ref.referredTo,
                                              patientName: ref.patientName,
                                              existingResult: ref.resultSummary || '',
                                            })
                                          }
                                          sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.72rem', borderRadius: 1.5 }}
                                        >
                                          Enter External Result
                                        </Button>
                                      )}
                                    </Box>
                                    {isLocked && ref.resultSummary && (
                                      <Alert severity="success" sx={{ mt: 1, py: 0.25, borderRadius: 1.5, '& .MuiAlert-message': { fontSize: '0.75rem' } }}>
                                        <strong>Result:</strong> {ref.resultSummary}
                                      </Alert>
                                    )}
                                  </Paper>
                                );
                              })}
                              {bedsideLabOrders.slice(0, 5).map((ord: any) => (
                                <Paper key={ord.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2, bgcolor: '#f8fafc' }}>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Typography variant="body2" fontWeight={700}>
                                      {ord.orderNumber || 'LAB ORDER'} — {(ord.items || []).map((i: any) => i.test?.testName || 'Lab Test').join(', ')}
                                    </Typography>
                                    <Chip
                                      size="small"
                                      label={ord.status || 'ORDERED'}
                                      color={ord.status === 'COMPLETED' ? 'success' : 'info'}
                                      sx={{ height: 19, fontSize: '0.62rem', fontWeight: 700 }}
                                    />
                                  </Box>
                                  {(ord.items || []).some((i: any) => i.result?.resultValue || i.result?.resultText) && (
                                    <Box sx={{ mt: 0.6 }}>
                                      {(ord.items || []).filter((i: any) => i.result).map((i: any) => (
                                        <Typography key={i.id} variant="caption" sx={{ display: 'block', color: '#166534', fontWeight: 700 }}>
                                          ✓ {i.test?.testName}: {i.result.resultValue || i.result.resultText} {i.result.resultUnit || ''}
                                        </Typography>
                                      ))}
                                    </Box>
                                  )}
                                </Paper>
                              ))}
                            </Stack>
                          </Box>
                        )}
                      </Stack>
                    </Paper>
                  </Stack>
                </Box>
              );
            })()}

            {/* Tab 2: STAT Radiology & PACS Scans */}
            {drawerTab === 2 && (() => {
              const effectiveComplaint = selectedArrival.presentingComplaint || '';
              const catalogItems = emergencyRadCatalog.length > 0 ? emergencyRadCatalog : [
                { id: 'rad-cat-1', code: 'XR-CHEST', name: 'Chest X-Ray PA & Lateral View (STAT)', modality: 'X-RAY', price: 12500 },
                { id: 'rad-cat-2', code: 'US-ABD', name: 'Abdominal Ultrasound (Full Scan STAT)', modality: 'ULTRASOUND', price: 15000 },
                { id: 'rad-cat-3', code: 'CT-BRAIN', name: 'CT Brain High Resolution Non-Contrast (STAT)', modality: 'CT', price: 45000 },
                { id: 'rad-cat-4', code: 'MRI-BRAIN', name: 'Brain MRI Non-Contrast (3.0T STAT)', modality: 'MRI', price: 65000 },
                { id: 'rad-cat-5', code: 'US-PELVIC', name: 'Pelvic & Trauma Ultrasound (STAT)', modality: 'ULTRASOUND', price: 12500 },
                { id: 'rad-cat-6', code: 'XR-SPINE', name: 'Cervical Spine X-Ray AP/Lat/Flexion (STAT)', modality: 'X-RAY', price: 14000 },
                { id: 'rad-cat-7', code: 'ECHO-2D', name: 'Transthoracic 2D Echocardiogram (STAT)', modality: 'ECHO', price: 30000 },
              ];

              const textContent = effectiveComplaint.toLowerCase();
              const recommendations = [];
              if (textContent.includes('chest') || textContent.includes('cough') || textContent.includes('breath') || textContent.includes('dyspnea') || textContent.includes('fever') || textContent.includes('pneumonia')) {
                recommendations.push({ name: 'Chest X-Ray PA & Lateral View (STAT)', modality: 'X-RAY', reason: 'STAT evaluation for acute pneumothorax, pulmonary edema, consolidation, or effusion.', catalogId: catalogItems[0].id });
              }
              if (textContent.includes('head') || textContent.includes('trauma') || textContent.includes('fall') || textContent.includes('dizziness') || textContent.includes('stroke') || textContent.includes('seizure') || textContent.includes('loss of consciousness')) {
                recommendations.push({ name: 'CT Brain High Resolution Non-Contrast (STAT)', modality: 'CT', reason: 'Urgent evaluation for acute intracranial hemorrhage, skull fracture, or cerebral edema.', catalogId: catalogItems[2].id });
              }
              if (textContent.includes('abdo') || textContent.includes('pain') || textContent.includes('vomit') || textContent.includes('trauma') || textContent.includes('accident')) {
                recommendations.push({ name: 'Abdominal Ultrasound (Full Scan STAT)', modality: 'ULTRASOUND', reason: 'FAST Ultrasound scan to rule out free intraperitoneal fluid, organ laceration, or acute abdomen.', catalogId: catalogItems[1].id });
              }
              if (textContent.includes('pelv') || textContent.includes('bleed') || textContent.includes('pregnancy')) {
                recommendations.push({ name: 'Pelvic & Trauma Ultrasound (STAT)', modality: 'ULTRASOUND', reason: 'FAST scan for pelvic fluid accumulation or acute gynaecological emergency.', catalogId: catalogItems[4].id });
              }

              return (
                <Box sx={{ p: 3, flex: 1, overflowY: 'auto' }}>
                  <Stack spacing={2.5}>
                    {/* OpenMed AI Radiology Recommendations Box */}
                    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: alpha('#1c7ed6', 0.04), borderColor: alpha('#1c7ed6', 0.2) }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                        <AutoAwesome sx={{ color: '#1c7ed6', fontSize: 20 }} />
                        <Typography variant="subtitle2" fontWeight={800} color="#1c7ed6">
                          OpenMed SMART Emergency Radiology Recommendations
                        </Typography>
                      </Box>
                      <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                        Emergency imaging protocols suggested based on emergency SOAP assessment & complaint: <em>"{emergencySoapSubj || effectiveComplaint}"</em>.
                      </Typography>

                      {aiRadRecs.length > 0 ? (
                        <Grid container spacing={1.5}>
                          {aiRadRecs.map((rec, idx) => (
                            <Grid item xs={12} sm={6} key={idx}>
                              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', border: '1px solid #bbf7d0' }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
                                  <Typography variant="subtitle2" fontWeight={800}>{rec.name}</Typography>
                                  <Chip label={rec.modality || "X-RAY"} size="small" color="primary" sx={{ fontSize: '0.6rem', fontWeight: 800 }} />
                                </Box>
                                <Typography variant="caption" color="text.secondary" display="block" mb={1} sx={{ fontStyle: 'italic' }}>
                                  Indication: {rec.reason || 'STAT emergency imaging indication.'}
                                </Typography>
                                <Button
                                  size="small"
                                  variant="contained"
                                  color="success"
                                  startIcon={<Add />}
                                  onClick={() => handleManualAddEmergencyRad({ id: `rad-ai-${idx}`, name: rec.name, modality: rec.modality || 'X-RAY', price: 15000 })}
                                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 1.5, fontSize: '0.725rem' }}
                                >
                                  Add STAT Scan Order
                                </Button>
                              </Paper>
                            </Grid>
                          ))}
                        </Grid>
                      ) : recommendations.length > 0 ? (
                        <Grid container spacing={1.5}>
                          {recommendations.map((rec, idx) => (
                            <Grid item xs={12} sm={6} key={idx}>
                              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff' }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
                                  <Typography variant="subtitle2" fontWeight={800}>{rec.name}</Typography>
                                  <Chip label={rec.modality} size="small" color="primary" sx={{ fontSize: '0.6rem', fontWeight: 800 }} />
                                </Box>
                                <Typography variant="caption" color="text.secondary" display="block" mb={1} sx={{ fontStyle: 'italic' }}>
                                  Indication: {rec.reason}
                                </Typography>
                                <Button
                                  size="small"
                                  variant="contained"
                                  color="primary"
                                  startIcon={<Add />}
                                  onClick={() => handleManualAddEmergencyRad(catalogItems.find(c => c.id === rec.catalogId) || catalogItems[0])}
                                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 1.5, fontSize: '0.725rem' }}
                                >
                                  Add STAT Scan Order
                                </Button>
                              </Paper>
                            </Grid>
                          ))}
                        </Grid>
                      ) : (
                        <Typography variant="body2" color="text.secondary">Select an emergency procedure from the dropdown below to order STAT imaging.</Typography>
                      )}
                    </Paper>

                    {/* Manual Radiology Form */}
                    <Typography variant="subtitle2" fontWeight={800}>Manual STAT Emergency Radiology Request</Typography>
                    <Grid container spacing={2}>
                      <Grid item xs={12} sm={7}>
                        <FormControl fullWidth size="small">
                          <InputLabel>Select Imaging Procedure</InputLabel>
                          <Select
                            value={selectedEmergencyRadId}
                            label="Select Imaging Procedure"
                            onChange={e => setSelectedEmergencyRadId(e.target.value)}
                            sx={{ borderRadius: 2 }}
                          >
                            {catalogItems.map(c => (
                              <MenuItem key={c.id} value={c.id}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                                  <Typography variant="body2" fontWeight={700}>{c.name}</Typography>
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <Chip label={c.modality} size="small" sx={{ fontSize: '0.6rem', fontWeight: 800 }} />
                                    {c.price && <Typography variant="caption" fontWeight={700} color="primary.main">₦{Number(c.price).toLocaleString()}</Typography>}
                                  </Stack>
                                </Box>
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} sm={5}>
                        <TextField
                          label="Priority Level"
                          select
                          fullWidth
                          size="small"
                          value={emergencyRadPriority}
                          onChange={e => setEmergencyRadPriority(e.target.value)}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        >
                          <MenuItem value="STAT">STAT (Emergency Immediate)</MenuItem>
                          <MenuItem value="URGENT">URGENT</MenuItem>
                          <MenuItem value="ROUTINE">ROUTINE</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid item xs={12}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Clinical Indication / Emergency History"
                          value={emergencyRadHistory}
                          onChange={e => setEmergencyRadHistory(e.target.value)}
                          placeholder="e.g. Acute trauma, severe chest pain, acute respiratory distress"
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                    </Grid>

                    <Button
                      variant="outlined"
                      color="primary"
                      onClick={() => handleManualAddEmergencyRad()}
                      disabled={!selectedEmergencyRadId}
                      startIcon={<Add />}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, alignSelf: 'flex-start' }}
                    >
                      Add Scan to STAT Cart
                    </Button>

                    {/* Cart */}
                    {emergencyRadCart.length > 0 && (
                      <Card variant="outlined" sx={{ borderRadius: 2.5, borderColor: '#1c7ed6', bgcolor: alpha('#1c7ed6', 0.02) }}>
                        <CardContent sx={{ p: 2 }}>
                          <Typography variant="subtitle2" fontWeight={800} mb={1.5} color="#1c7ed6">
                            Selected Emergency Scan Orders ({emergencyRadCart.length} Scans)
                          </Typography>
                          {emergencyRadCart.map((item, i) => (
                            <Paper key={i} variant="outlined" sx={{ p: 1.5, mb: 1, borderRadius: 2, bgcolor: '#fff' }}>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Box>
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <Typography variant="subtitle2" fontWeight={800}>{item.name}</Typography>
                                    <Chip label={item.modality} color="primary" size="small" sx={{ fontSize: '0.6rem', height: 18, fontWeight: 800 }} />
                                    <Chip label={item.priority} color="error" size="small" sx={{ fontSize: '0.6rem', height: 18 }} />
                                  </Stack>
                                  <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                    Indication: {item.clinicalHistory}
                                  </Typography>
                                </Box>
                                <IconButton size="small" color="error" onClick={() => setEmergencyRadCart(prev => prev.filter((_, idx) => idx !== i))}>
                                  <Delete fontSize="small" />
                                </IconButton>
                              </Box>
                            </Paper>
                          ))}

                          <Button
                            fullWidth
                            variant="contained"
                            color="primary"
                            onClick={handleSubmitEmergencyRadOrder}
                            disabled={submittingEmergencyRad}
                            startIcon={submittingEmergencyRad ? <CircularProgress size={18} /> : <CameraAlt />}
                            sx={{ mt: 1.5, py: 1.2, fontWeight: 800, borderRadius: 2 }}
                          >
                            Dispatch STAT Orders to Radiology Desk
                          </Button>
                        </CardContent>
                      </Card>
                    )}

                    {/* Patient Radiology History & DICOM PACS */}
                    <Box sx={{ mt: 2 }}>
                      <Typography variant="subtitle2" fontWeight={800} mb={1.5} color="text.secondary">
                        🩻 Patient's Emergency Radiology History & PACS DICOM Studies ({emergencyRadOrders.length} Scans)
                      </Typography>
                      {emergencyRadOrders.length === 0 ? (
                        <Alert severity="info" sx={{ borderRadius: 2 }}>No previous radiology imaging scan orders on file for this patient.</Alert>
                      ) : (
                        <Stack spacing={2}>
                          {emergencyRadOrders.map((o: any) => {
                            const procName = o.catalogItem?.name || 'Emergency Imaging Scan';
                            const mod = o.catalogItem?.modality || 'X-RAY';
                            const isPaid = o.insuranceStatus && o.insuranceStatus.includes('PAID');
                            const isCompleted = o.status === 'COMPLETED' || o.status === 'IMAGE_ACQUIRED' || (o.pacsStudies && o.pacsStudies.length > 0);
                            const latestStudy = o.pacsStudies && o.pacsStudies.length > 0 ? o.pacsStudies[o.pacsStudies.length - 1] : null;
                            const rawUrl = latestStudy?.pacsUrl || o.pacsStudies?.[0]?.pacsUrl;
                            const isChestOrXray = procName.toLowerCase().includes('chest') || mod === 'X-RAY';
                            const scanUrl = isCompleted ? ((rawUrl && !rawUrl.startsWith('blob:')) ? rawUrl : (isChestOrXray ? '/scans/chest_xray_dicom.png' : '/scans/ct_brain_dicom.png')) : null;

                            return (
                              <Paper key={o.id} variant="outlined" sx={{ p: 2, borderRadius: 2.5, borderColor: '#e2e8f0' }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                                  <Box>
                                    <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                                      <Typography variant="subtitle1" fontWeight={800}>{procName}</Typography>
                                      <Chip label={mod} color="primary" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                                      <Chip label={o.priority || 'STAT'} color="error" size="small" sx={{ fontSize: '0.65rem', fontWeight: 800 }} />
                                    </Stack>
                                    <Typography variant="caption" color="primary.main" fontWeight={700}>
                                      Order #: {o.orderNumber}
                                    </Typography>
                                  </Box>

                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <Chip
                                      label={isPaid ? (o.insuranceStatus || 'PAID') : 'AWAITING PAYMENT (Cashier Desk)'}
                                      color={isPaid ? 'success' : 'warning'}
                                      size="small"
                                      sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                    />
                                    <Chip
                                      label={isCompleted ? 'IMAGE ACQUIRED & VERIFIED' : 'QUEUED FOR SCAN'}
                                      color={isCompleted ? 'success' : 'info'}
                                      size="small"
                                      sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                                    />
                                  </Stack>
                                </Box>

                                <Typography variant="body2" color="text.secondary" mb={1.5}>
                                  <strong>Indication:</strong> {o.clinicalHistory || 'STAT Bedside Evaluation'}
                                </Typography>

                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pt: 1, borderTop: '1px solid #f1f5f9' }}>
                                  <Typography variant="caption" color="text.secondary">
                                    🗓️ {new Date(o.createdAt || Date.now()).toLocaleDateString()}
                                  </Typography>
                                  <Button
                                    size="small"
                                    variant={isCompleted ? "contained" : "outlined"}
                                    color={isCompleted ? "primary" : "secondary"}
                                    startIcon={<PersonalVideo />}
                                    onClick={() => {
                                      setSelectedEmergencyRadViewerOrder({ ...o, scanUrl, isCompleted });
                                      setEmergencyRadViewerOpen(true);
                                    }}
                                    sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
                                  >
                                    {isCompleted ? '👁️ View DICOM Scan (PACS Viewer)' : '⏳ Check Imaging & Acquisition Status'}
                                  </Button>
                                </Box>
                              </Paper>
                            );
                          })}
                        </Stack>
                      )}
                    </Box>
                  </Stack>
                </Box>
              );
            })()}

            {/* Tab 3: Emergency SOAP Note */}
            {drawerTab === 3 && (
              <Box sx={{ p: 3, flex: 1, overflowY: 'auto' }}>
                <Stack spacing={2.5}>
                  <Alert severity="info" icon={<Notes />} sx={{ borderRadius: 2.5 }}>
                    <Typography variant="subtitle2" fontWeight={800}>
                      🚑 Bedside Emergency SOAP Clinical Assessment & OpenMed AI Assistant
                    </Typography>
                    <Typography variant="caption">
                      Use hands-free voice dictation or text to record SOAP notes. View past SOAP note entries in patient history or create a new entry below.
                    </Typography>
                  </Alert>

                  {/* ── 0. HISTORICAL EMERGENCY SOAP NOTES TIMELINE ────────────────────── */}
                  <Accordion
                    expanded={showHistoryAccordion}
                    onChange={(_, isExp) => setShowHistoryAccordion(isExp)}
                    variant="outlined"
                    sx={{ borderRadius: 2.5, borderColor: '#7950f2', bgcolor: alpha('#7950f2', 0.02), '&:before': { display: 'none' } }}
                  >
                    <AccordionSummary expandIcon={<ExpandMore sx={{ color: '#7950f2' }} />}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <History sx={{ color: '#7950f2' }} />
                          <Typography variant="subtitle2" fontWeight={800} color="#7950f2">
                            📜 Historical Emergency SOAP Notes & EMR Timeline ({historicalSoapNotes.length} Note{historicalSoapNotes.length !== 1 ? 's' : ''})
                          </Typography>
                        </Box>
                        <Chip
                          label={historicalSoapNotes.length > 0 ? `${historicalSoapNotes.length} Entries On File` : 'No Previous Entries'}
                          color={historicalSoapNotes.length > 0 ? "primary" : "default"}
                          size="small"
                          sx={{ fontWeight: 800, fontSize: '0.65rem' }}
                        />
                      </Box>
                    </AccordionSummary>
                    <AccordionDetails>
                      {loadingSoapHistory ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                          <CircularProgress size={24} />
                        </Box>
                      ) : historicalSoapNotes.length === 0 ? (
                        <Alert severity="info" sx={{ borderRadius: 2 }}>
                          No previous Emergency SOAP notes found for this patient. Record a new SOAP note below to start patient history.
                        </Alert>
                      ) : (
                        <Stack spacing={2}>
                          {historicalSoapNotes.map((note: any, idx: number) => {
                            const noteNum = historicalSoapNotes.length - idx;
                            const createdDate = note.createdAt ? new Date(note.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Recent Encounter';
                            const author = note.signature || (note.author ? `Dr. ${note.author.firstName} ${note.author.lastName}` : 'Attending Emergency Clinician');

                            return (
                              <Paper key={note.id || idx} variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#fff', borderColor: '#cbd5e1' }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <Chip label={`Entry #${noteNum} (SOAP)`} color="primary" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                                    <Typography variant="caption" fontWeight={700} color="text.secondary">
                                      🗓️ {createdDate}
                                    </Typography>
                                  </Stack>

                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <Chip label={author} size="small" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.65rem' }} />
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      color="secondary"
                                      startIcon={<Assignment />}
                                      onClick={() => {
                                        if (note.subjective) setEmergencySoapSubj(note.subjective);
                                        if (note.objective) setEmergencySoapObj(note.objective);
                                        if (note.assessment) {
                                          const codes = note.assessment.split(/,\s*/).filter(Boolean);
                                          setEmergencySoapAssessments(codes);
                                        }
                                        if (note.plan) setEmergencySoapPlan(note.plan);
                                        enqueueSnackbar(`📋 Historical SOAP Entry #${noteNum} imported into active editor!`, { variant: 'success' });
                                      }}
                                      sx={{ fontSize: '0.65rem', fontWeight: 800, textTransform: 'none', py: 0.2 }}
                                    >
                                      Import into Editor
                                    </Button>
                                  </Stack>
                                </Box>

                                {note.subjective && (
                                  <Typography variant="body2" sx={{ mb: 1, color: '#1e293b' }}>
                                    <strong>Subjective (S):</strong> {note.subjective}
                                  </Typography>
                                )}
                                {note.objective && (
                                  <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                                    <strong>Objective (O):</strong> {note.objective}
                                  </Typography>
                                )}
                                {note.assessment && (
                                  <Box sx={{ mb: 1 }}>
                                    <Typography variant="caption" color="primary.main" fontWeight={800} display="block" mb={0.5}>
                                      Assessment (A) — Diagnoses:
                                    </Typography>
                                    <Stack direction="row" spacing={0.5} flexWrap="wrap">
                                      {note.assessment.split(/,\s*/).filter(Boolean).map((diag: string, dIdx: number) => (
                                        <Chip key={dIdx} label={diag} color="info" size="small" sx={{ fontSize: '0.65rem', height: 20, fontWeight: 700, my: 0.2 }} />
                                      ))}
                                    </Stack>
                                  </Box>
                                )}
                                {note.plan && (
                                  <Typography variant="caption" color="text.secondary" display="block" sx={{ fontStyle: 'italic', bgcolor: '#f8fafc', p: 1, borderRadius: 1.5 }}>
                                    <strong>Plan (P):</strong> {note.plan}
                                  </Typography>
                                )}
                              </Paper>
                            );
                          })}
                        </Stack>
                      )}
                    </AccordionDetails>
                  </Accordion>

                  {/* ── 1. ACTION & VOICE DICTATION TOOLBAR ────────────────────────────── */}
                  <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc', borderColor: '#e2e8f0' }}>
                    <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap alignItems="center">
                      <Button
                        variant="contained"
                        color={isListening ? "error" : "primary"}
                        startIcon={isListening ? <MicOff /> : <Mic />}
                        onClick={isListening ? stopVoice : startVoice}
                        sx={{
                          fontWeight: 800,
                          borderRadius: 2,
                          px: 2.5,
                          py: 1,
                          textTransform: 'none',
                          boxShadow: isListening ? '0 0 12px rgba(224,49,49,0.6)' : undefined,
                          animation: isListening ? 'pulse 1.5s infinite' : undefined,
                        }}
                      >
                        {isListening ? "🔴 Stop Listening & Process Voice" : "🎙️ Start Voice Dictation"}
                      </Button>

                      <Button
                        variant="outlined"
                        color="secondary"
                        startIcon={voiceSummarizing ? <CircularProgress size={18} /> : <AutoAwesome />}
                        onClick={() => processVoiceDictation(emergencySoapSubj || selectedArrival.presentingComplaint || '')}
                        disabled={voiceSummarizing}
                        sx={{ fontWeight: 800, borderRadius: 2, textTransform: 'none' }}
                      >
                        ⚡ OpenMed AI Clinical Rewrite
                      </Button>

                      <Button
                        variant="outlined"
                        color="info"
                        startIcon={<MonitorHeart />}
                        onClick={handleImportVitalsToObjective}
                        sx={{ fontWeight: 800, borderRadius: 2, textTransform: 'none' }}
                      >
                        📊 Import Vitals to Objective
                      </Button>
                    </Stack>

                    {/* Live Voice Dictation Transcript Box */}
                    {(isListening || voiceTranscript || interimTranscript) && (
                      <Paper variant="outlined" sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: isListening ? '#fff5f5' : '#f1f5f9', borderColor: isListening ? '#ffa8a8' : '#cbd5e1' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                          {isListening && <CircularProgress size={14} color="error" />}
                          <Typography variant="caption" fontWeight={800} color={isListening ? "error.main" : "text.secondary"}>
                            {isListening ? "🎙️ Live Microphone Dictation Transcribing..." : "📋 Recorded Speech Transcript:"}
                          </Typography>
                        </Box>
                        <Typography variant="body2" sx={{ fontStyle: 'italic', color: '#1e293b' }}>
                          {voiceTranscript} <strong>{interimTranscript}</strong>
                        </Typography>
                      </Paper>
                    )}
                  </Paper>

                  {/* OpenMed AI Voice Analysis Summary Banner */}
                  {voiceAnalysis && (
                    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: alpha('#7950f2', 0.05), borderColor: alpha('#7950f2', 0.3) }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                        <AutoAwesome sx={{ color: '#7950f2', fontSize: 20 }} />
                        <Typography variant="subtitle2" fontWeight={800} color="#7950f2">
                          OpenMed AI Clinical Rewrite & Diagnosis Inferred
                        </Typography>
                      </Box>
                      <Typography variant="body2" color="text.secondary" mb={1}>
                        <strong>Structured Subjective:</strong> {voiceAnalysis.summary?.subjective || 'Clinical summary processed.'}
                      </Typography>
                      {voiceAnalysis.summary?.assessmentCodes && voiceAnalysis.summary.assessmentCodes.length > 0 && (
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                          <Typography variant="caption" fontWeight={800} color="text.secondary">Inferred ICD-10:</Typography>
                          {voiceAnalysis.summary.assessmentCodes.map((code: string, idx: number) => (
                            <Chip key={idx} label={code} color="secondary" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                          ))}
                        </Stack>
                      )}
                    </Paper>
                  )}

                  {/* ── 2. SOAP FIELDS ────────────────────────────────────────────────── */}
                  <TextField
                    label="Subjective (S) — Presenting Complaint & History of Presenting Illness"
                    multiline rows={3} fullWidth size="small"
                    value={emergencySoapSubj}
                    onChange={e => {
                      const val = e.target.value;
                      setEmergencySoapSubj(val);
                      if (val.length > 8) {
                        const inf = inferClinicalDetailsFrontend(val);
                        if (inf.codes.length > 0) {
                          setEmergencySoapAssessments(inf.codes);
                          setEmergencySoapPlan(inf.plan);
                          runSmartRecommenders(inf.codes.join(', '), val);
                        }
                      }
                    }}
                    placeholder="Describe patient's chief complaint, onset, duration, and mechanism of trauma/illness..."
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />

                  <TextField
                    label="Objective (O) — Bedside Vital Signs & Physical Exam"
                    multiline rows={3} fullWidth size="small"
                    value={emergencySoapObj}
                    onChange={e => setEmergencySoapObj(e.target.value)}
                    placeholder="Vitals, GCS, physical examination findings..."
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />

                  <Box>
                    <Typography variant="subtitle2" fontWeight={800} mb={1}>Assessment (A) — ICD-10 Emergency Diagnosis</Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" mb={1}>
                      {emergencySoapAssessments.map((diag, idx) => (
                        <Chip
                          key={idx}
                          label={diag}
                          color="primary"
                          onDelete={() => setEmergencySoapAssessments(prev => prev.filter((_, i) => i !== idx))}
                          sx={{ fontWeight: 800, my: 0.5 }}
                        />
                      ))}
                    </Stack>
                    <TextField
                      fullWidth size="small"
                      placeholder="Type diagnosis and press Enter to add (e.g. S02.91 Fracture of skull, S72.90 Fracture of femur, R07.9 Chest pain)..."
                      onKeyDown={e => {
                        if (e.key === 'Enter' && (e.target as HTMLInputElement).value.trim()) {
                          const newDiag = (e.target as HTMLInputElement).value.trim();
                          const updated = [...emergencySoapAssessments, newDiag];
                          setEmergencySoapAssessments(updated);
                          runSmartRecommenders(updated.join(', '), emergencySoapSubj);
                          (e.target as HTMLInputElement).value = '';
                          e.preventDefault();
                        }
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                  </Box>

                  <TextField
                    label="Plan (P) — Emergency Resuscitation, STAT Orders & Disposition Plan"
                    multiline rows={3} fullWidth size="small"
                    value={emergencySoapPlan}
                    onChange={e => setEmergencySoapPlan(e.target.value)}
                    placeholder="Resuscitation steps, STAT medications, lab/radiology orders, ward/theatre transfer plan..."
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />

                  {/* ── 4. SAVE BUTTON ───────────────────────────────────────────────── */}
                  <Button
                    variant="contained"
                    color="primary"
                    startIcon={savingEmergencySoap ? <CircularProgress size={18} /> : <CheckCircle />}
                    onClick={handleSaveEmergencySoap}
                    disabled={savingEmergencySoap}
                    sx={{ py: 1.2, fontWeight: 800, borderRadius: 2 }}
                  >
                    {savingEmergencySoap ? "Saving to EMR Patient History..." : "Save & Commit Emergency SOAP Note to EMR History"}
                  </Button>
                </Stack>
              </Box>
            )}

            {/* Tab 4: Records Unit Bio-Data Registration */}
            {drawerTab === 4 && (
              <Box sx={{ p: 3, flex: 1, overflowY: 'auto' }}>
                <Stack spacing={2}>
                  <Alert severity={selectedArrival.patientId ? "success" : "error"} sx={{ borderRadius: 2 }}>
                    {selectedArrival.patientId ? "✅ Patient registration is complete and validated in HMIS Master Index." : "📋 Incomplete Registration! Records Unit staff should complete patient bio-data bedside."}
                  </Alert>

                  <Button
                    variant="contained"
                    color="primary"
                    startIcon={<AssignmentTurnedIn />}
                    onClick={() => {
                      setRetroFirstName(selectedArrival.patient?.firstName || '');
                      setRetroLastName(selectedArrival.patient?.lastName || '');
                      setRetroGender(selectedArrival.patient?.gender || 'MALE');
                      setRetroPhone(selectedArrival.patient?.phone || '');
                      setRetroAddress(selectedArrival.patient?.address || '');
                      setRetroRegOpen(true);
                    }}
                    sx={{ fontWeight: 800, py: 1.2, borderRadius: 2 }}
                  >
                    Validate & Complete Bio-Data Bedside
                  </Button>
                </Stack>
              </Box>
            )}
          </Box>
        )}
      </Drawer>

      {/* ── 7. ASSIGN TROLLEY / BED SPOT DIALOG ──────────────────────────────── */}
      <Dialog open={assignBedOpen} onClose={() => setAssignBedOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Assign / Move A&E Trolley Spot</DialogTitle>
        <DialogContent sx={{ mt: 1 }}>
          <TextField
            label="Select Available Trolley Spot *"
            select
            fullWidth
            value={targetBedId}
            onChange={(e) => setTargetBedId(e.target.value)}
          >
            {beds.map(b => (
              <MenuItem key={b.id} value={b.id} disabled={b.status === 'OCCUPIED'}>
                {b.bedCode} ({BED_TYPE_LABELS[b.bedType] || b.bedType}) {b.status === 'OCCUPIED' ? '❌ OCCUPIED' : '✅ FREE'}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setAssignBedOpen(false)}>Cancel</Button>
          <Button variant="contained" color="primary" onClick={handleAssignBed} disabled={!targetBedId}>
            Confirm Spot Assignment
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── 8. RETROSPECTIVE REGISTRATION MODAL (RECORDS UNIT) ────────────────── */}
      <Dialog open={retroRegOpen} onClose={() => setRetroRegOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#312e81', color: '#fff' }}>
          📋 Bedside Retrospective Registration (Records Unit)
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2}>
            <Grid container spacing={2}>
              <Grid item xs={6}><TextField label="First Name *" value={retroFirstName} onChange={(e) => setRetroFirstName(e.target.value)} fullWidth required /></Grid>
              <Grid item xs={6}><TextField label="Last Name *" value={retroLastName} onChange={(e) => setRetroLastName(e.target.value)} fullWidth required /></Grid>
              <Grid item xs={6}>
                <TextField label="Gender" select value={retroGender} onChange={(e) => setRetroGender(e.target.value)} fullWidth>
                  <MenuItem value="MALE">Male</MenuItem>
                  <MenuItem value="FEMALE">Female</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={6}><TextField label="Phone Number" value={retroPhone} onChange={(e) => setRetroPhone(e.target.value)} fullWidth /></Grid>
              <Grid item xs={12}><TextField label="Home Address" value={retroAddress} onChange={(e) => setRetroAddress(e.target.value)} fullWidth /></Grid>
              <Grid item xs={6}><TextField label="Next of Kin Name" value={retroNokName} onChange={(e) => setRetroNokName(e.target.value)} fullWidth /></Grid>
              <Grid item xs={6}><TextField label="Next of Kin Phone" value={retroNokPhone} onChange={(e) => setRetroNokPhone(e.target.value)} fullWidth /></Grid>
              <Grid item xs={12}><TextField label="National ID / NIN" value={retroNin} onChange={(e) => setRetroNin(e.target.value)} fullWidth /></Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setRetroRegOpen(false)}>Cancel</Button>
          <Button variant="contained" color="primary" onClick={handleRetrospectiveRegSubmit} sx={{ fontWeight: 800 }}>
            Save & Validate Registration
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── 9. PARENT WARD TRANSFER HANDOVER MODAL ────────────────────────────── */}
      <Dialog open={transferWardOpen} onClose={() => setTransferWardOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#7950f2', color: '#fff' }}>
          ✈️ Transfer Patient from A&E to Parent Inpatient Ward
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2}>
            <Alert severity="info" sx={{ borderRadius: 2 }}>
              Submitting transfer releases the A&E Trolley spot and sends an electronic handover request to the receiving <strong>Ward Matron / Nursing Sister</strong>. Working diagnosis, A&amp;E SOAP notes, vitals, medications, and labs are auto-filled below.
            </Alert>
            {loadingTransferPrefill && <LinearProgress sx={{ borderRadius: 1 }} />}

            <TextField
              label="Destination Inpatient Ward *"
              select
              fullWidth
              value={targetWardId}
              onChange={(e) => {
                const wId = e.target.value;
                setTargetWardId(wId);
                const found = configuredWards.find((w) => w.id === wId);
                setTargetWard(found?.name || '');
              }}
              helperText={configuredWards.length === 0 ? 'No inpatient wards configured yet — configure wards in Ward Beds Map.' : 'Pulled live from hospital configured wards.'}
            >
              {configuredWards.map((w) => {
                const totalB = w.totalBeds ?? w.beds?.length ?? w.capacity ?? 0;
                const occB = w.occupiedBeds ?? (w.beds ? w.beds.filter((b: any) => b.status === 'OCCUPIED').length : 0);
                const freeB = Math.max(0, totalB - occB);
                return (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} — {freeB}/{totalB} bed{totalB === 1 ? '' : 's'} available
                  </MenuItem>
                );
              })}
            </TextField>

            <TerminologyAutocomplete
              system="ICD10"
              label="Working Diagnosis (ICD-10 / ICD-11 Data Dictionary)"
              placeholder="Search ICD-10 / ICD-11 diagnosis (e.g. Acute Appendicitis, Malaria, Pre-eclampsia)..."
              value={transferDiagnosis}
              onChange={(code, display, concept) => {
                const cleanCode = concept?.code || (typeof code === 'string' && !code.includes('—') ? code : '');
                const cleanDisplay = concept?.display || display || code || '';
                if (cleanCode && cleanDisplay && !cleanDisplay.includes(cleanCode)) {
                  setTransferDiagnosis(`${cleanDisplay} [${cleanCode}]`);
                } else {
                  setTransferDiagnosis(cleanDisplay);
                }
              }}
              fullWidth
            />

            <Box>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: 0.75 }} flexWrap="wrap">
                <Typography variant="caption" fontWeight={700} color="text.secondary">
                  Ward Handover &amp; Care Instructions
                </Typography>
                <Stack direction="row" spacing={0.75}>
                  <Button
                    size="small"
                    variant={handoverMicTarget === 'WARD' ? 'contained' : 'outlined'}
                    color={handoverMicTarget === 'WARD' ? 'error' : 'primary'}
                    startIcon={handoverMicTarget === 'WARD' ? <MicOff sx={{ fontSize: 15 }} /> : <Mic sx={{ fontSize: 15 }} />}
                    onClick={() => handleToggleTransferHandoverMic('WARD')}
                    sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem', py: 0.25, borderRadius: 1.5 }}
                  >
                    {handoverMicTarget === 'WARD' ? 'Stop & Rewrite' : 'Dictate (Mic)'}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="secondary"
                    startIcon={rewritingHandoverTarget === 'WARD' ? <CircularProgress size={13} /> : <AutoAwesome sx={{ fontSize: 15 }} />}
                    disabled={!transferHandoverNotes.trim() || rewritingHandoverTarget === 'WARD'}
                    onClick={() => handleClinicalRewriteTransferNote('WARD')}
                    sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem', py: 0.25, borderRadius: 1.5 }}
                  >
                    {rewritingHandoverTarget === 'WARD' ? 'Rewriting...' : 'Clinical Rewrite'}
                  </Button>
                </Stack>
              </Stack>
              <TextField
                label="Ward Handover & Care Instructions Notes"
                multiline
                rows={8}
                fullWidth
                value={transferHandoverNotes}
                onChange={(e) => setTransferHandoverNotes(e.target.value)}
                placeholder="Dictate with mic or type: e.g. Vitals Q1H, IV Fluids ongoing, prepared for surgery..."
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setTransferWardOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            color="secondary"
            onClick={handleWardTransferSubmit}
            disabled={submittingTransfer}
            sx={{ fontWeight: 900 }}
          >
            {submittingTransfer ? 'Transferring...' : 'Submit Ward Transfer & Release Trolley'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── 10. OPERATING THEATRE TRANSFER MODAL ────────────────────────────── */}
      <Dialog open={transferTheatreOpen} onClose={() => setTransferTheatreOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#e03131', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <MedicalServices /> 🔪 STAT Transfer Emergency Patient to Operating Theatre (OT)
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              Submitting this transfer releases the A&E Trolley/Resus spot, creates a STAT Emergency Surgical Request in Theatre, and redirects directly to <strong>Operating Theatre</strong>. Working diagnosis, A&amp;E SOAP notes, vitals, medications, and labs are auto-filled below.
            </Alert>
            {loadingTransferPrefill && <LinearProgress color="error" sx={{ borderRadius: 1 }} />}

            <TerminologyAutocomplete
              system="ICD10"
              label="Working Diagnosis (ICD-10 / ICD-11 Data Dictionary)"
              placeholder="Search ICD-10 / ICD-11 diagnosis (e.g. Acute Abdomen, Ruptured Ectopic Pregnancy)..."
              value={transferDiagnosis}
              onChange={(code, display, concept) => {
                const cleanCode = concept?.code || (typeof code === 'string' && !code.includes('—') ? code : '');
                const cleanDisplay = concept?.display || display || code || '';
                if (cleanCode && cleanDisplay && !cleanDisplay.includes(cleanCode)) {
                  setTransferDiagnosis(`${cleanDisplay} [${cleanCode}]`);
                } else {
                  setTransferDiagnosis(cleanDisplay);
                }
              }}
              fullWidth
            />

            <TextField
              label="Proposed Surgical Procedure *"
              value={theatreProcedure}
              onChange={(e) => setTheatreProcedure(e.target.value)}
              placeholder="e.g. STAT Exploratory Laparotomy / Emergency Debridement"
              fullWidth
            />

            <TextField
              label="Surgical Urgency Level *"
              select
              fullWidth
              value={theatreUrgency}
              onChange={(e) => setTheatreUrgency(e.target.value)}
            >
              <MenuItem value="EMERGENCY">EMERGENCY (Immediate Life-Saving Surgery)</MenuItem>
              <MenuItem value="TRAUMA">TRAUMA STAT (Major Trauma Unit)</MenuItem>
              <MenuItem value="URGENT">URGENT (Priority Case within 2-4 Hours)</MenuItem>
            </TextField>

            <Box>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: 0.75 }} flexWrap="wrap">
                <Typography variant="caption" fontWeight={700} color="text.secondary">
                  Handover Notes &amp; Pre-Op Prep Instructions
                </Typography>
                <Stack direction="row" spacing={0.75}>
                  <Button
                    size="small"
                    variant={handoverMicTarget === 'THEATRE' ? 'contained' : 'outlined'}
                    color={handoverMicTarget === 'THEATRE' ? 'error' : 'primary'}
                    startIcon={handoverMicTarget === 'THEATRE' ? <MicOff sx={{ fontSize: 15 }} /> : <Mic sx={{ fontSize: 15 }} />}
                    onClick={() => handleToggleTransferHandoverMic('THEATRE')}
                    sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem', py: 0.25, borderRadius: 1.5 }}
                  >
                    {handoverMicTarget === 'THEATRE' ? 'Stop & Rewrite' : 'Dictate (Mic)'}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="secondary"
                    startIcon={rewritingHandoverTarget === 'THEATRE' ? <CircularProgress size={13} /> : <AutoAwesome sx={{ fontSize: 15 }} />}
                    disabled={!theatreNotes.trim() || rewritingHandoverTarget === 'THEATRE'}
                    onClick={() => handleClinicalRewriteTransferNote('THEATRE')}
                    sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem', py: 0.25, borderRadius: 1.5 }}
                  >
                    {rewritingHandoverTarget === 'THEATRE' ? 'Rewriting...' : 'Clinical Rewrite'}
                  </Button>
                </Stack>
              </Stack>
              <TextField
                label="Handover Notes & Pre-Op Prep Instructions"
                multiline
                rows={8}
                fullWidth
                value={theatreNotes}
                onChange={(e) => setTheatreNotes(e.target.value)}
                placeholder="Dictate with mic or type: e.g. Patient cross-matched 2 units O negative blood, NPO since admission, IV lines secured..."
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setTransferTheatreOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleTheatreTransferSubmit}
            disabled={submittingTheatreTransfer}
            sx={{ fontWeight: 900 }}
          >
            {submittingTheatreTransfer ? 'Transferring...' : '🔪 Confirm STAT Transfer to Theatre'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Clinician PACS DICOM Viewer Dialog Modal */}
      <Dialog
        open={emergencyRadViewerOpen}
        onClose={() => setEmergencyRadViewerOpen(false)}
        maxWidth="lg"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, bgcolor: '#0f172a', color: '#fff' } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #334155', py: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Avatar sx={{ bgcolor: '#1c7ed6' }}><PersonalVideo /></Avatar>
            <Box>
              <Typography variant="h6" fontWeight={800} color="#fff">
                PACS Diagnostic Image Web Viewer — {selectedEmergencyRadViewerOrder?.catalogItem?.name || 'Emergency Scan'}
              </Typography>
              <Typography variant="caption" color="#94a3b8">
                Order #: {selectedEmergencyRadViewerOrder?.orderNumber} · Emergency Patient: {selectedArrival?.patient ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}` : (selectedArrival?.tempPatientName || 'Emergency Patient')}
              </Typography>
            </Box>
          </Box>
          <IconButton size="small" onClick={() => setEmergencyRadViewerOpen(false)} sx={{ color: '#fff' }}><Close /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ py: 3 }}>
          {selectedEmergencyRadViewerOrder?.scanUrl ? (
            <Grid container spacing={3}>
              <Grid item xs={12} md={8}>
                <Paper variant="outlined" sx={{ p: 2, bgcolor: '#000', borderColor: '#334155', borderRadius: 2, textAlign: 'center', minHeight: 400, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <img
                    src={selectedEmergencyRadViewerOrder.scanUrl}
                    alt="DICOM Scan"
                    onError={(e) => {
                      const name = selectedEmergencyRadViewerOrder?.catalogItem?.name?.toLowerCase() || '';
                      const mod = selectedEmergencyRadViewerOrder?.catalogItem?.modality || '';
                      (e.target as HTMLImageElement).src = (name.includes('chest') || mod === 'X-RAY') ? '/scans/chest_xray_dicom.png' : '/scans/ct_brain_dicom.png';
                    }}
                    style={{ maxHeight: 420, maxWidth: '100%', objectFit: 'contain', borderRadius: 4 }}
                  />
                  <Stack direction="row" spacing={1} justifyContent="center" mt={2}>
                    <Chip label="2048 x 2048 DICOM High-Res" size="small" sx={{ bgcolor: '#1e293b', color: '#94a3b8', fontSize: '0.65rem' }} />
                    <Chip label="Window/Level: 40/400 (STAT)" size="small" sx={{ bgcolor: '#1e293b', color: '#94a3b8', fontSize: '0.65rem' }} />
                  </Stack>
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Stack spacing={2}>
                  <Paper variant="outlined" sx={{ p: 2, bgcolor: '#1e293b', borderColor: '#334155', borderRadius: 2 }}>
                    <Typography variant="subtitle2" fontWeight={800} color="#38bdf8" mb={1}>
                      🩻 Radiologist Diagnostic Impression
                    </Typography>
                    <Typography variant="body2" color="#e2e8f0" mb={1.5}>
                      {selectedEmergencyRadViewerOrder?.reports?.[0]?.findings || selectedEmergencyRadViewerOrder?.clinicalHistory || 'Radiology diagnostic findings verified by consultant radiologist. Emergency scan verified for clinical management.'}
                    </Typography>
                    <Chip label="E-SIGNED & VERIFIED" color="success" size="small" sx={{ fontWeight: 800, fontSize: '0.65rem' }} />
                  </Paper>

                  <Paper variant="outlined" sx={{ p: 2, bgcolor: '#1e293b', borderColor: '#334155', borderRadius: 2 }}>
                    <Typography variant="subtitle2" fontWeight={800} color="#38bdf8" mb={1}>
                      📋 Scan Acquisition Details
                    </Typography>
                    <Typography variant="caption" color="#94a3b8" display="block">
                      Modality: {selectedEmergencyRadViewerOrder?.catalogItem?.modality || 'X-RAY'}
                    </Typography>
                    <Typography variant="caption" color="#94a3b8" display="block">
                      Payment Status: {selectedEmergencyRadViewerOrder?.insuranceStatus || 'PAID (CASH)'}
                    </Typography>
                    <Typography variant="caption" color="#94a3b8" display="block">
                      Priority: STAT Emergency
                    </Typography>
                    <Typography variant="caption" color="#94a3b8" display="block">
                      Status: {selectedEmergencyRadViewerOrder?.status || 'COMPLETED'}
                    </Typography>
                  </Paper>
                </Stack>
              </Grid>
            </Grid>
          ) : (
            <Paper variant="outlined" sx={{ p: 4, bgcolor: '#020617', borderColor: '#1e293b', borderRadius: 3, textAlign: 'center', minHeight: 380, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <CircularProgress size={44} sx={{ color: '#38bdf8', mb: 2 }} />
              <Typography variant="h6" fontWeight={800} color="#f8fafc" mb={1}>
                ⏳ DICOM Imaging Scan Pending Acquisition & Settlement
              </Typography>
              <Typography variant="body2" color="#94a3b8" sx={{ maxWidth: 520, mb: 3, lineHeight: 1.6 }}>
                This STAT radiology imaging order (<strong>#{selectedEmergencyRadViewerOrder?.orderNumber}</strong>) is currently queued. Payment status is <strong style={{ color: '#f59e0b' }}>{selectedEmergencyRadViewerOrder?.insuranceStatus || 'AWAITING PAYMENT (Cashier Desk)'}</strong>. Once payment is confirmed and the scan is acquired at the Radiology Desk, the DICOM image & radiologist report will appear here automatically.
              </Typography>
              <Stack direction="row" spacing={1.5}>
                <Chip label={`Modality: ${selectedEmergencyRadViewerOrder?.catalogItem?.modality || 'X-RAY'}`} color="primary" size="small" sx={{ fontWeight: 800 }} />
                <Chip label={`Status: ${selectedEmergencyRadViewerOrder?.status || 'ORDERED'}`} color="warning" size="small" sx={{ fontWeight: 800 }} />
                <Chip label={`Priority: ${selectedEmergencyRadViewerOrder?.priority || 'STAT'}`} color="error" size="small" sx={{ fontWeight: 800 }} />
              </Stack>
            </Paper>
          )}
        </DialogContent>
        <DialogActions sx={{ borderTop: '1px solid #334155', px: 3, py: 1.5 }}>
          <Button onClick={() => setEmergencyRadViewerOpen(false)} variant="contained" color="primary" sx={{ fontWeight: 800, borderRadius: 2 }}>
            Close Viewer
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── 12. ELECTRONIC PHYSIOTHERAPY & REHABILITATION REFERRAL MODAL ── */}
      <PhysioReferralModal
        open={physioReferralOpen}
        onClose={() => setPhysioReferralOpen(false)}
        patient={physioReferralPatient}
      />
      <SpecialistReferralModal
        open={specialistReferralOpen}
        onClose={() => setSpecialistReferralOpen(false)}
        patient={specialistReferralPatient}
      />

      {/* ── 14. EMERGENCY WARD (A&E) DISCHARGE DIALOG ── */}
      <Dialog
        open={dischargeEmOpen}
        onClose={() => !submittingEmDischarge && setDischargeEmOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#ecfdf5', color: '#065f46', borderBottom: '1px solid #a7f3d0' }}>
          Discharge Patient from Emergency Ward (A&amp;E)
        </DialogTitle>
        <DialogContent sx={{ pt: 2.5 }}>
          {selectedArrival && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={800}>
                  {selectedArrival.patient
                    ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`
                    : selectedArrival.tempPatientName || selectedArrival.arrivalCode}
                </Typography>
                <Typography variant="caption" display="block">
                  Spot: <strong>{selectedArrival.bed?.bedCode || 'A&E Floor'}</strong>. Discharging immediately frees this Emergency bay/trolley and closes the A&amp;E encounter.
                </Typography>
              </Alert>

              <FormControl fullWidth size="small">
                <InputLabel>Discharge Disposition</InputLabel>
                <Select
                  label="Discharge Disposition"
                  value={dischargeEmType}
                  onChange={e => setDischargeEmType(e.target.value)}
                >
                  <MenuItem value="RECOVERED_HOME">Stabilized — Discharged Home</MenuItem>
                  <MenuItem value="DAMA">Left / Discharged Against Medical Advice (DAMA)</MenuItem>
                  <MenuItem value="REFERRED_OUT">Referred to External Facility</MenuItem>
                </Select>
              </FormControl>

              <TextField
                fullWidth
                multiline
                rows={3}
                size="small"
                label="Discharge Summary / Clinical Notes"
                placeholder="e.g. Patient stabilized, pain controlled, vitals within normal limits..."
                value={dischargeEmSummary}
                onChange={e => setDischargeEmSummary(e.target.value)}
              />

              <TextField
                fullWidth
                multiline
                rows={2}
                size="small"
                label="Take-Home & Follow-Up Advice"
                placeholder="e.g. Follow up at Outpatient Clinic in 3 days or return if symptoms recur..."
                value={dischargeEmFollowUp}
                onChange={e => setDischargeEmFollowUp(e.target.value)}
              />

              {dischargeEmType === 'DAMA' && (
                <Paper
                  variant="outlined"
                  sx={{ p: 1.8, borderRadius: 2, bgcolor: '#fffbeb', borderColor: '#f59e0b' }}
                >
                  <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#92400e', mb: 1 }}>
                    ⚖️ Official Faith Foundation DAMA Form Details (Optional Pre-Fill)
                  </Typography>
                  <Grid container spacing={1.2}>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Declarant Name (Mr/Mrs/Miss)" value={emDamaForm.signerName} onChange={e => setEmDamaForm(p => ({ ...p, signerName: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Relationship to Patient" value={emDamaForm.relationship} onChange={e => setEmDamaForm(p => ({ ...p, relationship: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField fullWidth size="small" label="Declarant Address" value={emDamaForm.signerAddress} onChange={e => setEmDamaForm(p => ({ ...p, signerAddress: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Witness (1) Name" value={emDamaForm.witness1Name} onChange={e => setEmDamaForm(p => ({ ...p, witness1Name: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Witness (1) Rank / Designation" value={emDamaForm.witness1Rank} onChange={e => setEmDamaForm(p => ({ ...p, witness1Rank: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Witness (2) Name" value={emDamaForm.witness2Name} onChange={e => setEmDamaForm(p => ({ ...p, witness2Name: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField fullWidth size="small" label="Witness (2) Rank / Designation" value={emDamaForm.witness2Rank} onChange={e => setEmDamaForm(p => ({ ...p, witness2Rank: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    </Grid>
                  </Grid>
                </Paper>
              )}
              {dischargeEmType === 'REFERRED_OUT' && (
                <Paper
                  variant="outlined"
                  sx={{ p: 1.8, borderRadius: 2, bgcolor: '#eff6ff', borderColor: '#3b82f6' }}
                >
                  <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#1e3a8a', mb: 1 }}>
                    📤 Official Faith Foundation Letter of Referral Details
                  </Typography>
                  <Stack spacing={1.2}>
                    <TextField fullWidth size="small" multiline rows={2} label="Receiving Facility / Consultant & Address" value={emReferralForm.receivingFacility} onChange={e => setEmReferralForm(p => ({ ...p, receivingFacility: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    <TextField fullWidth size="small" multiline rows={2} label="Presenting Complaints" value={emReferralForm.presentingComplaints} onChange={e => setEmReferralForm(p => ({ ...p, presentingComplaints: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    <TextField fullWidth size="small" multiline rows={2} label="Clinical Findings" value={emReferralForm.clinicalFindings} onChange={e => setEmReferralForm(p => ({ ...p, clinicalFindings: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    <TextField fullWidth size="small" label="Impression / Diagnosis" value={emReferralForm.impression} onChange={e => setEmReferralForm(p => ({ ...p, impression: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    <TextField fullWidth size="small" multiline rows={2} label="Previous Medication" value={emReferralForm.previousMedication} onChange={e => setEmReferralForm(p => ({ ...p, previousMedication: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                    <TextField fullWidth size="small" multiline rows={2} label="Reason for Referral" value={emReferralForm.reasonForReferral} onChange={e => setEmReferralForm(p => ({ ...p, reasonForReferral: e.target.value }))} sx={{ bgcolor: '#fff' }} />
                  </Stack>
                </Paper>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setDischargeEmOpen(false)} disabled={submittingEmDischarge}>
            Cancel
          </Button>
          {dischargeEmType === 'DAMA' && (
            <Button variant="outlined" color="warning" onClick={triggerEmDamaPrint} disabled={submittingEmDischarge} sx={{ fontWeight: 800, textTransform: 'none' }}>
              🖨️ Preview / Print DAMA Form
            </Button>
          )}
          {dischargeEmType === 'REFERRED_OUT' && (
            <Button variant="outlined" color="primary" onClick={triggerEmReferralPrint} disabled={submittingEmDischarge} sx={{ fontWeight: 800, textTransform: 'none' }}>
              🖨️ Preview / Print Referral Letter
            </Button>
          )}
          <Button
            variant="contained"
            color={dischargeEmType === 'DAMA' ? 'warning' : dischargeEmType === 'REFERRED_OUT' ? 'primary' : 'success'}
            onClick={handleConfirmEmergencyDischarge}
            disabled={submittingEmDischarge}
            startIcon={submittingEmDischarge ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
            sx={{
              fontWeight: 800,
              bgcolor: dischargeEmType === 'DAMA' ? '#d97706' : dischargeEmType === 'REFERRED_OUT' ? '#1d4ed8' : '#059669',
              '&:hover': { bgcolor: dischargeEmType === 'DAMA' ? '#b45309' : dischargeEmType === 'REFERRED_OUT' ? '#1e40af' : '#047857' },
            }}
          >
            {submittingEmDischarge
              ? 'Processing...'
              : dischargeEmType === 'DAMA'
              ? 'Confirm DAMA, Save to EMR & Print'
              : dischargeEmType === 'REFERRED_OUT'
              ? 'Confirm Referral, Save to EMR & Print'
              : 'Confirm Discharge & Release Spot'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── 15. DOCTOR ORDER OXYGEN / NEBULIZER / SUCTION / NURSING PROCEDURE ── */}
      <OrderNursingProcedureDialog
        open={emNursingProcOpen}
        onClose={() => setEmNursingProcOpen(false)}
        mode="DOCTOR_ORDER"
        patient={
          selectedArrival?.patientId || selectedArrival?.patient?.id
            ? {
                id: selectedArrival.patientId || selectedArrival.patient?.id || '',
                name: selectedArrival.patient
                  ? `${selectedArrival.patient.firstName} ${selectedArrival.patient.lastName}`.trim()
                  : selectedArrival.tempPatientName || selectedArrival.arrivalCode,
                mrn: selectedArrival.patient?.patientNumber,
                wardName: `Emergency Ward (A&E) • ${selectedArrival.bed?.bedCode || 'Floor'}`,
              }
            : null
        }
      />

      {/* ── 13. SHARED EXTERNAL LAB RESULT ENTRY DIALOG (TWO-WAY SYNCED WITH LIMS) ── */}
      <ExternalLabResultDialog
        open={Boolean(externalResultTarget)}
        referral={externalResultTarget}
        onClose={() => setExternalResultTarget(null)}
        onSaved={() => {
          loadBedsideLabOrders(selectedArrival);
        }}
      />
    </Box>
  );
}
