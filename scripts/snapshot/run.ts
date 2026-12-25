/**
 * Weekly snapshot: npm run snapshot            (real data, needs GENRANK_API_KEY)
 *                  npm run snapshot:fixtures   (made-up data for development, no key)
 * Options: --force  collect even when the stored weeks are already the latest ones
 *
 * Writes to a temporary folder first and swaps it in only when every check passes,
 * so a failed run leaves the previous snapshot in place.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GenRankClient } from '../../src/lib/genrank/client';
import { GenRankError } from '../../src/lib/genrank/errors';
import { createFakeFetch } from '../../src/lib/fixtures/fakeApi';
import { collect, type Snapshot } from './collect';
import { budget, choosePlan, CONTEST_PLAN, isCollectionDay } from './plan';
import { latestCompletedWeek } from './select';

const args = new Set(process.argv.slice(2));
const fixtures = args.has('--fixtures');
const force = args.has('--force');
const root = resolve(import.meta.dirname, '../..');
const outDir = join(root, 'data', fixtures ? 'fixtures' : 'snapshot');

function loadDotEnv(): void {
  for (const name of ['.env.local', '.env']) {
    const file = join(root, name);
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

function writeSnapshot(s: Snapshot, dir: string): void {
  const tmp = `${dir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(join(tmp, 'categories'), { recursive: true });
  mkdirSync(join(tmp, 'questions'), { recursive: true });
  const put = (rel: string, value: unknown) => writeFileSync(join(tmp, rel), JSON.stringify(value, null, 1) + '\n', 'utf8');
  put('manifest.json', s.manifest);
  put('topics.json', s.topics);
  put('regions.json', s.regions);
  for (const c of s.categories) put(join('categories', `${c.key}.json`), c);
  for (const q of s.questions) put(join('questions', `${q.question.slug}.json`), q);
  // Move the old snapshot aside before swapping, and put it back if the swap fails
  // (on Windows a running dev server can hold the folder open).
  const old = `${dir}.old`;
  rmSync(old, { recursive: true, force: true });
  const hadOld = existsSync(dir);
  if (hadOld) renameSync(dir, old);
  try {
    renameSync(tmp, dir);
  } catch (err) {
    if (hadOld) renameSync(old, dir);
    throw err;
  }
  rmSync(old, { recursive: true, force: true });
}

function storedWeeks(dir: string): { national: string | null; regional: string | null } {
  const file = join(dir, 'manifest.json');
  if (!existsSync(file)) return { national: null, regional: null };
  try {
    const m = JSON.parse(readFileSync(file, 'utf8')) as { weekStart?: string; regionalWeekStart?: string | null };
    return { national: m.weekStart ?? null, regional: m.regionalWeekStart ?? null };
  } catch {
    return { national: null, regional: null };
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const log = (msg: string) => console.log(`[snapshot] ${msg}`);

  if (!fixtures && !isCollectionDay(new Date()) && !force) {
    log('Sunday in Korea: the week is still being measured. Skipping.');
    return;
  }

  const key = fixtures ? 'example-key' : (process.env.GENRANK_API_KEY ?? '');
  if (!key) {
    console.error('[snapshot] GENRANK_API_KEY is not set. Put it in .env.local (see .env.example) or run npm run snapshot:fixtures.');
    process.exitCode = 1;
    return;
  }

  const probe = new GenRankClient({ apiKey: key, fetch: fixtures ? createFakeFetch() : undefined });
  const latest = latestCompletedWeek((await probe.runs('national')).runs);
  const latestRegional = latestCompletedWeek((await probe.runs('regional')).runs);
  const stored = storedWeeks(outDir);
  const regionalCurrent = latestRegional === null || stored.regional === latestRegional;
  if (!force && latest && stored.national === latest && regionalCurrent) {
    log(`Week ${latest} is already stored. Nothing to do.`);
    return;
  }

  const plan = fixtures ? CONTEST_PLAN : choosePlan(probe.quota.dayLimit);
  const b = budget(plan);
  log(`plan "${plan.name}": up to ${b.requests} requests, about ${b.quota} of the daily quota`);
  if (!fixtures && probe.quota.dayRemaining !== null && probe.quota.dayRemaining < b.quota + 10) {
    console.error(`[snapshot] Only ${probe.quota.dayRemaining} requests left today; the plan needs about ${b.quota}. Try again tomorrow.`);
    process.exitCode = 1;
    return;
  }

  const client = new GenRankClient({
    apiKey: key,
    fetch: fixtures ? createFakeFetch() : undefined,
    minIntervalMs: fixtures ? 0 : plan.intervalMs,
    maxRetryWaitMs: 65_000,
    maxRetries: 3,
    timeoutMs: 30_000,
  });
  const snapshot = await collect(client, {
    plan,
    source: fixtures ? 'fixtures' : 'snapshot',
    log,
    now: fixtures ? () => new Date('2026-12-14T00:00:00Z') : undefined,
  });
  writeSnapshot(snapshot, outDir);
  log(
    `wrote ${snapshot.questions.length} questions, ${snapshot.categories.length} categories for week ${snapshot.manifest.weekStart} ` +
      `(${snapshot.manifest.requests} requests) → ${outDir}`,
  );
}

main().catch((err: unknown) => {
  const msg = err instanceof GenRankError ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
  console.error(`[snapshot] failed, previous snapshot kept. ${msg}`);
  process.exitCode = 1;
});
