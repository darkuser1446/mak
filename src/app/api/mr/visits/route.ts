import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireMR, signPrivatePhotoPaths } from '@/lib/auth';
import { reverseGeocodeCoords } from '@/lib/geocode';
import { getISTDateString } from '@/lib/ist';
import { validateVisitPayload } from '@/lib/validation';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  try {
    const contentType = request.headers.get('content-type') || '';

    let clientId = '';
    let personMet = '';
    let firmName = '';
    let place = '';
    let visitType = '';
    let isProductive = false;
    let orderValue: number | string | null = 0;
    let notes: string | null = null;
    let clientTime = new Date().toISOString();
    let lat: number | null = null;
    let lng: number | null = null;
    let accuracyM: number | null = null;
    let locationCaptured = false;
    let logDate = todayDate;
    let photoFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      clientId = String(formData.get('client_id') ?? '').trim() || randomUUID();
      personMet = String(formData.get('person_met') ?? '').trim();
      firmName = String(formData.get('firm_name') ?? '').trim();
      place = String(formData.get('place') ?? '').trim();
      visitType = String(formData.get('visit_type') ?? '').trim();
      isProductive = String(formData.get('is_productive')) === 'true';
      orderValue = formData.get('order_value') ? Number(formData.get('order_value')) : 0;
      const notesRaw = String(formData.get('notes') ?? '').trim();
      notes = notesRaw || null;
      clientTime = String(formData.get('client_time') ?? '').trim() || new Date().toISOString();
      logDate = String(formData.get('log_date') ?? '').trim() || todayDate;
      const latRaw = formData.get('lat');
      const lngRaw = formData.get('lng');
      const accRaw = formData.get('accuracy_m');
      lat = latRaw !== null && latRaw !== '' ? Number(latRaw) : null;
      lng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : null;
      accuracyM = accRaw !== null && accRaw !== '' ? Number(accRaw) : null;
      locationCaptured = String(formData.get('location_captured')) === 'true' && lat !== null && lng !== null;
      const maybePhoto = formData.get('photo');
      if (maybePhoto instanceof File && maybePhoto.size > 0) {
        photoFile = maybePhoto;
      }
    } else {
      const body = await request.json();
      clientId = String(body.client_id ?? '').trim() || randomUUID();
      personMet = String(body.person_met ?? '').trim();
      firmName = String(body.firm_name ?? '').trim();
      place = String(body.place ?? '').trim();
      visitType = String(body.visit_type ?? '').trim();
      isProductive = Boolean(body.is_productive);
      orderValue = body.order_value ?? 0;
      notes = body.notes ? String(body.notes).trim() : null;
      clientTime = String(body.client_time ?? '').trim() || new Date().toISOString();
      logDate = String(body.log_date ?? '').trim() || todayDate;
      lat = typeof body.lat === 'number' ? body.lat : null;
      lng = typeof body.lng === 'number' ? body.lng : null;
      accuracyM = typeof body.accuracy_m === 'number' ? body.accuracy_m : null;
      locationCaptured = Boolean(body.location_captured) && lat !== null && lng !== null;
    }

    // 1. Idempotency check by client_id (UUID) for offline sync safety
    const { data: existingVisit } = await adminClient
      .from('visits')
      .select('*')
      .eq('client_id', clientId)
      .maybeSingle();

    if (existingVisit) {
      if (existingVisit.mr_id !== auth.userId) {
        return NextResponse.json({ error: 'Conflict on client_id.' }, { status: 409 });
      }
      const signed = await signPrivatePhotoPaths([existingVisit.photo_path]);
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        visit: {
          ...existingVisit,
          order_value: Number(existingVisit.order_value ?? 0),
          photo_url: existingVisit.photo_path ? signed.get(existingVisit.photo_path) ?? null : null,
        },
      });
    }

    // 2. Ensure the day is started and still open (and same day)
    const { data: dayLog } = await adminClient
      .from('day_logs')
      .select('*')
      .eq('mr_id', auth.userId)
      .eq('log_date', logDate)
      .maybeSingle();

    if (!dayLog) {
      return NextResponse.json(
        { error: 'Please Start Day before adding visits.' },
        { status: 400 }
      );
    }

    if (dayLog.status !== 'open' || logDate !== todayDate) {
      return NextResponse.json(
        { error: 'This day is closed. Visits can no longer be added.' },
        { status: 400 }
      );
    }

    // 3. Auto-resolve readable Place from GPS (fallback to working area / HQ if GPS is off)
    let resolvedPlace = place;
    if (locationCaptured && lat !== null && lng !== null) {
      const geocoded = await reverseGeocodeCoords(lat, lng);
      if (geocoded) {
        resolvedPlace = geocoded;
      }
    }
    if (!resolvedPlace) {
      resolvedPlace =
        (Array.isArray(dayLog.working_areas) && dayLog.working_areas[0]) ||
        dayLog.hq_name ||
        'Location not captured';
    }

    // 4. Check photo_required setting and validate fields
    const { data: setting } = await adminClient
      .from('app_settings')
      .select('value')
      .eq('key', 'photo_required')
      .maybeSingle();

    const photoRequired = setting?.value !== false;

    const validation = validateVisitPayload({
      person_met: personMet,
      firm_name: firmName,
      place: resolvedPlace,
      visit_type: visitType,
      is_productive: isProductive,
      order_value: orderValue,
      has_photo: Boolean(photoFile),
      photo_required: photoRequired,
    });

    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    // 5. Upload photo to private storage bucket
    let photoPath: string | null = null;
    if (photoFile) {
      const bytes = await photoFile.arrayBuffer();
      const targetPath = `${auth.userId}/${logDate}/${clientId}.jpg`;
      const { error: uploadErr } = await adminClient.storage
        .from('visit-photos')
        .upload(targetPath, bytes, {
          contentType: photoFile.type || 'image/jpeg',
          upsert: true,
        });
      if (uploadErr) {
        return NextResponse.json(
          { error: 'Failed to upload visit photo: ' + uploadErr.message },
          { status: 500 }
        );
      }
      photoPath = targetPath;
    }

    const locationLabel = locationCaptured
      ? resolvedPlace
      : `${resolvedPlace} (GPS not captured)`;

    // 6. Insert visit with server_time
    const { data: inserted, error: insertErr } = await adminClient
      .from('visits')
      .insert({
        client_id: clientId,
        day_log_id: dayLog.id,
        mr_id: auth.userId,
        log_date: logDate,
        photo_path: photoPath,
        person_met: personMet,
        firm_name: firmName,
        place: resolvedPlace,
        visit_type: visitType,
        is_productive: isProductive,
        order_value: validation.normalizedOrderValue,
        notes,
        client_time: clientTime,
        server_time: new Date().toISOString(),
        lat,
        lng,
        accuracy_m: accuracyM,
        location_label: locationLabel,
        location_captured: locationCaptured,
      })
      .select()
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        const { data: dup } = await adminClient
          .from('visits')
          .select('*')
          .eq('client_id', clientId)
          .single();
        return NextResponse.json({ ok: true, deduplicated: true, visit: dup });
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const signed = await signPrivatePhotoPaths([inserted.photo_path]);
    return NextResponse.json(
      {
        ok: true,
        visit: {
          ...inserted,
          order_value: Number(inserted.order_value ?? 0),
          photo_url: inserted.photo_path ? signed.get(inserted.photo_path) ?? null : null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Add visit error:', err);
    return NextResponse.json({ error: 'Failed to save visit.' }, { status: 500 });
  }
}
