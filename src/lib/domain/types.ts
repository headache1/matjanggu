/** Sunday (KST) that starts a GenRank.com week, kept as the 'YYYY-MM-DD' string it arrives as. */
export type WeekStart = string;

export type SourceType = 'portal' | 'social' | 'community' | 'directory' | 'shopping' | 'media' | 'reference' | 'public' | 'other';

export interface Surface {
  modelId: string;
  name: string;
  weight: number;
}

export interface EntityRef {
  id: string;
  slug: string;
  name: string;
}

/** One entity on one AI surface over the four-week window (cells_4w.cells[]). */
export interface Cell {
  entityId: string;
  modelId: string;
  trials: number;
  mentions: number;
  meanRank: number | null;
  cited: number | null;
}

export interface Citation {
  url: string;
  domain: string;
  title: string | null;
  type: SourceType | null;
}

export interface AnswerThisWeek {
  modelId: string;
  status: 'ok' | 'empty' | 'failed';
  entities: { id: string; name: string; rank: number | null }[];
  citations: Citation[];
}

export interface HistoryPoint {
  weekStart: WeekStart;
  entityId: string;
  modelId: string | null;
  mentioned: boolean;
}

/** What the app keeps of one question: reduced from /questions/{slug}/results and /history. */
export interface QuestionRecord {
  question: {
    slug: string;
    text: string;
    intent: string | null;
    regionId: string | null;
    categoryKeys: string[];
    status: 'active' | 'retired';
    replacedBy: string | null;
  };
  weekStart: WeekStart;
  methodologyVersion: string;
  window: { fromWeek: WeekStart; toWeek: WeekStart };
  surfaces: Surface[];
  entities: EntityRef[];
  cells: Cell[];
  answersThisWeek: AnswerThisWeek[];
  history: HistoryPoint[] | null;
}

export interface RankingRow {
  id: string;
  slug: string;
  name: string;
  rank: number;
  previousRank: number | null;
}

export interface TypeByModel {
  modelId: string;
  responses: number;
  answers: number;
}

/** What the app keeps of one category: reduced from /rankings and /citations. */
export interface CategoryRecord {
  key: string;
  nameKo: string;
  rankings: {
    weekStart: WeekStart;
    previousWeek: WeekStart | null;
    methodologyVersion: string;
    total: number;
    rows: RankingRow[];
  } | null;
  citations: {
    weekStart: WeekStart | null;
    types: { type: SourceType; byModel: TypeByModel[] }[];
    domains: { domain: string; type: SourceType; responses: number }[];
  } | null;
}

/** The app's own grouping, computed from counts. Not a GenRank.com figure. */
export type AgreementTag = 'together' | 'split' | 'solo' | 'thin';

export interface BrandRow extends EntityRef {
  cells: Cell[];
  /** AI surfaces that named the brand at least once in the window. */
  saidBy: number;
  /** AI surfaces measured on this question in the window (trials > 0). */
  panel: number;
  totalMentions: number;
  totalTrials: number;
  tag: AgreementTag;
  /** For a 'solo' brand: the one surface that named it. */
  onlyModelId: string | null;
  bestMeanRank: number | null;
}
