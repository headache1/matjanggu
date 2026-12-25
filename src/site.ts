/** Site-wide settings. */

export const SITE_NAME = '맞장구';
export const GENRANK_URL = 'https://www.genrank.com/ko-kr';

/** The public repository, read from the Vercel build environment when it is there. */
export function repoUrl(): string | null {
  const explicit = process.env.PUBLIC_REPO_URL;
  if (explicit) return explicit;
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  return owner && slug ? `https://github.com/${owner}/${slug}` : null;
}

/** Link to a question on GenRank.com, where the full AI answers can be read (regional questions too). */
export function genrankQuestionUrl(slug: string): string {
  return `${GENRANK_URL}/q/${encodeURIComponent(slug)}`;
}

export function genrankCategoryUrl(key: string): string {
  return `${GENRANK_URL}/c/${encodeURIComponent(key)}`;
}

export function genrankEntityUrl(slug: string): string {
  return `${GENRANK_URL}/e/${encodeURIComponent(slug)}`;
}
