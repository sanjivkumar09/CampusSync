import PDFDocument from 'pdfkit';
import { Readable } from 'node:stream';

export async function buildPdfBuffer(render: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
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
  isDemo: boolean,
): void {
  doc.rect(42, 38, 511, 64).fill('#142538');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16).text(institutionName, 56, 48);
  doc.font('Helvetica').fontSize(10).fillColor('#CBD5E1').text(documentTitle, 56, 70);

  if (isDemo) {
    doc.fillColor('#FDE68A').font('Helvetica-Bold').fontSize(8.5).text(
      'ACADEMIC DEMONSTRATION · UNOFFICIAL DOCUMENT',
      56,
      85,
    );
  }

  doc.fillColor('#182230').moveDown(2.2);
}

export function streamToBuffer(stream: Readable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}
