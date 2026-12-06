import { HolidayEntry, ScaleType } from '../types/roster';

/**
 * Finds a matching holiday entry (exact YYYY-MM-DD or recurring MM-DD) for an ISO date.
 */
export function findHolidayForDate(
  iso: string,
  holidays?: HolidayEntry[]
): HolidayEntry | null {
  if (!iso || !Array.isArray(holidays) || holidays.length === 0) return null;
  const mmdd = iso.slice(5, 10);
  for (const h of holidays) {
    if (!h.recurring && h.date === iso) return h;
  }
  for (const h of holidays) {
    if (h.recurring && h.date === mmdd) return h;
  }
  return null;
}

/**
 * Returns today's date in local timezone as YYYY-MM-DD (never UTC-shifted).
 */
export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD into a local Date at noon (avoids DST boundary glitches).
 */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * Formats a Date object as YYYY-MM-DD in local time.
 */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds deltaDays to an ISO date string and returns a new YYYY-MM-DD string.
 */
export function addDaysISO(iso: string, deltaDays: number): string {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return toISODate(dt);
}

/**
 * Signed difference in whole calendar days: (isoA - isoB).
 */
export function diffDays(isoA: string, isoB: string): number {
  const a = parseISODate(isoA);
  const b = parseISODate(isoB);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((a.getTime() - b.getTime()) / msPerDay);
}

/**
 * True if YYYY-MM-DD falls on Saturday (6) or Sunday (0).
 */
export function isWeekendISO(iso: string): boolean {
  const day = parseISODate(iso).getDay();
  return day === 0 || day === 6;
}

/**
 * Infers default scale type (Vermelha on weekends or holidays, Branca on weekdays).
 */
export function inferScaleType(iso: string, isHoliday: boolean): ScaleType {
  return isHoliday || isWeekendISO(iso) ? 'vermelha' : 'branca';
}

const WEEKDAYS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const WEEKDAYS_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const MONTHS_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function formatShortDateBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [, m, d] = iso.split('-');
  if (!m || !d) return iso;
  return `${d}/${m}`;
}

export function formatWeekdayBR(iso: string): string {
  return WEEKDAYS_PT[parseISODate(iso).getDay()] ?? '';
}

export function formatWeekdayShortBR(iso: string): string {
  return WEEKDAYS_SHORT_PT[parseISODate(iso).getDay()] ?? '';
}

export function formatLongDateBR(iso: string): string {
  const dt = parseISODate(iso);
  const weekday = WEEKDAYS_PT[dt.getDay()];
  const day = String(dt.getDate()).padStart(2, '0');
  const month = MONTHS_PT[dt.getMonth()];
  const year = dt.getFullYear();
  return `${weekday}, ${day} de ${month} de ${year}`;
}

export function formatRestDuration(hours: number | null): string {
  if (hours === null) return 'Sem serviço anterior';
  if (hours < 0) return 'Mesmo dia';
  if (hours === 0) return '0h · serviço seguido';
  const days = Math.floor(hours / 24);
  const rem = hours % 24;
  if (rem === 0) {
    return `${hours}h · ${days} ${days === 1 ? 'dia livre' : 'dias livres'}`;
  }
  return `${hours}h`;
}
