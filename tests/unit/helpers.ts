import type { QuestionRecord } from '../../src/lib/domain/types';

const SURFACES = ['a', 'b', 'c', 'd', 'e', 'f'];

/** A question where entity i is named by the first `saidBy[i]` surfaces, `mentions` times out of 4. */
export function makeRecord(saidBy: number[], opts: { panel?: number; mentions?: number } = {}): QuestionRecord {
  const panel = opts.panel ?? 6;
  const mentions = opts.mentions ?? 3;
  const surfaces = SURFACES.slice(0, 6);
  const entities = saidBy.map((_, i) => ({ id: `e${i}`, slug: `brand-${i}`, name: `브랜드${i}` }));
  return {
    question: { slug: 'q', text: '추천해 줘', intent: 'best', regionId: null, categoryKeys: ['cat'], status: 'active', replacedBy: null },
    weekStart: '2026-12-13',
    methodologyVersion: '7.1',
    window: { fromWeek: '2026-11-22', toWeek: '2026-12-13' },
    surfaces: surfaces.map((m, i) => ({ modelId: m, name: `AI-${m.toUpperCase()}`, weight: 1 - i / 10 })),
    entities,
    cells: entities.flatMap((e, i) =>
      surfaces.map((m, si) => ({
        entityId: e.id,
        modelId: m,
        trials: si < panel ? 4 : 0,
        mentions: si < panel && si < (saidBy[i] ?? 0) ? mentions : 0,
        meanRank: si < (saidBy[i] ?? 0) ? 1 + i : null,
        cited: null,
      })),
    ),
    answersThisWeek: [],
    history: null,
  };
}
