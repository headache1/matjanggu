/**
 * Which categories the weekly snapshot keeps.
 * Everyday consumer topics are preferred; health, money and law are never picked for the front page.
 * Pin exact keys in PINNED_KEYS once they are known; the rest is filled by PREFERRED_WORDS.
 */
export const PINNED_KEYS: string[] = [];

export const PREFERRED_WORDS: string[] = [
  '카페',
  '치킨',
  '외식',
  '피자',
  '베이커리',
  '편의점',
  '영상 스트리밍',
  '음악 스트리밍',
  '라이브 스트리밍',
  '이커머스',
  '배달',
  '여행',
  '호텔',
  '관광',
  '노트북',
  '가전',
  '스마트폰',
  '이어폰',
  '화장품',
  '운동화',
  '장난감',
  '보드게임',
  '학습',
  '외국어',
  '웹사이트 빌더',
];
