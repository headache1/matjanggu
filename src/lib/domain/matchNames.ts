/**
 * Finds known names inside a pasted AI answer.
 * Matching ignores spacing, letter case and full-width forms, prefers longer names,
 * and asks short names (two characters or fewer) to stand at a word boundary.
 */

export interface NameEntry {
  id: string;
  name: string;
}

export interface NameMatch {
  id: string;
  /** Start index in the original text. */
  start: number;
  /** End index (exclusive) in the original text. */
  end: number;
}

const SKIP = /[\s\u200b-\u200d\ufeff]/u;
const WORD = /[\p{L}\p{N}]/u;
const LATIN_OR_DIGIT = /[A-Za-z0-9]/;
const PARTICLE_START = /[은는이가을를의와과도에로만랑께]/;

interface Normalized {
  text: string;
  /** For every character of `text`, its index in the original string. */
  map: number[];
}

function normalizeChar(ch: string): string {
  return ch.normalize('NFKC').toLowerCase();
}

export function normalize(input: string): Normalized {
  let text = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of input) {
    if (!SKIP.test(ch)) {
      for (const n of normalizeChar(ch)) {
        if (SKIP.test(n)) continue;
        text += n;
        // one entry per UTF-16 unit, so indexes into `text` stay aligned
        for (let k = 0; k < n.length; k++) map.push(i);
      }
    }
    i += ch.length;
  }
  return { text, map };
}

function compact(name: string): string {
  return normalize(name).text;
}

/** Spellings of one name worth looking for: the name, and the name without a trailing "(…)" note or quote marks. */
export function variantsOf(name: string): string[] {
  const out = new Set<string>();
  const add = (s: string) => {
    const c = compact(s);
    if (c) out.add(c);
  };
  add(name);
  add(name.replace(/\s*[(（][^)）]*[)）]\s*$/u, ''));
  add(name.replace(/[〈〉《》「」『』"'“”‘’]/gu, ''));
  return [...out];
}

function charBefore(original: string, index: number): string {
  if (index <= 0) return '';
  const cp = original.codePointAt(index - 1);
  // step back over a surrogate pair
  if (cp !== undefined && cp >= 0xdc00 && cp <= 0xdfff && index >= 2) return original.slice(index - 2, index);
  return original.slice(index - 1, index);
}

function charAfter(original: string, index: number): string {
  if (index >= original.length) return '';
  return String.fromCodePoint(original.codePointAt(index) ?? 0);
}

function isBounded(original: string, start: number, end: number, variant: string): boolean {
  const before = charBefore(original, start);
  const after = charAfter(original, end);
  const latinName = /^[a-z0-9]+$/.test(variant);
  if (latinName) {
    return !LATIN_OR_DIGIT.test(before) && !LATIN_OR_DIGIT.test(after);
  }
  if (variant.length > 2) return true;
  if (before && WORD.test(before)) return false;
  if (!after || !WORD.test(after)) return true;
  return PARTICLE_START.test(after);
}

export function findNames(text: string, entries: readonly NameEntry[]): NameMatch[] {
  if (!text.trim() || entries.length === 0) return [];
  const norm = normalize(text);

  const candidates: (NameMatch & { length: number })[] = [];
  for (const entry of entries) {
    for (const variant of variantsOf(entry.name)) {
      let from = 0;
      for (;;) {
        const at = norm.text.indexOf(variant, from);
        if (at < 0) break;
        from = at + 1;
        const lastIdx = at + variant.length - 1;
        const start = norm.map[at];
        const lastOrig = norm.map[lastIdx];
        if (start === undefined || lastOrig === undefined) continue;
        const end = lastOrig + charAfter(text, lastOrig).length;
        if (!isBounded(text, start, end, variant)) continue;
        candidates.push({ id: entry.id, start, end, length: variant.length });
      }
    }
  }

  candidates.sort((a, b) => b.length - a.length || a.start - b.start);
  const taken: NameMatch[] = [];
  for (const c of candidates) {
    if (taken.some((t) => c.start < t.end && t.start < c.end)) continue;
    taken.push({ id: c.id, start: c.start, end: c.end });
  }
  return taken.sort((a, b) => a.start - b.start);
}

/** Distinct ids in the order they first appear in the text. */
export function matchedIds(matches: readonly NameMatch[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m.id);
  }
  return out;
}
