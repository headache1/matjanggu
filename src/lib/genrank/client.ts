/**
 * The only module that talks to the GenRank.com API.
 * Server-side only: the API has no CORS headers and the key must never reach a browser.
 */
import type { z } from 'zod';
import { GenRankError, toErrorCode } from './errors';
import {
  bulkResultsResponse,
  categoriesResponse,
  categoryCitationsResponse,
  categoryQuestionsResponse,
  categoryRankingsResponse,
  errorBody,
  methodologyResponse,
  modelsResponse,
  questionHistoryResponse,
  questionResultsResponse,
  regionsResponse,
  runsResponse,
} from './schemas';

export const API_BASE = 'https://www.genrank.com/api/v2';

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

export interface Quota {
  minuteRemaining: number | null;
  dayLimit: number | null;
  dayRemaining: number | null;
  monthRemaining: number | null;
}

export interface CallRecord {
  path: string;
  status: number;
  stale: string | null;
}

export interface ClientOptions {
  apiKey: string;
  language?: 'ko' | 'en';
  fetch?: FetchLike;
  /** Minimum gap between two requests, in ms. */
  minIntervalMs?: number;
  /** Longest wait honoured for a RATE_LIMITED retry, in ms. */
  maxRetryWaitMs?: number;
  /** How many times a RATE_LIMITED request is tried again (default 1). */
  maxRetries?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

type Query = Record<string, string | number | undefined | readonly string[]>;

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function readInt(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export class GenRankClient {
  private readonly key: string;
  private readonly language: 'ko' | 'en';
  private readonly fetchImpl: FetchLike;
  private readonly minIntervalMs: number;
  private readonly maxRetryWaitMs: number;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private lastRequestAt = 0;

  /** Quota headers of the last answered request. */
  quota: Quota = { minuteRemaining: null, dayLimit: null, dayRemaining: null, monthRemaining: null };
  /** Every request made, in order, for the snapshot manifest. */
  readonly calls: CallRecord[] = [];

  constructor(opts: ClientOptions) {
    if (!opts.apiKey) throw new GenRankError('NO_KEY', 'GENRANK_API_KEY is not set');
    this.key = opts.apiKey;
    this.language = opts.language ?? 'ko';
    this.fetchImpl = opts.fetch ?? ((url, init) => fetch(url, init));
    this.minIntervalMs = opts.minIntervalMs ?? 0;
    this.maxRetryWaitMs = opts.maxRetryWaitMs ?? 3_000;
    this.maxRetries = opts.maxRetries ?? 1;
    this.timeoutMs = opts.timeoutMs ?? 8_000;
    this.sleep = opts.sleep ?? defaultSleep;
    this.now = opts.now ?? Date.now;
  }

  buildUrl(path: string, query: Query = {}): string {
    const url = new URL(API_BASE + path);
    url.searchParams.set('language', this.language);
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) for (const item of v) url.searchParams.append(k, item);
      else url.searchParams.set(k, String(v));
    }
    return url.toString();
  }

  private async send(path: string, query: Query): Promise<{ body: unknown; stale: string | null }> {
    const wait = this.lastRequestAt + this.minIntervalMs - this.now();
    if (wait > 0) await this.sleep(wait);

    for (let attempt = 0; ; attempt++) {
      this.lastRequestAt = this.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let res: Response;
      try {
        res = await this.fetchImpl(this.buildUrl(path, query), {
          headers: { Authorization: `Bearer ${this.key}`, Accept: 'application/json' },
          signal: controller.signal,
        });
      } catch (err) {
        const aborted = err instanceof Error && err.name === 'AbortError';
        throw new GenRankError(aborted ? 'TIMEOUT' : 'UNAVAILABLE', aborted ? 'GenRank.com did not answer in time' : 'GenRank.com could not be reached');
      } finally {
        clearTimeout(timer);
      }

      this.readQuota(res.headers);
      const stale = res.headers.get('X-GenRank-Stale');
      this.calls.push({ path, status: res.status, stale });

      if (res.ok) {
        let body: unknown;
        try {
          body = await res.json();
        } catch {
          throw new GenRankError('BAD_RESPONSE', `Unreadable response for ${path}`, res.status);
        }
        return { body, stale };
      }

      let code: string | undefined;
      let message = `HTTP ${res.status} for ${path}`;
      try {
        const parsed = errorBody.safeParse(await res.json());
        if (parsed.success) {
          code = parsed.data.code;
          message = parsed.data.error;
        }
      } catch {
        // body was not JSON; keep the generic message
      }
      const retryAfter = readInt(res.headers, 'Retry-After');
      const errCode = toErrorCode(code, res.status);
      const waitMs = (retryAfter ?? 1) * 1000;
      if (errCode === 'RATE_LIMITED' && attempt < this.maxRetries && waitMs <= this.maxRetryWaitMs) {
        await this.sleep(waitMs);
        continue;
      }
      throw new GenRankError(errCode, message, res.status, retryAfter);
    }
  }

  private readQuota(h: Headers): void {
    this.quota = {
      minuteRemaining: readInt(h, 'X-RateLimit-Remaining'),
      dayLimit: readInt(h, 'X-Quota-Limit'),
      dayRemaining: readInt(h, 'X-Quota-Remaining'),
      monthRemaining: readInt(h, 'X-Quota-Month-Remaining'),
    };
  }

  private async get<S extends z.ZodType>(schema: S, path: string, query: Query = {}): Promise<z.infer<S> & { stale: string | null }> {
    const { body, stale } = await this.send(path, query);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue && issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
      throw new GenRankError('BAD_RESPONSE', `Unexpected response shape for ${path}${where}: ${issue?.message ?? ''}`);
    }
    return Object.assign(parsed.data as object, { stale }) as z.infer<S> & { stale: string | null };
  }

  models(scope: 'national' | 'regional' = 'national') {
    return this.get(modelsResponse, '/models', { scope });
  }
  runs(scope: 'national' | 'regional' = 'national', weeks = 4) {
    return this.get(runsResponse, '/runs', { scope, weeks });
  }
  methodology() {
    return this.get(methodologyResponse, '/methodology');
  }
  regions() {
    return this.get(regionsResponse, '/regions');
  }
  categories(q?: string, limit?: number) {
    return this.get(categoriesResponse, '/categories', { q, limit });
  }
  categoryQuestions(key: string, opts: { regionId?: string; limit?: number } = {}) {
    return this.get(categoryQuestionsResponse, `/categories/${encodeURIComponent(key)}/questions`, {
      region_id: opts.regionId,
      limit: opts.limit,
    });
  }
  categoryCitations(key: string, opts: { limit?: number; urls?: number } = {}) {
    return this.get(categoryCitationsResponse, `/categories/${encodeURIComponent(key)}/citations`, opts);
  }
  categoryRankings(key: string, opts: { limit?: number } = {}) {
    return this.get(categoryRankingsResponse, `/categories/${encodeURIComponent(key)}/rankings`, opts);
  }
  questionResults(slug: string, regionId?: string | null) {
    return this.get(questionResultsResponse, `/questions/${encodeURIComponent(slug)}/results`, { region_id: regionId ?? undefined });
  }
  bulkResults(slugs: readonly string[], regionId?: string) {
    return this.get(bulkResultsResponse, '/questions/results', { slugs: slugs.join(','), region_id: regionId });
  }
  questionHistory(slug: string, weeks = 8, regionId?: string | null) {
    return this.get(questionHistoryResponse, `/questions/${encodeURIComponent(slug)}/history`, { weeks, region_id: regionId ?? undefined });
  }
}
