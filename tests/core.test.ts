import { describe, expect, it } from 'vitest';
import { calculateDayTotals, formatCurrencyINR } from '@/lib/metrics';
import {
  isValidIndianMobile,
  isValidPin,
  normalizePhone,
  phoneToAuthEmail,
  validateVisitPayload,
} from '@/lib/validation';
import { deriveInternalPinPassword } from '@/lib/pin';
import { getISTDateString, shiftISTDate } from '@/lib/ist';
import { buildGoogleMapsUrl, formatReadableLocation } from '@/lib/location';
import {
  ADMIN_SESSION_MAX_AGE_SEC,
  MR_SESSION_MAX_AGE_SEC,
  signSessionToken,
  verifySessionToken,
} from '@/lib/sessionToken';
import { formatNominatimAddress } from '@/lib/geocode';

describe('Day Totals Calculation (TC, PC, POB)', () => {
  it('counts TC, PC, and sums POB only for productive visits', () => {
    const totals = calculateDayTotals([
      { is_productive: true, order_value: 2500 },
      { is_productive: false, order_value: 0 },
      { is_productive: true, order_value: 1750.5 },
      { is_productive: false, order_value: 999 }, // should not count if not productive
      { is_productive: true, order_value: 1000 },
    ]);
    expect(totals).toEqual({ tc: 5, pc: 3, pob: 5250.5 });
  });

  it('returns zeroes for an empty day', () => {
    expect(calculateDayTotals([])).toEqual({ tc: 0, pc: 0, pob: 0 });
  });

  it('formats INR amounts cleanly', () => {
    expect(formatCurrencyINR(125000)).toBe('1,25,000');
  });
});

describe('Visit Validation Rules', () => {
  const base = {
    person_met: 'Dr. Sharma',
    firm_name: 'Sharma Clinic',
    place: 'Malout',
    visit_type: 'Doctor',
    has_photo: true,
    photo_required: true,
  };

  it('rejects productive visit without positive order value', () => {
    const resZero = validateVisitPayload({ ...base, is_productive: true, order_value: 0 });
    expect(resZero.valid).toBe(false);

    const resEmpty = validateVisitPayload({ ...base, is_productive: true, order_value: '' });
    expect(resEmpty.valid).toBe(false);
  });

  it('accepts productive visit with positive order value', () => {
    const res = validateVisitPayload({ ...base, is_productive: true, order_value: 1850 });
    expect(res.valid).toBe(true);
    expect(res.normalizedOrderValue).toBe(1850);
  });

  it('enforces photo_required flag when enabled and allows skipping when disabled', () => {
    const reqOn = validateVisitPayload({
      ...base,
      has_photo: false,
      photo_required: true,
      is_productive: false,
    });
    expect(reqOn.valid).toBe(false);

    const reqOff = validateVisitPayload({
      ...base,
      has_photo: false,
      photo_required: false,
      is_productive: false,
    });
    expect(reqOff.valid).toBe(true);
  });
});

describe('Auth Helpers & Phone/PIN Normalization', () => {
  it('normalizes +91 and leading 0 mobile numbers', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210');
    expect(normalizePhone('09876543210')).toBe('9876543210');
    expect(isValidIndianMobile('9876543210')).toBe(true);
    expect(phoneToAuthEmail('9876543210')).toBe('9876543210@mrapp.local');
  });

  it('validates 4-digit PIN and derives >=6 char internal password', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('abcd')).toBe(false);
    expect(deriveInternalPinPassword('1234').length).toBeGreaterThanOrEqual(6);
  });
});

describe('IST Dates & Location Formatting', () => {
  it('computes IST date correctly near UTC midnight', () => {
    // 2026-05-10 19:00 UTC = 2026-05-11 00:30 IST
    const utcEvening = new Date('2026-05-10T19:00:00.000Z');
    expect(getISTDateString(utcEvening)).toBe('2026-05-11');
    expect(shiftISTDate('2026-05-11', -1)).toBe('2026-05-10');
  });

  it('formats readable GPS label and Google Maps link', () => {
    expect(formatReadableLocation(null, null)).toBe('not captured');
    expect(formatReadableLocation(30.4765, 74.5122, 18, 'Malout')).toContain('Malout');
    expect(buildGoogleMapsUrl(30.4765, 74.5122)).toBe('https://www.google.com/maps?q=30.4765,74.5122');
  });
});

describe('Persistent Session Tokens (24h Admin / 30d MR)', () => {
  it('signs and verifies valid 24h admin and 30d MR tokens, rejecting tampering and expiry', async () => {
    expect(ADMIN_SESSION_MAX_AGE_SEC).toBe(86400);
    expect(MR_SESSION_MAX_AGE_SEC).toBe(2592000);

    const adminTok = await signSessionToken('user-admin-1', 'admin', ADMIN_SESSION_MAX_AGE_SEC);
    const verifiedAdmin = await verifySessionToken(adminTok);
    expect(verifiedAdmin?.sub).toBe('user-admin-1');
    expect(verifiedAdmin?.role).toBe('admin');

    const mrTok = await signSessionToken('user-mr-1', 'mr', MR_SESSION_MAX_AGE_SEC);
    const verifiedMr = await verifySessionToken(mrTok);
    expect(verifiedMr?.sub).toBe('user-mr-1');
    expect(verifiedMr?.role).toBe('mr');

    // Tampered token rejected
    expect(await verifySessionToken(adminTok + 'x')).toBeNull();
    // Expired token rejected
    const expiredTok = await signSessionToken('user-expired', 'admin', -10);
    expect(await verifySessionToken(expiredTok)).toBeNull();
  });
});

describe('Readable Place Formatting', () => {
  it('formats Indian reverse-geocoded address into concise readable Place', () => {
    expect(
      formatNominatimAddress({
        neighbourhood: 'Defence Enclave',
        town: 'Zirakpur',
        state_district: 'Sahibzada Ajit Singh Nagar',
        state: 'Punjab',
      })
    ).toBe('Defence Enclave, Zirakpur, Sahibzada Ajit Singh Nagar');

    expect(
      formatNominatimAddress({
        village: 'Malout',
        county: 'Malout',
        state: 'Punjab',
      })
    ).toBe('Malout, Punjab');
  });
});
