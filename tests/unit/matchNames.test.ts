import { describe, expect, it } from 'vitest';
import { findNames, matchedIds, normalize, variantsOf } from '../../src/lib/domain/matchNames';

const names = [
  { id: 'starbucks', name: '스타벅스' },
  { id: 'starbucks-reserve', name: '스타벅스 리저브' },
  { id: 'twosome', name: '투썸플레이스' },
  { id: 'bbq', name: 'BBQ' },
  { id: 'kb', name: 'KB' },
  { id: 'gs', name: 'GS25' },
  { id: 'movie', name: '러브레터 (1995년 영화)' },
  { id: 'lee', name: '이디야' },
];

const found = (text: string) => matchedIds(findNames(text, names));

describe('normalize', () => {
  it('drops spaces, folds case and full-width letters, and maps back to the original', () => {
    const n = normalize('Ａ b\tC');
    expect(n.text).toBe('abc');
    expect(n.map).toEqual([0, 2, 4]);
  });
});

describe('variantsOf', () => {
  it('adds the name without a trailing note', () => {
    expect(variantsOf('러브레터 (1995년 영화)')).toContain('러브레터');
  });
});

describe('findNames', () => {
  it('finds names regardless of spacing', () => {
    expect(found('1. 투썸 플레이스 — 디저트가 좋아요')).toEqual(['twosome']);
  });

  it('prefers the longer name when two overlap', () => {
    const m = findNames('스타벅스 리저브 매장이 넓어요', names);
    expect(m.map((x) => x.id)).toEqual(['starbucks-reserve']);
    expect(m[0]!.start).toBe(0);
    expect(m[0]!.end).toBe('스타벅스 리저브'.length);
  });

  it('finds the same name once in the id list even when repeated', () => {
    expect(found('스타벅스, 그리고 또 스타벅스')).toEqual(['starbucks']);
  });

  it('keeps short Latin names apart from other Latin letters', () => {
    expect(found('KB국민은행')).toEqual(['kb']);
    expect(found('NKB')).toEqual([]);
    expect(found('KB 국민은행')).toEqual(['kb']);
    expect(found('NKB is not it')).toEqual([]);
  });

  it('allows Korean particles after a short name', () => {
    expect(found('KB는 앱이 편해요')).toEqual(['kb']);
  });

  it('keeps Latin names apart from longer Latin words', () => {
    expect(found('BBQs are great')).toEqual([]);
    expect(found('BBQ 황금올리브')).toEqual(['bbq']);
    expect(found('bbq도 있어요')).toEqual(['bbq']);
    expect(found('GS25 편의점')).toEqual(['gs']);
  });

  it('matches a name without its note in parentheses', () => {
    expect(found('러브레터를 추천해요')).toEqual(['movie']);
  });

  it('returns nothing for empty text', () => {
    expect(findNames('   ', names)).toEqual([]);
  });

  it('keeps positions right around characters outside the basic plane', () => {
    const text = '😀 이디야 커피';
    const m = findNames(text, names);
    expect(text.slice(m[0]!.start, m[0]!.end)).toBe('이디야');
  });
});

describe('short Korean names', () => {
  const short = [{ id: 'k', name: '쿠팡' }];
  it('need a boundary before them and a boundary or particle after', () => {
    expect(matchedIds(findNames('쿠팡에서 사요', short))).toEqual(['k']);
    expect(matchedIds(findNames('새쿠팡', short))).toEqual([]);
    expect(matchedIds(findNames('쿠팡플레이', short))).toEqual([]);
  });
});
