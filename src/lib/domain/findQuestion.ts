/**
 * Finds the measured questions closest to what a person typed, among the questions the app keeps.
 * Scores by shared two-character pieces, which works for Korean without a word splitter.
 * Asking words ("추천해 줘", "어디야") and place names are taken out first, so only what the
 * question is about is compared; places are matched separately.
 */
import type { RegionEntry, Topics } from '../data/types';

export interface QuestionCandidate {
  slug: string;
  text: string;
  categoryName: string;
  regionId: string | null;
  regionNameKo: string | null;
  score: number;
  near?: number;
}

function words(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function compact(s: string): string {
  return words(s).replace(/ /g, '');
}

/** Words that say how something is asked, not what is asked about. Longest first. */
const ASKING_WORDS = [
  '추천해주실래요', '추천해주세요', '추천해줄래', '추천해줘요', '추천해줘', '추천부탁', '추천좀', '추천',
  '알려주세요', '알려줘요', '알려줘', '어디예요', '어디에요', '어디야', '어디가', '어디서', '어디',
  '뭐예요', '뭐야', '뭐가', '괜찮은', '좋은', '제일', '가장', '요즘', '있나요', '있을까', '해줘', '좀',
];
const ASKING = new RegExp(
  ASKING_WORDS.map((w) => [...w].join('\\s*')).join('|'),
  'gu',
);

/** Endings allowed after a short place name ("강남에서", "강남역"). */
const PLACE_ENDINGS = ['', '에', '에서', '의', '쪽', '근처', '역'];

const REGION_SUFFIX = /(특별자치시|특별자치도|특별시|광역시|자치구|시|군|구|동|읍|면|도)$/u;

function regionNames(r: RegionEntry): string[] {
  const names = [r.nameKo, ...r.aliases];
  const trimmed = names.map((n) => n.replace(REGION_SUFFIX, ''));
  return [...new Set([...names, ...trimmed].map(compact).filter((n) => n.length >= 2))];
}

/** Long place names may sit inside other text; two-letter ones ("수성", "고양") must stand as a word. */
function namesPlace(text: string, name: string): boolean {
  if (name.length >= 3) return compact(text).includes(name);
  return words(text)
    .split(' ')
    .some((w) => PLACE_ENDINGS.some((e) => w === name + e));
}

/** The region the text names, longest name first; null when none. */
export function detectRegion(text: string, regions: readonly RegionEntry[]): RegionEntry | null {
  let best: { region: RegionEntry; length: number } | null = null;
  for (const r of regions) {
    for (const n of regionNames(r)) {
      if (!namesPlace(text, n)) continue;
      const deeper = !best || n.length > best.length || (n.length === best.length && r.level !== 'sido' && best.region.level === 'sido');
      if (deeper) best = { region: r, length: n.length };
    }
  }
  return best?.region ?? null;
}

/** What the text asks about: asking words and the given region's names taken out. */
export function contentOf(text: string, region: RegionEntry | null = null): string {
  let t = ` ${words(text)} `.replace(ASKING, ' ');
  if (region) {
    for (const n of regionNames(region)) {
      if (n.length >= 3) {
        t = t.replace(new RegExp([...n].join('\\s*'), 'gu'), ' ');
      } else {
        t = t
          .split(' ')
          .map((w) => (PLACE_ENDINGS.some((e) => w === n + e) ? '' : w))
          .join(' ');
      }
    }
  }
  return t.replace(/\s+/g, ' ').trim();
}

/** Two-letter pieces of each word (a one-letter word counts as itself). */
export function bigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of words(s).split(' ')) {
    if (w.length === 1) out.add(w);
    for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
  }
  out.delete('');
  return out;
}

/** Share of the query's pieces found in the target (0–1), after taking out asking words. */
export function overlap(query: string, target: string): number {
  const q = bigrams(contentOf(query));
  if (q.size === 0) return 0;
  const t = bigrams(contentOf(target));
  let hit = 0;
  for (const g of q) if (t.has(g)) hit++;
  return hit / q.size;
}

export function findQuestions(
  query: string,
  topics: Topics,
  regions: readonly RegionEntry[],
  limit = 5,
  minScore = 0.25,
): QuestionCandidate[] {
  const region = detectRegion(query, regions);
  const subject = contentOf(query, region);
  const onlyPlace = region !== null && subject === '';
  const byId = new Map(regions.map((r) => [r.id, r]));
  const out: QuestionCandidate[] = [];

  for (const cat of topics.categories) {
    for (const q of cat.questions) {
      const score = Math.max(overlap(subject, q.text), overlap(subject, cat.nameKo) * 0.9);
      out.push({
        slug: q.slug,
        text: q.text,
        categoryName: cat.nameKo,
        regionId: null,
        regionNameKo: null,
        score: region ? score * 0.8 : score,
      });
    }
  }

  for (const leaf of topics.regional) {
    for (const q of leaf.questions) {
      const own = byId.get(q.regionId) ?? null;
      const base = Math.max(overlap(subject, contentOf(q.text, own)), overlap(subject, leaf.leafNameKo) * 0.9);
      const sameRegion = region !== null && region.id === q.regionId;
      const score = base > 0 ? (sameRegion ? base + 0.3 : base * 0.7) : onlyPlace && sameRegion ? 0.3 : 0;
      out.push({
        slug: q.slug,
        text: q.text,
        categoryName: leaf.leafNameKo,
        regionId: q.regionId,
        regionNameKo: q.regionNameKo,
        score,
      });
    }
  }

  return out
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text, 'ko'))
    .slice(0, limit);
}
