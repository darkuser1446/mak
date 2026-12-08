import type { VisitType } from './types';

export const VISIT_TYPES: VisitType[] = ['Chemist', 'Doctor', 'Stockist', 'Hospital'];

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone) || /^\d{10}$/.test(phone);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function phoneToAuthEmail(phone: string): string {
  return `${normalizePhone(phone)}@mrapp.local`;
}

export interface VisitValidationInput {
  person_met?: string | null;
  firm_name?: string | null;
  place?: string | null;
  visit_type?: string | null;
  is_productive?: boolean;
  order_value?: number | string | null;
  has_photo?: boolean;
  photo_required?: boolean;
}

export function validateVisitPayload(input: VisitValidationInput): {
  valid: boolean;
  error?: string;
  normalizedOrderValue: number;
} {
  if (input.photo_required && !input.has_photo) {
    return { valid: false, error: 'Visit photo is required.', normalizedOrderValue: 0 };
  }
  if (!input.person_met || !input.person_met.trim()) {
    return { valid: false, error: 'Person met is required.', normalizedOrderValue: 0 };
  }
  if (!input.firm_name || !input.firm_name.trim()) {
    return { valid: false, error: 'Firm or shop name is required.', normalizedOrderValue: 0 };
  }
  if (!input.place || !input.place.trim()) {
    return { valid: false, error: 'Place is required.', normalizedOrderValue: 0 };
  }
  if (!input.visit_type || !VISIT_TYPES.includes(input.visit_type as VisitType)) {
    return { valid: false, error: 'Select a valid visit type.', normalizedOrderValue: 0 };
  }

  const isProductive = Boolean(input.is_productive);
  if (isProductive) {
    const orderVal = Number(input.order_value);
    if (!Number.isFinite(orderVal) || orderVal <= 0) {
      return {
        valid: false,
        error: 'Order value in ₹ is required and must be greater than 0 for productive visits.',
        normalizedOrderValue: 0,
      };
    }
    return {
      valid: true,
      normalizedOrderValue: Math.round(orderVal * 100) / 100,
    };
  }

  return { valid: true, normalizedOrderValue: 0 };
}
