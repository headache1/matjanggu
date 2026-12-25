/**
 * Everything a result page shows for one question, computed from the stored records.
 */
import { measuredSurfaces, spreadOf, summarizeBrands, type QuestionSpread } from '../domain/agreement';
import { citedPages, leadingTypeBySurface, typeRows, type CitedPage, type TypeRow } from '../domain/sources';
import { isNewThisWeek, trailFor, type WeekMark } from '../domain/trend';
import { buildVerdict, type Verdict } from '../domain/verdict';
import { isSensitiveCategory } from '../domain/sensitive';
import type { BrandRow, CategoryRecord, QuestionRecord, RankingRow } from '../domain/types';
import type { RegionEntry, Topics } from '../data/types';

import { displaySurfaces, type DisplaySurface } from './surfaceNames';

export interface BrandView extends BrandRow {
  saidThisWeek: number;
  trail: WeekMark[] | null;
  isNew: boolean;
  ranking: RankingRow | null;
}

export interface ExampleAnswer {
  modelId: string;
  name: string;
  names: string[];
}

export interface RegionLink {
  slug: string;
  regionNameKo: string;
  current: boolean;
  stored: boolean;
}

export interface QuestionView {
  record: QuestionRecord;
  surfaces: DisplaySurface[];
  brands: BrandView[];
  spread: QuestionSpread;
  examples: ExampleAnswer[];
  /** Fallback when the home page has no compact example. */
  preview: { example: ExampleAnswer; verdict: Verdict } | null;
  pages: CitedPage[];
  pageTotal: number;
  typeRows: TypeRow[];
  /** Week the source-type counts come from (may differ from the question's week). */
  typeWeek: string | null;
  leadingTypes: ReturnType<typeof leadingTypeBySurface>;
  categoryName: string | null;
  rankingWeek: { weekStart: string; previousWeek: string | null } | null;
  regionLinks: RegionLink[];
  regionName: string | null;
  sensitive: boolean;
  emptyAnswers: string[];
}

export function citationSummary({ pages, pageTotal }: Pick<QuestionView, 'pages' | 'pageTotal'>): string {
  if (!pages.length) return '이번 주 답에는 인용한 페이지가 없습니다.';
  const count = pageTotal > pages.length ? `${pageTotal}개 중 ${pages.length}개` : `${pageTotal}개`;
  const overlap = pages.some((page) => page.modelIds.length > 1)
    ? '여러 AI가 함께 인용한 페이지부터 보여 드려요.'
    : '여러 AI가 함께 인용한 페이지는 없었어요.';
  return `이번 주 답이 인용한 페이지 ${count}입니다. ${overlap}`;
}

export function buildQuestionView(
  record: QuestionRecord,
  category: CategoryRecord | null,
  context: { regions: readonly RegionEntry[]; topics: Topics; storedSlugs: ReadonlySet<string> },
): QuestionView {
  const measured = measuredSurfaces(record);
  const surfaces = displaySurfaces(record.surfaces.filter((s) => measured.has(s.modelId)));
  const answered = record.answersThisWeek.filter((a) => measured.has(a.modelId) && a.status === 'ok');
  const rankingById = new Map((category?.rankings?.rows ?? []).map((r) => [r.id, r]));
  const national = record.question.regionId === null;

  const brands: BrandView[] = summarizeBrands(record).map((b) => {
    const trail = trailFor(record.history, b.id, measured);
    return {
      ...b,
      saidThisWeek: new Set(answered.filter((a) => a.entities.some((e) => e.id === b.id)).map((a) => a.modelId)).size,
      trail,
      isNew: isNewThisWeek(trail),
      ranking: national ? (rankingById.get(b.id) ?? null) : null,
    };
  });

  const examples: ExampleAnswer[] = surfaces
    .map((s) => {
      const answer = record.answersThisWeek.find((a) => a.modelId === s.modelId);
      const names = (answer?.status === 'ok' ? answer.entities : [])
        .slice()
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
        .map((e) => e.name);
      return { modelId: s.modelId, name: s.name, names };
    })
    .filter((e) => e.names.length > 0);

  const firstExample = examples[0];
  let preview: QuestionView['preview'] = null;
  if (firstExample) {
    const ids = record.answersThisWeek.find((a) => a.modelId === firstExample.modelId)?.entities.map((e) => e.id) ?? [];
    preview = { example: firstExample, verdict: buildVerdict(ids, brands, surfaces, { askedModelId: firstExample.modelId }) };
  }

  const leaf = record.question.categoryKeys[0] ?? null;
  const regionalTopic = leaf ? context.topics.regional.find((t) => t.leafKey === leaf) : undefined;
  const regionLinks: RegionLink[] = [];
  let regionName: string | null = null;
  if (!national && leaf) {
    regionName = context.regions.find((r) => r.id === record.question.regionId)?.nameKo ?? null;
    for (const q of regionalTopic?.questions ?? []) {
      regionLinks.push({ slug: q.slug, regionNameKo: q.regionNameKo, current: q.slug === record.question.slug, stored: context.storedSlugs.has(q.slug) });
    }
  }

  const categoryName =
    category?.nameKo ??
    context.topics.categories.find((c) => c.key === leaf)?.nameKo ??
    regionalTopic?.leafNameKo ??
    null;

  const rows = national ? typeRows(category?.citations ?? null, surfaces) : [];

  return {
    record,
    surfaces,
    brands,
    spread: spreadOf(brands),
    examples,
    preview,
    ...citedPages(record.answersThisWeek),
    typeRows: rows,
    typeWeek: national ? (category?.citations?.weekStart ?? null) : null,
    leadingTypes: leadingTypeBySurface(rows, surfaces),
    categoryName,
    rankingWeek: national && category?.rankings ? { weekStart: category.rankings.weekStart, previousWeek: category.rankings.previousWeek } : null,
    regionLinks,
    regionName,
    sensitive: leaf ? isSensitiveCategory(leaf, categoryName ?? '') : false,
    emptyAnswers: surfaces
      .filter((s) => {
        const a = record.answersThisWeek.find((x) => x.modelId === s.modelId);
        return !a || a.status !== 'ok';
      })
      .map((s) => s.name),
  };
}

/** Payload for the in-page answer checker: only what the browser needs, no AI answer texts. */
export function widgetPayload(view: QuestionView) {
  return {
    slug: view.record.question.slug,
    questionText: view.record.question.text,
    weekStart: view.record.weekStart,
    surfaces: view.surfaces,
    examples: view.examples,
    brands: view.brands.map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      cells: [],
      saidBy: b.saidBy,
      saidThisWeek: b.saidThisWeek,
      panel: b.panel,
      totalMentions: b.totalMentions,
      totalTrials: b.totalTrials,
      tag: b.tag,
      onlyModelId: b.onlyModelId,
      bestMeanRank: b.bestMeanRank,
    })),
  };
}
export type WidgetPayload = ReturnType<typeof widgetPayload>;
