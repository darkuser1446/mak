import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const adminClient = createAdminServiceClient();
  const { data, error } = await adminClient
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ logs: data ?? [] });
}
