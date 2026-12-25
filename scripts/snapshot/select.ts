/**
 * Choosing what the snapshot keeps. Pure functions over API responses.
 */
import type { CategoriesResponse, CategoryQuestionsResponse, RegionsResponse } from '../../src/lib/genrank/schemas';
import { isSensitiveCategory } from '../../src/lib/domain/sensitive';

type Category = CategoriesResponse['categories'][number];

export function leafKeys(categories: readonly Category[]): Set<string> {
  const parents = new Set(categories.map((c) => c.parent_key).filter((k): k is string => Boolean(k)));
  return new Set(categories.filter((c) => !parents.has(c.key)).map((c) => c.key));
}

export function pickCategories(
  categories: readonly Category[],
  limit: number,
  pinned: readonly string[],
  preferredWords: readonly string[],
): Category[] {
  const leaves = leafKeys(categories);
  const usable = categories.filter(
    (c) => leaves.has(c.key) && c.questions > 0 && c.brands >= 5 && !isSensitiveCategory(c.key, c.name_ko),
  );
  const wordRank = (c: Category) => {
    const i = preferredWords.findIndex((w) => c.name_ko.includes(w));
    return i < 0 ? Number.POSITIVE_INFINITY : i;
  };
  const picked: Category[] = [];
  const add = (c: Category | undefined) => {
    if (c && !picked.some((p) => p.key === c.key) && picked.length < limit) picked.push(c);
  };
  for (const key of pinned) add(usable.find((c) => c.key === key));
  const preferred = usable
    .filter((c) => Number.isFinite(wordRank(c)))
    .sort((a, b) => wordRank(a) - wordRank(b) || b.brands - a.brands);
  // one category per preferred word first, so the list covers different topics
  const seenWords = new Set<number>();
  for (const c of preferred) {
    const w = wordRank(c);
    if (seenWords.has(w)) continue;
    seenWords.add(w);
    add(c);
  }
  for (const c of preferred) add(c);
  for (const c of [...usable].sort((a, b) => b.brands - a.brands || b.questions - a.questions)) add(c);
  return picked;
}

export function pickNationalQuestions(res: CategoryQuestionsResponse, n: number) {
  return res.questions
    .filter((q) => q.status === 'active' && q.region_id === null && q.gate?.published !== false)
    .sort((a, b) => (b.rank?.score ?? 0) - (a.rank?.score ?? 0) || (b.weeks_measured ?? 0) - (a.weeks_measured ?? 0))
    .slice(0, n)
    .map((q) => ({ slug: q.slug, text: q.text }));
}

export interface RegionalPick {
  regionId: string;
  regionSlug: string;
  regionNameKo: string;
  leafKeys: string[];
}

/** Regions and leaves chosen so that the same leaf can be compared across regions. */
export function pickRegionalPairs(
  regions: RegionsResponse['regions'],
  regionCount: number,
  leavesPerRegion: number,
  leafNames: ReadonlyMap<string, string>,
): RegionalPick[] {
  const candidates = regions.filter((r) => r.level !== 'sido');
  const published = (r: RegionsResponse['regions'][number]) =>
    r.leaves.filter((l) => l.published && !isSensitiveCategory(l.key, leafNames.get(l.key) ?? '')).map((l) => l.key);

  const freq = new Map<string, number>();
  for (const r of candidates) for (const k of published(r)) freq.set(k, (freq.get(k) ?? 0) + 1);
  const topLeaves = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, leavesPerRegion)
    .map(([k]) => k);

  return candidates
    .map((r) => ({ r, keys: published(r).filter((k) => topLeaves.includes(k)) }))
    .filter((x) => x.keys.length > 0)
    .sort((a, b) => b.keys.length - a.keys.length || a.r.slug.localeCompare(b.r.slug))
    .slice(0, regionCount)
    .map(({ r, keys }) => ({ regionId: r.id, regionSlug: r.slug, regionNameKo: r.name_ko, leafKeys: keys }));
}

export function regionalSlug(leafKey: string, regionSlug: string): string {
  return `${leafKey}--${regionSlug}`;
}

export function latestCompletedWeek(runs: { week_start: string; status: string }[]): string | null {
  const done = runs.filter((r) => r.status === 'completed').map((r) => r.week_start).sort();
  return done.at(-1) ?? null;
}
