import { NextRequest, NextResponse } from 'next/server';
import { loadDocumentData } from '@/lib/document-data';
import { buildReceiptsPdf } from '@/lib/pdf-documents';
import {
  authorizeDocumentViewer,
  customerOwnsParent,
} from '@/lib/document-auth';

export async function GET(req: NextRequest) {
  const viewer = await authorizeDocumentViewer();
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }

  const parentType = req.nextUrl.searchParams.get('parentType');
  const parentId = req.nextUrl.searchParams.get('parentId');
  if ((parentType !== 'booking' && parentType !== 'wedding') || !parentId) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (
    viewer.role !== 'admin' &&
    !(await customerOwnsParent(viewer.uid, parentType, parentId))
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const data = await loadDocumentData(parentType, parentId);
  if (!data) {
    return NextResponse.json({ error: 'Record not found' }, { status: 404 });
  }

  const pdf = await buildReceiptsPdf(data);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="receipt-${data.documentNumber}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
