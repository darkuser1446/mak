import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireMR } from '@/lib/auth';
import { reverseGeocodeCoords } from '@/lib/geocode';
import { getISTDateString } from '@/lib/ist';
import { formatReadableLocation } from '@/lib/location';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  try {
    // Only one day log per MR per date
    const { data: existing } = await adminClient
      .from('day_logs')
      .select('*')
      .eq('mr_id', auth.userId)
      .eq('log_date', todayDate)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: 'Day already started for today.', dayLog: existing },
        { status: 409 }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    let workingAreas: string[] = [];
    let jointWorking: string | null = null;
    let lat: number | null = null;
    let lng: number | null = null;
    let accuracyM: number | null = null;
    let locationCaptured = false;
    let selfieFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawAreas = String(formData.get('working_areas') ?? '[]');
      workingAreas = JSON.parse(rawAreas);
      const jw = String(formData.get('joint_working') ?? '').trim();
      jointWorking = jw || null;
      const latRaw = formData.get('lat');
      const lngRaw = formData.get('lng');
      const accRaw = formData.get('accuracy_m');
      lat = latRaw !== null && latRaw !== '' ? Number(latRaw) : null;
      lng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : null;
      accuracyM = accRaw !== null && accRaw !== '' ? Number(accRaw) : null;
      locationCaptured = String(formData.get('location_captured')) === 'true' && lat !== null && lng !== null;
      const maybeSelfie = formData.get('selfie');
      if (maybeSelfie instanceof File && maybeSelfie.size > 0) {
        selfieFile = maybeSelfie;
      }
    } else {
      const body = await request.json();
      workingAreas = Array.isArray(body.working_areas) ? body.working_areas : [];
      jointWorking = body.joint_working ? String(body.joint_working).trim() : null;
      lat = typeof body.lat === 'number' ? body.lat : null;
      lng = typeof body.lng === 'number' ? body.lng : null;
      accuracyM = typeof body.accuracy_m === 'number' ? body.accuracy_m : null;
      locationCaptured = Boolean(body.location_captured) && lat !== null && lng !== null;
    }

    const cleanAreas = workingAreas
      .map((a) => String(a).trim())
      .filter(Boolean);

    if (cleanAreas.length === 0) {
      return NextResponse.json(
        { error: 'Select or enter at least one working area.' },
        { status: 400 }
      );
    }

    let selfiePath: string | null = null;
    if (selfieFile) {
      const bytes = await selfieFile.arrayBuffer();
      const path = `${auth.userId}/${todayDate}/selfie-${randomUUID()}.jpg`;
      const { error: uploadErr } = await adminClient.storage
        .from('visit-photos')
        .upload(path, bytes, {
          contentType: selfieFile.type || 'image/jpeg',
          upsert: false,
        });
      if (!uploadErr) {
        selfiePath = path;
      }
    }

    const hqName = auth.profile.hq_name || 'Unassigned HQ';
    const geocodedPlace = locationCaptured ? await reverseGeocodeCoords(lat, lng) : null;
    const locationLabel = locationCaptured
      ? geocodedPlace || formatReadableLocation(lat, lng, accuracyM, cleanAreas.join(', '))
      : 'not captured';

    const { data: dayLog, error: insertErr } = await adminClient
      .from('day_logs')
      .insert({
        company_id: auth.profile.company_id,
        mr_id: auth.userId,
        log_date: todayDate,
        hq_name: hqName,
        working_areas: cleanAreas,
        joint_working: jointWorking,
        selfie_path: selfiePath,
        start_time: new Date().toISOString(),
        start_lat: lat,
        start_lng: lng,
        start_accuracy_m: accuracyM,
        start_location_label: locationCaptured ? locationLabel : 'not captured',
        start_location_captured: locationCaptured,
        status: 'open',
      })
      .select()
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        return NextResponse.json({ error: 'Day already started for today.' }, { status: 409 });
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, dayLog }, { status: 201 });
  } catch (err) {
    console.error('Start day error:', err);
    return NextResponse.json({ error: 'Failed to start day.' }, { status: 500 });
  }
}
