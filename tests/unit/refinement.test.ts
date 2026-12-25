import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { QuestionRecord } from '../../src/lib/domain/types';
import { describe, expect, it } from 'vitest';
import { displaySurfaces } from '../../src/lib/view/surfaceNames';
import { trailFor, isNewThisWeek } from '../../src/lib/domain/trend';
import { looksLikeAnswer } from '../../src/lib/domain/queryGuard';
import { buildQuestionView, citationSummary } from '../../src/lib/view/questionView';
import { citedPages } from '../../src/lib/domain/sources';
import { makeRecord } from './helpers';

describe('service labels', () => {
  it('orders services without replacing model IDs or pinning model versions', () => {
    const ids = [
      'openai/test',
      'serpapi/naver-ai-overview',
      'anthropic/test',
      'google/gemini-new',
      'serpapi/google-ai-overview',
      'serpapi/naver-ai-mode',
      'other',
    ];
    const input = ids.map((modelId, i) => ({ modelId, name: `model ${i}`, weight: 1 })).reverse();
    const result = displaySurfaces(input);
    expect(result.map((s) => s.name)).toEqual([
      'ChatGPT',
      '네이버 AI 브리핑',
      'Claude',
      'Gemini',
      '구글 AI 개요',
      '네이버 AI탭',
      'model 6',
    ]);
    expect(result.map((s) => s.modelName)).toEqual(['model 0', null, 'model 2', 'model 3', null, null, null]);
    expect(result.map((s) => s.modelId)).toEqual(ids);
    expect(input[0]!.name).toBe('model 6');
  });
});

it('counts distinct current models while checking first appearance across all models', () => {
  const current = new Set(['a', 'b', 'c', 'd', 'e', 'f']);
  const weeks = [['old', 'older', ...current], ['a', 'b', 'c', 'd', 'e', 'e'], [...current]];
  const points = weeks.flatMap((models, i) =>
    models.map((modelId) => ({
      entityId: 'x',
      modelId,
      weekStart: `week-${i}`,
      mentioned: i === 2 || modelId === 'old',
    })),
  );
  const trail = trailFor(points, 'x', current)!;
  expect(trail.map((w) => [w.saidBy, w.panel])).toEqual([
    [0, 6],
    [0, 5],
    [6, 6],
  ]);
  expect(isNewThisWeek(trail)).toBe(false);
  expect(trailFor(points, 'x', new Set())![0]).toMatchObject({ panel: 0, saidBy: null });
});

it('keeps weekly coverage separate from 4-week mentions and handles missing records', () => {
  const context = { topics: { categories: [], regional: [] }, regions: [], storedSlugs: new Set<string>() };
  const record = makeRecord([2], { panel: 2 });
  record.answersThisWeek = [
    { modelId: record.surfaces[0]!.modelId, status: 'ok', entities: [{ id: 'e0', name: 'A', rank: 1 }], citations: [] },
  ];
  const view = buildQuestionView(record, null, context);
  expect(view.brands[0]).toMatchObject({ tag: 'thin', saidBy: 2, saidThisWeek: 1 });
  expect(view.emptyAnswers).toHaveLength(1);
  expect(view.pages).toEqual([]);
  expect(view.pageTotal).toBe(0);
  expect(citationSummary(view)).toBe('이번 주 답에는 인용한 페이지가 없습니다.');
  expect(buildQuestionView({ ...record, entities: [] }, null, context).brands).toEqual([]);
});

it('rotates equally cited sources', () => {
  const { pages, pageTotal } = citedPages(
    ['a', 'b', 'c'].map((modelId) => ({
      modelId,
      status: 'ok',
      entities: [],
      citations: [1, 2, 3].map((i) => ({
        url: `https://example.org/${modelId}/${i}`,
        title: null,
        domain: 'example.org',
        type: null,
      })),
    })),
  );
  expect(pages.slice(0, 4).map((p) => p.modelIds[0])).toEqual(['a', 'b', 'c', 'a']);
  expect(pageTotal).toBe(9);
  expect(pages).toHaveLength(8);
  expect(citationSummary({ pages, pageTotal })).toContain('9개 중 8개입니다. 여러 AI가 함께 인용한 페이지는 없었어요.');
});

it('reports every distinct page for small sets and counts shared URLs once', () => {
  const page = { url: 'https://example.org/1', title: null, domain: 'example.org', type: null };
  const answer = { modelId: 'a', status: 'ok' as const, entities: [], citations: [page, page] };
  expect(citationSummary(citedPages([answer]))).toContain('1개입니다. 여러 AI가 함께 인용한 페이지는 없었어요.');
  const shared = citedPages([answer, { ...answer, modelId: 'b' }]);
  expect(citationSummary(shared)).toContain('1개입니다. 여러 AI가 함께 인용한 페이지부터');
});

it.each(['1.경주 2.전주 3.부산', '① 경주 ② 전주', '1)경주,2)전주', '①경주 ②전주'])('blocks compact lists — %s', (raw) => {
  expect(looksLikeAnswer(raw)).toBe(true);
});

it.each(['3.5평 원룸 2.5kg 청소기 추천', '이성당, 성심당, 뚜레쥬르', '인천 영어학원 추천', '① 경주 여행지 추천'])('allows a question — %s', (raw) => {
  expect(looksLikeAnswer(raw)).toBe(false);
});

it('rejects long, multiline and list-like search strings', () => {
  for (const raw of ['가'.repeat(61), '두\r줄', '두\n줄', '1. 경주 2) 전주', '• 과일 - 주스'])
    expect(looksLikeAnswer(raw)).toBe(true);
  expect(looksLikeAnswer('가'.repeat(60))).toBe(false);
  expect(looksLikeAnswer('세탁기 추천해 줘')).toBe(false);
});

const snapshot = 'data/snapshot/questions';
it.runIf(existsSync(snapshot))('checks every stored question and weekly panel against the measured services', () => {
  const files = readdirSync(snapshot).filter((file) => file.endsWith('.json'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const record: QuestionRecord = JSON.parse(readFileSync(`${snapshot}/${file}`, 'utf8'));
    expect(looksLikeAnswer(record.question.text), file).toBe(false);
    const view = buildQuestionView(record, null, {
      topics: { categories: [], regional: [] },
      regions: [],
      storedSlugs: new Set(),
    });
    const urls = new Set(record.answersThisWeek.flatMap((a) => a.citations.map((c) => c.url)));
    expect(view.pageTotal, file).toBe(urls.size);
    expect(view.pages, file).toHaveLength(Math.min(8, urls.size));
    for (const brand of view.brands) {
      for (const w of brand.trail ?? []) {
        expect(w.saidBy ?? 0).toBeLessThanOrEqual(w.panel);
        expect(w.panel).toBeLessThanOrEqual(view.surfaces.length);
      }
    }
    if (record.weekStart === '2026-12-20' && record.question.slug === 'travel-attractions-best-general') {
      expect(view.surfaces.map((s) => s.name)).toEqual([
        'ChatGPT',
        '네이버 AI 브리핑',
        'Claude',
        'Gemini',
        '구글 AI 개요',
        '네이버 AI탭',
      ]);
      const beach = view.brands.find((b) => b.name === '해운대')!;
      expect(beach).toMatchObject({ saidBy: 6, saidThisWeek: 2, totalTrials: 24, totalMentions: 12 });
      expect(beach.trail!.map((w) => [w.saidBy, w.panel])).toEqual([
        [0, 5],
        [1, 5],
        [3, 6],
        [2, 6],
        [4, 6],
        [4, 6],
        [2, 6],
        [2, 6],
      ]);
    }
  }
});
