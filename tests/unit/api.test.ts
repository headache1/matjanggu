import { describe, expect, it } from 'vitest';
import { GenRankClient, type FetchLike } from '../../src/lib/genrank/client';
import { GenRankError } from '../../src/lib/genrank/errors';
import { createFakeFetch } from '../../src/lib/fixtures/fakeApi';
import { toQuestionRecord } from '../../src/lib/domain/reduce';
import { budget, choosePlan, CONTEST_PLAN, BASIC_PLAN, isCollectionDay } from '../../scripts/snapshot/plan';
import { collect, dropUnmeasured } from '../../scripts/snapshot/collect';
import { reserveFor } from '../../src/lib/data/live';
import { makeRecord } from './helpers';
import { pickCategories } from '../../scripts/snapshot/select';

const KEY = 'grk_test_secret_value';
const noSleep = async () => {};

function scripted(responses: Response[]): { fetch: FetchLike; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    fetch: async (url) => {
      urls.push(url);
      const next = responses.shift();
      if (!next) throw new Error('no more responses');
      return next;
    },
  };
}

const jsonRes = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

describe('GenRankClient', () => {
  it('refuses to start without a key', () => {
    expect(() => new GenRankClient({ apiKey: '' })).toThrow(GenRankError);
  });

  it('sends the language and the key, and reads quota headers', async () => {
    let seen: Record<string, string> = {};
    const fetch: FetchLike = async (url, init) => {
      seen = init.headers;
      expect(url).toContain('language=ko');
      return jsonRes({ runs: [] }, 200, { 'X-Quota-Limit': '1000', 'X-Quota-Remaining': '420' });
    };
    const c = new GenRankClient({ apiKey: KEY, fetch });
    await c.runs();
    expect(seen.Authorization).toBe(`Bearer ${KEY}`);
    expect(c.quota.dayLimit).toBe(1000);
    expect(c.quota.dayRemaining).toBe(420);
  });

  it('waits and retries once on RATE_LIMITED', async () => {
    const { fetch, urls } = scripted([
      jsonRes({ error: 'slow down', code: 'RATE_LIMITED' }, 429, { 'Retry-After': '1' }),
      jsonRes({ runs: [] }),
    ]);
    const c = new GenRankClient({ apiKey: KEY, fetch, sleep: noSleep });
    await expect(c.runs()).resolves.toMatchObject({ runs: [] });
    expect(urls).toHaveLength(2);
  });

  it('retries as many times as asked', async () => {
    const limited = () => jsonRes({ error: 'slow down', code: 'RATE_LIMITED' }, 429, { 'Retry-After': '1' });
    const { fetch, urls } = scripted([limited(), limited(), limited(), jsonRes({ runs: [] })]);
    const c = new GenRankClient({ apiKey: KEY, fetch, sleep: noSleep, maxRetries: 3 });
    await expect(c.runs()).resolves.toMatchObject({ runs: [] });
    expect(urls).toHaveLength(4);
  });

  it('says which field of a response was unexpected', async () => {
    const { fetch } = scripted([jsonRes({ runs: [{ id: 'x', week_start: 'bad', scope: 'national', status: 'completed' }] })]);
    const c = new GenRankClient({ apiKey: KEY, fetch, sleep: noSleep });
    await expect(c.runs()).rejects.toThrow(/at runs\.0\.week_start/);
  });

  it('does not retry when the quota is used up', async () => {
    const { fetch, urls } = scripted([jsonRes({ error: 'quota', code: 'QUOTA_EXCEEDED' }, 429, { 'Retry-After': '3600' })]);
    const c = new GenRankClient({ apiKey: KEY, fetch, sleep: noSleep });
    const err = await c.runs().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GenRankError);
    expect((err as GenRankError).code).toBe('QUOTA_EXCEEDED');
    expect(urls).toHaveLength(1);
  });

  it('never puts the key in an error', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: async () => jsonRes({ error: 'bad', code: 'UNAUTHORIZED' }, 401) });
    const err = (await c.runs().catch((e: unknown) => e)) as Error;
    expect(String(err.message)).not.toContain(KEY);
    expect(JSON.stringify(err)).not.toContain(KEY);
  });

  it('reports a timeout', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    const c = new GenRankClient({ apiKey: KEY, fetch, timeoutMs: 10 });
    await expect(c.runs()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('rejects a response of the wrong shape', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: async () => jsonRes({ nope: true }) });
    await expect(c.runs()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('passes the stale marker through', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: createFakeFetch({ stale: '2026-12-14T01:00:00Z' }) });
    const res = await c.questionResults('example-cafe-workspace');
    expect(res.stale).toBe('2026-12-14T01:00:00Z');
  });
});

describe('fixtures and reduce', () => {
  it('fake responses pass the schemas and keep counts unchanged', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: createFakeFetch() });
    const results = await c.questionResults('example-cafe-workspace');
    const history = await c.questionHistory('example-cafe-workspace', 8);
    const record = toQuestionRecord(results, history);
    expect(record.cells).toHaveLength(results.cells_4w.cells.length);
    const sum = (xs: { mentions: number }[]) => xs.reduce((s, x) => s + x.mentions, 0);
    expect(sum(record.cells)).toBe(sum(results.cells_4w.cells));
    expect(record.history?.length).toBe(history.points.length);
  });
});

describe('snapshot plan', () => {
  it('stays inside the contest limits', () => {
    const b = budget(CONTEST_PLAN);
    expect(b.quota).toBe(227);
    expect(b.quota * 5).toBeLessThan(10_000);
    expect(60_000 / CONTEST_PLAN.intervalMs).toBeLessThanOrEqual(20);
  });

  it('shrinks for a basic key', () => {
    expect(choosePlan(100)).toBe(BASIC_PLAN);
    expect(choosePlan(1000)).toBe(CONTEST_PLAN);
    expect(choosePlan(null)).toBe(BASIC_PLAN);
    expect(budget(BASIC_PLAN).quota).toBeLessThan(100);
    expect(60_000 / BASIC_PLAN.intervalMs).toBeLessThanOrEqual(10);
  });

  it('skips Sundays in Korea', () => {
    expect(isCollectionDay(new Date('2026-12-20T03:00:00Z'))).toBe(false);
    expect(isCollectionDay(new Date('2026-12-20T23:00:00Z'))).toBe(true);
  });
});

describe('snapshot selection', () => {
  const cat = (key: string, name: string, extra: Partial<{ parent_key: string | null; brands: number; questions: number }> = {}) => ({
    key,
    name_ko: name,
    name_en: null,
    level: 2,
    geo_mode: 'country' as const,
    parent_key: extra.parent_key ?? 'root',
    questions: extra.questions ?? 3,
    regional_questions: 0,
    brands: extra.brands ?? 20,
    match: null,
  });

  it('prefers everyday topics and never picks sensitive ones', () => {
    const picked = pickCategories(
      [cat('root', '전체', { parent_key: null }), cat('dental', '치과'), cat('cafe', '카페 프랜차이즈'), cat('misc', '기타'), cat('tiny', '카페 소품', { brands: 2 })],
      3,
      [],
      ['카페'],
    );
    expect(picked.map((c) => c.key)).toEqual(['cafe', 'misc']);
  });
});

describe('collect', () => {
  it('builds a usable snapshot from the fake API', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: createFakeFetch() });
    const s = await collect(c, { plan: CONTEST_PLAN, source: 'fixtures', now: () => new Date('2026-12-14T00:00:00Z') });
    expect(s.manifest.weekStart).toBe('2026-12-13');
    expect(s.questions.length).toBeGreaterThan(5);
    expect(s.topics.categories.some((t) => t.key.includes('dental'))).toBe(false);
    expect(s.topics.regional.length).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toContain('response_text');
    expect(JSON.stringify(s)).not.toContain(KEY);
  });

  it('leaves out a question no AI answered, but not half of them', () => {
    const good = makeRecord([6, 3]);
    const empty = makeRecord([0]);
    empty.question.slug = 'empty-q';
    empty.cells = empty.cells.map((c) => ({ ...c, trials: 0, mentions: 0 }));
    const topics = { categories: [{ key: 'k', nameKo: 'k', sensitive: false, questions: [{ slug: good.question.slug, text: '' }, { slug: 'empty-q', text: '' }] }], regional: [] };
    const logs: string[] = [];
    const kept = dropUnmeasured([good, good, empty], topics, (m) => logs.push(m));
    expect(kept).toHaveLength(2);
    expect(topics.categories[0]!.questions.map((q) => q.slug)).not.toContain('empty-q');
    expect(logs[0]).toContain('empty-q');
    expect(() => dropUnmeasured([good, empty, empty], topics, () => {})).toThrow(/Only 1 of 3/);
  });

  it('fails the whole run on an API error', async () => {
    const c = new GenRankClient({ apiKey: KEY, fetch: createFakeFetch({ failWith: { status: 503, code: 'UNAVAILABLE' } }) });
    await expect(collect(c, { plan: CONTEST_PLAN, source: 'fixtures' })).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

describe('live reserve', () => {
  const monday = new Date('2026-12-21T03:00:00Z');
  const sunday = new Date('2026-12-20T03:00:00Z');
  it('keeps room for the weekly refresh, scaled to the key', () => {
    expect(reserveFor(monday)).toBe(300);
    expect(reserveFor(monday, 1000)).toBe(300);
    expect(reserveFor(monday, 100)).toBe(30);
    expect(reserveFor(sunday, 100)).toBe(30);
    expect(reserveFor(sunday)).toBe(40);
  });
});
