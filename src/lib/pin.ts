/**
 * Server-only helper to derive the >=6-char Supabase Auth password from a 4-digit PIN.
 * Never import this file in client components.
 */
export function deriveInternalPinPassword(pin: string): string {
  const pepper = process.env.MR_PIN_PEPPER || 'mrapp_default_pin_pepper_change_me';
  return `${pin}_${pepper}`;
}
