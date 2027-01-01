import { openHospitalPrintPreview } from './printPreviewHelper';

export interface DischargeSummaryPrintPayload {
  patientName: string;
  patientNumber?: string;
  sex?: string;
  age?: string;
  bloodGroup?: string;
  genotype?: string;
  wardName: string;
  bedNumber?: string;
  admittedAt?: string;
  dischargedAt?: string;
  lengthOfStayDays?: number;
  dispositionLabel: string;
  allergies?: Array<{ allergen: string; severity?: string }>;
  diagnoses?: string[];
  presentingComplaints?: string;
  hospitalCourse?: string;
  takeHomeInstructions?: string;
  admissionVitals?: any;
  dischargeVitals?: any;
  administeredMedications?: Array<{ medicationName: string; dosage: string; route: string; dosesGiven: number }>;
  labResultsSummary?: Array<{ date: string; testName: string; result: string; unit?: string; referenceRange?: string; status?: string }>;
  radiologySummary?: Array<{ date: string; study: string; findings: string }>;
  proceduresSummary?: Array<{ date: string; procedure: string; status: string }>;
  wardTransfers?: Array<{ fromWard: string; toWard: string; transferredAt: string }>;
  doctorName?: string;
  townOfOrigin?: string;
  patientAddress?: string;
  billCleared?: boolean;
  unpaidBalance?: number;
}

export function printOfficialDischargeSummary(data: DischargeSummaryPrintPayload): boolean {
  const origin = window.location.origin;
  const admitDate = data.admittedAt ? new Date(data.admittedAt).toLocaleDateString('en-GB') : '—';
  const dischDate = data.dischargedAt
    ? new Date(data.dischargedAt).toLocaleDateString('en-GB')
    : new Date().toLocaleDateString('en-GB');

  const vitalsRow = (label: string, v: any) =>
    v
      ? `<tr>
          <td><strong>${label}</strong></td>
          <td>${v.temperature ? `${v.temperature}°C` : '—'}</td>
          <td>${v.pulseRate || '—'}</td>
          <td>${v.respiratoryRate || '—'}</td>
          <td>${v.systolic || v.diastolic ? `${v.systolic || '—'}/${v.diastolic || '—'}` : '—'}</td>
          <td>${v.spo2 ? `${v.spo2}%` : '—'}</td>
          <td>${v.weight ? `${v.weight} kg` : '—'}</td>
        </tr>`
      : '';

  const medsRows = (data.administeredMedications || [])
    .map(
      m =>
        `<tr><td><strong>${esc(m.medicationName)}</strong></td><td>${esc(m.dosage)}</td><td>${esc(m.route)}</td><td style="text-align:center;">${m.dosesGiven}</td></tr>`
    )
    .join('');

  const labRows = (data.labResultsSummary || [])
    .map(
      l =>
        `<tr><td>${esc(l.date)}</td><td><strong>${esc(l.testName)}</strong></td><td>${esc(l.result)} ${esc(l.unit)}</td><td>${esc(l.referenceRange || '—')}</td></tr>`
    )
    .join('');

  const radRows = (data.radiologySummary || [])
    .map(r => `<tr><td>${esc(r.date)}</td><td><strong>${esc(r.study)}</strong></td><td>${esc(r.findings)}</td></tr>`)
    .join('');

  const diagHtml =
    (data.diagnoses || []).length > 0
      ? (data.diagnoses || []).map(d => `<li>${esc(d)}</li>`).join('')
      : '<li>Clinical Inpatient Admission</li>';

  const allergyHtml =
    (data.allergies || []).length > 0
      ? (data.allergies || []).map(a => `<span class="allergy-pill">${esc(a.allergen)}</span>`).join(' ')
      : 'None Known';

  return openHospitalPrintPreview({
    title: `Inpatient Discharge Summary — ${data.patientName}`,
    pdfFileName: `Discharge_Summary_${data.patientName}_${data.patientNumber || 'IPD'}`,
    styles: `
      .hdr { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
      .hdr img { width: 62px; height: 62px; object-fit: contain; }
      .hdr-c { flex: 1; text-align: center; }
      .hdr-c h1 { font-size: 18px; margin: 0; font-weight: 900; }
      .hdr-c p { margin: 2px 0; font-size: 11.5px; }
      .doc-title { font-size: 15px; font-weight: 800; letter-spacing: 0.8px; margin-top: 4px; text-decoration: underline; }
      .bio-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 16px; font-size: 12px; border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 6px; margin-bottom: 12px; background: #f8fafc; }
      .sec-title { font-size: 12.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; background: #1e293b; color: #fff; padding: 4px 10px; margin: 12px 0 6px; border-radius: 4px; }
      .text-block { font-size: 12px; line-height: 1.55; white-space: pre-wrap; padding: 4px 2px; }
      .allergy-pill { display: inline-block; background: #fee2e2; color: #b91c1c; padding: 1px 6px; border-radius: 4px; font-weight: 700; font-size: 11px; margin-right: 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 6px; }
      th, td { border: 1px solid #94a3b8; padding: 4px 6px; text-align: left; }
      th { background: #f1f5f9; font-weight: 700; }
      ul { margin: 4px 0 6px 18px; padding: 0; font-size: 12px; }
      .sig-box { margin-top: 18px; display: flex; justify-content: space-between; font-size: 12px; gap: 20px; }
      .sig-col { flex: 1; }
      .sig-line { border-bottom: 1px dotted #222; min-height: 22px; margin-top: 4px; font-weight: 700; }
      .footer { margin-top: 14px; border-top: 1px solid #94a3b8; padding-top: 5px; font-size: 11px; font-style: italic; display: flex; justify-content: space-between; }
      .gate-card { font-family: 'Times New Roman', Georgia, serif; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 28px 34px; margin-bottom: 24px; background: #fff; }
      .gate-hdr { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
      .gate-hdr img { width: 64px; height: 64px; object-fit: contain; }
      .gate-hdr-c { flex: 1; text-align: center; }
      .gate-hdr-c h1 { font-size: 19px; font-weight: 900; margin: 0; letter-spacing: 0.5px; color: #111; }
      .gate-hdr-c .gate-sub { font-size: 18px; font-weight: 900; margin-top: 8px; letter-spacing: 1px; color: #111; }
      .gate-row { display: flex; align-items: baseline; margin: 14px 0; font-size: 15px; color: #111; }
      .gate-row .lbl { white-space: nowrap; margin-right: 6px; }
      .gate-row .dots { flex: 1; border-bottom: 1.5px dotted #222; padding: 0 8px 1px; font-weight: 700; min-height: 20px; }
      .gate-two { display: flex; gap: 22px; align-items: baseline; margin: 14px 0; font-size: 15px; color: #111; }
      .gate-two .half { flex: 1; display: flex; align-items: baseline; }
      .gate-two .lbl { white-space: nowrap; margin-right: 6px; }
      .gate-two .dots { flex: 1; border-bottom: 1.5px dotted #222; padding: 0 8px 1px; font-weight: 700; min-height: 20px; }
      .bill-opt { padding: 1px 6px; border-radius: 999px; font-weight: 800; }
      .bill-opt.active { border: 1.5px solid #111; }
      .gate-note { margin-top: 20px; font-size: 14.5px; color: #111; }
      .gate-bless { margin-top: 14px; font-size: 15.5px; font-weight: 900; color: #111; }
      .summary-page-break { page-break-before: always; break-before: page; padding-top: 8px; }
    `,
    bodyHtml: `
      <!-- PAGE 1: OFFICIAL FAITH FOUNDATION MISSION HOSPITAL, NSUKKA — DISCHARGE FORM (GATE PASS) -->
      <div class="gate-card">
        <div class="gate-hdr">
          <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
          <div class="gate-hdr-c">
            <h1>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</h1>
            <div class="gate-sub">DISCHARGE FORM</div>
          </div>
          <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
        </div>

        <div class="gate-row">
          <span class="lbl">Patient Name:</span>
          <span class="dots">${esc(data.patientName)}${data.patientNumber ? ` (${esc(data.patientNumber)})` : ''}</span>
        </div>

        <div class="gate-row">
          <span class="lbl">Town of Origin:</span>
          <span class="dots">${esc(data.townOfOrigin || '')}</span>
        </div>

        <div class="gate-row">
          <span class="lbl">Patient Residence Address:</span>
          <span class="dots">${esc(data.patientAddress || '')}</span>
        </div>

        <div class="gate-two">
          <div class="half">
            <span class="lbl">Date Admitted:</span>
            <span class="dots">${esc(admitDate)}</span>
          </div>
          <div class="half">
            <span class="lbl">Date Discharge:</span>
            <span class="dots">${esc(dischDate)}</span>
          </div>
        </div>

        <div class="gate-two">
          <div class="half" style="flex:0.85;">
            <span class="lbl">Bill Cleared?</span>
            <span style="margin-left:6px;">
              <span class="bill-opt ${data.billCleared === true ? 'active' : ''}">Yes</span> /
              <span class="bill-opt ${data.billCleared === false ? 'active' : ''}">No</span>
            </span>
          </div>
          <div class="half" style="flex:1.15;">
            <span class="lbl">Cashier&rsquo;s Signature:</span>
            <span class="dots"></span>
          </div>
        </div>

        <div class="gate-row">
          <span class="lbl">Doctors Signature /Date:</span>
          <span class="dots">${esc(data.doctorName || 'Medical Officer')} &nbsp;&nbsp;/&nbsp;&nbsp; ${esc(dischDate)}</span>
        </div>

        <div class="gate-note">
          Note: please give this form to the security man at the Gate for your pass.
        </div>

        <div class="gate-bless">
          We Bless God for your recovery.
        </div>
      </div>

      <!-- PAGE 2: DETAILED CLINICAL DISCHARGE SUMMARY (ARCHIVED IN EMR) -->
      <div class="summary-page-break">
      <div class="hdr">
        <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
        <div class="hdr-c">
          <h1>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA.</h1>
          <p>No. 20 Ogurugu Road, Odenigbo Nsukka, Enugu State, Nigeria</p>
          <div class="doc-title">INPATIENT DISCHARGE SUMMARY</div>
        </div>
        <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
      </div>

      <div class="bio-grid">
        <div><strong>Patient Name:</strong> ${esc(data.patientName)}</div>
        <div><strong>MRN / Folder No:</strong> ${esc(data.patientNumber || '—')}</div>
        <div><strong>Sex / Age:</strong> ${esc(data.sex || 'N/A')} · ${esc(data.age || 'N/A')}</div>
        <div><strong>Blood Group / Genotype:</strong> ${esc(data.bloodGroup || 'N/A')} / ${esc(data.genotype || 'N/A')}</div>
        <div><strong>Ward &amp; Bed:</strong> ${esc(data.wardName)} (Bed ${esc(data.bedNumber || 'TBD')})</div>
        <div><strong>Disposition:</strong> <strong>${esc(data.dispositionLabel)}</strong></div>
        <div><strong>Date of Admission:</strong> ${esc(admitDate)}</div>
        <div><strong>Date of Discharge:</strong> ${esc(dischDate)} (${data.lengthOfStayDays || 1} day(s))</div>
        <div style="grid-column: span 2;"><strong>Allergies:</strong> ${allergyHtml}</div>
      </div>

      <div class="sec-title">1. Final &amp; Recorded Diagnoses</div>
      <ul>${diagHtml}</ul>

      ${data.presentingComplaints ? `<div class="sec-title">2. Presenting Complaints &amp; Reason for Admission</div><div class="text-block">${esc(data.presentingComplaints)}</div>` : ''}

      <div class="sec-title">3. Hospital Course, Ward Rounds &amp; Clinical Interventions</div>
      <div class="text-block">${esc(data.hospitalCourse || 'Patient managed on inpatient ward and stabilized for discharge.')}</div>

      ${(data.admissionVitals || data.dischargeVitals) ? `
      <div class="sec-title">4. Vital Signs Summary (Admission vs. Discharge)</div>
      <table>
        <thead><tr><th>Stage</th><th>Temp</th><th>Pulse</th><th>Resp.</th><th>BP</th><th>SpO2</th><th>Weight</th></tr></thead>
        <tbody>
          ${vitalsRow('On Admission', data.admissionVitals)}
          ${data.dischargeVitals && data.dischargeVitals.id !== data.admissionVitals?.id ? vitalsRow('At Discharge', data.dischargeVitals) : ''}
        </tbody>
      </table>` : ''}

      ${medsRows ? `
      <div class="sec-title">5. In-Hospital Medications Administered (eMAR)</div>
      <table>
        <thead><tr><th>Medication</th><th>Dosage</th><th>Route</th><th style="text-align:center;">Doses Given</th></tr></thead>
        <tbody>${medsRows}</tbody>
      </table>` : ''}

      ${labRows ? `
      <div class="sec-title">6. Laboratory Investigations &amp; Results</div>
      <table>
        <thead><tr><th>Date</th><th>Test</th><th>Result</th><th>Ref. Range</th></tr></thead>
        <tbody>${labRows}</tbody>
      </table>` : ''}

      ${radRows ? `
      <div class="sec-title">7. Radiology &amp; Imaging Reports</div>
      <table>
        <thead><tr><th>Date</th><th>Study</th><th>Findings / Impression</th></tr></thead>
        <tbody>${radRows}</tbody>
      </table>` : ''}

      <div class="sec-title">8. Take-Home Medications, Follow-Up Plan &amp; Warning Signs</div>
      <div class="text-block">${esc(data.takeHomeInstructions || 'Continue prescribed oral medications and attend outpatient follow-up in 7 days.')}</div>

      <div class="sig-box">
        <div class="sig-col">
          <div>Discharging Doctor:</div>
          <div class="sig-line">${esc(data.doctorName || 'Medical Officer')}</div>
        </div>
        <div class="sig-col">
          <div>Doctor's Signature &amp; Stamp:</div>
          <div class="sig-line"></div>
        </div>
        <div class="sig-col" style="flex:0.7;">
          <div>Date:</div>
          <div class="sig-line">${esc(dischDate)}</div>
        </div>
      </div>

      <div class="footer">
        <span>Motto: Jehovah Rapha · Permanent Copy Archived in Patient EMR</span>
        <span>Printed: ${new Date().toLocaleString('en-GB')}</span>
      </div>
      </div>
    `,
  });
}

export interface ReferralLetterPrintPayload {
  patientName: string;
  patientNumber?: string;
  sex?: string;
  age?: string;
  receivingFacility?: string;
  presentingComplaints?: string;
  clinicalFindings?: string;
  impression?: string;
  previousMedication?: string;
  reasonForReferral?: string;
  doctorName?: string;
  dateStr?: string;
}

export function printOfficialReferralLetter(data: ReferralLetterPrintPayload): boolean {
  const origin = window.location.origin;
  const dateDisplay =
    data.dateStr ||
    new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  const patientRe = data.patientNumber
    ? `${data.patientName} (MRN: ${data.patientNumber})`
    : data.patientName;
  const facilityLines = (data.receivingFacility || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  return openHospitalPrintPreview({
    title: `Letter of Referral — ${data.patientName}`,
    pdfFileName: `Letter_of_Referral_${data.patientName}`,
    styles: `
      .top-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        border-bottom: 2px solid #111;
        padding-bottom: 8px;
        margin-bottom: 14px;
      }
      .top-header img { width: 66px; height: 66px; object-fit: contain; }
      .hosp-center { flex: 1; text-align: center; }
      .hosp-center h1 { font-size: 20px; font-weight: 900; margin: 0; letter-spacing: 0.4px; line-height: 1.15; }
      .hosp-center .addr { font-size: 12.5px; font-weight: 700; margin-top: 3px; }
      .recipient-box { width: 48%; margin-bottom: 18px; }
      .recipient-line { border-bottom: 1px solid #333; min-height: 22px; font-size: 13px; font-weight: 700; padding: 2px 4px; }
      .title { text-align: center; font-size: 18px; font-weight: 800; letter-spacing: 1px; margin: 8px 0 14px; }
      .re-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 13.5px; }
      .re-table td { border: 1px solid #222; padding: 7px 10px; vertical-align: top; }
      .re-label { font-weight: 700; margin-right: 6px; }
      .intro { font-size: 13.5px; margin: 8px 0 14px; padding-left: 24px; }
      .section { margin-bottom: 14px; font-size: 13.5px; line-height: 1.55; }
      .section-title { font-weight: 700; display: block; margin-bottom: 4px; }
      .section-body { min-height: 36px; border-bottom: 1px dotted #444; padding: 3px 4px 6px; white-space: pre-wrap; }
      .thanks { margin-top: 18px; font-size: 13.5px; }
      .sig-block { margin-top: 14px; font-size: 13.5px; width: 65%; }
      .sig-line { display: flex; align-items: baseline; gap: 8px; margin-bottom: 10px; }
      .sig-val { flex: 1; border-bottom: 1px dotted #222; min-height: 18px; font-weight: 700; padding: 0 6px; }
      .footer { margin-top: 22px; border-top: 2px solid #222; padding-top: 6px; text-align: center; font-size: 11.5px; font-weight: 700; }
    `,
    bodyHtml: `
      <div class="top-header">
        <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
        <div class="hosp-center">
          <h1>FAITH FOUNDATION<br />MISSION HOSPITAL NSUKKA</h1>
          <div class="addr">No. 20 Ogurugu Road Nsukka, Enugu State, Nigeria</div>
        </div>
        <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
      </div>
      <div class="recipient-box">
        <div class="recipient-line">${esc(facilityLines[0] || '')}</div>
        <div class="recipient-line">${esc(facilityLines[1] || '')}</div>
        <div class="recipient-line">${esc(facilityLines[2] || '')}</div>
      </div>
      <div class="title">LETTER OF REFERRAL</div>
      <table class="re-table">
        <tr>
          <td style="width:66%;"><span class="re-label">Re:</span> <strong>${esc(patientRe)}</strong></td>
          <td style="width:17%;"><span class="re-label">Sex:</span> <strong>${esc(data.sex || '')}</strong></td>
          <td style="width:17%;"><span class="re-label">Age:</span> <strong>${esc(data.age || '')}</strong></td>
        </tr>
      </table>
      <div class="intro">I hereby refer the above named patient to you</div>
      <div class="section"><span class="section-title">Presenting Complaints:</span><div class="section-body">${esc(data.presentingComplaints || '')}</div></div>
      <div class="section"><span class="section-title">Clinical Findings:</span><div class="section-body">${esc(data.clinicalFindings || '')}</div></div>
      <div class="section"><span class="section-title">Impression:</span><div class="section-body">${esc(data.impression || '')}</div></div>
      <div class="section"><span class="section-title">Previous Medication:</span><div class="section-body">${esc(data.previousMedication || '')}</div></div>
      <div class="section"><span class="section-title">Reason for referral:</span><div class="section-body">${esc(data.reasonForReferral || '')}</div></div>
      <div class="thanks">Thanks.</div>
      <div class="sig-block">
        <div class="sig-line"><span>Doctor's Name:</span><span class="sig-val">${esc(data.doctorName || '')}</span></div>
        <div class="sig-line"><span>Doctor's Sign:</span><span class="sig-val"></span></div>
        <div class="sig-line"><span>Date:</span><span class="sig-val">${esc(dateDisplay)}</span></div>
      </div>
      <div class="footer">
        E-mail: faithfoundationmissionhospital@gmail.com &nbsp;|&nbsp; Tel: 08060930444, 08068508305 &nbsp;|&nbsp; Motto: Jehovah Rapha
      </div>
    `,
  });
}

export interface DamaPrintPayload {
  patientName: string;
  patientNumber?: string;
  wardName: string;
  bedNumber?: string;
  signerName?: string;
  signerAddress?: string;
  relationship?: string;
  witness1Name?: string;
  witness1Rank?: string;
  witness1Address?: string;
  witness2Name?: string;
  witness2Rank?: string;
  witness2Address?: string;
  doctorNotes?: string;
  followUpInstructions?: string;
  doctorName?: string;
  dateStr?: string;
}

function esc(val?: string | null): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printOfficialDamaForm(data: DamaPrintPayload): boolean {
  const origin = window.location.origin;
  const dateDisplay =
    data.dateStr ||
    new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  const refNo = `FFH/DAMA/${data.patientNumber || 'IPD'}/${new Date().getFullYear()}`;
  const patientFull = data.patientNumber
    ? `${data.patientName} (MRN: ${data.patientNumber})`
    : data.patientName;

  return openHospitalPrintPreview({
    title: `Discharge Against Medical Advice — ${data.patientName}`,
    pdfFileName: `DAMA_${data.patientName}`,
    styles: `
      .top-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
      .tel-box { font-size: 11px; font-weight: 700; line-height: 1.4; min-width: 115px; }
      .crests { display: flex; align-items: center; gap: 8px; }
      .crests img { width: 60px; height: 60px; object-fit: contain; }
      .hosp-title { flex: 1; text-align: center; }
      .hosp-title h1 { font-size: 19px; font-weight: 900; margin: 0; letter-spacing: 0.4px; line-height: 1.15; }
      .hosp-title .addr { font-size: 12px; font-weight: 700; margin-top: 2px; }
      .hosp-title .sub { font-size: 10.5px; font-style: italic; margin-top: 1px; }
      .ref-row { display: flex; justify-content: space-between; font-size: 11.5px; margin: 6px 0 10px; gap: 12px; }
      .ref-item { flex: 1; display: flex; align-items: baseline; gap: 4px; }
      .dot-line { flex: 1; border-bottom: 1px dotted #222; padding: 0 5px; font-weight: 700; min-height: 15px; }
      .legal-frame { border: 2px solid #222; border-radius: 18px; padding: 20px 24px; line-height: 1.65; }
      .form-title { text-align: center; font-size: 16px; font-weight: 800; letter-spacing: 0.8px; margin: 0 0 16px; text-decoration: underline; }
      .field-line { display: flex; align-items: baseline; gap: 6px; margin-bottom: 10px; font-size: 13.5px; }
      .inline-val { display: inline-block; border-bottom: 1px dotted #222; min-width: 170px; padding: 0 8px; font-weight: 700; }
      .para { font-size: 13.5px; margin: 8px 0 12px; text-align: justify; }
      .doctor-box { border: 1px solid #333; border-radius: 8px; padding: 10px 14px; margin: 14px 0 16px; background: #fafafa; font-size: 12.5px; }
      .doctor-box h4 { margin: 0 0 6px; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.4px; }
      .sig-row { display: flex; justify-content: space-between; gap: 18px; margin: 14px 0 18px; font-size: 13px; }
      .witness-block { margin-top: 12px; font-size: 13px; }
      .witness-title { font-weight: 700; font-size: 13.5px; margin-bottom: 8px; }
      .w-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 8px 18px; margin-bottom: 14px; }
      .w-field { display: flex; align-items: baseline; gap: 6px; }
      .footer { margin-top: 12px; display: flex; justify-content: space-between; font-size: 11px; font-style: italic; }
    `,
    bodyHtml: `
      <div class="top-header">
        <div class="tel-box">Tel: 08060930444<br />&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;08068508305</div>
        <div class="crests"><img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" /></div>
        <div class="hosp-title">
          <h1>FAITH FOUNDATION<br />MISSION HOSPITAL NSUKKA</h1>
          <div class="addr">20 Ogurugu Road, Odenigbo Nsukka</div>
          <div class="sub">(MEDICAL ARM OF THE ANGLICAN DIOCESE OF NSUKKA)</div>
        </div>
        <div class="crests"><img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" /></div>
      </div>
      <div class="ref-row">
        <div class="ref-item"><span>Our Ref:</span><span class="dot-line">${esc(refNo)}</span></div>
        <div class="ref-item"><span>Your Ref:</span><span class="dot-line"></span></div>
        <div class="ref-item" style="flex:0.8;"><span>Date:</span><span class="dot-line">${esc(dateDisplay)}</span></div>
      </div>
      <div class="legal-frame">
        <div class="form-title">DISCHARGE AGAINST MEDICAL ADVICE</div>
        <div class="field-line"><span>I, (Mr/Mrs/Miss)</span><span class="dot-line">${esc(data.signerName)}</span></div>
        <div class="field-line"><span>Of (address)</span><span class="dot-line">${esc(data.signerAddress)}</span><span>wish to</span></div>
        <div class="para" style="margin-bottom: 6px;">Discharge myself / relation (put down the name of the patient)</div>
        <div class="field-line"><span class="dot-line">${esc(patientFull)}</span></div>
        <div class="field-line"><span>(and relationship)</span><span class="dot-line">${esc(data.relationship)}</span></div>
        <div class="para">
          Who is currently on admission in the
          <span class="inline-val">${esc(data.wardName)}${data.bedNumber ? ` (Bed ${esc(data.bedNumber)})` : ''}</span>
          Ward of this hospital against Medical Advice. The consequences of my action have been explained to me and I will not hold the hospital responsible for any adverse outcome of my action.
        </div>
        <div class="sig-row">
          <div class="w-field" style="flex:1.4;"><span>Signature of Patient / Relation:</span><span class="dot-line"></span></div>
          <div class="w-field" style="flex:0.8;"><span>Date:</span><span class="dot-line">${esc(dateDisplay)}</span></div>
        </div>
        ${(data.doctorNotes || data.followUpInstructions) ? `
        <div class="doctor-box">
          <h4>Doctor's Clinical Notes &amp; Risks Explained</h4>
          ${data.doctorNotes ? `<div style="margin-bottom:4px;white-space:pre-wrap;"><strong>Clinical Summary / Risks Counselled:</strong> ${esc(data.doctorNotes)}</div>` : ''}
          ${data.followUpInstructions ? `<div style="white-space:pre-wrap;"><strong>Safety / Follow-Up Advice:</strong> ${esc(data.followUpInstructions)}</div>` : ''}
          <div style="margin-top:6px;font-size:11.5px;"><strong>Attending Clinician:</strong> ${esc(data.doctorName || 'Medical Officer')} &nbsp;|&nbsp; <strong>Date:</strong> ${esc(dateDisplay)}</div>
        </div>` : ''}
        <div class="witness-block">
          <div class="witness-title">Witnesses:</div>
          <div class="w-grid">
            <div class="w-field"><span>(1) Name in full:</span><span class="dot-line">${esc(data.witness1Name)}</span></div>
            <div class="w-field"><span>Signed:</span><span class="dot-line"></span></div>
            <div class="w-field"><span>Rank/Designation:</span><span class="dot-line">${esc(data.witness1Rank)}</span></div>
            <div class="w-field"><span>Date:</span><span class="dot-line"></span></div>
            <div class="w-field" style="grid-column: span 2;"><span>Address:</span><span class="dot-line">${esc(data.witness1Address)}</span></div>
          </div>
          <div class="w-grid" style="margin-bottom: 4px;">
            <div class="w-field"><span>(2) Name in full:</span><span class="dot-line">${esc(data.witness2Name)}</span></div>
            <div class="w-field"><span>Signed:</span><span class="dot-line"></span></div>
            <div class="w-field"><span>Rank/Designation:</span><span class="dot-line">${esc(data.witness2Rank)}</span></div>
            <div class="w-field"><span>Date:</span><span class="dot-line"></span></div>
            <div class="w-field" style="grid-column: span 2;"><span>Address:</span><span class="dot-line">${esc(data.witness2Address)}</span></div>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Motto: Jehovah Rapha</span>
        <span>Electronic Copy Archived in Patient EMR · Printed ${new Date().toLocaleString('en-GB')}</span>
      </div>
    `,
  });
}
