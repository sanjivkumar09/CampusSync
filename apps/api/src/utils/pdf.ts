import PDFDocument from 'pdfkit';

export async function buildPdfBuffer(render: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    render(doc);
    doc.end();
  });
}

export function drawInstitutionalHeader(
  doc: PDFKit.PDFDocument,
  institutionName: string,
  documentTitle: string,
  isUnofficialTest: boolean,
): number {
  doc.rect(42, 36, 511, 68).fill('#142538');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(institutionName, 56, 47, { width: 483 });
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#CBD5E1').text(documentTitle, 56, 69);

  if (isUnofficialTest) {
    doc
      .fillColor('#FDE68A')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('TEST ENVIRONMENT · UNOFFICIAL DOCUMENT · NOT VALID AS AN OFFICIAL CREDENTIAL', 56, 86);
  }

  doc.fillColor('#182230');
  return 118;
}

export function drawMetadataBox(
  doc: PDFKit.PDFDocument,
  y: number,
  leftRows: Array<[string, string]>,
  rightRows: Array<[string, string]>,
): number {
  const rowCount = Math.max(leftRows.length, rightRows.length);
  const boxHeight = rowCount * 17 + 16;
  doc.rect(42, y, 511, boxHeight).fillAndStroke('#F8FAFC', '#E1E5EB');

  let cy = y + 10;
  for (let i = 0; i < rowCount; i++) {
    const l = leftRows[i];
    const r = rightRows[i];
    if (l) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#667085').text(`${l[0]}:`, 54, cy, { width: 85 });
      doc.font('Helvetica').fontSize(9).fillColor('#182230').text(l[1], 140, cy, { width: 170 });
    }
    if (r) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#667085').text(`${r[0]}:`, 320, cy, { width: 75 });
      doc.font('Helvetica').fontSize(9).fillColor('#182230').text(r[1], 396, cy, { width: 145 });
    }
    cy += 17;
  }
  doc.fillColor('#182230');
  return y + boxHeight + 16;
}

export function drawDemoFooter(doc: PDFKit.PDFDocument, isUnofficialTest: boolean): void {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.moveTo(42, 782).lineTo(553, 782).lineWidth(0.5).stroke('#E1E5EB');
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#667085')
      .text(
        isUnofficialTest
          ? 'CampusSync Automated Test Copy — Not valid as an official university credential.'
          : 'Generated electronically by CampusSync Institutional ERP.',
        42,
        790,
        { width: 390 },
      );
    doc.text(`Page ${i + 1} of ${range.count}`, 450, 790, { width: 103, align: 'right' });
  }
}
