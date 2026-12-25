/**
 * API responses → the records the app keeps. Counts are copied as they are; nothing is re-weighted.
 */
import type {
  CategoryCitationsResponse,
  CategoryRankingsResponse,
  QuestionHistoryResponse,
  QuestionResultsResponse,
} from '../genrank/schemas';
import type { CategoryRecord, QuestionRecord } from './types';

export function toQuestionRecord(results: QuestionResultsResponse, history: QuestionHistoryResponse | null): QuestionRecord {
  const q = results.question;
  return {
    question: {
      slug: q.slug,
      text: q.text,
      intent: q.intent,
      regionId: q.region_id,
      categoryKeys: q.categories,
      status: q.status,
      replacedBy: q.replaced_by,
    },
    weekStart: results.week_start,
    methodologyVersion: results.methodology_version,
    window: { fromWeek: results.cells_4w.from_week, toWeek: results.cells_4w.to_week },
    surfaces: [...results.models]
      .sort((a, b) => b.weight - a.weight)
      .map((m) => ({ modelId: m.model_id, name: m.name, weight: m.weight })),
    entities: results.entities.map((e) => ({ id: e.id, slug: e.slug, name: e.name })),
    cells: results.cells_4w.cells.map((c) => ({
      entityId: c.entity_id,
      modelId: c.model_id,
      trials: c.trials,
      mentions: c.mentions,
      meanRank: c.mean_rank,
      cited: c.cited,
    })),
    answersThisWeek: results.responses
      .filter((r) => r.week_start === results.week_start)
      .map((r) => ({
        modelId: r.model_id,
        status: r.status,
        entities: r.entities.map((e) => ({ id: e.id, name: e.name, rank: e.rank })),
        citations: r.citations.map((c) => ({ url: c.url, domain: c.domain, title: c.title, type: c.type })),
      })),
    history: history
      ? history.points.map((p) => ({
          weekStart: p.week_start,
          entityId: p.entity_id,
          modelId: p.model_id,
          mentioned: p.mentioned,
        }))
      : null,
  };
}

export function toCategoryRecord(
  key: string,
  nameKo: string,
  rankings: CategoryRankingsResponse | null,
  citations: CategoryCitationsResponse | null,
): CategoryRecord {
  return {
    key,
    nameKo,
    rankings: rankings
      ? {
          weekStart: rankings.week_start,
          previousWeek: rankings.previous_week,
          methodologyVersion: rankings.methodology_version,
          total: rankings.total,
          rows: rankings.rankings.map((r) => ({
            id: r.id,
            slug: r.slug,
            name: r.name,
            rank: r.rank,
            previousRank: r.previous_rank,
          })),
        }
      : null,
    citations: citations
      ? {
          weekStart: citations.week_start,
          types: mergeTypes(citations.types),
          domains: citations.domains.map((d) => ({ domain: d.domain, type: d.type, responses: d.responses })),
        }
      : null,
  };
}

type CitationTypes = CategoryCitationsResponse['types'];

/**
 * One row per source type. Types the app does not know arrive as "other", so "other" can repeat;
 * the larger count is kept rather than the sum, since one answer may cite several such sites.
 */
function mergeTypes(types: CitationTypes): NonNullable<CategoryRecord['citations']>['types'] {
  const out = new Map<string, Map<string, { modelId: string; responses: number; answers: number }>>();
  for (const t of types) {
    const row = out.get(t.type) ?? new Map();
    for (const b of t.by_model) {
      const prev = row.get(b.model_id);
      if (!prev || b.responses > prev.responses) row.set(b.model_id, { modelId: b.model_id, responses: b.responses, answers: b.answers });
    }
    out.set(t.type, row);
  }
  return [...out.entries()].map(([type, row]) => ({ type: type as CitationTypes[number]['type'], byModel: [...row.values()] }));
}
