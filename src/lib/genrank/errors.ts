export type GenRankErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNKNOWN_REGION'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'WEEK_NOT_MEASURED'
  | 'GONE'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'INTERNAL_ERROR'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'NO_KEY'
  | 'RESERVE_REACHED'
  | 'BAD_RESPONSE';

/** An error from the GenRank.com API or from calling it. Never carries the key. */
export class GenRankError extends Error {
  readonly code: GenRankErrorCode;
  readonly status: number | null;
  readonly retryAfter: number | null;

  constructor(code: GenRankErrorCode, message: string, status: number | null = null, retryAfter: number | null = null) {
    super(message);
    this.name = 'GenRankError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const KNOWN: ReadonlySet<string> = new Set<GenRankErrorCode>([
  'VALIDATION_ERROR',
  'UNKNOWN_REGION',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'WEEK_NOT_MEASURED',
  'GONE',
  'RATE_LIMITED',
  'QUOTA_EXCEEDED',
  'INTERNAL_ERROR',
  'UNAVAILABLE',
]);

export function toErrorCode(code: string | undefined, status: number): GenRankErrorCode {
  if (code && KNOWN.has(code)) return code as GenRankErrorCode;
  if (status === 404) return 'NOT_FOUND';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'UNAVAILABLE';
  return 'BAD_RESPONSE';
}
