import fs from 'node:fs';
import path from 'node:path';
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';

const outDir = path.join(process.cwd(), 'templates', 'sample');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'sale_deed_demo.docx');

const docFont = 'Calibri';

function p(text, options = {}) {
  return new Paragraph({
    alignment: options.align ?? AlignmentType.LEFT,
    spacing: { after: options.after ?? 160, line: 300 },
    children: [
      new TextRun({
        text,
        font: docFont,
        size: options.size ?? 22,
        bold: options.bold ?? false,
        color: options.color ?? '111827',
      }),
    ],
  });
}

const doc = new Document({
  sections: [
    {
      properties: {
        page: {
          size: { width: 11906, height: 16838 }, // A4 in twips
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
        },
      },
      headers: {
        default: new Header({
          children: [
            p('DEMO — NOT FOR REAL USE · SAMPLE TEMPLATE ONLY', {
              align: AlignmentType.CENTER,
              size: 18,
              bold: true,
              color: 'B45309',
              after: 60,
            }),
          ],
        }),
      },
      footers: {
        default: new Footer({
          children: [
            p('DEMO WATERMARK · PropertyDesk Sample Output · Not Valid For Registration', {
              align: AlignmentType.CENTER,
              size: 18,
              color: '991B1B',
              after: 0,
            }),
          ],
        }),
      },
      children: [
        p('SALE DEED DRAFT (DEMO)', {
          align: AlignmentType.CENTER,
          size: 30,
          bold: true,
          after: 200,
        }),
        p('Reference No.: {{REFERENCE_NO}}    |    Date: {{TRANSACTION_DATE}}', {
          bold: true,
          after: 180,
        }),
        p(
          'This Deed of Sale is executed on {{TRANSACTION_DATE}} by {{SELLER_NAME}}, S/o or W/o {{SELLER_FATHER_NAME}}, residing at {{SELLER_ADDRESS}} (hereinafter referred to as the "SELLER") in favour of {{BUYER_NAME}}, S/o or W/o {{BUYER_FATHER_NAME}}, residing at {{BUYER_ADDRESS}} (hereinafter referred to as the "BUYER").'
        ),
        p(
          'The Seller is the lawful owner in possession of the immovable property described as {{PROPERTY_TYPE}}, situated at {{PROPERTY_ADDRESS}}, {{PLOT_OR_KHASRA}}, measuring a total area of {{PROPERTY_AREA}}, and has agreed to sell and transfer the same to the Buyer for a total valuation/consideration of {{PROPERTY_VALUE}} ({{PROPERTY_VALUE_WORDS}}).'
        ),
        p('Valuation & Estimated Fee Breakdown (SAMPLE RATES — NOT VERIFIED):', {
          bold: true,
          after: 120,
        }),
        p(
          '• Sample Stamp Duty (Estimate): {{STAMP_DUTY}}\n• Sample Registration Fee (Estimate): {{REGISTRATION_FEE}}\n• Total Estimated Payable: {{TOTAL_AMOUNT}}'
        ),
        p(
          'The Seller certifies that the said property is free from all encumbrances, mortgages, liens, or legal disputes. Both parties have read and understood all particulars stated herein and signed below.'
        ),
        p('\nSignature of Seller: __________________          Signature of Buyer: __________________', {
          after: 120,
        }),
        p('Witness 1: __________________                    Witness 2: __________________', {
          after: 0,
        }),
      ],
    },
  ],
});

const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(outPath, buffer);
console.log(`Created English Sale Deed DOCX template at ${outPath} (${buffer.length} bytes)`);
