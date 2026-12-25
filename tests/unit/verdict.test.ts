import { describe, expect, it } from 'vitest';
import { summarizeBrands } from '../../src/lib/domain/agreement';
import { buildVerdict, shareLine } from '../../src/lib/domain/verdict';
import { hasFinalConsonant, josa } from '../../src/lib/domain/josa';
import { makeRecord } from './helpers';

const record = makeRecord([6, 5, 4, 3, 1, 1]);
const brands = summarizeBrands(record);
const surfaces = record.surfaces;

describe('buildVerdict', () => {
  it('says when no names were found', () => {
    const v = buildVerdict([], brands, surfaces);
    expect(v.found).toHaveLength(0);
    expect(v.headline).toContain('찾지 못했어요');
    expect(v.missingLine).toBeNull();
  });

  it('describes every group present', () => {
    const v = buildVerdict(['e0', 'e3', 'e4'], brands, surfaces);
    expect(v.together.map((b) => b.id)).toEqual(['e0']);
    expect(v.split.map((b) => b.id)).toEqual(['e3']);
    expect(v.solo.map((b) => b.id)).toEqual(['e4']);
    expect(v.headline).toBe('최근 4주 기록을 보면, 찾은 이름 3개 중 1개는 AI 6곳 중 4곳 이상에서 한 번 이상 나왔고, 1개는 2~3곳에서 나왔고, 1개는 AI-A에서만 나왔어요.');
  });

  it('names the AI when every solo name came from the same one', () => {
    const v = buildVerdict(['e4', 'e5'], brands, surfaces);
    expect(v.headline).toBe('최근 4주 기록을 보면, 찾은 이름 2개 모두 AI-A에서만 나왔어요.');
  });

  it('lists up to three names the checker did not find', () => {
    const v = buildVerdict(['e4'], brands, surfaces);
    expect(v.missing.map((b) => b.id)).toEqual(['e0', 'e1', 'e2']);
    expect(v.missingTotal).toBe(3);
    expect(v.missingLine).toBe('여러 AI가 말했지만 이 답에서 찾지 못한 이름은 브랜드0, 브랜드1, 브랜드2입니다.');
    const one = buildVerdict(['e4'], brands, surfaces, { maxMissing: 1 });
    expect(one.missing).toHaveLength(1);
    // the sentence counts every missing name, not only the ones listed
    expect(one.missingTotal).toBe(3);
    expect(one.missingLine).toContain('브랜드0 외 2개');
  });

  it('uses the singular sentence when one name is missing', () => {
    const v = buildVerdict(['e1', 'e2'], brands, surfaces);
    expect(v.missingTotal).toBe(1);
    expect(v.missingLine).toBe('여러 AI가 말했지만 이 답에서 찾지 못한 이름은 브랜드0입니다.');
  });

  it('names the AI the answer came from', () => {
    const v = buildVerdict(['e4', 'e5'], brands, surfaces, { askedModelId: surfaces[0]!.modelId });
    expect(v.headline).toBe(`최근 4주 기록을 보면, ${surfaces[0]!.name} 답에서 찾은 이름 2개 모두 AI-A에서만 나왔어요.`);
    expect(buildVerdict(['e0'], brands, surfaces, { askedModelId: surfaces[0]!.modelId }).headline).toMatch(/답에서 찾은 이름 1개는/);
  });

  it('does not point to a missing comparison table', () => {
    const v = buildVerdict([], [], surfaces);
    expect(v.headline).toContain('다른 주제');
    expect(v.headline).not.toContain('아래 표');
  });

  it('ignores ids that are not in the record', () => {
    expect(buildVerdict(['nope'], brands, surfaces).found).toHaveLength(0);
  });

  it('declines to compare when too few surfaces were measured', () => {
    const thin = summarizeBrands(makeRecord([2, 1], { panel: 2 }));
    expect(buildVerdict(['e0'], thin, surfaces).headline).toContain('2곳뿐');
  });

  it('carries the source and week into the share line', () => {
    const line = shareLine(buildVerdict(['e0'], brands, surfaces), '추천해 줘', '2026-12-13');
    expect(line).toContain('최근 4주');
    expect(line).toContain('출처: GenRank.com');
    expect(line).toContain('2026-12-13');
  });
});

describe('josa', () => {
  it('picks the particle from the last syllable', () => {
    expect(josa('스타벅스', '은')).toBe('스타벅스는');
    expect(josa('맘스터치', '은')).toBe('맘스터치는');
    expect(josa('레고', '이')).toBe('레고가');
    expect(josa('버거킹', '을')).toBe('버거킹을');
    expect(josa('“강남 카페 추천”', '과')).toBe('“강남 카페 추천”과');
  });

  it('handles digits and Latin letters', () => {
    expect(hasFinalConsonant('GS25')).toBe(false);
    expect(hasFinalConsonant('Gemini')).toBe(false);
    expect(hasFinalConsonant('Netflix')).toBe(false);
    expect(hasFinalConsonant('YouTube Live')).toBe(false);
    expect(hasFinalConsonant('Instagram')).toBe(true);
  });

  it('falls back to both forms when it cannot tell', () => {
    expect(josa('★', '은')).toBe('★은(는)');
  });
});
