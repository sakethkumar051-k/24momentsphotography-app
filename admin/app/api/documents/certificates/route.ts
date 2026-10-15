import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { authorizeDocumentViewer } from '@/lib/document-auth';
import { buildCertificatePdf } from '@/lib/certificate-pdf';

export async function GET(request: NextRequest) {
  const viewer = await authorizeDocumentViewer();
  if (!viewer) return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('certificateId') ?? '';
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid certificate' }, { status: 400 });
  }
  const snapshot = await adminDb.collection('certificates').doc(id).get();
  if (!snapshot.exists) return NextResponse.json({ error: 'Certificate not found' }, { status: 404 });
  const certificate = snapshot.data()!;
  if (viewer.role !== 'admin' && viewer.uid !== certificate.photographerId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const pdf = await buildCertificatePdf({
    name: String(certificate.photographerName || 'Studio photographer'),
    studioName: String(certificate.studioName || 'Team 24 Moments Photography'),
    issuedOn: certificate.issuedOn || certificate.createdAt?.toDate?.().toISOString().slice(0, 10) || '',
    templateType: String(certificate.templateType || 'association'),
  });
  return new NextResponse(Buffer.from(pdf), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="certificate-${id}.pdf"`,
    'Cache-Control': 'private, no-store',
  } });
}
