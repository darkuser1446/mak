import { NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/auth';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get('path') || '';
  if (!path) {
    return NextResponse.json({ error: 'Missing path' }, { status: 400 });
  }

  // MRs can only access their own folder; Admins can access all
  if (auth.profile.role !== 'admin' && !path.startsWith(`${auth.userId}/`)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const adminClient = createAdminServiceClient();
  const { data, error } = await adminClient.storage
    .from('visit-photos')
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl);
}
