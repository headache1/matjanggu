import { buildVerdict } from '../domain/verdict';
import { normalize } from '../domain/matchNames';
import { loadSnapshot } from '../data/snapshot';
import { spreadOf, summarizeBrands } from '../domain/agreement';
import type { QuestionRecord } from '../domain/types';
import { buildQuestionView, type QuestionView } from './questionView';
import type { CategoryRecord } from '../domain/types';

export function viewContext() {
  const s = loadSnapshot();
  return { regions: s.regions, topics: s.topics, storedSlugs: new Set(s.questions.keys()) };
}

export function viewFor(record: QuestionRecord, category: CategoryRecord | null): QuestionView {
  return buildQuestionView(record, category, viewContext());
}

export function storedView(slug: string): QuestionView | null {
  const s = loadSnapshot();
  const record = s.questions.get(slug);
  if (!record) return null;
  const key = record.question.categoryKeys[0];
  return viewFor(record, key ? (s.categories.get(key) ?? null) : null);
}

export interface SplitQuestion {
  slug: string;
  text: string;
  categoryName: string;
  regionNameKo: string | null;
  brands: number;
  solo: number;
  together: number;
}

/** Stored questions ranked by how many of their names only one AI said, front-page safe ones only. */
export function mostSplitQuestions(limit = 3): SplitQuestion[] {
  const s = loadSnapshot();
  const names = new Map<string, { categoryName: string; regionNameKo: string | null; sensitive: boolean }>();
  for (const c of s.topics.categories) for (const q of c.questions) names.set(q.slug, { categoryName: c.nameKo, regionNameKo: null, sensitive: c.sensitive });
  for (const t of s.topics.regional) for (const q of t.questions) names.set(q.slug, { categoryName: t.leafNameKo, regionNameKo: q.regionNameKo, sensitive: false });

  const rows: SplitQuestion[] = [];
  for (const record of s.questions.values()) {
    const info = names.get(record.question.slug);
    if (!info || info.sensitive) continue;
    const spread = spreadOf(summarizeBrands(record));
    if (spread.brands < 3) continue;
    rows.push({
      slug: record.question.slug,
      text: record.question.text,
      categoryName: info.categoryName,
      regionNameKo: info.regionNameKo,
      brands: spread.brands,
      solo: spread.solo,
      together: spread.together,
    });
  }
  return rows.sort((a, b) => b.solo / b.brands - a.solo / a.brands || b.solo - a.solo).slice(0, limit);
}

/** Prefer a compact answer that demonstrates all four counts without ambiguous names. */
export function featuredExample() {
  const candidates = mostSplitQuestions(Infinity).flatMap(({ slug }) => {
    const view = storedView(slug);
    if (!view || view.sensitive) return [];
    const all = view.brands.map((b) => normalize(b.name).text);
    return view.examples.flatMap((example, order) => {
      if (example.names.length < 4 || example.names.length > 6) return [];
      const ids = view.record.answersThisWeek.find((a) => a.modelId === example.modelId)!.entities.map((e) => e.id);
      const verdict = buildVerdict(ids, view.brands, view.surfaces);
      if (verdict.found.length !== example.names.length) return [];
      const complete = verdict.together.length && verdict.split.length && verdict.solo.length && verdict.missingTotal;
      const overlap = example.names.some((name) => {
        const n = normalize(name).text;
        return all.some((other) => other !== n && (other.includes(n) || n.includes(other)));
      });
      const tier = !complete ? 3 : overlap ? 2 : example.names.some((name) => name.length > 14) ? 1 : 0;
      return [{ view, example, verdict, tier, order, regional: Number(!!view.record.question.regionId) }];
    });
  });
  const best = candidates.sort((a, b) => a.tier - b.tier || a.regional - b.regional ||
    a.example.names.length - b.example.names.length || a.order - b.order)[0];
  if (best) return best;
  const fallback = mostSplitQuestions(1)[0];
  const view = fallback && storedView(fallback.slug);
  return view?.preview ? { view, ...view.preview } : null;
}
