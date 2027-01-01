/**
 * Shared Hospital A4 Print & Save-as-PDF Preview Helper.
 * Renders a live centered A4 sheet preview with a non-printing top toolbar
 * containing explicit "Print to Printer", "Save as PDF", and "Close" buttons.
 */
export function openHospitalPrintPreview(options: {
  title: string;
  pdfFileName?: string;
  landscape?: boolean;
  styles: string;
  bodyHtml: string;
}): boolean {
  const win = window.open('', '_blank', 'width=960,height=1120');
  if (!win) return false;

  const safeTitle = String(options.title || 'Hospital Document').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safePdfName = String(options.pdfFileName || options.title || 'Hospital-Document')
    .replace(/[^a-zA-Z0-9_\- ]/g, '')
    .trim()
    .replace(/\s+/g, '_') || 'Hospital_Document';

  const isLandscape = Boolean(options.landscape);
  win.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: ${isLandscape ? '8mm' : '10mm'}; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 0;
        background: #cbd5e1;
        font-family: 'Times New Roman', Georgia, serif;
        color: #111;
      }
      .ffh-preview-toolbar {
        position: sticky;
        top: 0;
        z-index: 999;
        background: #0f172a;
        color: #fff;
        padding: 10px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-shadow: 0 2px 10px rgba(0,0,0,0.25);
      }
      .ffh-toolbar-title {
        font-size: 14px;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .ffh-toolbar-hint {
        font-size: 11.5px;
        color: #94a3b8;
        font-weight: 500;
      }
      .ffh-toolbar-actions {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }
      .ffh-btn {
        border: none;
        border-radius: 8px;
        padding: 8px 16px;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: opacity 0.15s ease;
      }
      .ffh-btn:hover { opacity: 0.9; }
      .ffh-btn-print { background: #10b981; color: #fff; }
      .ffh-btn-pdf { background: #2563eb; color: #fff; }
      .ffh-btn-close { background: #334155; color: #e2e8f0; }
      .ffh-pdf-tip {
        display: none;
        background: #eff6ff;
        color: #1e3a8a;
        border-bottom: 1px solid #bfdbfe;
        padding: 8px 20px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 12.5px;
        font-weight: 600;
        text-align: center;
      }
      .ffh-a4-sheet {
        width: ${isLandscape ? '297mm' : '210mm'};
        min-height: ${isLandscape ? '210mm' : '297mm'};
        margin: 18px auto 28px;
        background: #fff;
        padding: ${isLandscape ? '10mm 12mm' : '14mm 16mm'};
        box-shadow: 0 8px 30px rgba(15, 23, 42, 0.22);
      }
      @media print {
        body { background: #fff !important; }
        .no-print { display: none !important; }
        .ffh-a4-sheet {
          width: 100% !important;
          min-height: auto !important;
          margin: 0 !important;
          padding: 10mm 12mm !important;
          box-shadow: none !important;
        }
      }
      ${options.styles}
    </style>
  </head>
  <body>
    <div class="ffh-preview-toolbar no-print">
      <div>
        <div class="ffh-toolbar-title">🏥 Faith Foundation Hospital — Print Preview</div>
        <div class="ffh-toolbar-hint">${safeTitle}</div>
      </div>
      <div class="ffh-toolbar-actions">
        <button class="ffh-btn ffh-btn-print" onclick="window.__ffhPrintToPrinter()">🖨️ Print to Printer</button>
        <button class="ffh-btn ffh-btn-pdf" onclick="window.__ffhSaveAsPdf()">📥 Save as PDF</button>
        <button class="ffh-btn ffh-btn-close" onclick="window.close()">✖ Close</button>
      </div>
    </div>
    <div id="ffh-pdf-tip" class="ffh-pdf-tip no-print">
      💡 To save as PDF: choose <strong>"Save as PDF"</strong> under <strong>Destination</strong> in the print dialog and click <strong>Save</strong> (suggested file name: <code>${safePdfName}.pdf</code>).
    </div>
    <div class="ffh-a4-sheet">
      ${options.bodyHtml}
    </div>
    <script>
      window.__ffhPrintToPrinter = function() {
        var tip = document.getElementById('ffh-pdf-tip');
        if (tip) tip.style.display = 'none';
        document.title = ${JSON.stringify(safeTitle)};
        window.print();
      };
      window.__ffhSaveAsPdf = function() {
        var tip = document.getElementById('ffh-pdf-tip');
        if (tip) tip.style.display = 'block';
        document.title = ${JSON.stringify(safePdfName)};
        setTimeout(function() { window.print(); }, 120);
      };
    </script>
  </body>
</html>`);
  win.document.close();
  return true;
}
