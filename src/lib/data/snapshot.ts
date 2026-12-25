/**
 * The stored weekly slice the pages are built from.
 * data/snapshot holds real GenRank.com data; data/fixtures holds made-up data for development.
 * Files are bundled at build time, so server functions read them without touching the disk.
 */
import type { CategoryRecord, QuestionRecord } from '../domain/types';
import type { DataSource, Manifest, RegionEntry, Topics } from './types';

interface Bundle {
  manifest: Manifest;
  topics: Topics;
  regions: RegionEntry[];
  categories: Map<string, CategoryRecord>;
  questions: Map<string, QuestionRecord>;
}

const realFiles = import.meta.glob<unknown>('/data/snapshot/**/*.json', { eager: true, import: 'default' });
const fixtureFiles = import.meta.glob<unknown>('/data/fixtures/**/*.json', { eager: true, import: 'default' });

function toBundle(files: Record<string, unknown>, dir: string): Bundle | null {
  const manifest = files[`${dir}/manifest.json`] as Manifest | undefined;
  if (!manifest) return null;
  const categories = new Map<string, CategoryRecord>();
  const questions = new Map<string, QuestionRecord>();
  for (const [path, value] of Object.entries(files)) {
    if (path.startsWith(`${dir}/categories/`)) {
      const c = value as CategoryRecord;
      categories.set(c.key, c);
    } else if (path.startsWith(`${dir}/questions/`)) {
      const q = value as QuestionRecord;
      questions.set(q.question.slug, q);
    }
  }
  return {
    manifest,
    topics: (files[`${dir}/topics.json`] as Topics | undefined) ?? { categories: [], regional: [] },
    regions: (files[`${dir}/regions.json`] as RegionEntry[] | undefined) ?? [],
    categories,
    questions,
  };
}

function resolveSource(): DataSource {
  const requested = process.env.DATA_SOURCE;
  if (requested === 'fixtures' || requested === 'snapshot') return requested;
  return Object.keys(realFiles).some((p) => p.endsWith('/manifest.json')) ? 'snapshot' : 'fixtures';
}

let cached: Bundle | null = null;

export function loadSnapshot(): Bundle {
  if (cached) return cached;
  const source = resolveSource();
  const bundle = source === 'snapshot' ? toBundle(realFiles, '/data/snapshot') : toBundle(fixtureFiles, '/data/fixtures');
  if (!bundle) {
    throw new Error(
      source === 'snapshot'
        ? 'data/snapshot is empty. Run `npm run snapshot` with GENRANK_API_KEY set.'
        : 'data/fixtures is empty. Run `npm run snapshot:fixtures`.',
    );
  }
  if (bundle.manifest.source === 'fixtures' && process.env.VERCEL_ENV === 'production') {
    throw new Error('Refusing to publish made-up data: run `npm run snapshot` and commit data/snapshot first.');
  }
  cached = bundle;
  return bundle;
}

export function isExampleData(): boolean {
  return loadSnapshot().manifest.source === 'fixtures';
}

export function storedQuestion(slug: string): QuestionRecord | null {
  return loadSnapshot().questions.get(slug) ?? null;
}

export function storedCategory(key: string): CategoryRecord | null {
  return loadSnapshot().categories.get(key) ?? null;
}
