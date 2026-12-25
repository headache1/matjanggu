import type { AgreementTag } from '../domain/types';

export const TAG_LABEL: Record<AgreementTag, string> = {
  together: '함께 말함',
  split: '엇갈림',
  solo: '한 곳만',
  thin: '기록 적음',
};

export const TAG_HELP: Record<AgreementTag, string> = {
  together: 'AI 여러 곳(3분의 2 이상)이 최근 4주 안에 한 번 이상 말한 이름',
  split: '일부 AI만 말한 이름',
  solo: 'AI 한 곳만 말한 이름',
  thin: '측정된 AI가 적어 맞춰 볼 수 없음',
};
