import { openHospitalPrintPreview } from './printPreviewHelper';

export interface DeathCertificatePrintPayload {
  certificateNumber?: string;
  deceasedName: string;
  mrn?: string;
  sex?: string;
  ageLabel?: string;
  occupation?: string;
  residentialAddress?: string;
  nokName?: string;
  nokRelationship?: string;
  dateOfAdmission?: string;
  dateOfDeath: string;
  timeOfDeath: string;
  placeOfDeath: string;
  immediateCause: string;
  immediateInterval?: string;
  antecedentCause?: string;
  antecedentInterval?: string;
  underlyingCause?: string;
  underlyingInterval?: string;
  otherConditions?: string;
  mannerOfDeath?: string;
  certifiedByDoctorName: string;
  certifiedByDesignation?: string;
  certifiedByMdcn?: string;
  issuingOfficerName?: string;
  dateIssued?: string;
}

function esc(v?: string | null): string {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * WHO-Standard Medical Certificate of Cause of Death (MCCD) — Faith Foundation Mission Hospital, Nsukka.
 * Renders inside the unified A4 Print Preview Toolbar (Print to Printer + Save as PDF).
 */
export function printOfficialDeathCertificate(data: DeathCertificatePrintPayload): boolean {
  const origin = window.location.origin;
  const issuedDate =
    data.dateIssued ||
    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return openHospitalPrintPreview({
    title: `Medical Death Certificate (MCCD) — ${data.deceasedName}`,
    pdfFileName: `Death_Certificate_${data.deceasedName}_${data.certificateNumber || 'MCCD'}`,
    styles: `
      .dc-frame {
        border: 2.5px double #1e293b;
        padding: 16px 20px;
        min-height: 256mm;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .dc-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        border-bottom: 2px solid #1e293b;
        padding-bottom: 8px;
        margin-bottom: 10px;
      }
      .dc-hdr img { width: 64px; height: 64px; object-fit: contain; }
      .dc-hdr-c { flex: 1; text-align: center; }
      .dc-hdr-c h1 { font-size: 18px; font-weight: 900; margin: 0; letter-spacing: 0.4px; }
      .dc-hdr-c .addr { font-size: 11.5px; margin-top: 2px; font-weight: 600; }
      .dc-hdr-c .sub { font-size: 10.5px; font-style: italic; }
      .dc-title-bar {
        text-align: center;
        margin: 8px 0 12px;
      }
      .dc-title-bar h2 {
        margin: 0;
        font-size: 15.5px;
        font-weight: 900;
        letter-spacing: 0.8px;
        text-decoration: underline;
      }
      .dc-serial-row {
        display: flex;
        justify-content: space-between;
        font-size: 11.5px;
        font-weight: 700;
        margin-bottom: 10px;
      }
      .dc-sec {
        font-size: 12px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        background: #1e293b;
        color: #fff;
        padding: 4px 10px;
        margin: 10px 0 7px;
      }
      .dc-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px 16px;
        font-size: 12.5px;
        margin-bottom: 6px;
      }
      .dc-field {
        display: flex;
        align-items: baseline;
        gap: 6px;
      }
      .dc-val {
        flex: 1;
        border-bottom: 1px dotted #333;
        font-weight: 700;
        padding: 0 5px;
        min-height: 16px;
      }
      table.who-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        margin-top: 4px;
      }
      table.who-table th, table.who-table td {
        border: 1px solid #334155;
        padding: 6px 8px;
        text-align: left;
        vertical-align: top;
      }
      table.who-table th {
        background: #f1f5f9;
        font-weight: 800;
        font-size: 11.5px;
      }
      .dc-sig-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 24px;
        margin-top: 18px;
        font-size: 12px;
      }
      .dc-sig-box {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        padding: 10px 12px;
        background: #f8fafc;
      }
      .dc-sig-line {
        border-bottom: 1px dotted #222;
        min-height: 22px;
        margin: 4px 0 8px;
        font-weight: 700;
      }
      .dc-footer {
        margin-top: 12px;
        border-top: 1px solid #94a3b8;
        padding-top: 5px;
        display: flex;
        justify-content: space-between;
        font-size: 10.5px;
        font-style: italic;
      }
      @media print {
        .dc-sec { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      }
    `,
    bodyHtml: `
      <div class="dc-frame">
        <div>
          <div class="dc-hdr">
            <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
            <div class="dc-hdr-c">
              <h1>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</h1>
              <div class="addr">No. 20 Ogurugu Road, Odenigbo Nsukka, Enugu State, Nigeria</div>
              <div class="sub">(Medical Arm of the Anglican Diocese of Nsukka) · Tel: 08060930444, 08068508305</div>
            </div>
            <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
          </div>

          <div class="dc-title-bar">
            <h2>MEDICAL CERTIFICATE OF CAUSE OF DEATH (WHO MCCD)</h2>
          </div>

          <div class="dc-serial-row">
            <span>Certificate Serial No.: ${esc(data.certificateNumber || 'PENDING-SERIAL')}</span>
            <span>Date Issued: ${esc(issuedDate)}</span>
          </div>

          <div class="dc-sec">1. Particulars of Deceased</div>
          <div class="dc-grid">
            <div class="dc-field" style="grid-column: span 2;"><span>Full Name of Deceased:</span><span class="dc-val">${esc(data.deceasedName)}</span></div>
            <div class="dc-field"><span>Hospital MRN / Folder No.:</span><span class="dc-val">${esc(data.mrn || '—')}</span></div>
            <div class="dc-field"><span>Sex / Age:</span><span class="dc-val">${esc(data.sex || 'N/A')} · ${esc(data.ageLabel || 'N/A')}</span></div>
            <div class="dc-field"><span>Occupation:</span><span class="dc-val">${esc(data.occupation || '—')}</span></div>
            <div class="dc-field"><span>Next of Kin:</span><span class="dc-val">${esc(data.nokName || '—')}${data.nokRelationship ? ` (${esc(data.nokRelationship)})` : ''}</span></div>
            <div class="dc-field" style="grid-column: span 2;"><span>Residential Address:</span><span class="dc-val">${esc(data.residentialAddress || '—')}</span></div>
          </div>

          <div class="dc-sec">2. Event &amp; Place of Death</div>
          <div class="dc-grid">
            <div class="dc-field"><span>Date of Death:</span><span class="dc-val">${esc(data.dateOfDeath)}</span></div>
            <div class="dc-field"><span>Exact Time of Death:</span><span class="dc-val">${esc(data.timeOfDeath)}</span></div>
            <div class="dc-field"><span>Place / Ward of Death:</span><span class="dc-val">${esc(data.placeOfDeath)}</span></div>
            <div class="dc-field"><span>Date of Admission:</span><span class="dc-val">${esc(data.dateOfAdmission || 'N/A')}</span></div>
          </div>

          <div class="dc-sec">3. Medical Certification of Cause of Death (WHO Standard)</div>
          <table class="who-table">
            <thead>
              <tr>
                <th style="width:74%;">Cause of Death (Disease or Condition Directly Leading to Death)</th>
                <th style="width:26%;">Approx. Interval Onset → Death</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Part I (a) Immediate Cause:</strong><br />${esc(data.immediateCause)}</td>
                <td>${esc(data.immediateInterval || '—')}</td>
              </tr>
              <tr>
                <td><strong>Part I (b) Antecedent Cause (Due to / as a consequence of):</strong><br />${esc(data.antecedentCause || '—')}</td>
                <td>${esc(data.antecedentInterval || '—')}</td>
              </tr>
              <tr>
                <td><strong>Part I (c) Underlying Cause (Due to / as a consequence of):</strong><br />${esc(data.underlyingCause || '—')}</td>
                <td>${esc(data.underlyingInterval || '—')}</td>
              </tr>
              <tr>
                <td colspan="2"><strong>Part II — Other Significant Conditions Contributing to Death (not related to Part I):</strong><br />${esc(data.otherConditions || 'None recorded.')}</td>
              </tr>
              <tr>
                <td colspan="2"><strong>Manner of Death:</strong> &nbsp; ${esc(data.mannerOfDeath || 'NATURAL')}</td>
              </tr>
            </tbody>
          </table>

          <div class="dc-sig-grid">
            <div class="dc-sig-box">
              <div style="font-weight:800;margin-bottom:6px;">CERTIFYING MEDICAL PRACTITIONER</div>
              <div>I hereby certify that I attended the deceased and that the cause of death stated above is true to the best of my medical knowledge.</div>
              <div style="margin-top:8px;">Name: <strong>${esc(data.certifiedByDoctorName)}</strong></div>
              <div>Designation: ${esc(data.certifiedByDesignation || 'Medical Officer')}</div>
              ${data.certifiedByMdcn ? `<div>MDCN / Staff ID: <strong>${esc(data.certifiedByMdcn)}</strong></div>` : ''}
              <div style="margin-top:8px;">Doctor's Signature:</div>
              <div class="dc-sig-line"></div>
            </div>
            <div class="dc-sig-box">
              <div style="font-weight:800;margin-bottom:6px;">HOSPITAL RECORDS / OFFICIAL STAMP</div>
              <div>Issued by Medical Records / Hospital Administration after clinical verification.</div>
              <div style="margin-top:8px;">Issuing Officer: <strong>${esc(data.issuingOfficerName || 'Records Officer')}</strong></div>
              <div>Date Issued: <strong>${esc(issuedDate)}</strong></div>
              <div style="margin-top:16px;">Official Hospital Stamp &amp; Signature:</div>
              <div class="dc-sig-line"></div>
            </div>
          </div>
        </div>

        <div class="dc-footer">
          <span>Motto: Jehovah Rapha · Official Hospital Record (For NPC Registration &amp; Legal Use)</span>
          <span>Printed: ${new Date().toLocaleString('en-GB')}</span>
        </div>
      </div>
    `,
  });
}
