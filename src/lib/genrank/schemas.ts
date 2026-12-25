/**
 * Shapes of the GenRank.com API v2 responses this app reads.
 * Only the fields the app uses are declared; anything else in a response is dropped.
 * Reference: https://www.genrank.com/api/v2/docs.md
 */
import { z } from 'zod';

const weekStart = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nullableInt = z.number().int().nullable().optional().transform((v) => v ?? null);
const nullableNum = z.number().nullable().optional().transform((v) => v ?? null);
const nullableStr = z.string().nullable().optional().transform((v) => v ?? null);
/** A count the app only uses to filter; a missing value counts as none. */
const countOrZero = z.number().int().nullable().optional().transform((v) => v ?? 0);

export const geoMode = z.enum(['city', 'metro', 'country']);

const categoryRef = z.object({
  key: z.string(),
  name_ko: z.string(),
  name_en: nullableStr,
  level: z.number().int(),
  geo_mode: geoMode.nullable().optional(),
});

export const modelsResponse = z.object({
  models: z.array(
    z.object({
      model_id: z.string(),
      name: z.string(),
      provider: nullableStr,
      weight: z.number(),
      collection: z.enum(['api', 'serp']).nullable().optional(),
    }),
  ),
});
export type ModelsResponse = z.infer<typeof modelsResponse>;

export const runsResponse = z.object({
  runs: z.array(
    z.object({
      id: z.string(),
      week_start: weekStart,
      scope: z.enum(['national', 'regional']),
      status: z.enum(['running', 'completed', 'failed']),
      completed_at: nullableStr,
    }),
  ),
});
export type RunsResponse = z.infer<typeof runsResponse>;

export const methodologyResponse = z.object({
  current: z.object({ version: z.string(), effective_from: nullableStr }),
  url: nullableStr,
});

export const regionsResponse = z.object({
  regions: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      level: z.enum(['sido', 'sigungu', 'district']),
      parent_id: nullableStr,
      name_ko: z.string(),
      name_en: nullableStr,
      aliases: z.array(z.string()).nullable().optional().transform((v) => v ?? []),
      leaves: z.array(
        z.object({
          key: z.string(),
          published: z.boolean(),
          weeks_measured: nullableInt,
        }),
      ),
    }),
  ),
});
export type RegionsResponse = z.infer<typeof regionsResponse>;

export const categoriesResponse = z.object({
  total: z.number().int(),
  categories: z.array(
    categoryRef.extend({
      parent_key: nullableStr,
      questions: countOrZero,
      regional_questions: nullableInt,
      brands: countOrZero,
      match: z
        .object({ kind: z.enum(['exact', 'name', 'question']), score: z.number() })
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    }),
  ),
});
export type CategoriesResponse = z.infer<typeof categoriesResponse>;

export const categoryQuestionsResponse = z.object({
  category: categoryRef,
  questions: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      text: z.string(),
      intent: nullableStr,
      region_id: nullableStr,
      status: z.enum(['active', 'retired']),
      replaced_by: nullableStr,
      rank: z
        .object({ score: nullableNum })
        .nullable()
        .optional()
        .transform((v) => v ?? null),
      weeks_measured: nullableInt,
      gate: z
        .object({ published: z.boolean() })
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    }),
  ),
  total: z.number().int(),
});
export type CategoryQuestionsResponse = z.infer<typeof categoryQuestionsResponse>;

export const sourceType = z.enum([
  'portal',
  'social',
  'community',
  'directory',
  'shopping',
  'media',
  'reference',
  'public',
  'other',
]);
export type SourceType = z.infer<typeof sourceType>;
/** A source type the app does not know yet is counted as "other" instead of failing the response. */
const looseSourceType = sourceType.catch('other');

const byModel = z.object({
  model_id: z.string(),
  responses: z.number().int(),
  questions: nullableInt,
  answers: z.number().int(),
});

export const categoryCitationsResponse = z.object({
  category: categoryRef,
  week_start: weekStart.nullable(),
  types: z.array(z.object({ type: looseSourceType, by_model: z.array(byModel) })),
  domains: z.array(
    z.object({
      domain: z.string(),
      type: looseSourceType,
      responses: z.number().int(),
      questions: nullableInt,
      models: nullableInt,
    }),
  ),
});
export type CategoryCitationsResponse = z.infer<typeof categoryCitationsResponse>;

export const categoryRankingsResponse = z.object({
  category: categoryRef,
  week_start: weekStart,
  previous_week: weekStart.nullable().optional().transform((v) => v ?? null),
  methodology_version: z.string(),
  total: z.number().int(),
  rankings: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      rank: z.number().int(),
      previous_rank: nullableInt,
    }),
  ),
});
export type CategoryRankingsResponse = z.infer<typeof categoryRankingsResponse>;

const citation = z.object({
  url: z.string(),
  domain: z.string(),
  title: nullableStr,
  type: sourceType.nullable().optional().catch(null).transform((v) => v ?? null),
});

const questionResult = z.object({
  question: z.object({
    id: z.string(),
    slug: z.string(),
    text: z.string(),
    status: z.enum(['active', 'retired']),
    replaced_by: nullableStr,
    region_id: nullableStr,
    intent: nullableStr,
    categories: z.array(z.string()),
  }),
  week_start: weekStart,
  methodology_version: z.string(),
  models: z.array(
    z.object({
      model_id: z.string(),
      name: z.string(),
      provider: nullableStr,
      weight: z.number(),
    }),
  ),
  responses: z.array(
    z.object({
      model_id: z.string(),
      week_start: weekStart,
      status: z.enum(['ok', 'empty', 'failed']),
      entities: z
        .array(z.object({ id: z.string(), slug: z.string(), name: z.string(), rank: nullableInt }))
        .nullable()
        .optional()
        .transform((v) => v ?? []),
      citations: z.array(citation).nullable().optional().transform((v) => v ?? []),
    }),
  ),
  cells_4w: z.object({
    from_week: weekStart,
    to_week: weekStart,
    cells: z.array(
      z.object({
        model_id: z.string(),
        entity_id: z.string(),
        trials: z.number().int(),
        mentions: z.number().int(),
        mean_rank: nullableNum,
        cited: nullableInt,
      }),
    ),
  }),
  entities: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
});
export const questionResultsResponse = questionResult;
export type QuestionResultsResponse = z.infer<typeof questionResult>;

export const bulkResultsResponse = z.object({
  results: z.array(questionResult),
  missing: z.array(z.string()).nullable().optional().transform((v) => v ?? []),
});
export type BulkResultsResponse = z.infer<typeof bulkResultsResponse>;

export const questionHistoryResponse = z.object({
  question: z.object({ slug: z.string(), status: z.enum(['active', 'retired']) }),
  entities: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  points: z.array(
    z.object({
      week_start: weekStart,
      entity_id: z.string(),
      model_id: nullableStr,
      mentioned: z.boolean(),
      rank: nullableInt,
    }),
  ),
});
export type QuestionHistoryResponse = z.infer<typeof questionHistoryResponse>;

export const errorBody = z.object({ error: z.string(), code: z.string() });
