/**
 * One way to show money, distances and dates across the app: Philippine
 * conventions, and Asia/Manila time whatever the device is set to.
 */

const LOCALE = 'en-PH';
export const BUSINESS_TIME_ZONE = 'Asia/Manila';

const pesoWhole = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 0,
});
const pesoCents = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });

/** ₱18,500 (or ₱18,500.50 with cents). Missing values show as an em dash. */
export function formatPeso(amount: number | null | undefined, options: { cents?: boolean } = {}) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return (options.cents ? pesoCents : pesoWhole).format(amount);
}

/** 12,345 km */
export function formatKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '—';
  return `${integer.format(km)} km`;
}

/** Dec 18, 2026 */
export function formatDate(value: string | number | Date | null | undefined): string {
  const date = toDate(value);
  return date
    ? date.toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: BUSINESS_TIME_ZONE,
      })
    : '—';
}

/** Dec 18, 2026, 4:05 PM */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  const date = toDate(value);
  return date
    ? date.toLocaleString(LOCALE, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: BUSINESS_TIME_ZONE,
      })
    : '—';
}

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
