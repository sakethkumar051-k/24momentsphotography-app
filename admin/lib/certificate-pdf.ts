import 'regenerator-runtime/runtime';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export async function buildCertificatePdf(input: {
  name: string; studioName: string; issuedOn: string; templateType: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fontBytes = (filename: string) => readFile(path.join(process.cwd(), 'app/fonts', filename))
    .catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return readFile(path.join(process.cwd(), 'admin/app/fonts', filename));
    });
  const font = await pdf.embedFont(await fontBytes('nunito-certificate.ttf'), { subset: true });
  const nameFont = /[\u0900-\u097F]/.test(input.name)
    ? await pdf.embedFont(await fontBytes('noto-devanagari-certificate.ttf'), { subset: true }) : font;
  const page = pdf.addPage([842, 595]);
  const gold = rgb(201 / 255, 168 / 255, 76 / 255);
  const white = rgb(0.96, 0.95, 0.92);
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(0.07, 0.07, 0.09) });
  page.drawRectangle({ x: 30, y: 30, width: 782, height: 535, borderColor: gold, borderWidth: 2 });
  const centered = (text: string, y: number, size: number, color = white, selectedFont = font) => {
    const available = 690;
    const lines = wrap(text.replace(/\s+/g, ' ').trim(), selectedFont, size, available);
    for (const line of lines) {
      page.drawText(line, { x: (842 - selectedFont.widthOfTextAtSize(line, size)) / 2, y, size, font: selectedFont, color });
      y -= size * 1.35;
    }
  };
  const titles: Record<string, string> = {
    association: 'Certificate of Association', participation: 'Certificate of Participation',
    excellence: 'Certificate of Excellence', service: 'Certificate of Service',
  };
  centered('TEAM 24 MOMENTS', 498, 15, gold);
  centered(titles[input.templateType] || titles.association, 434, 29, gold);
  centered('This certifies that', 371, 14);
  const size = Math.max(18, Math.min(32, 680 / Math.max(nameFont.widthOfTextAtSize(input.name, 1), 1)));
  centered(input.name, 311, size, gold, nameFont);
  centered('is associated with the studio as a photographer.', 238, 14);
  centered(input.studioName, 209, 16);
  centered(`Issued on ${input.issuedOn || 'the recorded issue date'}`, 110, 11);
  pdf.setTitle(titles[input.templateType] || titles.association);
  pdf.setAuthor(input.studioName);
  return pdf.save();
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const character of text) {
    if (line && font.widthOfTextAtSize(line + character, size) > width) {
      lines.push(line.trim());
      line = '';
    }
    line += character;
  }
  if (line) lines.push(line.trim());
  return lines;
}
