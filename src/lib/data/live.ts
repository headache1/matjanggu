/**
 * Reading a question that is not in the stored slice, when someone asks for it.
 * Answers are cached by the CDN until the next weekly refresh, so one question costs
 * a few requests a week however many people open it.
 */
import { GenRankClient } from '../genrank/client';
import { GenRankError } from '../genrank/errors';
import { createFakeFetch } from '../fixtures/fakeApi';
import { toCategoryRecord, toQuestionRecord } from '../domain/reduce';
import { kstDate } from '../domain/week';
import { contentOf, detectRegion, overlap, type QuestionCandidate } from '../domain/findQuestion';
import type { CategoryRecord, QuestionRecord } from '../domain/types';
import { isExampleData, loadSnapshot, storedCategory } from './snapshot';

const SLUG = /^[a-z0-9][a-z0-9-]{0,150}$/;

export function isValidSlug(slug: string): boolean {
  return SLUG.test(slug);
}

/**
 * Requests kept back each day so the weekly refresh always has room:
 * 300 on a contest key (1,000 a day), less on a smaller key, 40 on Sundays.
 */
export function reserveFor(now: Date, dayLimit: number | null = null): number {
  const base = kstDate(now).weekday === 0 ? 40 : 300;
  return dayLimit === null ? base : Math.min(base, Math.floor(dayLimit * 0.3));
}

/** What the last answer said about today's quota; forgotten when the Korean day changes. */
let lastQuota: { day: string; remaining: number; limit: number | null } | null = null;

export function liveClient(): GenRankClient | null {
  if (isExampleData()) return new GenRankClient({ apiKey: 'example-key', fetch: createFakeFetch() });
  const key = process.env.GENRANK_API_KEY;
  return key ? new GenRankClient({ apiKey: key, timeoutMs: 8_000 }) : null;
}

function guardReserve(now = new Date()): void {
  if (!lastQuota || lastQuota.day !== kstDate(now).date) return;
  if (lastQuota.remaining <= reserveFor(now, lastQuota.limit)) {
    throw new GenRankError('RESERVE_REACHED', 'Daily live reads are used up');
  }
}

function remember(client: GenRankClient, now = new Date()): void {
  const { dayRemaining, dayLimit } = client.quota;
  if (dayRemaining !== null) lastQuota = { day: kstDate(now).date, remaining: dayRemaining, limit: dayLimit };
}

/** For tests: forget what the last answer said about the quota. */
export function resetQuotaMemory(): void {
  lastQuota = null;
}

/** Extra parts of a page (trail, ranking, sources): any failure leaves that part out. */
async function extra<T>(p: Promise<T>): Promise<{ value: T | null; failed: boolean }> {
  try {
    return { value: await p, failed: false };
  } catch (err) {
    if (err instanceof GenRankError && ['NOT_FOUND', 'WEEK_NOT_MEASURED', 'UNKNOWN_REGION'].includes(err.code)) {
      return { value: null, failed: false };
    }
    return { value: null, failed: true };
  }
}

export interface LiveQuestion {
  record: QuestionRecord;
  category: CategoryRecord | null;
  stale: string | null;
  /** True when an extra part could not be read this time; such a page is cached briefly. */
  partial: boolean;
}

/** The region a regional slug ("{leaf}--{region}") belongs to, from the stored region list. */
function regionIdOf(slug: string): string | null {
  const at = slug.lastIndexOf('--');
  if (at < 0) return null;
  const regionSlug = slug.slice(at + 2);
  return loadSnapshot().regions.find((r) => r.slug === regionSlug)?.id ?? null;
}

export async function readLiveQuestion(slug: string): Promise<LiveQuestion> {
  const client = liveClient();
  if (!client) throw new GenRankError('NO_KEY', 'Live reads are off on this deployment');
  guardReserve();
  try {
    const regionId = regionIdOf(slug);
    const results = await client.questionResults(slug, regionId);
    const key = results.question.categories[0];
    const stored = key ? storedCategory(key) : null;
    const needCategory = !stored && key !== undefined && results.question.region_id === null;
    // a regional question only needs the topic's name, which the national ranking carries
    const needName = !stored && key !== undefined && results.question.region_id !== null;
    const [history, rankings, citations] = await Promise.all([
      extra(client.questionHistory(slug, 8, results.question.region_id)),
      needCategory || needName
        ? extra(client.categoryRankings(key, { limit: needName ? 1 : 20 }))
        : Promise.resolve({ value: null, failed: false }),
      needCategory ? extra(client.categoryCitations(key, { limit: 10, urls: 2 })) : Promise.resolve({ value: null, failed: false }),
    ]);
    const record = toQuestionRecord(results, history.value);
    let category: CategoryRecord | null = stored;
    if (needCategory && (rankings.value || citations.value)) {
      const name = rankings.value?.category.name_ko ?? citations.value?.category.name_ko ?? key;
      category = toCategoryRecord(key, name, rankings.value, citations.value);
    } else if (needName && rankings.value) {
      category = toCategoryRecord(key, rankings.value.category.name_ko, null, null);
    }
    return { record, category, stale: results.stale, partial: history.failed || rankings.failed || citations.failed };
  } finally {
    remember(client);
  }
}

/** Measured questions for what someone typed, read from the API (categories matched by name or question text). */
export async function findLiveQuestions(query: string, limit = 6): Promise<QuestionCandidate[]> {
  const client = liveClient();
  if (!client) throw new GenRankError('NO_KEY', 'Live reads are off on this deployment');
  guardReserve();
  try {
    const { regions } = loadSnapshot();
    const region = detectRegion(query, regions);
    // search with what the question is about: asking words and the place taken out
    const subject = contentOf(query, region);
    if (!subject) return [];
    let cats = await client.categories(subject.slice(0, 100), 3);
    if (cats.categories.length === 0) {
      const word = subject
        .split(' ')
        .filter((w) => w.length >= 2)
        .sort((a, b) => b.length - a.length)[0];
      if (word && word !== subject) cats = await client.categories(word, 3);
    }
    const places: QuestionCandidate[] = [];
    const found: (QuestionCandidate & { near: number })[] = [];
    for (const [i, cat] of cats.categories.slice(0, 2).entries()) {
      const qs = await client.categoryQuestions(cat.key, { limit: 20 });
      // in each topic, the three questions whose words are closest to what was asked
      const closest = qs.questions
        .filter((x) => x.status === 'active' && x.region_id === null)
        .map((q, at) => ({ q, at, near: overlap(subject, q.text) }))
        .sort((a, b) => b.near - a.near || a.at - b.at)
        .slice(0, 3);
      for (const { q, near } of closest) {
        found.push({ slug: q.slug, text: q.text, categoryName: cat.name_ko, regionId: null, regionNameKo: null, score: 1 - i * 0.1, near });
      }
      if (region && region.leaves.includes(cat.key)) {
        places.push({
          slug: `${cat.key}--${region.slug}`,
          text: `${region.nameKo} · ${cat.name_ko}`,
          categoryName: cat.name_ko,
          regionId: region.id,
          regionNameKo: region.nameKo,
          score: 1.2,
        });
      }
    }
    // closer wording first; on a tie, the topic the search ranked higher
    found.sort((a, b) => b.near - a.near || b.score - a.score);
    return [...places, ...found].slice(0, limit);
  } finally {
    remember(client);
  }
}
