import { NextResponse } from 'next/server';
import { getISTDateString } from '@/lib/ist';
import { createAdminServiceClient } from '@/lib/supabase/server';

async function handleAutoClose(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const headerSecret = request.headers.get('x-cron-secret');

  const provided =
    (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null) || headerSecret;

  if (!expectedSecret || provided !== expectedSecret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminClient = createAdminServiceClient();
  const todayIST = getISTDateString();
  const { data, error } = await adminClient.rpc('auto_close_open_days', {
    target_date: todayIST,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    closedCount: data ?? 0,
    targetDateIST: todayIST,
  });
}

export async function GET(request: Request) {
  return handleAutoClose(request);
}

export async function POST(request: Request) {
  return handleAutoClose(request);
}
