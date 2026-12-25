/**
 * Turns the names found in a pasted answer into one plain sentence.
 * Works only with counts; it says how often the names were named, never how good they are.
 */
import { MIN_PANEL, togetherThreshold } from './agreement';

import type { BrandRow, Surface } from './types';

export interface Verdict {
  found: BrandRow[];
  together: BrandRow[];
  split: BrandRow[];
  solo: BrandRow[];
  /** Named by most surfaces but not selected; the first `maxMissing` of them. */
  missing: BrandRow[];
  /** How many such names there are in all. */
  missingTotal: number;
  headline: string;
  missingLine: string | null;
}

export interface VerdictOptions {
  /** The AI the answer came from, if the person said so. */
  askedModelId?: string | null;
  maxMissing?: number;
}

export function surfaceName(surfaces: readonly Surface[], modelId: string | null): string {
  if (!modelId) return '';
  return surfaces.find((s) => s.modelId === modelId)?.name ?? modelId;
}

export function splitRange(panel: number): string {
  const upper = togetherThreshold(panel) - 1;
  return upper < 2 ? '해당 없음' : upper === 2 ? '2곳' : `2~${upper}곳`;
}

function joinClauses(stems: string[]): string {
  if (stems.length === 0) return '';
  return stems.map((s, i) => (i === stems.length - 1 ? `${s}어요.` : `${s}고,`)).join(' ');
}

export function buildVerdict(
  selectedIds: readonly string[],
  brands: readonly BrandRow[],
  surfaces: readonly Surface[],
  opts: VerdictOptions = {},
): Verdict {
  const maxMissing = opts.maxMissing ?? 3;
  const byId = new Map(brands.map((b) => [b.id, b]));
  const found = selectedIds.map((id) => byId.get(id)).filter((b): b is BrandRow => b !== undefined);
  const together = found.filter((b) => b.tag === 'together');
  const split = found.filter((b) => b.tag === 'split');
  const solo = found.filter((b) => b.tag === 'solo');

  const foundIds = new Set(found.map((b) => b.id));
  const missingAll = brands.filter((b) => b.tag === 'together' && !foundIds.has(b.id));
  const missing = missingAll.slice(0, maxMissing);
  const askedName = surfaceName(surfaces, opts.askedModelId ?? null);

  const panel = brands[0]?.panel ?? 0;
  let headline: string;
  if (!brands.length) {
    headline = '아직 비교할 이름이 없어요. 다른 주제를 골라 주세요.';
  } else if (panel < MIN_PANEL) {
    headline = `최근 4주에 측정된 AI가 ${panel}곳뿐이라 여러 AI의 말을 맞춰 보기 어려워요.`;
  } else if (found.length === 0) {
    headline = '기록에 있는 이름을 찾지 못했어요. 표기가 다를 수 있으니 아래 표에서 직접 골라 보세요.';
  } else {
    const threshold = togetherThreshold(panel);
    const soloModels = new Set(solo.map((b) => b.onlyModelId));
    const onlyOne = soloModels.size === 1 ? [...soloModels][0] ?? null : null;
    const soloWho = onlyOne ? `${surfaceName(surfaces, onlyOne)}에서만` : '한 곳에서만';
    const stemTogether = `AI ${panel}곳 중 ${threshold}곳 이상에서 한 번 이상 나왔`;
    const stemSplit = `${splitRange(panel)}에서 나왔`;
    const stemSolo = `${soloWho} 나왔`;

    const groups: [BrandRow[], string][] = [
      [together, stemTogether],
      [split, stemSplit],
      [solo, stemSolo],
    ];
    const nonEmpty = groups.filter(([g]) => g.length > 0);
    const lead = `최근 4주 기록을 보면, ${askedName ? `${askedName} 답에서 ` : ''}찾은 이름 ${found.length}개`;
    if (nonEmpty.length === 1) {
      const [g, stem] = nonEmpty[0]!;
      headline = g.length === 1 ? `${lead}는 ${stem}어요.` : `${lead} 모두 ${stem}어요.`;
    } else {
      headline = `${lead} 중 ` + joinClauses(nonEmpty.map(([g, stem]) => `${g.length}개는 ${stem}`));
    }
  }

  const rest = missingAll.length - missing.length;
  const missingLine = missing.length && found.length
    ? `여러 AI가 말했지만 이 답에서 찾지 못한 이름은 ${missing.map((b) => b.name).join(', ')}${rest ? ` 외 ${rest}개` : ''}입니다.`
    : null;

  return { found, together, split, solo, missing, missingTotal: missingAll.length, headline, missingLine };
}

/** One line to paste elsewhere, carrying the source and the week. */
export function shareLine(verdict: Verdict, questionText: string, weekStart: string): string {
  const body = verdict.found.length ? verdict.headline : `“${questionText}” — AI 여러 곳의 답을 맞춰 봤어요.`;
  return `${body} — 맞장구 · 출처: GenRank.com · 측정 주 ${weekStart}`;
}
