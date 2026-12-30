import { PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

/** Mehrseitiges PDF mit einer erkennbaren Vektorlinie je Seite. Nur für Tests. */
export async function samplePdf(pages: number, encrypted = false): Promise<Buffer> {
  const document = await PDFDocument.create();
  for (let index = 1; index <= pages; index += 1) {
    const page = document.addPage([500, 700]);
    page.drawLine({ start: { x: 100 + index, y: 10 }, end: { x: 300, y: 10 }, thickness: 2 });
  }
  if (encrypted) {
    document.context.trailerInfo.Encrypt = document.context.obj({ Filter: 'Standard', V: 1 });
  }
  return Buffer.from(await document.save({ useObjectStreams: false }));
}

/** Liefert die Kennungen der Seiten aus `samplePdf`, die unter jeder Seite liegen. */
export async function underlayMarks(pdf: Buffer): Promise<number[][]> {
  const document = await PDFDocument.load(pdf);
  return document.getPages().map((page) => {
    const objects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    const marks: number[] = [];
    for (const [, ref] of objects?.entries() ?? []) {
      const stream = document.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      const text = Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
      const match = /(?:^|\s)10(\d) 10 m/.exec(text);
      if (match) marks.push(Number(match[1]));
    }
    return marks;
  });
}
