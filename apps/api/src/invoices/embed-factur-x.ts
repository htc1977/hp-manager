import { PDFDocument } from 'pdf-lib';

/**
 * Hängt `factur-x.xml` an die visuelle PDF.
 * Seiten, Briefbogen und GiroCode bleiben. Dasselbe Muster wie die OIM-Einbettung.
 */
export async function embedFacturXXml(pdf: Buffer, xml: string, title: string): Promise<Buffer> {
  const document = await PDFDocument.load(pdf);
  document.setTitle(title);
  document.setCreator('Praxisverwaltung');
  document.setProducer('Praxisverwaltung');
  await document.attach(Buffer.from(xml, 'utf8'), 'factur-x.xml', {
    mimeType: 'text/xml',
    description: 'Factur-X/ZUGFeRD invoice',
    afRelationship: 'Alternative',
  } as NonNullable<Parameters<PDFDocument['attach']>[2]>);
  return Buffer.from(await document.save({ useObjectStreams: false }));
}
