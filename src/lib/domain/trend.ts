/**
 * Week-by-week view of one name in one question, from /questions/{slug}/history.
 * The history route covers the question's top ten names; others have no trail.
 */
import type { HistoryPoint, WeekStart } from './types';

export interface WeekMark {
  weekStart: WeekStart;
  /** Current models with a record in this week, including those with no mention. */
  panel: number;
  /** Null when this week has no per-model data for the current panel. */
  saidBy: number | null;
  /** All historical models and old aggregate rows count toward first appearance. */
  mentionedAnywhere: boolean;
}

export function historyWeeks(points: readonly HistoryPoint[]): WeekStart[] {
  return [...new Set(points.map((p) => p.weekStart))].sort();
}

export function trailFor(points: readonly HistoryPoint[] | null, entityId: string, currentIds: ReadonlySet<string>): WeekMark[] | null {
  if (!points) return null;
  const weeks = historyWeeks(points);
  const mine = points.filter((p) => p.entityId === entityId);
  if (mine.length === 0) return null;
  return weeks.map((weekStart) => {
    const rows = mine.filter((p) => p.weekStart === weekStart);
    const perSurface = rows.filter((p) => p.modelId !== null && currentIds.has(p.modelId));
    const surfaces = new Set(perSurface.filter((p) => p.mentioned).map((p) => p.modelId));
    return {
      weekStart,
      panel: new Set(perSurface.map((p) => p.modelId)).size,
      saidBy: perSurface.length ? surfaces.size : null,
      mentionedAnywhere: rows.some((p) => p.mentioned),
    };
  });
}

/** Named in the latest week and in none of the weeks before it that the trail covers. */
export function isNewThisWeek(trail: readonly WeekMark[] | null): boolean {
  if (!trail || trail.length < 2) return false;
  const last = trail[trail.length - 1]!;
  const before = trail.slice(0, -1);
  return last.mentionedAnywhere && before.every((w) => !w.mentionedAnywhere);
}

