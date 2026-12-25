import { describe, expect, it } from 'vitest';
import { isWeekStart, kstDate, secondsUntilNextRefresh, shortDate, weekLabel } from '../../src/lib/domain/week';
import { isNewThisWeek, trailFor } from '../../src/lib/domain/trend';
import { citedPages, safeHref, share, typeRows } from '../../src/lib/domain/sources';
import { contentOf, detectRegion, findQuestions, overlap } from '../../src/lib/domain/findQuestion';
import { isSensitiveCategory } from '../../src/lib/domain/sensitive';
import type { HistoryPoint } from '../../src/lib/domain/types';
import type { RegionEntry, Topics } from '../../src/lib/data/types';

describe('week', () => {
  it('keeps week strings as they are', () => {
    expect(isWeekStart('2026-12-13')).toBe(true);
    expect(isWeekStart('2026-02-30')).toBe(false);
    expect(weekLabel('2026-12-13')).toBe('2026-12-13(일) 시작 주');
    expect(shortDate('2026-12-06')).toBe('12월 6일');
  });

  it('reads the Korean calendar day', () => {
    // Saturday 16:00 UTC is Sunday 01:00 in Korea
    expect(kstDate(new Date('2026-12-19T16:00:00Z'))).toMatchObject({ date: '2026-12-20', weekday: 0, hour: 1 });
  });

  it('counts down to Monday 07:00 KST', () => {
    // Sunday 2026-12-20 12:00 KST → Monday 07:00 KST is 19 hours away
    expect(secondsUntilNextRefresh(new Date('2026-12-20T03:00:00Z'))).toBe(19 * 3600);
    // Monday 08:00 KST → next Monday 07:00 KST
    expect(secondsUntilNextRefresh(new Date('2026-12-20T23:00:00Z'))).toBe(7 * 24 * 3600 - 3600);
  });
});

describe('trend', () => {
  const weeks = ['2026-11-29', '2026-12-06', '2026-12-13'];
  const pts = (entityId: string, perWeek: number[]): HistoryPoint[] =>
    weeks.flatMap((w, wi) =>
      ['a', 'b', 'c'].map((m, mi) => ({ weekStart: w, entityId, modelId: m, mentioned: mi < (perWeek[wi] ?? 0) })),
    );
  const current = new Set(['a', 'b', 'c']);
  const history = [...pts('x', [0, 0, 2]), ...pts('y', [3, 1, 2])];

  it('counts surfaces per week', () => {
    expect(trailFor(history, 'y', current)!.map((w) => w.saidBy)).toEqual([3, 1, 2]);
  });

  it('spots a name that appears for the first time', () => {
    expect(isNewThisWeek(trailFor(history, 'x', current))).toBe(true);
    expect(isNewThisWeek(trailFor(history, 'y', current))).toBe(false);
  });

  it('has no trail for names outside the history', () => {
    expect(trailFor(history, 'z', current)).toBeNull();
    expect(trailFor(null, 'x', current)).toBeNull();
  });

  it('reads old cross-surface rows without a surface count', () => {
    const old: HistoryPoint[] = [{ weekStart: '2026-10-25', entityId: 'x', modelId: null, mentioned: true }];
    expect(trailFor(old, 'x', current)).toEqual([{ weekStart: '2026-10-25', saidBy: null, panel: 0, mentionedAnywhere: true }]);
  });
});

describe('sources', () => {
  it('never divides by zero', () => {
    expect(share(0, 0).percent).toBeNull();
    expect(share(3, 12).percent).toBe(25);
  });

  it('orders source types by use and leaves out unused ones', () => {
    const rows = typeRows(
      {
        weekStart: '2026-12-13',
        types: [
          { type: 'media', byModel: [{ modelId: 'a', responses: 1, answers: 10 }] },
          { type: 'community', byModel: [{ modelId: 'a', responses: 6, answers: 10 }] },
          { type: 'public', byModel: [{ modelId: 'a', responses: 0, answers: 10 }] },
        ],
        domains: [],
      },
      [{ modelId: 'a', name: 'A', weight: 1 }, { modelId: 'b', name: 'B', weight: 0.5 }],
    );
    expect(rows.map((r) => r.type)).toEqual(['community', 'media']);
    expect(rows[0]!.bySurface[1]!.share.percent).toBeNull();
  });

  it('merges pages cited by several surfaces', () => {
    const page = { url: 'https://x.example/1', domain: 'x.example', title: 'X', type: null };
    const { pages, pageTotal } = citedPages([
      { modelId: 'a', status: 'ok', entities: [], citations: [page, page] },
      { modelId: 'b', status: 'ok', entities: [], citations: [page, { ...page, url: 'https://y.example/' }] },
    ]);
    expect(pages[0]!.modelIds).toEqual(['a', 'b']);
    expect(pageTotal).toBe(2);
    expect(pages).toHaveLength(2);
  });

  it('links only http and https', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('https://ok.example/a')).toBe('https://ok.example/a');
    expect(safeHref('not a url')).toBeNull();
  });
});

describe('findQuestions', () => {
  const regions: RegionEntry[] = [
    { id: 'r1', slug: 'seoul-gangnam', nameKo: '강남구', level: 'sigungu', parentId: null, aliases: ['서울 강남'], leaves: ['cafe'] },
    { id: 'r0', slug: 'seoul', nameKo: '서울특별시', level: 'sido', parentId: null, aliases: ['서울'], leaves: [] },
  ];
  const topics: Topics = {
    categories: [
      { key: 'cafe', nameKo: '카페 프랜차이즈', sensitive: false, questions: [{ slug: 'cafe-1', text: '노트북 하기 좋은 카페 추천해 줘' }] },
      { key: 'chicken', nameKo: '치킨 브랜드', sensitive: false, questions: [{ slug: 'chicken-1', text: '배달 치킨 추천해 줘' }] },
    ],
    regional: [{ leafKey: 'cafe', leafNameKo: '카페', questions: [{ slug: 'cafe--seoul-gangnam', text: '강남 카페 추천해 줘', regionId: 'r1', regionNameKo: '강남구' }] }],
  };

  it('scores shared two-letter pieces', () => {
    expect(overlap('카페 추천', '노트북 하기 좋은 카페 추천해 줘')).toBeGreaterThan(0.5);
    expect(overlap('', 'x')).toBe(0);
  });

  it('prefers the regional question when the place is named', () => {
    expect(detectRegion('강남 카페 어디가 좋아', regions)?.id).toBe('r1');
    expect(findQuestions('강남 카페 추천', topics, regions)[0]?.slug).toBe('cafe--seoul-gangnam');
  });

  it('finds the national question otherwise', () => {
    expect(findQuestions('치킨 배달 추천', topics, regions)[0]?.slug).toBe('chicken-1');
  });

  it('returns nothing for unrelated text', () => {
    expect(findQuestions('양자역학 교과서', topics, regions)).toEqual([]);
  });

  it('does not match on asking words alone', () => {
    expect(contentOf('세탁기 추천해 줘')).toBe('세탁기');
    expect(contentOf('강남 카페 어디가 좋아?', regions[0]!)).toBe('카페 좋아');
    expect(findQuestions('세탁기 추천해 줘', topics, regions)).toEqual([]);
    expect(findQuestions('피자 추천해줘', topics, regions)).toEqual([]);
  });

  it('treats a two-letter place name as a place only when it stands as a word', () => {
    const withShort: RegionEntry[] = [
      ...regions,
      { id: 'r2', slug: 'daegu-suseong', nameKo: '수성구', level: 'sigungu', parentId: null, aliases: [], leaves: ['cafe'] },
    ];
    expect(detectRegion('수성구 카페', withShort)?.id).toBe('r2');
    expect(detectRegion('수성에서 카페', withShort)?.id).toBe('r2');
    expect(detectRegion('수성펜 추천', withShort)).toBeNull();
    // a place alone does not pull in unrelated topics from that place
    expect(findQuestions('수성 사인펜 추천해 줘', topics, withShort)).toEqual([]);
  });
});

describe('isSensitiveCategory', () => {
  it('flags health, money and law', () => {
    expect(isSensitiveCategory('services-health-dental', '치과')).toBe(true);
    expect(isSensitiveCategory('x', '신용카드')).toBe(true);
    expect(isSensitiveCategory('services-restaurant-brands', '외식 프랜차이즈')).toBe(false);
  });
});
