export interface LabPanelParameter {
  name: string;
  value: string;
  referenceRange: string;
  unit: string;
  flag?: 'LOW' | 'HIGH' | 'NORMAL' | '';
}

const FBC_FULL_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'WBC', referenceRange: '3.50-9.50', unit: '10^3/uL' },
  { name: 'Neu%', referenceRange: '40.0-75.0', unit: '%' },
  { name: 'Lym%', referenceRange: '20.0-50.0', unit: '%' },
  { name: 'Mon%', referenceRange: '3.0-10.0', unit: '%' },
  { name: 'Eos%', referenceRange: '0.4-8.0', unit: '%' },
  { name: 'Bas%', referenceRange: '0.0-1.0', unit: '%' },
  { name: 'Neu#', referenceRange: '1.80-6.30', unit: '10^3/uL' },
  { name: 'Lym#', referenceRange: '1.10-3.20', unit: '10^3/uL' },
  { name: 'Mon#', referenceRange: '0.10-0.60', unit: '10^3/uL' },
  { name: 'Eos#', referenceRange: '0.02-0.52', unit: '10^3/uL' },
  { name: 'Bas#', referenceRange: '0.00-0.06', unit: '10^3/uL' },
  { name: '*ALY#', referenceRange: '0.00-0.20', unit: '10^3/uL' },
  { name: '*ALY%', referenceRange: '0.0-2.0', unit: '%' },
  { name: '*LIC#', referenceRange: '0.00-0.20', unit: '10^3/uL' },
  { name: '*LIC%', referenceRange: '0.0-2.5', unit: '%' },
  { name: '*NRBC#', referenceRange: '0.000-9999.999', unit: '10^3/uL' },
  { name: '*NRBC%', referenceRange: '0.00-9999.99', unit: '%' },
  { name: 'RBC', referenceRange: '3.80-5.80', unit: '10^6/uL' },
  { name: 'HGB', referenceRange: '11.5-17.5', unit: 'g/dL' },
  { name: 'HCT', referenceRange: '35.0-50.0', unit: '%' },
  { name: 'MCV', referenceRange: '82.0-100.0', unit: 'fL' },
  { name: 'MCH', referenceRange: '27.0-34.0', unit: 'pg' },
  { name: 'MCHC', referenceRange: '31.6-35.4', unit: 'g/dL' },
  { name: 'RDW-CV', referenceRange: '11.0-16.0', unit: '%' },
  { name: 'RDW-SD', referenceRange: '35.0-56.0', unit: 'fL' },
  { name: '*Mentzr', referenceRange: '', unit: '' },
  { name: '*RDWI', referenceRange: '', unit: '' },
  { name: 'PLT', referenceRange: '125-350', unit: '10^3/uL' },
  { name: 'MPV', referenceRange: '6.5-12.0', unit: 'fL' },
  { name: 'PDW-SD', referenceRange: '9.0-17.0', unit: 'fL' },
  { name: 'PDW-CV', referenceRange: '10.0-17.9', unit: '%' },
  { name: 'PCT', referenceRange: '0.108-0.282', unit: '%' },
  { name: 'P-LCR', referenceRange: '11.0-45.0', unit: '%' },
  { name: 'P-LCC', referenceRange: '30-90', unit: '10^3/uL' },
];

const WBC_DIFF_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = FBC_FULL_PARAMETERS.slice(0, 11);

const UECR_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'Sodium (Na+)', referenceRange: '135-145', unit: 'mmol/L' },
  { name: 'Potassium (K+)', referenceRange: '3.5-5.1', unit: 'mmol/L' },
  { name: 'Chloride (Cl-)', referenceRange: '96-108', unit: 'mmol/L' },
  { name: 'Bicarbonate (HCO3-)', referenceRange: '22-29', unit: 'mmol/L' },
  { name: 'Urea', referenceRange: '2.5-7.8', unit: 'mmol/L' },
  { name: 'Creatinine', referenceRange: '60-110', unit: 'umol/L' },
  { name: 'eGFR', referenceRange: '> 90', unit: 'mL/min' },
];

const LFT_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'Total Bilirubin', referenceRange: '0.2-1.2', unit: 'mg/dL' },
  { name: 'Direct Bilirubin', referenceRange: '0.0-0.4', unit: 'mg/dL' },
  { name: 'AST (SGOT)', referenceRange: '10-40', unit: 'U/L' },
  { name: 'ALT (SGPT)', referenceRange: '7-56', unit: 'U/L' },
  { name: 'ALP', referenceRange: '44-147', unit: 'U/L' },
  { name: 'GGT', referenceRange: '9-48', unit: 'U/L' },
  { name: 'Total Protein', referenceRange: '6.0-8.3', unit: 'g/dL' },
  { name: 'Albumin', referenceRange: '3.5-5.0', unit: 'g/dL' },
];

const LIPID_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'Total Cholesterol', referenceRange: '0-5.2', unit: 'mmol/L' },
  { name: 'Triglycerides', referenceRange: '0-1.7', unit: 'mmol/L' },
  { name: 'HDL Cholesterol', referenceRange: '1.0-2.5', unit: 'mmol/L' },
  { name: 'LDL Cholesterol', referenceRange: '0-3.4', unit: 'mmol/L' },
  { name: 'VLDL', referenceRange: '0.1-0.8', unit: 'mmol/L' },
];

const URINALYSIS_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'Appearance', referenceRange: 'Clear', unit: '' },
  { name: 'Color', referenceRange: 'Amber/Straw', unit: '' },
  { name: 'Specific Gravity', referenceRange: '1.005-1.030', unit: '' },
  { name: 'pH', referenceRange: '5.0-8.0', unit: '' },
  { name: 'Protein', referenceRange: 'Negative', unit: '' },
  { name: 'Glucose', referenceRange: 'Negative', unit: '' },
  { name: 'Ketones', referenceRange: 'Negative', unit: '' },
  { name: 'Bilirubin', referenceRange: 'Negative', unit: '' },
  { name: 'Urobilinogen', referenceRange: 'Normal', unit: '' },
  { name: 'Nitrite', referenceRange: 'Negative', unit: '' },
  { name: 'Blood', referenceRange: 'Negative', unit: '' },
  { name: 'Leukocytes', referenceRange: 'Negative', unit: '' },
];

const WIDAL_PARAMETERS: Array<Omit<LabPanelParameter, 'value'>> = [
  { name: 'S. typhi O', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. typhi H', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi A (O)', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi A (H)', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi B (O)', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi B (H)', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi C (O)', referenceRange: '< 1:80', unit: 'Titre' },
  { name: 'S. paratyphi C (H)', referenceRange: '< 1:80', unit: 'Titre' },
];

export function getLabPanelTemplate(testName?: string, testCode?: string): LabPanelParameter[] | null {
  const n = `${testName || ''} ${testCode || ''}`.toLowerCase();
  if (/full blood count|\bfbc\b|\bcbc\b|complete blood|haematology analysis|hematology analysis|blood count/.test(n)) {
    return FBC_FULL_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/\bwbc\b|white blood cell|differential/.test(n)) {
    return WBC_DIFF_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/electrolyte|u\/e\/cr|\buecr\b|\be\/u\/cr\b|renal function|\brft\b|kidney function/.test(n)) {
    return UECR_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/liver function|\blft\b|hepatic panel/.test(n)) {
    return LFT_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/lipid profile|cholesterol panel|fasting lipid/.test(n)) {
    return LIPID_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/urinalysis|urine dipstick|urine m\/c\/s/.test(n)) {
    return URINALYSIS_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  if (/widal/.test(n)) {
    return WIDAL_PARAMETERS.map(p => ({ ...p, value: '' }));
  }
  return null;
}

export function evaluateParameterFlag(value: string, referenceRange: string): 'LOW' | 'HIGH' | 'NORMAL' | '' {
  const vStr = String(value || '').trim();
  const rStr = String(referenceRange || '').trim();
  if (!vStr || !rStr) return '';
  const num = parseFloat(vStr.replace(/[^\d.-]/g, ''));
  if (Number.isNaN(num)) return '';

  // Range format: "3.50-9.50" or "3.50 - 9.50"
  const rangeMatch = rStr.match(/(-?\d+(?:\.\d+)?)\s*[-–to]+\s*(-?\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1]);
    const max = parseFloat(rangeMatch[2]);
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      if (num < min) return 'LOW';
      if (num > max) return 'HIGH';
      return 'NORMAL';
    }
  }
  // Upper-bound only: "< 5.2"
  const ltMatch = rStr.match(/^<\s*(\d+(?:\.\d+)?)/);
  if (ltMatch) {
    return num >= parseFloat(ltMatch[1]) ? 'HIGH' : 'NORMAL';
  }
  // Lower-bound only: "> 90"
  const gtMatch = rStr.match(/^>\s*(\d+(?:\.\d+)?)/);
  if (gtMatch) {
    return num <= parseFloat(gtMatch[1]) ? 'LOW' : 'NORMAL';
  }
  return '';
}

const PANEL_MARKER_START = '<!--LAB_PANEL_JSON:';
const PANEL_MARKER_END = ':LAB_PANEL_JSON-->';

export function serializePanelResult(
  testName: string,
  params: LabPanelParameter[],
  additionalNotes = ''
): { summaryValue: string; resultText: string; interpretation: string } {
  const filled = params
    .filter(p => p.name.trim() && String(p.value || '').trim() !== '')
    .map(p => ({
      ...p,
      flag: evaluateParameterFlag(p.value, p.referenceRange),
    }));

  const keySummary = filled
    .slice(0, 4)
    .map(p => `${p.name}: ${p.value}${p.flag === 'HIGH' ? '↑' : p.flag === 'LOW' ? '↓' : ''}`)
    .join(', ');
  const summaryValue = filled.length > 4
    ? `${keySummary} (+${filled.length - 4} more)`
    : (keySummary || 'Panel Recorded');

  const abnormal = filled.filter(p => p.flag === 'HIGH' || p.flag === 'LOW');
  const interpretation = abnormal.length > 0
    ? `ABNORMAL (${abnormal.map(a => `${a.name} ${a.flag === 'HIGH' ? '↑' : '↓'}`).slice(0, 5).join(', ')})`
    : 'NORMAL';

  const readableLines = filled.map(
    p => `${p.name}: ${p.value} ${p.unit || ''} ${p.flag === 'HIGH' ? '[HIGH ↑]' : p.flag === 'LOW' ? '[LOW ↓]' : ''} (Ref: ${p.referenceRange || '—'})`.replace(/\s+/g, ' ').trim()
  );

  const jsonTag = `${PANEL_MARKER_START}${JSON.stringify(filled)}${PANEL_MARKER_END}`;
  const resultText = `${testName} Multi-Parameter Report (${filled.length} parameters):\n${readableLines.join('\n')}${additionalNotes ? `\n\nNotes: ${additionalNotes}` : ''}\n${jsonTag}`;

  return { summaryValue, resultText, interpretation };
}

export function parsePanelParameters(resultText?: string | null): LabPanelParameter[] | null {
  if (!resultText) return null;
  const start = resultText.indexOf(PANEL_MARKER_START);
  const end = resultText.indexOf(PANEL_MARKER_END);
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const jsonStr = resultText.slice(start + PANEL_MARKER_START.length, end);
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function stripPanelMarker(resultText?: string | null): string {
  if (!resultText) return '';
  const start = resultText.indexOf(PANEL_MARKER_START);
  const end = resultText.indexOf(PANEL_MARKER_END);
  if (start === -1 || end === -1) return resultText;
  return (resultText.slice(0, start) + resultText.slice(end + PANEL_MARKER_END.length)).trim();
}
