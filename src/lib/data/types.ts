import type { Surface, WeekStart } from '../domain/types';

export type DataSource = 'snapshot' | 'fixtures';

export interface Manifest {
  source: DataSource;
  /** Week of the national questions shown. */
  weekStart: WeekStart;
  /** Week of the regional questions shown, when there are any. */
  regionalWeekStart: WeekStart | null;
  methodologyVersion: string;
  generatedAt: string;
  surfaces: Surface[];
  regionalSurfaces: Surface[];
  requests: number;
  quotaCharged: number;
  endpoints: string[];
}

export interface TopicQuestion {
  slug: string;
  text: string;
}

export interface TopicCategory {
  key: string;
  nameKo: string;
  sensitive: boolean;
  questions: TopicQuestion[];
}

export interface RegionalTopic {
  leafKey: string;
  leafNameKo: string;
  questions: (TopicQuestion & { regionId: string; regionNameKo: string })[];
}

export interface Topics {
  categories: TopicCategory[];
  regional: RegionalTopic[];
}

export interface RegionEntry {
  id: string;
  slug: string;
  nameKo: string;
  level: 'sido' | 'sigungu' | 'district';
  parentId: string | null;
  aliases: string[];
  /** Leaf category keys measured in the region whose question can be read. */
  leaves: string[];
}
