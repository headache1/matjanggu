/**
 * A stand-in for the GenRank.com API, used before a key is available and in tests.
 * Every name and number here is made up ("예시 …"); none of it is GenRank.com data.
 * Responses follow the shapes of API v2 so the same code reads them.
 */
import type { FetchLike } from '../genrank/client';

export const FIXTURE_WEEK = '2026-12-13';
const WEEKS = ['2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'];
const WINDOW = WEEKS.slice(-4);

const SURFACES = [
  { model_id: 'example/chatgpt', name: 'ChatGPT', provider: 'OpenAI', weight: 0.24 },
  { model_id: 'example/naver-briefing', name: '네이버 AI 브리핑', provider: 'NAVER', weight: 0.21 },
  { model_id: 'example/claude', name: 'Claude', provider: 'Anthropic', weight: 0.18 },
  { model_id: 'example/gemini', name: 'Gemini', provider: 'Google', weight: 0.15 },
  { model_id: 'example/google-overview', name: '구글 AI 개요', provider: 'Google', weight: 0.12 },
  { model_id: 'example/naver-tab', name: '네이버 AI탭', provider: 'NAVER', weight: 0.1 },
] as const;

interface FxCategory {
  key: string;
  name: string;
  brandPrefix: string;
  questions: { slug: string; text: string }[];
}

const CATEGORIES: FxCategory[] = [
  {
    key: 'example-cafe',
    name: '예시 카페 프랜차이즈',
    brandPrefix: '예시커피',
    questions: [
      { slug: 'example-cafe-workspace', text: '노트북 하기 좋은 카페 프랜차이즈 추천해 줘' },
      { slug: 'example-cafe-dessert', text: '디저트 맛있는 카페 브랜드 어디야?' },
    ],
  },
  {
    key: 'example-chicken',
    name: '예시 치킨 브랜드',
    brandPrefix: '예시치킨',
    questions: [
      { slug: 'example-chicken-delivery', text: '배달 치킨 브랜드 추천해 줘' },
      { slug: 'example-chicken-crispy', text: '바삭한 후라이드 치킨 어디가 맛있어?' },
    ],
  },
  {
    key: 'example-streaming',
    name: '예시 영상 스트리밍 앱',
    brandPrefix: '예시플릭스',
    questions: [{ slug: 'example-streaming-drama', text: '드라마 보기 좋은 OTT 앱 추천해 줘' }],
  },
  {
    key: 'example-language-app',
    name: '예시 외국어 학습 앱',
    brandPrefix: '예시말랑',
    questions: [{ slug: 'example-language-english', text: '영어 회화 공부 앱 추천해 줘' }],
  },
  {
    key: 'example-dental-clinic',
    name: '예시 치과',
    brandPrefix: '예시치과',
    questions: [{ slug: 'example-dental-implant', text: '임플란트 잘하는 치과 추천해 줘' }],
  },
];

const SUFFIXES = ['하늘', '바다', '숲', '노을', '별빛', '들판', '구름', '이슬', '바람', '햇살', '모래', '호수', '단풍', '파도'];

const REGIONS = [
  { id: 'r-seoul', slug: 'seoul', level: 'sido', parent_id: null, name_ko: '서울특별시', aliases: ['서울'] },
  { id: 'r-seoul-gangnam', slug: 'seoul-gangnam', level: 'sigungu', parent_id: 'r-seoul', name_ko: '강남구', aliases: ['서울 강남', '강남'] },
  { id: 'r-busan-haeundae', slug: 'busan-haeundae', level: 'sigungu', parent_id: null, name_ko: '해운대구', aliases: ['부산 해운대', '해운대'] },
  { id: 'r-daegu-suseong', slug: 'daegu-suseong', level: 'sigungu', parent_id: null, name_ko: '수성구', aliases: ['대구 수성', '수성'] },
] as const;
const REGIONAL_LEAVES = ['example-cafe', 'example-chicken'];

const DOMAINS = [
  { domain: 'blog.example.com', type: 'social', title: '예시 블로그 후기 모음' },
  { domain: 'cafe.example.net', type: 'community', title: '예시 커뮤니티 추천 글' },
  { domain: 'map.example.com', type: 'directory', title: '예시 지도 장소 정보' },
  { domain: 'news.example.co.kr', type: 'media', title: '예시 신문 기사' },
  { domain: 'wiki.example.org', type: 'reference', title: '예시 백과 문서' },
  { domain: 'shop.example.com', type: 'shopping', title: '예시 쇼핑 상품 페이지' },
  { domain: 'portal.example.com', type: 'portal', title: '예시 포털 정리' },
] as const;

/* ---------- deterministic numbers ---------- */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- the made-up world ---------- */

interface FxEntity {
  id: string;
  slug: string;
  name: string;
}

function entitiesFor(cat: FxCategory, regionSlug: string | null): FxEntity[] {
  const count = 10;
  return SUFFIXES.slice(0, count).map((suffix, i) => {
    const base = `${cat.brandPrefix} ${suffix}`;
    const name = regionSlug ? `${base} ${regionLabel(regionSlug)}점` : base;
    const slug = `${cat.key}-${i + 1}${regionSlug ? `-${regionSlug}` : ''}`;
    return { id: `fx-${slug}`, slug, name };
  });
}

function regionLabel(regionSlug: string): string {
  return REGIONS.find((r) => r.slug === regionSlug)?.name_ko.replace(/구$/, '') ?? regionSlug;
}

/**
 * How likely each surface is to name an entity in a week.
 * The first names are named everywhere; middle ones on some surfaces; a few by one surface only.
 */
function propensity(seed: string, entityIndex: number, surfaceIndex: number): number {
  const r = rng(`${seed}:${entityIndex}:${surfaceIndex}`)();
  if (entityIndex < 3) return 0.75 + r * 0.25;
  if (entityIndex < 6) return r < 0.5 ? 0.6 : 0.1;
  const favourite = hash(`${seed}:${entityIndex}`) % SURFACES.length;
  return surfaceIndex === favourite ? 0.8 : 0;
}

interface WeekAnswer {
  week: string;
  modelId: string;
  named: { entity: FxEntity; rank: number }[];
}

function simulate(questionSlug: string, ents: FxEntity[]): WeekAnswer[] {
  const out: WeekAnswer[] = [];
  WEEKS.forEach((week, w) => {
    SURFACES.forEach((s, si) => {
      const roll = rng(`${questionSlug}:${week}:${s.model_id}`);
      const named = ents
        .map((entity, ei) => {
          // the eighth name only shows up in the latest week
          const p = ei === 7 && w < WEEKS.length - 1 ? 0 : propensity(questionSlug, ei, si);
          return { entity, keep: roll() < p, order: ei + roll() * 3 };
        })
        .filter((x) => x.keep)
        .sort((a, b) => a.order - b.order)
        .map((x, i) => ({ entity: x.entity, rank: i + 1 }));
      out.push({ week, modelId: s.model_id, named });
    });
  });
  return out;
}

interface FxQuestion {
  slug: string;
  text: string;
  category: FxCategory;
  regionSlug: string | null;
  regionId: string | null;
  entities: FxEntity[];
  answers: WeekAnswer[];
}

function buildQuestions(): Map<string, FxQuestion> {
  const map = new Map<string, FxQuestion>();
  for (const cat of CATEGORIES) {
    for (const q of cat.questions) {
      const entities = entitiesFor(cat, null);
      map.set(q.slug, { ...q, category: cat, regionSlug: null, regionId: null, entities, answers: simulate(q.slug, entities) });
    }
    if (REGIONAL_LEAVES.includes(cat.key)) {
      for (const r of REGIONS.filter((x) => x.level === 'sigungu')) {
        const slug = `${cat.key}--${r.slug}`;
        const text = `${r.aliases[0]} ${cat.name.replace(/^예시 /, '')} 추천해 줘`;
        const entities = entitiesFor(cat, r.slug);
        map.set(slug, { slug, text, category: cat, regionSlug: r.slug, regionId: r.id, entities, answers: simulate(slug, entities) });
      }
    }
  }
  return map;
}

const QUESTIONS = buildQuestions();

/* ---------- responses ---------- */

const categoryRef = (c: FxCategory) => ({ key: c.key, name_ko: c.name, name_en: null, level: 2, geo_mode: 'country' as const });

function results(q: FxQuestion) {
  const cells = q.entities.flatMap((e) =>
    SURFACES.map((s) => {
      const weeks = q.answers.filter((a) => a.modelId === s.model_id && WINDOW.includes(a.week));
      const hits = weeks.flatMap((a) => a.named.filter((n) => n.entity.id === e.id));
      return {
        model_id: s.model_id,
        entity_id: e.id,
        trials: weeks.length,
        mentions: hits.length,
        mean_rank: hits.length ? hits.reduce((sum, h) => sum + h.rank, 0) / hits.length : null,
        cited: null,
      };
    }),
  );
  const responses = q.answers
    .filter((a) => a.week === FIXTURE_WEEK)
    .map((a) => {
      const roll = rng(`${q.slug}:cite:${a.modelId}`);
      const citations = DOMAINS.filter(() => roll() < 0.35).map((d, i) => ({
        url: `https://${d.domain}/${q.slug}/${i + 1}`,
        domain: d.domain,
        title: d.title,
        type: d.type,
      }));
      return {
        model_id: a.modelId,
        measured_at: '2026-12-14T03:00:00Z',
        week_start: a.week,
        route: 'batch',
        search_location: null,
        response_text: '(예시 데이터)',
        entities: a.named.map((n) => ({ id: n.entity.id, slug: n.entity.slug, name: n.entity.name, rank: n.rank, role: 'answer' })),
        citations,
        status: a.named.length ? 'ok' : 'empty',
      };
    });
  return {
    question: {
      id: `fxq-${q.slug}`,
      slug: q.slug,
      text: q.text,
      status: 'active',
      replaced_by: null,
      region_id: q.regionId,
      intent: 'best',
      topic: q.category.name,
      categories: [q.category.key],
    },
    week_start: FIXTURE_WEEK,
    methodology_version: '7.1',
    models: SURFACES.map((s) => ({ ...s, web_search: true, collection: 'api' })),
    responses,
    cells_4w: { from_week: WINDOW[0], to_week: WINDOW[WINDOW.length - 1], cells },
    entities: q.entities,
    meta: { example: true },
  };
}

function history(q: FxQuestion, weeks: number) {
  const span = WEEKS.slice(-weeks);
  const points = q.answers
    .filter((a) => span.includes(a.week))
    .flatMap((a) =>
      q.entities.map((e) => {
        const hit = a.named.find((n) => n.entity.id === e.id);
        return { week_start: a.week, entity_id: e.id, model_id: a.modelId, mentioned: Boolean(hit), rank: hit?.rank ?? null };
      }),
    );
  return { question: { slug: q.slug, status: 'active' }, entities: q.entities, points, meta: { example: true } };
}

function rankings(cat: FxCategory) {
  const ents = entitiesFor(cat, null);
  const order = [...ents].map((e, i) => ({ e, i })).sort((a, b) => a.i - b.i);
  return {
    category: categoryRef(cat),
    week_start: FIXTURE_WEEK,
    previous_week: '2026-12-06',
    methodology_version: '7.1',
    total: ents.length,
    offset: 0,
    rankings: order.map(({ e }, i) => ({
      id: e.id,
      slug: e.slug,
      name: e.name,
      rank: i + 1,
      score: Math.round(1000 / (i + 1)),
      previous_rank: i === 7 ? null : i === 1 ? 3 : i === 2 ? 2 : i + 1,
    })),
    meta: { example: true },
  };
}

function citations(cat: FxCategory) {
  const types = ['portal', 'social', 'community', 'directory', 'shopping', 'media', 'reference', 'public', 'other'];
  return {
    category: categoryRef(cat),
    week_start: FIXTURE_WEEK,
    weeks: [FIXTURE_WEEK],
    answers: SURFACES.map((s) => ({ model_id: s.model_id, asked: 12, answers: 11, cited_answers: 9 })),
    types: types.map((type) => ({
      type,
      by_model: SURFACES.map((s) => {
        const r = rng(`${cat.key}:${type}:${s.model_id}`)();
        const responses = type === 'public' || type === 'other' ? 0 : Math.floor(r * 9);
        return { model_id: s.model_id, responses, questions: Math.min(responses, 3), answers: 11 };
      }),
    })),
    domains: DOMAINS.map((d, i) => ({ domain: d.domain, type: d.type, responses: 12 - i, questions: 3, models: 4, by_model: [], urls: [] })),
    meta: { example: true },
  };
}

/* ---------- routing ---------- */

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-RateLimit-Limit': '20',
      'X-RateLimit-Remaining': '19',
      'X-Quota-Limit': '1000',
      'X-Quota-Remaining': '900',
      ...extra,
    },
  });
}

const notFound = (what: string) => json({ error: `${what} not found`, code: 'NOT_FOUND' }, 404);

export interface FakeApiOptions {
  /** Answer every request with this status and code instead (for error-path tests). */
  failWith?: { status: number; code: string; retryAfter?: number };
  /** Mark answers as served from the stale cache. */
  stale?: string;
}

export function createFakeFetch(opts: FakeApiOptions = {}): FetchLike {
  return async (rawUrl, init) => {
    if (!init.headers.Authorization?.startsWith('Bearer ')) return json({ error: 'No key', code: 'UNAUTHORIZED' }, 401);
    if (opts.failWith) {
      const extra: Record<string, string> = opts.failWith.retryAfter !== undefined ? { 'Retry-After': String(opts.failWith.retryAfter) } : {};
      return json({ error: opts.failWith.code, code: opts.failWith.code }, opts.failWith.status, extra);
    }
    const url = new URL(rawUrl);
    const path = url.pathname.replace(/^\/api\/v2/, '');
    const p = url.searchParams;
    const extra: Record<string, string> = opts.stale ? { 'X-GenRank-Stale': opts.stale } : {};
    const ok = (body: unknown) => json(body, 200, extra);

    if (path === '/models') return ok({ models: SURFACES.map((s) => ({ ...s, effective_from: '2026-12-06', web_search: true, collection: 'api' })), retired: [] });
    if (path === '/runs') {
      return ok({
        runs: WEEKS.slice(-4).reverse().map((w) => ({ id: `run-${w}`, week_start: w, scope: p.get('scope') ?? 'national', language: 'ko', trigger_type: 'schedule', status: 'completed', questions_total: 100, questions_completed: 100, started_at: `${w}T00:00:00Z`, completed_at: `${w}T12:00:00Z`, routes: {} })),
      });
    }
    if (path === '/methodology') return ok({ current: { version: '7.1', effective_from: '2026-12-13' }, next: null, changelog: [], url: 'https://www.genrank.com/methodology?hl=ko' });
    if (path === '/regions') {
      return ok({
        regions: REGIONS.map((r) => ({
          ...r,
          name_en: null,
          leaves: r.level === 'sigungu' ? REGIONAL_LEAVES.map((key) => ({ key, published: true, weeks_measured: 8 })) : [],
        })),
      });
    }
    if (path === '/categories') {
      const q = p.get('q');
      const list = CATEGORIES.filter((c) => !q || c.name.includes(q) || c.questions.some((x) => x.text.includes(q)) || c.key.includes(q));
      return ok({
        total: list.length,
        categories: list.map((c) => ({
          ...categoryRef(c),
          parent_key: null,
          questions: c.questions.length,
          regional_questions: REGIONAL_LEAVES.includes(c.key) ? 3 : 0,
          brands: 10,
          leaders: [],
          match: q ? { kind: 'name', score: 0.8 } : null,
        })),
      });
    }

    let m = /^\/categories\/([^/]+)\/(questions|citations|rankings)$/.exec(path);
    if (m) {
      const cat = CATEGORIES.find((c) => c.key === decodeURIComponent(m![1]!));
      if (!cat) return notFound('Category');
      if (m[2] === 'rankings') return ok(rankings(cat));
      if (m[2] === 'citations') return ok(citations(cat));
      const regionId = p.get('region_id');
      const qs = [...QUESTIONS.values()].filter((q) => q.category.key === cat.key && q.regionId === (regionId ?? null));
      return ok({
        category: categoryRef(cat),
        questions: qs.map((q) => ({ id: `fxq-${q.slug}`, slug: q.slug, text: q.text, intent: 'best', topic: cat.name, region_id: q.regionId, status: 'active', retired_at: null, replaced_by: null, rank: { score: 50 }, weeks_measured: 8, gate: { published: true } })),
        total: qs.length,
      });
    }

    if (path === '/questions/results') {
      const slugs = (p.get('slugs') ?? '').split(',').filter(Boolean);
      const found = slugs.map((s) => QUESTIONS.get(s)).filter((q): q is FxQuestion => q !== undefined);
      return ok({ results: found.map(results), missing: slugs.filter((s) => !QUESTIONS.has(s)), unchanged: [] });
    }

    m = /^\/questions\/([^/]+)\/(results|history)$/.exec(path);
    if (m) {
      const q = QUESTIONS.get(decodeURIComponent(m[1]!));
      if (!q) return notFound('Question');
      return ok(m[2] === 'results' ? results(q) : history(q, Number(p.get('weeks') ?? 8)));
    }

    return notFound('Route');
  };
}

export const FIXTURE_CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
