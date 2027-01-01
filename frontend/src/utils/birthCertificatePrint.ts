import { openHospitalPrintPreview } from './printPreviewHelper';

export interface BirthCertificatePrintPayload {
  certificateNumber?: string;
  childName: string;
  dateOfBirth: string;
  birthWeight: string;
  timeOfBirth: string;
  sex: string;
  fatherName: string;
  motherName: string;
  placeOfBirth?: string;
  presentAddress?: string;
  dateIssued: string;
  issuingOfficerName: string;
}

function esc(v?: string | null): string {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Exact Landscape Replica of the Faith Foundation Mission Hospital, Nsukka Birth Certificate
 * (Purple decorative frame, geometric yellow/blue corner accents, Anglican & Hospital crests,
 * red underlined BIRTH CERTIFICATE title, faint cross watermark, and officer stamp/signature footer).
 */
export function printOfficialBirthCertificate(data: BirthCertificatePrintPayload): boolean {
  const origin = window.location.origin;

  return openHospitalPrintPreview({
    title: `Birth Certificate — ${data.childName || 'Newborn'}`,
    pdfFileName: `Birth_Certificate_${data.childName || 'Newborn'}_${data.certificateNumber || ''}`,
    landscape: true,
    styles: `
      .bc-outer {
        position: relative;
        width: 100%;
        min-height: 178mm;
        background: linear-gradient(135deg, #7e4b9e 0%, #633c8c 50%, #7e4b9e 100%);
        padding: 11mm;
        overflow: hidden;
        font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
      }
      /* Decorative geometric corner accents matching the physical certificate */
      .bc-tri-tl-yellow {
        position: absolute;
        top: 0;
        left: 22mm;
        width: 0;
        height: 0;
        border-left: 11mm solid transparent;
        border-right: 11mm solid transparent;
        border-top: 12mm solid #e7d96d;
      }
      .bc-tri-tl-blue {
        position: absolute;
        top: 0;
        left: 33mm;
        width: 0;
        height: 0;
        border-left: 14mm solid transparent;
        border-right: 14mm solid transparent;
        border-bottom: 12mm solid #3f58a6;
      }
      .bc-tri-br-yellow {
        position: absolute;
        bottom: 0;
        right: 26mm;
        width: 0;
        height: 0;
        border-left: 13mm solid transparent;
        border-right: 13mm solid transparent;
        border-bottom: 14mm solid #e7d96d;
      }
      .bc-tri-br-blue {
        position: absolute;
        bottom: 0;
        right: 14mm;
        width: 0;
        height: 0;
        border-left: 15mm solid transparent;
        border-right: 15mm solid transparent;
        border-top: 14mm solid #3f58a6;
      }
      .bc-card {
        position: relative;
        background: #f4f7fb;
        min-height: 156mm;
        padding: 8mm 14mm 10mm;
        box-shadow: inset 0 0 0 1px rgba(99, 60, 140, 0.25);
        overflow: hidden;
      }
      /* Subtle cross watermark in background */
      .bc-watermark {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        opacity: 0.08;
      }
      .bc-watermark svg {
        width: 110mm;
        height: 110mm;
      }
      .bc-content {
        position: relative;
        z-index: 2;
      }
      .bc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .bc-header img {
        width: 70px;
        height: 70px;
        object-fit: contain;
      }
      .bc-title-block {
        flex: 1;
        text-align: center;
      }
      .bc-hosp-name {
        font-size: 27px;
        font-weight: 900;
        color: #475569;
        letter-spacing: 0.5px;
        line-height: 1.05;
        font-family: Impact, 'Arial Black', 'Segoe UI', sans-serif;
      }
      .bc-hosp-state {
        font-size: 18px;
        font-weight: 900;
        color: #3b5998;
        letter-spacing: 0.6px;
        margin-top: 2px;
      }
      .bc-hosp-sub {
        font-size: 12.5px;
        font-weight: 600;
        color: #334155;
        margin-top: 1px;
      }
      .bc-cert-heading {
        text-align: center;
        margin: 6px 0 14px;
      }
      .bc-cert-heading span {
        display: inline-block;
        font-size: 23px;
        font-weight: 800;
        color: #d9534f;
        letter-spacing: 1px;
        border-bottom: 2.5px solid #d9534f;
        padding-bottom: 1px;
      }
      .bc-serial {
        position: absolute;
        top: 6px;
        right: 12px;
        font-size: 10px;
        font-weight: 700;
        color: #64748b;
        letter-spacing: 0.4px;
      }
      .bc-row {
        display: flex;
        align-items: baseline;
        gap: 16px;
        margin-bottom: 11px;
      }
      .bc-field {
        flex: 1;
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .bc-label {
        font-size: 13px;
        font-weight: 800;
        color: #334155;
        white-space: nowrap;
        letter-spacing: 0.3px;
      }
      .bc-val {
        flex: 1;
        border-bottom: 1.5px solid #334155;
        font-size: 14px;
        font-weight: 700;
        color: #0f172a;
        padding: 0 8px 2px;
        min-height: 20px;
      }
      .bc-sign-row {
        display: flex;
        justify-content: space-between;
        gap: 48px;
        margin-top: 22px;
        padding: 0 10px;
      }
      .bc-sign-col {
        flex: 1;
        text-align: center;
      }
      .bc-sign-label {
        font-size: 12.5px;
        font-weight: 800;
        color: #334155;
        margin-bottom: 22px;
      }
      .bc-sign-line {
        border-bottom: 1.5px solid #334155;
        font-size: 13.5px;
        font-weight: 700;
        color: #0f172a;
        min-height: 20px;
        padding-bottom: 2px;
      }
      @media print {
        .bc-outer { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      }
    `,
    bodyHtml: `
      <div class="bc-outer">
        <div class="bc-tri-tl-yellow"></div>
        <div class="bc-tri-tl-blue"></div>
        <div class="bc-tri-br-yellow"></div>
        <div class="bc-tri-br-blue"></div>

        <div class="bc-card">
          ${data.certificateNumber ? `<div class="bc-serial">CERT. NO: ${esc(data.certificateNumber)}</div>` : ''}
          <div class="bc-watermark">
            <svg viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="88" y="18" width="24" height="164" rx="4" fill="#d4b44a" />
              <rect x="34" y="64" width="132" height="24" rx="4" fill="#d4b44a" />
            </svg>
          </div>

          <div class="bc-content">
            <div class="bc-header">
              <img src="${origin}/anglican-logo.png" onerror="this.style.display='none'" />
              <div class="bc-title-block">
                <div class="bc-hosp-name">FAITH FOUNDATION MISSION HOSPITAL</div>
                <div class="bc-hosp-state">NSUKKA, ENUGU STATE</div>
                <div class="bc-hosp-sub">(A medical Arm of Diocese of Nsukka)</div>
              </div>
              <img src="${origin}/hospital-logo.png" onerror="this.style.display='none'" />
            </div>

            <div class="bc-cert-heading"><span>BIRTH CERTIFICATE</span></div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">NAME OF CHILD:</span>
                <span class="bc-val">${esc(data.childName)}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field" style="flex:1.15;">
                <span class="bc-label">DATE OF BIRTH:</span>
                <span class="bc-val">${esc(data.dateOfBirth)}</span>
              </div>
              <div class="bc-field" style="flex:0.85;">
                <span class="bc-label">BIRTH WEIGHT:</span>
                <span class="bc-val">${esc(data.birthWeight)}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field" style="flex:1.15;">
                <span class="bc-label">TIME OF BIRTH:</span>
                <span class="bc-val">${esc(data.timeOfBirth)}</span>
              </div>
              <div class="bc-field" style="flex:0.85;">
                <span class="bc-label">SEX:</span>
                <span class="bc-val">${esc(data.sex)}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">NAME OF FATHER:</span>
                <span class="bc-val">${esc(data.fatherName)}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">NAME OF MOTHER:</span>
                <span class="bc-val">${esc(data.motherName)}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">PLACE OF BIRTH:</span>
                <span class="bc-val">${esc(data.placeOfBirth || 'Faith Foundation Mission Hospital, Nsukka')}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">PRESENT ADDRESS:</span>
                <span class="bc-val">${esc(data.presentAddress || '')}</span>
              </div>
            </div>

            <div class="bc-row">
              <div class="bc-field">
                <span class="bc-label">DATE ISSUED:</span>
                <span class="bc-val">${esc(data.dateIssued)}</span>
              </div>
            </div>

            <div class="bc-sign-row">
              <div class="bc-sign-col">
                <div class="bc-sign-label">NAME OF OFFICER:</div>
                <div class="bc-sign-line">${esc(data.issuingOfficerName)}</div>
              </div>
              <div class="bc-sign-col">
                <div class="bc-sign-label">STAMP/SIGNATURE OF OFFICER:</div>
                <div class="bc-sign-line"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
  });
}
