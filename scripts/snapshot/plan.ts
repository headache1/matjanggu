/**
 * How much the weekly snapshot reads, chosen from the key's limits.
 * The snapshot keeps a small, fixed slice of the index (never the index itself).
 */
import { kstDate } from '../../src/lib/domain/week';

export interface SnapshotPlan {
  name: 'contest' | 'basic';
  categories: number;
  questionsPerCategory: number;
  regions: number;
  leavesPerRegion: number;
  historyWeeks: number;
  /** Gap between requests, in ms. */
  intervalMs: number;
}

export const CONTEST_PLAN: SnapshotPlan = {
  name: 'contest',
  categories: 20,
  questionsPerCategory: 3,
  regions: 4,
  leavesPerRegion: 5,
  historyWeeks: 8,
  intervalMs: 4_000,
};

export const BASIC_PLAN: SnapshotPlan = {
  name: 'basic',
  categories: 8,
  questionsPerCategory: 2,
  regions: 2,
  leavesPerRegion: 4,
  historyWeeks: 8,
  intervalMs: 7_000,
};

/** Upper bounds that keep the snapshot a small slice. */
export const MAX_QUESTIONS = 80;
export const MAX_CATEGORIES = 20;

/** Pick the plan from the daily quota the key reports (X-Quota-Limit). */
export function choosePlan(dayLimit: number | null): SnapshotPlan {
  return dayLimit !== null && dayLimit >= 1_000 ? CONTEST_PLAN : BASIC_PLAN;
}

/**
 * Requests the plan makes and quota it uses.
 * Bulk results count one per question toward the day; everything else counts one per request.
 */
export function budget(plan: SnapshotPlan): { requests: number; quota: number } {
  const meta = 2 /* runs */ + 3 /* models ×2, regions */ + 1 /* methodology */ + 1; /* categories */
  const perCategory = 3 * plan.categories; // questions, citations, rankings
  const national = plan.categories * plan.questionsPerCategory;
  const regional = plan.regions * plan.leavesPerRegion;
  const bulkNational = Math.ceil(national / 30);
  const bulkRegional = plan.regions;
  const history = national + regional;
  return {
    requests: meta + perCategory + bulkNational + bulkRegional + history,
    quota: meta + perCategory + national + regional + history,
  };
}

/** The snapshot does not run on Sundays (KST): the week is still being measured and limits are lower. */
export function isCollectionDay(now: Date): boolean {
  return kstDate(now).weekday !== 0;
}
