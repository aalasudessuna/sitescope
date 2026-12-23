import { NextRequest, NextResponse } from 'next/server';
import { runAudit } from '@/lib/audit-engine';
import { AuditError } from '@/lib/safe-fetch';

export const runtime = 'nodejs';

const MAX_URL_LENGTH = 2048;

export async function POST(req: NextRequest) {
  let url: unknown;
  try {
    ({ url } = await req.json());
  } catch {
    url = undefined;
  }

  if (typeof url !== 'string' || !url.trim() || url.length > MAX_URL_LENGTH) {
    return NextResponse.json({ error: 'Geçerli bir "url" değeri gerekli.' }, { status: 400 });
  }

  try {
    return NextResponse.json(await runAudit(url));
  } catch (err) {
    if (err instanceof AuditError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    console.error(err);
    return NextResponse.json({ error: 'Denetim sırasında beklenmeyen bir hata oluştu.' }, { status: 500 });
  }
}
