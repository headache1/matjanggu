/**
 * The app's grouping of the names in one question, from four-week counts per AI surface.
 *
 *   panel  = surfaces with trials > 0 on the question
 *   saidBy = surfaces with mentions >= 1
 *   together: saidBy >= ceil(panel × 2/3)   (4 or more of 6)
 *   solo:     saidBy = 1
 *   split:    in between
 *   thin:     panel < 3, too few surfaces to compare
 */
import type { AgreementTag, BrandRow, Cell, QuestionRecord } from './types';

export const MIN_PANEL = 3;

export function togetherThreshold(panel: number): number {
  return Math.ceil((panel * 2) / 3);
}

export function tagFor(saidBy: number, panel: number): AgreementTag {
  if (panel < MIN_PANEL) return 'thin';
  if (saidBy >= togetherThreshold(panel)) return 'together';
  if (saidBy === 1) return 'solo';
  return 'split';
}

/** Dot for one surface: 'full' when named in at least half its trials, 'half' when less, 'none' when never. */
export type Dot = 'full' | 'half' | 'none' | 'unmeasured';

export function dotFor(cell: Pick<Cell, 'trials' | 'mentions'> | undefined): Dot {
  if (!cell || cell.trials <= 0) return 'unmeasured';
  if (cell.mentions <= 0) return 'none';
  return cell.mentions * 2 >= cell.trials ? 'full' : 'half';
}

/**
 * Surfaces measured on the question: this week's surfaces whose trials are above zero in any cell.
 * The four-week window can still hold a surface GenRank.com retired inside it (one or two trials);
 * those are left out so the count matches the AIs the page lists.
 */
export function measuredSurfaces(record: QuestionRecord): Set<string> {
  const current = new Set(record.surfaces.map((s) => s.modelId));
  const measured = new Set<string>();
  for (const c of record.cells) {
    if (c.trials > 0 && (current.size === 0 || current.has(c.modelId))) measured.add(c.modelId);
  }
  return measured;
}

export function summarizeBrands(record: QuestionRecord): BrandRow[] {
  const measured = measuredSurfaces(record);
  const panel = measured.size;
  const byEntity = new Map<string, Cell[]>();
  for (const c of record.cells) {
    const list = byEntity.get(c.entityId);
    if (list) list.push(c);
    else byEntity.set(c.entityId, [c]);
  }

  const rows: BrandRow[] = [];
  for (const e of record.entities) {
    const cells = (byEntity.get(e.id) ?? []).filter((c) => measured.has(c.modelId));
    const naming = cells.filter((c) => c.mentions > 0);
    const saidBy = new Set(naming.map((c) => c.modelId)).size;
    if (saidBy === 0) continue;
    const ranks = naming.map((c) => c.meanRank).filter((r): r is number => r !== null);
    rows.push({
      ...e,
      cells,
      saidBy,
      panel,
      totalMentions: cells.reduce((s, c) => s + c.mentions, 0),
      totalTrials: cells.reduce((s, c) => s + c.trials, 0),
      tag: tagFor(saidBy, panel),
      onlyModelId: saidBy === 1 ? (naming[0]?.modelId ?? null) : null,
      bestMeanRank: ranks.length ? Math.min(...ranks) : null,
    });
  }

  return rows.sort(
    (a, b) =>
      b.saidBy - a.saidBy ||
      b.totalMentions - a.totalMentions ||
      (a.bestMeanRank ?? Infinity) - (b.bestMeanRank ?? Infinity) ||
      a.name.localeCompare(b.name, 'ko'),
  );
}

export interface QuestionSpread {
  brands: number;
  together: number;
  split: number;
  solo: number;
}

export function spreadOf(brands: readonly BrandRow[]): QuestionSpread {
  const s: QuestionSpread = { brands: brands.length, together: 0, split: 0, solo: 0 };
  for (const b of brands) {
    if (b.tag === 'together') s.together++;
    else if (b.tag === 'split') s.split++;
    else if (b.tag === 'solo') s.solo++;
  }
  return s;
}
