import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

const spikeDir = path.join(process.cwd(), 'tests', 'spikes', 'hindi-pdf-test');
const outDir = path.join(spikeDir, 'output');
fs.mkdirSync(outDir, { recursive: true });

const templatePath = path.join(
  process.cwd(),
  'templates',
  'sample',
  'sale_deed_hindi_demo.docx'
);

const sampleData = {
  REFERENCE_NO: 'PD/2026-27/0001',
  TRANSACTION_DATE: '17-12-2026',
  SELLER_NAME: 'रमेश चन्द्र शर्मा',
  SELLER_FATHER_NAME: 'महेश लाल शर्मा',
  SELLER_ADDRESS: 'वार्ड 12, मानसरोवर, जयपुर, राजस्थान',
  BUYER_NAME: 'सुनीता देवी अग्रवाल',
  BUYER_FATHER_NAME: 'राजेश कुमार अग्रवाल',
  BUYER_ADDRESS: 'प्लॉट 45, वैशाली नगर, जयपुर, राजस्थान',
  PROPERTY_TYPE: 'आवासीय भूखण्ड (Plot)',
  PROPERTY_ADDRESS: 'प्लॉट संख्या 18, सेक्टर-3, विद्याधर नगर, जयपुर',
  PLOT_OR_KHASRA: 'प्लॉट-18 / खसरा 142',
  PROPERTY_AREA: '1,500 Sq. Ft. (139.35 Sq. M.)',
  PROPERTY_VALUE: '₹25,00,000.00',
  PROPERTY_VALUE_WORDS: 'Rupees Twenty Five Lakh Only',
  STAMP_DUTY: '₹1,25,000.00 (SAMPLE)',
  REGISTRATION_FEE: '₹25,000.00 (SAMPLE)',
  TOTAL_AMOUNT: '₹1,50,000.00 (SAMPLE)',
};

// 1. Fill DOCX template
const templateBinary = fs.readFileSync(templatePath, 'binary');
const zip = new PizZip(templateBinary);
const doc = new Docxtemplater(zip, {
  paragraphLoop: true,
  linebreaks: true,
  delimiters: { start: '{{', end: '}}' },
});
doc.render(sampleData);

const filledBuffer = doc.getZip().generate({ type: 'nodebuffer' });
const filledDocxPath = path.join(outDir, 'filled_hindi_sale_deed_demo.docx');
fs.writeFileSync(filledDocxPath, filledBuffer);

// Verify zero leftover {{...}} tags in document.xml
const verifyZip = new PizZip(filledBuffer);
const docXml = verifyZip.file('word/document.xml')?.asText() ?? '';
const leftoverTags = docXml.match(/\{\{[^}]+\}\}/g) ?? [];
console.log('1) DOCX template merge:', {
  filledDocxPath,
  bytes: filledBuffer.length,
  leftoverTagsCount: leftoverTags.length,
});

// 2. Option A: Microsoft Word COM Automation -> PDF
const wordPdfPath = path.join(outDir, 'output_word.pdf');
let wordResult = { available: false, ok: false, bytes: 0, ms: 0, error: '' };
const wordExe = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
if (fs.existsSync(wordExe)) {
  wordResult.available = true;
  const start = Date.now();
  const psScript = `
    $ErrorActionPreference = 'Stop'
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    try {
      $doc = $word.Documents.Open('${filledDocxPath.replace(/'/g, "''")}', $false, $true)
      $doc.SaveAs2('${wordPdfPath.replace(/'/g, "''")}', 17)
      $doc.Close($false)
    } finally {
      $word.Quit()
    }
  `;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
      stdio: 'pipe',
      timeout: 30000,
    });
    wordResult.ms = Date.now() - start;
    wordResult.ok = fs.existsSync(wordPdfPath);
    wordResult.bytes = wordResult.ok ? fs.statSync(wordPdfPath).size : 0;
  } catch (err) {
    wordResult.error = err instanceof Error ? err.message : String(err);
  }
}
console.log('2) Microsoft Word COM DOCX->PDF:', wordResult);

// 3. Option B: Chromium / Microsoft Edge Headless print-to-pdf
const edgeExe = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const edgeHtmlPath = path.join(outDir, 'demo_hindi_print.html');
const edgePdfPath = path.join(outDir, 'output_edge.pdf');
const fontPath = path
  .join(
    process.cwd(),
    'node_modules',
    '@fontsource',
    'noto-sans-devanagari',
    'files',
    'noto-sans-devanagari-devanagari-400-normal.woff2'
  )
  .replace(/\\/g, '/');

const html = `<!doctype html>
<html lang="hi">
<head>
  <meta charset="UTF-8" />
  <style>
    @font-face {
      font-family: 'NotoDevaLocal';
      src: url('file:///${fontPath}') format('woff2');
    }
    @page {
      size: A4 portrait;
      margin: 25mm 20mm 20mm 20mm;
    }
    body {
      font-family: 'NotoDevaLocal', 'Nirmala UI', sans-serif;
      font-size: 13pt;
      line-height: 1.75;
      color: #111827;
      position: relative;
    }
    .watermark {
      position: fixed;
      top: 42%;
      left: 12%;
      transform: rotate(-30deg);
      font-size: 46pt;
      font-weight: bold;
      color: rgba(180, 83, 9, 0.14);
      pointer-events: none;
      z-index: 0;
    }
    .banner {
      text-align: center;
      font-size: 10pt;
      font-weight: bold;
      color: #92400e;
      border-bottom: 1px solid #d97706;
      padding-bottom: 4px;
      margin-bottom: 14px;
    }
    h1 { text-align: center; font-size: 16pt; margin: 10px 0 14px; }
    .meta { font-weight: bold; margin-bottom: 12px; }
    .box { border: 1px solid #cbd5e1; padding: 10px 14px; background: #f8fafc; margin: 12px 0; }
    .sigs { margin-top: 34px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="watermark">DEMO - NOT FOR REAL USE</div>
  <div class="banner">DEMO — NOT FOR REAL USE · SAMPLE RATES — NOT VERIFIED</div>
  <h1>विक्रय पत्र (SALE DEED DRAFT — DEMO)</h1>
  <div class="meta">प्रसंग संख्या: ${sampleData.REFERENCE_NO} &nbsp;|&nbsp; दिनांक: ${sampleData.TRANSACTION_DATE}</div>
  <p>यह विक्रय पत्र आज दिनांक ${sampleData.TRANSACTION_DATE} को श्रीमान् ${sampleData.SELLER_NAME} पुत्र/पत्नी श्री ${sampleData.SELLER_FATHER_NAME}, निवासी ${sampleData.SELLER_ADDRESS} (जिन्हें आगे "विक्रेता" कहा गया है) द्वारा श्रीमान् ${sampleData.BUYER_NAME} पुत्र/पत्नी श्री ${sampleData.BUYER_FATHER_NAME}, निवासी ${sampleData.BUYER_ADDRESS} (जिन्हें आगे "क्रेता" कहा गया है) के पक्ष में निष्पादित किया जाता है।</p>
  <p>विक्रेता अपनी पूर्ण स्वामित्व एवं आधिपत्य वाली अचल सम्पत्ति ${sampleData.PROPERTY_TYPE}, स्थित ${sampleData.PROPERTY_ADDRESS}, ${sampleData.PLOT_OR_KHASRA}, जिसका कुल क्षेत्रफल ${sampleData.PROPERTY_AREA} है, को कुल विक्रय मूल्य ${sampleData.PROPERTY_VALUE} (${sampleData.PROPERTY_VALUE_WORDS}) में क्रेता को विक्रय करने हेतु सहमत है।</p>
  <div class="box">
    <strong>मूल्यांकन एवं शुल्क विवरण (SAMPLE RATES — NOT VERIFIED):</strong><br/>
    • स्टाम्प शुल्क (अनुमानित): ${sampleData.STAMP_DUTY}<br/>
    • पंजीयन शुल्क (अनुमानित): ${sampleData.REGISTRATION_FEE}<br/>
    • कुल देय राशि (अनुमानित): ${sampleData.TOTAL_AMOUNT}
  </div>
  <p>विक्रेता प्रमाणित करता है कि उक्त सम्पत्ति पर किसी प्रकार का कोई भार, बंधक अथवा उत्तराधिकारी विवाद नहीं है।</p>
  <div class="sigs">
    <div>हस्ताक्षर विक्रेता: __________________</div>
    <div>हस्ताक्षर क्रेता: __________________</div>
  </div>
</body>
</html>`;

fs.writeFileSync(edgeHtmlPath, html, 'utf8');

let edgeResult = { available: false, ok: false, bytes: 0, ms: 0, error: '' };
if (fs.existsSync(edgeExe)) {
  edgeResult.available = true;
  const start = Date.now();
  try {
    execFileSync(
      edgeExe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-pdf-header-footer',
        `--print-to-pdf=${edgePdfPath}`,
        `file:///${edgeHtmlPath.replace(/\\/g, '/')}`,
      ],
      { stdio: 'pipe', timeout: 30000 }
    );
    edgeResult.ms = Date.now() - start;
    edgeResult.ok = fs.existsSync(edgePdfPath);
    edgeResult.bytes = edgeResult.ok ? fs.statSync(edgePdfPath).size : 0;
  } catch (err) {
    edgeResult.error = err instanceof Error ? err.message : String(err);
  }
}
console.log('3) Chromium/Edge Headless print-to-pdf:', edgeResult);

// 4. Option C: LibreOffice check
const loAvailable =
  fs.existsSync('C:\\Program Files\\LibreOffice\\program\\soffice.exe') ||
  fs.existsSync('C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe');
console.log('4) LibreOffice installed:', loAvailable);

// 5. Check Windows printers available for print pipeline
try {
  const printers = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', 'Get-Printer | Select-Object -ExpandProperty Name'],
    { encoding: 'utf8', timeout: 10000 }
  ).trim();
  console.log('5) Installed Windows Printers:\n' + printers);
} catch {
  console.log('5) Could not query Windows printers');
}
