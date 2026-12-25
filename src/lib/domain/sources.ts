/**
 * Which kinds of sites the AI answers cited.
 * A share is responses / answers for one surface and one source type ("답 n건 중 m건").
 * One answer can cite several types, so the shares of a surface can add up to more than 100%.
 */
import type { AnswerThisWeek, CategoryRecord, Citation, SourceType, Surface } from './types';

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  portal: '포털',
  social: '소셜',
  community: '커뮤니티',
  directory: '리뷰·지도·예약',
  shopping: '쇼핑',
  media: '언론',
  reference: '백과·자료',
  public: '공공',
  other: '기타',
};

export interface Share {
  responses: number;
  answers: number;
  /** 0–100, or null when there were no answers to divide by. */
  percent: number | null;
}

export function share(responses: number, answers: number): Share {
  if (answers <= 0) return { responses, answers, percent: null };
  return { responses, answers, percent: Math.round((responses / answers) * 100) };
}

export interface TypeRow {
  type: SourceType;
  label: string;
  bySurface: { modelId: string; name: string; share: Share }[];
}

/** Source types in display order: the most cited (summed over surfaces) first, empty ones left out. */
export function typeRows(citations: CategoryRecord['citations'], surfaces: readonly Surface[]): TypeRow[] {
  if (!citations) return [];
  const rows = citations.types.map((t) => {
    const bySurface = surfaces.map((s) => {
      const b = t.byModel.find((m) => m.modelId === s.modelId);
      return { modelId: s.modelId, name: s.name, share: share(b?.responses ?? 0, b?.answers ?? 0) };
    });
    const total = t.byModel.reduce((sum, m) => sum + m.responses, 0);
    return { row: { type: t.type, label: SOURCE_TYPE_LABEL[t.type], bySurface }, total };
  });
  return rows
    .filter((r) => r.total > 0)
    .sort((a, b) => Number(a.row.type === 'other') - Number(b.row.type === 'other') || b.total - a.total)
    .map((r) => r.row);
}

/** For each surface, the type it cited most often, when it cited anything. */
export function leadingTypeBySurface(rows: readonly TypeRow[], surfaces: readonly Surface[]) {
  return surfaces
    .map((s) => {
      let best: { label: string; share: Share } | null = null;
      for (const r of rows) {
        const cell = r.bySurface.find((b) => b.modelId === s.modelId);
        if (!cell || cell.share.percent === null || cell.share.responses === 0) continue;
        if (!best || cell.share.responses > best.share.responses) best = { label: r.label, share: cell.share };
      }
      return { modelId: s.modelId, name: s.name, best };
    })
    .filter((x) => x.best !== null);
}

export interface CitedPage extends Citation {
  modelIds: string[];
}

/** Pages cited by this week's answers, merged across surfaces, most widely cited first. */
export function citedPages(answers: readonly AnswerThisWeek[], limit = 8) {
  const byUrl = new Map<string, CitedPage>();
  for (const a of answers) {
    for (const c of a.citations) {
      const prev = byUrl.get(c.url);
      if (prev) {
        if (!prev.modelIds.includes(a.modelId)) prev.modelIds.push(a.modelId);
      } else {
        byUrl.set(c.url, { ...c, modelIds: [a.modelId] });
      }
    }
  }
  const pool = [...byUrl.values()];
  const order = new Map(pool.map((p, i) => [p, i]));
  const result: CitedPage[] = [];
  const used = new Map<string, number>();
  const repeats = (page: CitedPage) => page.modelIds.reduce((n, id) => n + (used.get(id) ?? 0), 0);
  while (pool.length && result.length < limit) {
    pool.sort((x, y) => y.modelIds.length - x.modelIds.length || repeats(x) - repeats(y) || order.get(x)! - order.get(y)!);
    const next = pool.shift()!;
    result.push(next);
    for (const id of next.modelIds) used.set(id, (used.get(id) ?? 0) + 1);
  }
  return { pages: result, pageTotal: byUrl.size };
}

/** Only http(s) links are shown as links. */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
