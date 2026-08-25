import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db } from '../lib/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { getStorage } from 'firebase-admin/storage';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  photographerId: z.string().min(1),
  templateType: z.enum(['participation', 'excellence', 'service']),
});

export const generateCertificate = onCall({ region: 'asia-south1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Must be logged in');
  }

  const callerDoc = await db.collection('users').doc(request.auth.uid).get();
  if (callerDoc.data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Admin only');
  }

  let input;
  try {
    input = inputSchema.parse(request.data);
  } catch {
    throw new HttpsError('invalid-argument', 'Invalid input');
  }

  try {
    const photographerDoc = await db.collection('users').doc(input.photographerId).get();
    if (!photographerDoc.exists) {
      throw new HttpsError('not-found', 'Photographer not found');
    }

    const photographer = photographerDoc.data()!;
    if (photographer.role !== 'photographer') {
      throw new HttpsError('failed-precondition', 'User is not a photographer');
    }

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([841.89, 595.28]);
    const { width, height } = page.getSize();

    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const gold = rgb(0.788, 0.659, 0.298);
    const darkNavy = rgb(0.102, 0.102, 0.180);

    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });

    const borderWidth = 8;
    page.drawRectangle({ x: borderWidth, y: borderWidth, width: width - borderWidth * 2, height: height - borderWidth * 2, borderColor: gold, borderWidth: borderWidth, color: rgb(1, 1, 1) });

    page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: gold, borderWidth: 1, color: rgb(1, 1, 1) });

    const titleMap: Record<string, string> = {
      participation: 'Certificate of Participation',
      excellence: 'Certificate of Excellence',
      service: 'Certificate of Service',
    };

    page.drawText('TEAM 24 MOMENTS', {
      x: width / 2 - helveticaBold.widthOfTextAtSize('TEAM 24 MOMENTS', 14) / 2,
      y: height - 80,
      size: 14,
      font: helveticaBold,
      color: gold,
    });

    page.drawText('PHOTOGRAPHY', {
      x: width / 2 - helvetica.widthOfTextAtSize('PHOTOGRAPHY', 10) / 2,
      y: height - 98,
      size: 10,
      font: helvetica,
      color: gold,
    });

    const title = titleMap[input.templateType];
    page.drawText(title, {
      x: width / 2 - helveticaBold.widthOfTextAtSize(title, 32) / 2,
      y: height - 180,
      size: 32,
      font: helveticaBold,
      color: darkNavy,
    });

    const certText = 'This certifies that';
    page.drawText(certText, {
      x: width / 2 - helvetica.widthOfTextAtSize(certText, 14) / 2,
      y: height - 240,
      size: 14,
      font: helvetica,
      color: darkNavy,
    });

    page.drawText(photographer.name, {
      x: width / 2 - helveticaBold.widthOfTextAtSize(photographer.name, 28) / 2,
      y: height - 290,
      size: 28,
      font: helveticaBold,
      color: gold,
    });

    const lineWidth = 300;
    page.drawLine({
      start: { x: width / 2 - lineWidth / 2, y: height - 305 },
      end: { x: width / 2 + lineWidth / 2, y: height - 305 },
      thickness: 1,
      color: gold,
    });

    const desc = `has been awarded this ${titleMap[input.templateType].toLowerCase()}`;
    page.drawText(desc, {
      x: width / 2 - helvetica.widthOfTextAtSize(desc, 12) / 2,
      y: height - 340,
      size: 12,
      font: helvetica,
      color: darkNavy,
    });

    const desc2 = 'by Team 24 Moments Photography Studio';
    page.drawText(desc2, {
      x: width / 2 - helvetica.widthOfTextAtSize(desc2, 12) / 2,
      y: height - 360,
      size: 12,
      font: helvetica,
      color: darkNavy,
    });

    const dateStr = new Date().toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    page.drawText(dateStr, {
      x: width / 2 - helvetica.widthOfTextAtSize(dateStr, 12) / 2,
      y: height - 420,
      size: 12,
      font: helvetica,
      color: darkNavy,
    });

    const pdfBytes = await pdfDoc.save();
    const buffer = Buffer.from(pdfBytes);

    const isoDate = new Date().toISOString().split('T')[0];
    const storagePath = `photographers/${input.photographerId}/certificates/${isoDate}-${input.templateType}.pdf`;

    const bucket = getStorage().bucket();
    const file = bucket.file(storagePath);
    await file.save(buffer, { contentType: 'application/pdf' });
    await file.makePublic();

    const certificateUrl = `https://storage.googleapis.com/${bucket.name}/${storagePath}`;

    // Record the certificate in Firestore so crew-facing screens can list and
    // count certificates without scraping Storage (rules: server writes only).
    await db.collection('certificates').add({
      photographerId: input.photographerId,
      photographerName: photographer.name,
      templateType: input.templateType,
      url: certificateUrl,
      storagePath,
      createdAt: FieldValue.serverTimestamp(),
    });

    await sendPushNotification(
      input.photographerId,
      'New certificate available',
      `Your ${input.templateType} certificate is ready to download`,
      { type: 'certificate_ready' }
    );

    return { certificateUrl };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    console.error('generateCertificate error:', err);
    throw new HttpsError('internal', 'Operation failed');
  }
});
