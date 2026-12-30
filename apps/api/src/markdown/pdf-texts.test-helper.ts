/** Liest gezeichnete Texte samt Lage und Schrift aus einer unkomprimierten PDFKit-Datei. Nur für Tests. */
export type PdfText = {
  page: number;
  x: number;
  y: number;
  font: string;
  size: number;
  text: string;
};

export function pdfTexts(pdf: Buffer): PdfText[] {
  const raw = pdf.toString('latin1');
  const objects = new Map<string, string>();
  for (const match of raw.matchAll(/(\d+) 0 obj\n<<\n\/Type \/Font\n\/BaseFont \/([^\n]+)/g)) {
    objects.set(match[1] ?? '', match[2] ?? '');
  }
  const fonts = new Map<string, string>();
  for (const match of raw.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    fonts.set(match[1] ?? '', objects.get(match[2] ?? '') ?? '');
  }
  const result: PdfText[] = [];
  [...raw.matchAll(/stream\n([\s\S]*?)\nendstream/g)].forEach((stream, page) => {
    const pattern = /1 0 0 1 ([-\d.]+) ([-\d.]+) Tm\n\/(F\d+) ([\d.]+) Tf\n\[(.*)\] TJ/g;
    for (const match of (stream[1] ?? '').matchAll(pattern)) {
      const hex = [...(match[5] ?? '').matchAll(/<([0-9a-fA-F]*)>/g)]
        .map((part) => part[1])
        .join('');
      result.push({
        page,
        x: Number(match[1]),
        y: Number(match[2]),
        font: fonts.get(match[3] ?? '') ?? '',
        size: Number(match[4]),
        text: new TextDecoder('windows-1252').decode(Buffer.from(hex, 'hex')),
      });
    }
  });
  return result;
}
