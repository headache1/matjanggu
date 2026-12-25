import type { Surface } from '../domain/types';

const services = [
  { id: /^openai\//, name: 'ChatGPT', model: true },
  { id: /^serpapi\/naver-ai-overview$/, name: '네이버 AI 브리핑' },
  { id: /^anthropic\//, name: 'Claude', model: true },
  { id: /^google\/gemini/, name: 'Gemini', model: true },
  { id: /^serpapi\/google-ai-overview$/, name: '구글 AI 개요' },
  { id: /^serpapi\/naver-ai-mode$/, name: '네이버 AI탭' },
];

export function displaySurfaces(surfaces: readonly Surface[]) {
  return surfaces
    .map((s) => {
      const service = services.find((x) => x.id.test(s.modelId));
      const name = service?.name ?? s.name;
      const order = services.findIndex((x) => x.name === name);
      return {
        ...s,
        name,
        order: order < 0 ? services.length : order,
        shortName: name === '네이버 AI 브리핑' ? '네이버 브리핑' : name,
        modelName: service?.model && s.name !== name ? s.name : null,
      };
    })
    .sort((a, b) => a.order - b.order);
}
export type DisplaySurface = ReturnType<typeof displaySurfaces>[number];
