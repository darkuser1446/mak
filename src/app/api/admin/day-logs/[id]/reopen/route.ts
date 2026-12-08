import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { id } = await context.params;
  const adminClient = createAdminServiceClient();

  const { data: dayLog } = await adminClient
    .from('day_logs')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!dayLog) {
    return NextResponse.json({ error: 'Day log not found.' }, { status: 404 });
  }

  if (dayLog.status === 'open') {
    return NextResponse.json({ error: 'Day is already open.' }, { status: 400 });
  }

  const { data: updated, error } = await adminClient
    .from('day_logs')
    .update({ status: 'open', auto_closed: false })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await adminClient.from('audit_logs').insert({
    actor_id: auth.userId,
    actor_name: auth.profile.name,
    actor_role: 'admin',
    entity_type: 'day_log',
    entity_id: id,
    action: 'reopen_day',
    field_name: 'status',
    old_value: 'closed',
    new_value: 'open',
  });

  return NextResponse.json({ ok: true, dayLog: updated });
}
