/** Korean particles that depend on whether the word ends in a final consonant. */

const DIGIT_HAS_FINAL: Record<string, boolean> = {
  '0': true, '1': true, '2': false, '3': true, '4': false,
  '5': false, '6': true, '7': true, '8': true, '9': false,
};

/** true / false when known, null when the last character gives no hint (e.g. a symbol). */
export function hasFinalConsonant(word: string): boolean | null {
  const trimmed = word.replace(/[\s)\]）】》〉」』"'”’.!?]+$/u, '');
  const last = trimmed.at(-1);
  if (!last) return null;
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (last in DIGIT_HAS_FINAL) return DIGIT_HAS_FINAL[last] ?? null;
  if (/[a-z]/i.test(last)) return /[lmnr]/i.test(last) || /(?:ck|ng|ob|ab|et|at|ot|it|ut)$/i.test(trimmed);
  return null;
}

type Pair = readonly [withFinal: string, withoutFinal: string];

const PAIRS = {
  은: ['은', '는'],
  이: ['이', '가'],
  을: ['을', '를'],
  과: ['과', '와'],
} as const satisfies Record<string, Pair>;

export function josa(word: string, kind: keyof typeof PAIRS): string {
  const [withFinal, withoutFinal] = PAIRS[kind];
  const final = hasFinalConsonant(word);
  if (final === null) return `${word}${withFinal}(${withoutFinal})`;
  return word + (final ? withFinal : withoutFinal);
}
