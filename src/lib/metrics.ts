import type { DayTotals } from './types';

export interface MetricVisitInput {
  is_productive: boolean;
  order_value: number | string | null | undefined;
}

/**
 * Single centralized calculation for TC, PC, and POB.
 * Requirement Section 4: "The client must confirm TC, PC and POB. Build the calculation in one place in code so it can be changed easily."
 */
export function calculateDayTotals(visits: MetricVisitInput[]): DayTotals {
  let tc = 0;
  let pc = 0;
  let pob = 0;

  for (const visit of visits) {
    tc += 1;
    if (visit.is_productive) {
      pc += 1;
      const value = Number(visit.order_value ?? 0);
      if (Number.isFinite(value) && value > 0) {
        pob += value;
      }
    }
  }

  // Round to 2 decimal places to avoid floating point drift
  return {
    tc,
    pc,
    pob: Math.round(pob * 100) / 100,
  };
}

export function formatCurrencyINR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}
