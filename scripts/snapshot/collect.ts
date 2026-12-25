/**
 * Reads the weekly slice of GenRank.com data the site is built from.
 * Keeps counts, names, ranks and cited pages; does not keep the AI answer texts.
 */
import type { GenRankClient } from '../../src/lib/genrank/client';
import { GenRankError } from '../../src/lib/genrank/errors';
import type { QuestionResultsResponse } from '../../src/lib/genrank/schemas';
import { toCategoryRecord, toQuestionRecord } from '../../src/lib/domain/reduce';
import { isSensitiveCategory } from '../../src/lib/domain/sensitive';
import type { CategoryRecord, QuestionRecord, Surface } from '../../src/lib/domain/types';
import type { DataSource, Manifest, RegionEntry, Topics } from '../../src/lib/data/types';
import { MAX_CATEGORIES, MAX_QUESTIONS, type SnapshotPlan } from './plan';
import {
  latestCompletedWeek,
  pickCategories,
  pickNationalQuestions,
  pickRegionalPairs,
  regionalSlug,
} from './select';
import { PINNED_KEYS, PREFERRED_WORDS } from './topics.config';

export interface Snapshot {
  manifest: Manifest;
  topics: Topics;
  regions: RegionEntry[];
  categories: CategoryRecord[];
  questions: QuestionRecord[];
}

export interface CollectOptions {
  plan: SnapshotPlan;
  source: DataSource;
  log?: (msg: string) => void;
  now?: () => Date;
}

const toSurfaces = (models: { model_id: string; name: string; weight: number }[]): Surface[] =>
  [...models].sort((a, b) => b.weight - a.weight).map((m) => ({ modelId: m.model_id, name: m.name, weight: m.weight }));

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function mostCommon(values: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}

/** Checks that would make a snapshot misleading if they failed. Throws on the first problem. */
export function assertUsable(s: Snapshot): void {
  if (s.questions.length === 0) throw new Error('Snapshot has no questions');
  if (s.questions.length > MAX_QUESTIONS) throw new Error(`Snapshot keeps ${s.questions.length} questions, above ${MAX_QUESTIONS}`);
  if (s.categories.length > MAX_CATEGORIES) throw new Error(`Snapshot keeps ${s.categories.length} categories, above ${MAX_CATEGORIES}`);
  for (const q of s.questions) {
    if (!q.cells.some((c) => c.trials > 0)) throw new Error(`Question ${q.question.slug} has no measured surface`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.weekStart)) throw new Error(`Question ${q.question.slug} has a malformed week`);
  }
  if (s.manifest.surfaces.length === 0) throw new Error('Snapshot has no AI surfaces');
}

export async function collect(client: GenRankClient, opts: CollectOptions): Promise<Snapshot> {
  const log = opts.log ?? (() => {});
  const { plan } = opts;

  const [runsNational, runsRegional] = [await client.runs('national'), await client.runs('regional')];
  const nationalWeek = latestCompletedWeek(runsNational.runs);
  if (!nationalWeek) throw new Error('No completed national run yet');
  log(`latest completed national week: ${nationalWeek}`);

  const modelsNational = await client.models('national');
  const modelsRegional = await client.models('regional');
  const regionsRes = await client.regions();
  const methodology = await client.methodology();
  const allCategories = await client.categories(undefined, 1000);
  const nameOf = new Map(allCategories.categories.map((c) => [c.key, c.name_ko]));

  const chosen = pickCategories(allCategories.categories, plan.categories, PINNED_KEYS, PREFERRED_WORDS);
  log(`categories: ${chosen.map((c) => c.key).join(', ')}`);

  const topics: Topics = { categories: [], regional: [] };
  const categories: CategoryRecord[] = [];
  const nationalSlugs: string[] = [];

  for (const cat of chosen) {
    const qs = await client.categoryQuestions(cat.key, { limit: 200 });
    const picked = pickNationalQuestions(qs, plan.questionsPerCategory);
    const citations = await client.categoryCitations(cat.key, { limit: 10, urls: 2 }).catch(skipNotFound);
    const rankings = await client.categoryRankings(cat.key, { limit: 20 }).catch(skipNotFound);
    categories.push(toCategoryRecord(cat.key, cat.name_ko, rankings, citations));
    if (picked.length === 0) continue;
    topics.categories.push({ key: cat.key, nameKo: cat.name_ko, sensitive: isSensitiveCategory(cat.key, cat.name_ko), questions: picked });
    nationalSlugs.push(...picked.map((q) => q.slug));
  }

  const results: QuestionResultsResponse[] = [];
  for (const slugs of chunk(nationalSlugs, 30)) {
    const bulk = await client.bulkResults(slugs);
    results.push(...bulk.results);
    if (bulk.missing.length) log(`missing national questions: ${bulk.missing.join(', ')}`);
  }

  const regionalPicks = pickRegionalPairs(regionsRes.regions, plan.regions, plan.leavesPerRegion, nameOf);
  const regionalByLeaf = new Map<string, Topics['regional'][number]>();
  for (const pick of regionalPicks) {
    const slugs = pick.leafKeys.map((k) => regionalSlug(k, pick.regionSlug));
    const bulk = await client.bulkResults(slugs, pick.regionId).catch(skipNotFound);
    if (!bulk) continue;
    for (const r of bulk.results) {
      results.push(r);
      const leafKey = pick.leafKeys.find((k) => r.question.slug === regionalSlug(k, pick.regionSlug));
      if (!leafKey) continue;
      const entry = regionalByLeaf.get(leafKey) ?? { leafKey, leafNameKo: nameOf.get(leafKey) ?? leafKey, questions: [] };
      entry.questions.push({ slug: r.question.slug, text: r.question.text, regionId: pick.regionId, regionNameKo: pick.regionNameKo });
      regionalByLeaf.set(leafKey, entry);
    }
  }
  topics.regional = [...regionalByLeaf.values()].filter((t) => t.questions.length > 0);

  const questions: QuestionRecord[] = [];
  for (const r of results) {
    const history = await client.questionHistory(r.question.slug, plan.historyWeeks, r.question.region_id).catch(skipOptional);
    questions.push(toQuestionRecord(r, history));
  }
  const measured = dropUnmeasured(questions, topics, log);

  const regionEntries: RegionEntry[] = regionsRes.regions.map((r) => ({
    id: r.id,
    slug: r.slug,
    nameKo: r.name_ko,
    level: r.level,
    parentId: r.parent_id,
    aliases: r.aliases,
    leaves: r.leaves.filter((l) => l.published).map((l) => l.key),
  }));

  const nationalWeeks = measured.filter((q) => q.question.regionId === null).map((q) => q.weekStart);
  const regionalWeeks = measured.filter((q) => q.question.regionId !== null).map((q) => q.weekStart);
  const endpoints = [...new Set(client.calls.map((c) => c.path.replace(/\/(categories|questions)\/[^/]+/, '/$1/{key}')))];

  const snapshot: Snapshot = {
    manifest: {
      source: opts.source,
      weekStart: mostCommon(nationalWeeks) ?? nationalWeek,
      regionalWeekStart: mostCommon(regionalWeeks) ?? latestCompletedWeek(runsRegional.runs),
      methodologyVersion: methodology.current.version,
      generatedAt: (opts.now ?? (() => new Date()))().toISOString(),
      surfaces: toSurfaces(modelsNational.models),
      regionalSurfaces: toSurfaces(modelsRegional.models),
      requests: client.calls.length,
      quotaCharged: client.calls.length - Math.ceil(nationalSlugs.length / 30) - regionalPicks.length + results.length,
      endpoints,
    },
    topics,
    regions: regionEntries,
    categories,
    questions: measured,
  };
  assertUsable(snapshot);
  return snapshot;
}

/**
 * Leaves out questions no AI answered in the window (and their topic entries), so one odd question
 * does not sink the run. Fails when fewer than half are left: then something larger is wrong.
 */
export function dropUnmeasured(questions: QuestionRecord[], topics: Topics, log: (msg: string) => void): QuestionRecord[] {
  const kept = questions.filter((q) => q.cells.some((c) => c.trials > 0));
  const dropped = new Set(questions.filter((q) => !kept.includes(q)).map((q) => q.question.slug));
  if (dropped.size === 0) return kept;
  if (kept.length < questions.length / 2) throw new Error(`Only ${kept.length} of ${questions.length} questions have measured answers`);
  log(`left out, no measured answers: ${[...dropped].join(', ')}`);
  for (const c of topics.categories) c.questions = c.questions.filter((q) => !dropped.has(q.slug));
  topics.categories = topics.categories.filter((c) => c.questions.length > 0);
  for (const r of topics.regional) r.questions = r.questions.filter((q) => !dropped.has(q.slug));
  topics.regional = topics.regional.filter((r) => r.questions.length > 0);
  return kept;
}

/** History is extra: a refused or odd answer for one question leaves its trail out. */
function skipOptional(err: unknown): null {
  if (err instanceof GenRankError && ['VALIDATION_ERROR', 'BAD_RESPONSE'].includes(err.code)) return null;
  return skipNotFound(err);
}

/** A 404 for one category or question leaves that part out instead of failing the whole run. */
function skipNotFound(err: unknown): null {
  if (err instanceof GenRankError && (err.code === 'NOT_FOUND' || err.code === 'WEEK_NOT_MEASURED' || err.code === 'UNKNOWN_REGION')) return null;
  throw err;
}
