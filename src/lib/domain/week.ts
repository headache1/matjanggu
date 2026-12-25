/**
 * GenRank.com weeks start on Sunday 00:00 KST and arrive as 'YYYY-MM-DD'.
 * They are handled as strings (and as UTC calendar dates when arithmetic is needed),
 * so a time zone can never move a week by a day.
 */
import type { WeekStart } from './types';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isWeekStart(value: string): boolean {
  const m = PATTERN.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function weekday(value: WeekStart): string {
  const m = PATTERN.exec(value);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAYS[d.getUTCDay()] ?? '';
}

/** "2026-12-20(일) 시작 주" */
export function weekLabel(value: WeekStart): string {
  if (!isWeekStart(value)) return value;
  return `${value}(${weekday(value)}) 시작 주`;
}

/** "12월 20일" */
export function shortDate(value: WeekStart): string {
  const m = PATTERN.exec(value);
  if (!m) return value;
  return `${Number(m[2])}월 ${Number(m[3])}일`;
}

/** Calendar date in Korea (UTC+9, no daylight saving) for an instant. */
export function kstDate(instant: Date): { date: string; weekday: number; hour: number } {
  const shifted = new Date(instant.getTime() + 9 * 3600 * 1000);
  return { date: shifted.toISOString().slice(0, 10), weekday: shifted.getUTCDay(), hour: shifted.getUTCHours() };
}

/** Seconds from `now` until the next Monday 07:00 KST, when the weekly refresh has run. */
export function secondsUntilNextRefresh(now: Date): number {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const target = new Date(kst);
  target.setUTCHours(7, 0, 0, 0);
  const daysAhead = (1 - kst.getUTCDay() + 7) % 7;
  target.setUTCDate(target.getUTCDate() + daysAhead);
  if (target.getTime() <= kst.getTime()) target.setUTCDate(target.getUTCDate() + 7);
  return Math.max(60, Math.round((target.getTime() - kst.getTime()) / 1000));
}

/** "2026-12-21T03:04:00Z" → "12월 21일 12:04 (한국 시간)" */
export function kstStamp(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const k = new Date(t + 9 * 3600 * 1000);
  const hh = String(k.getUTCHours()).padStart(2, '0');
  const mm = String(k.getUTCMinutes()).padStart(2, '0');
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${hh}:${mm} (한국 시간)`;
}
