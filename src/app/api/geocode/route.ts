import { NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/auth';
import { reverseGeocodeCoords } from '@/lib/geocode';

export async function GET(request: Request) {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get('lat'));
  const lng = Number(searchParams.get('lng'));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
  }

  const place = await reverseGeocodeCoords(lat, lng);
  return NextResponse.json({ place: place ?? 'Location captured' });
}
