export const MAX_QUESTION = 60;
export const ANSWER_KEY = 'mj-answer';

export function looksLikeAnswer(raw: string): boolean {
  const text = raw.trim();
  return (
    raw.length > MAX_QUESTION ||
    /[\r\n\u2028\u2029]/.test(raw) ||
    (text.match(/(?:^|[\s,])(?:\d{1,2}[.)](?!\d)|[-•*](?=\s)|[①-⑳])/gu) ?? []).length >= 2
  );
}
