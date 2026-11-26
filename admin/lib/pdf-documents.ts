import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

const GOLD = rgb(0.788, 0.659, 0.298);
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.45, 0.45, 0.5);
const HAIRLINE = rgb(0.85, 0.85, 0.87);

const PAGE_WIDTH = 595.28; // A4 portrait
const PAGE_HEIGHT = 841.89;
const MARGIN = 52;

export interface StudioIdentity {
  name: string;
  phone: string;
  addressLine: string;
  gstin: string;
  invoicePrefix: string;
}

export interface LineItem {
  label: string;
  amountPaise: number;
}

export interface PaymentEntry {
  label: string;
  method: string;
  reference: string;
  paidAt: Date | null;
  amountPaise: number;
}

export interface DocumentData {
  studio: StudioIdentity;
  /** e.g. "TM-2026-0A1B2C3D" */
  documentNumber: string;
  issuedOn: Date;
  customerName: string;
  customerPhone: string;
  /** "Wedding — Priya & Arjun" or "Portrait session" */
  subject: string;
  eventDateLabel: string;
  lineItems: LineItem[];
  totalPaise: number;
  payments: PaymentEntry[];
}

function rupees(paise: number): string {
  return `Rs ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '')}`;
}

function formatDay(date: Date | null): string {
  if (!date) return '-';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface Cursor {
  y: number;
}

function drawHeader(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  data: DocumentData,
  title: string,
  cursor: Cursor,
) {
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 6,
    width: PAGE_WIDTH,
    height: 6,
    color: GOLD,
  });

  page.drawText(data.studio.name, {
    x: MARGIN,
    y: cursor.y,
    size: 20,
    font: fonts.bold,
    color: INK,
  });
  page.drawText(title.toUpperCase(), {
    x: PAGE_WIDTH - MARGIN - fonts.bold.widthOfTextAtSize(title.toUpperCase(), 12),
    y: cursor.y + 5,
    size: 12,
    font: fonts.bold,
    color: GOLD,
  });
  cursor.y -= 18;

  const studioLines = [
    data.studio.addressLine,
    data.studio.phone,
    data.studio.gstin ? `GSTIN: ${data.studio.gstin}` : '',
  ].filter(Boolean);

  for (const line of studioLines) {
    page.drawText(line, {
      x: MARGIN,
      y: cursor.y,
      size: 9,
      font: fonts.regular,
      color: MUTED,
    });
    cursor.y -= 12;
  }

  cursor.y -= 14;
  page.drawLine({
    start: { x: MARGIN, y: cursor.y },
    end: { x: PAGE_WIDTH - MARGIN, y: cursor.y },
    thickness: 0.75,
    color: HAIRLINE,
  });
  cursor.y -= 24;
}

function drawMetaBlock(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  data: DocumentData,
  numberLabel: string,
  cursor: Cursor,
) {
  const left: [string, string][] = [
    ['Billed to', data.customerName],
    ['Phone', data.customerPhone || '-'],
  ];
  const right: [string, string][] = [
    [numberLabel, data.documentNumber],
    ['Date', formatDay(data.issuedOn)],
    ['Event', data.eventDateLabel],
  ];

  const startY = cursor.y;
  let y = startY;
  for (const [label, value] of left) {
    page.drawText(label.toUpperCase(), {
      x: MARGIN,
      y,
      size: 7.5,
      font: fonts.bold,
      color: MUTED,
    });
    page.drawText(value, {
      x: MARGIN,
      y: y - 12,
      size: 11,
      font: fonts.regular,
      color: INK,
    });
    y -= 32;
  }

  const rightX = PAGE_WIDTH / 2 + 20;
  y = startY;
  for (const [label, value] of right) {
    page.drawText(label.toUpperCase(), {
      x: rightX,
      y,
      size: 7.5,
      font: fonts.bold,
      color: MUTED,
    });
    page.drawText(value, {
      x: rightX,
      y: y - 12,
      size: 11,
      font: fonts.regular,
      color: INK,
    });
    y -= 32;
  }

  cursor.y = Math.min(startY - left.length * 32, startY - right.length * 32) - 8;

  page.drawText(data.subject, {
    x: MARGIN,
    y: cursor.y,
    size: 12,
    font: fonts.bold,
    color: INK,
  });
  cursor.y -= 26;
}

function drawTableHeader(
  page: PDFPage,
  fonts: { bold: PDFFont },
  cursor: Cursor,
  columns: [string, string],
) {
  page.drawRectangle({
    x: MARGIN,
    y: cursor.y - 6,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 22,
    color: rgb(0.97, 0.96, 0.93),
  });
  page.drawText(columns[0].toUpperCase(), {
    x: MARGIN + 10,
    y: cursor.y,
    size: 8,
    font: fonts.bold,
    color: MUTED,
  });
  const rightLabel = columns[1].toUpperCase();
  page.drawText(rightLabel, {
    x: PAGE_WIDTH - MARGIN - 10 - fonts.bold.widthOfTextAtSize(rightLabel, 8),
    y: cursor.y,
    size: 8,
    font: fonts.bold,
    color: MUTED,
  });
  cursor.y -= 28;
}

function drawRow(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  cursor: Cursor,
  label: string,
  sublabel: string,
  amount: string,
) {
  page.drawText(label, {
    x: MARGIN + 10,
    y: cursor.y,
    size: 10.5,
    font: fonts.regular,
    color: INK,
  });
  if (sublabel) {
    page.drawText(sublabel, {
      x: MARGIN + 10,
      y: cursor.y - 11,
      size: 8.5,
      font: fonts.regular,
      color: MUTED,
    });
  }
  page.drawText(amount, {
    x: PAGE_WIDTH - MARGIN - 10 - fonts.regular.widthOfTextAtSize(amount, 10.5),
    y: cursor.y,
    size: 10.5,
    font: fonts.regular,
    color: INK,
  });
  cursor.y -= sublabel ? 30 : 22;

  page.drawLine({
    start: { x: MARGIN, y: cursor.y + 8 },
    end: { x: PAGE_WIDTH - MARGIN, y: cursor.y + 8 },
    thickness: 0.5,
    color: HAIRLINE,
  });
}

function drawFooter(page: PDFPage, fonts: { regular: PDFFont }, note: string) {
  page.drawText(note, {
    x: MARGIN,
    y: MARGIN - 10,
    size: 8,
    font: fonts.regular,
    color: MUTED,
  });
}

/** Tax invoice listing the quotation line items and what remains to be paid. */
export async function buildInvoicePdf(data: DocumentData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const cursor: Cursor = { y: PAGE_HEIGHT - MARGIN - 10 };

  drawHeader(page, fonts, data, 'Invoice', cursor);
  drawMetaBlock(page, fonts, data, 'Invoice no', cursor);
  drawTableHeader(page, fonts, cursor, ['Description', 'Amount']);

  const items =
    data.lineItems.length > 0
      ? data.lineItems
      : [{ label: data.subject, amountPaise: data.totalPaise }];

  for (const item of items) {
    drawRow(page, fonts, cursor, item.label, '', rupees(item.amountPaise));
  }

  cursor.y -= 10;
  const paid = data.payments.reduce((sum, p) => sum + p.amountPaise, 0);
  const due = Math.max(0, data.totalPaise - paid);

  const totals: [string, string, boolean][] = [
    ['Total', rupees(data.totalPaise), true],
    ['Paid so far', rupees(paid), false],
    ['Amount due', rupees(due), true],
  ];

  for (const [label, value, emphasise] of totals) {
    const font = emphasise ? fonts.bold : fonts.regular;
    const size = emphasise ? 12 : 10.5;
    page.drawText(label, {
      x: PAGE_WIDTH / 2 + 40,
      y: cursor.y,
      size,
      font,
      color: label === 'Amount due' && due > 0 ? GOLD : INK,
    });
    page.drawText(value, {
      x: PAGE_WIDTH - MARGIN - 10 - font.widthOfTextAtSize(value, size),
      y: cursor.y,
      size,
      font,
      color: label === 'Amount due' && due > 0 ? GOLD : INK,
    });
    cursor.y -= 22;
  }

  drawFooter(
    page,
    fonts,
    `Questions about this invoice? Call ${data.studio.phone || data.studio.name}.`,
  );
  return pdf.save();
}

/** Receipt listing every payment actually collected, online or offline. */
export async function buildReceiptsPdf(data: DocumentData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const cursor: Cursor = { y: PAGE_HEIGHT - MARGIN - 10 };

  drawHeader(page, fonts, data, 'Receipt', cursor);
  drawMetaBlock(page, fonts, data, 'Receipt no', cursor);

  if (data.payments.length === 0) {
    page.drawText('No payments have been received yet.', {
      x: MARGIN,
      y: cursor.y,
      size: 11,
      font: fonts.regular,
      color: MUTED,
    });
    drawFooter(page, fonts, `${data.studio.name} · ${data.studio.phone}`);
    return pdf.save();
  }

  drawTableHeader(page, fonts, cursor, ['Payment', 'Amount']);

  for (const entry of data.payments) {
    const details = [
      entry.method,
      entry.reference ? `Ref ${entry.reference}` : '',
      formatDay(entry.paidAt),
    ]
      .filter(Boolean)
      .join('  ·  ');
    drawRow(
      page,
      fonts,
      cursor,
      entry.label,
      details,
      rupees(entry.amountPaise),
    );
  }

  cursor.y -= 10;
  const paid = data.payments.reduce((sum, p) => sum + p.amountPaise, 0);
  page.drawText('Total received', {
    x: PAGE_WIDTH / 2 + 40,
    y: cursor.y,
    size: 12,
    font: fonts.bold,
    color: INK,
  });
  const paidLabel = rupees(paid);
  page.drawText(paidLabel, {
    x: PAGE_WIDTH - MARGIN - 10 - fonts.bold.widthOfTextAtSize(paidLabel, 12),
    y: cursor.y,
    size: 12,
    font: fonts.bold,
    color: INK,
  });

  drawFooter(
    page,
    fonts,
    'This is a computer-generated receipt and does not require a signature.',
  );
  return pdf.save();
}

export interface GstInvoicePdfData {
  invoiceNumber: string;
  issuedOn: Date;
  paymentStatus: string;
  studio: {
    legalName: string;
    address: string;
    gstin: string;
    state: string;
  };
  client: {
    name: string;
    phone: string;
    billingAddress: string;
    gstin: string;
    state: string;
  };
  lineItems: Array<{
    description: string;
    quantity: number;
    unitRatePaise: number;
    amountPaise: number;
  }>;
  taxMode: 'exclusive' | 'inclusive';
  supplyType: 'intra' | 'inter';
  baseSubtotalPaise: number;
  gstPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  grandTotalPaise: number;
}

function rupees2(paise: number): string {
  return `Rs ${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const trial = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
      current = trial;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (font.widthOfTextAtSize(next, size) <= maxWidth) chunk = next;
          else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function buildGstInvoicePdf(
  data: GstInvoicePdfData,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };

  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const cursor: Cursor = { y: PAGE_HEIGHT - MARGIN - 8 };

  const ensure = (needed: number) => {
    if (cursor.y - needed < MARGIN + 28) {
      page.drawText('Continued on next page', {
        x: MARGIN,
        y: MARGIN - 8,
        size: 8,
        font: fonts.regular,
        color: MUTED,
      });
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      cursor.y = PAGE_HEIGHT - MARGIN - 8;
      page.drawRectangle({
        x: 0,
        y: PAGE_HEIGHT - 6,
        width: PAGE_WIDTH,
        height: 6,
        color: GOLD,
      });
      page.drawText(`${data.invoiceNumber}  ·  continued`, {
        x: MARGIN,
        y: cursor.y,
        size: 9,
        font: fonts.regular,
        color: MUTED,
      });
      cursor.y -= 22;
    }
  };

  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 6,
    width: PAGE_WIDTH,
    height: 6,
    color: GOLD,
  });

  page.drawText(data.studio.legalName, {
    x: MARGIN,
    y: cursor.y,
    size: 18,
    font: fonts.bold,
    color: INK,
  });
  const taxTitle = 'TAX INVOICE';
  page.drawText(taxTitle, {
    x: PAGE_WIDTH - MARGIN - fonts.bold.widthOfTextAtSize(taxTitle, 11),
    y: cursor.y + 4,
    size: 11,
    font: fonts.bold,
    color: GOLD,
  });
  cursor.y -= 16;

  for (const line of [
    data.studio.address,
    data.studio.state ? `State: ${data.studio.state}` : '',
    data.studio.gstin ? `GSTIN: ${data.studio.gstin}` : '',
  ].filter(Boolean)) {
    for (const wrapped of wrapText(line, fonts.regular, 9, PAGE_WIDTH - MARGIN * 2)) {
      ensure(14);
      page.drawText(wrapped, {
        x: MARGIN,
        y: cursor.y,
        size: 9,
        font: fonts.regular,
        color: MUTED,
      });
      cursor.y -= 12;
    }
  }

  cursor.y -= 8;
  page.drawLine({
    start: { x: MARGIN, y: cursor.y },
    end: { x: PAGE_WIDTH - MARGIN, y: cursor.y },
    thickness: 0.75,
    color: HAIRLINE,
  });
  cursor.y -= 20;

  const paymentLabel =
    data.paymentStatus === 'paid'
      ? 'Paid'
      : data.paymentStatus === 'partial'
        ? 'Partially paid'
        : data.paymentStatus === 'unpaid'
          ? 'Unpaid'
          : data.paymentStatus;

  const meta: [string, string][] = [
    ['Invoice no', data.invoiceNumber],
    [
      'Date of issue',
      data.issuedOn.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    ],
    ['Payment status', paymentLabel],
    [
      'Tax mode',
      data.taxMode === 'inclusive' ? 'Inclusive of GST' : 'Exclusive of GST',
    ],
    [
      'Place of supply',
      data.supplyType === 'intra' ? 'Intrastate (CGST + SGST)' : 'Interstate (IGST)',
    ],
  ];
  for (const [k, v] of meta) {
    ensure(16);
    page.drawText(k.toUpperCase(), {
      x: MARGIN,
      y: cursor.y,
      size: 7.5,
      font: fonts.bold,
      color: MUTED,
    });
    page.drawText(v, {
      x: MARGIN + 110,
      y: cursor.y,
      size: 10,
      font: fonts.regular,
      color: INK,
    });
    cursor.y -= 14;
  }

  cursor.y -= 8;
  ensure(48);
  page.drawText('BILLED TO', {
    x: MARGIN,
    y: cursor.y,
    size: 7.5,
    font: fonts.bold,
    color: MUTED,
  });
  cursor.y -= 14;
  page.drawText(data.client.name, {
    x: MARGIN,
    y: cursor.y,
    size: 11,
    font: fonts.bold,
    color: INK,
  });
  cursor.y -= 13;
  page.drawText(data.client.phone || '—', {
    x: MARGIN,
    y: cursor.y,
    size: 9,
    font: fonts.regular,
    color: MUTED,
  });
  cursor.y -= 12;
  if (data.client.state) {
    ensure(14);
    page.drawText(`State: ${data.client.state}`, {
      x: MARGIN,
      y: cursor.y,
      size: 9,
      font: fonts.regular,
      color: MUTED,
    });
    cursor.y -= 12;
  }
  if (data.client.billingAddress) {
    for (const wrapped of wrapText(
      data.client.billingAddress,
      fonts.regular,
      9,
      PAGE_WIDTH - MARGIN * 2,
    )) {
      ensure(14);
      page.drawText(wrapped, {
        x: MARGIN,
        y: cursor.y,
        size: 9,
        font: fonts.regular,
        color: MUTED,
      });
      cursor.y -= 12;
    }
  }
  if (data.client.gstin) {
    ensure(14);
    page.drawText(`GSTIN: ${data.client.gstin}`, {
      x: MARGIN,
      y: cursor.y,
      size: 9,
      font: fonts.regular,
      color: MUTED,
    });
    cursor.y -= 14;
  }

  cursor.y -= 10;
  ensure(28);
  const colX = {
    desc: MARGIN + 8,
    qty: MARGIN + 310,
    rate: MARGIN + 360,
    amt: PAGE_WIDTH - MARGIN - 8,
  };
  page.drawRectangle({
    x: MARGIN,
    y: cursor.y - 6,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 20,
    color: rgb(0.97, 0.96, 0.93),
  });
  page.drawText('DESCRIPTION', {
    x: colX.desc,
    y: cursor.y,
    size: 7.5,
    font: fonts.bold,
    color: MUTED,
  });
  page.drawText('QTY', { x: colX.qty, y: cursor.y, size: 7.5, font: fonts.bold, color: MUTED });
  page.drawText('RATE', { x: colX.rate, y: cursor.y, size: 7.5, font: fonts.bold, color: MUTED });
  const amtH = 'AMOUNT';
  page.drawText(amtH, {
    x: colX.amt - fonts.bold.widthOfTextAtSize(amtH, 7.5),
    y: cursor.y,
    size: 7.5,
    font: fonts.bold,
    color: MUTED,
  });
  cursor.y -= 22;

  const descWidth = 290;
  for (const item of data.lineItems) {
    const descLines = wrapText(item.description, fonts.regular, 9.5, descWidth);
    const rowH = Math.max(18, descLines.length * 12 + 8);
    ensure(rowH + 4);
    let ly = cursor.y;
    for (const ln of descLines) {
      page.drawText(ln, {
        x: colX.desc,
        y: ly,
        size: 9.5,
        font: fonts.regular,
        color: INK,
      });
      ly -= 12;
    }
    page.drawText(String(item.quantity), {
      x: colX.qty,
      y: cursor.y,
      size: 9.5,
      font: fonts.regular,
      color: INK,
    });
    page.drawText(rupees2(item.unitRatePaise), {
      x: colX.rate,
      y: cursor.y,
      size: 9.5,
      font: fonts.regular,
      color: INK,
    });
    const amt = rupees2(item.amountPaise);
    page.drawText(amt, {
      x: colX.amt - fonts.regular.widthOfTextAtSize(amt, 9.5),
      y: cursor.y,
      size: 9.5,
      font: fonts.regular,
      color: INK,
    });
    cursor.y -= rowH;
    page.drawLine({
      start: { x: MARGIN, y: cursor.y + 10 },
      end: { x: PAGE_WIDTH - MARGIN, y: cursor.y + 10 },
      thickness: 0.4,
      color: HAIRLINE,
    });
  }

  cursor.y -= 8;
  const totals: [string, string, boolean][] = [
    ['Base subtotal', rupees2(data.baseSubtotalPaise), false],
  ];
  if (data.supplyType === 'intra') {
    totals.push(
      ['CGST 9%', rupees2(data.cgstPaise), false],
      ['SGST 9%', rupees2(data.sgstPaise), false],
    );
  } else {
    totals.push(['IGST 18%', rupees2(data.igstPaise), false]);
  }
  totals.push(['Grand total', rupees2(data.grandTotalPaise), true]);

  for (const [label, value, bold] of totals) {
    ensure(20);
    const font = bold ? fonts.bold : fonts.regular;
    const size = bold ? 12 : 10;
    page.drawText(label, {
      x: PAGE_WIDTH / 2 + 20,
      y: cursor.y,
      size,
      font,
      color: INK,
    });
    page.drawText(value, {
      x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(value, size),
      y: cursor.y,
      size,
      font,
      color: INK,
    });
    cursor.y -= bold ? 22 : 16;
  }

  ensure(36);
  page.drawText(
    'This is a computer-generated GST invoice. Values are rounded to two decimal places.',
    {
      x: MARGIN,
      y: MARGIN + 10,
      size: 8,
      font: fonts.regular,
      color: MUTED,
    },
  );

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, {
      x: PAGE_WIDTH - MARGIN - fonts.regular.widthOfTextAtSize(label, 8),
      y: MARGIN - 8,
      size: 8,
      font: fonts.regular,
      color: MUTED,
    });
  });

  return pdf.save();
}
