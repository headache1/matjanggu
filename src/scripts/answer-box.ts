/**
 * The answer checker on a result page. Runs in the browser only:
 * the pasted text is read here and never sent anywhere.
 */
import { mountTable } from './name-table';
import { ANSWER_KEY } from '../lib/domain/queryGuard';
import { shortDate } from '../lib/domain/week';
import { findNames, matchedIds, type NameMatch } from '../lib/domain/matchNames';
import { buildVerdict, shareLine } from '../lib/domain/verdict';
import type { WidgetPayload } from '../lib/view/questionView';

const TAG_CLASS: Record<string, string> = {
  together: 'mark-together',
  split: 'mark-split',
  solo: 'mark-solo',
  thin: 'mark-thin',
};

function readPayload(): WidgetPayload | null {
  const el = document.getElementById('mj-data');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as WidgetPayload;
  } catch {
    return null;
  }
}

function renderHighlight(
  target: HTMLElement,
  text: string,
  matches: readonly NameMatch[],
  tagOf: (id: string) => string,
): void {
  target.replaceChildren();
  let at = 0;
  for (const m of matches) {
    if (m.start > at) target.append(document.createTextNode(text.slice(at, m.start)));
    const mark = document.createElement('mark');
    mark.className = TAG_CLASS[tagOf(m.id)] ?? '';
    mark.textContent = text.slice(m.start, m.end);
    target.append(mark);
    at = m.end;
  }
  if (at < text.length) target.append(document.createTextNode(text.slice(at)));
}

export function mountAnswerBox(): void {
  const data = readPayload();
  const textarea = document.getElementById('answer') as HTMLTextAreaElement | null;
  const asked = document.getElementById('asked') as HTMLSelectElement | null;
  const verdictEl = document.getElementById('verdict');
  const highlight = document.getElementById('highlight');
  const share = document.getElementById('share');
  if (!data || !textarea || !asked || !verdictEl || !highlight || !share) return;

  const brands = data.brands;
  const tagOf = (id: string) => brands.find((b) => b.id === id)?.tag ?? 'thin';
  const entries = brands.map((b) => ({ id: b.id, name: b.name }));
  /** Names picked by hand in the table, on top of the ones found in the text. */
  const picked = new Set<string>();
  const unpicked = new Set<string>();
  let fromText: string[] = [];

  // Picked names travel after "#" so the server and its cache never see them; old links used "?".
  const readSelection = (params: URLSearchParams) => {
    for (const slug of (params.get('mine') ?? '').split(',').filter(Boolean)) {
      const b = brands.find((x) => x.slug === slug);
      if (b) picked.add(b.id);
    }
    const model = params.get('ai');
    asked.value = model && data.surfaces.some((s) => s.modelId === model) ? model : '';
  };
  const params = new URLSearchParams(location.hash.slice(1));
  const legacy = new URLSearchParams(location.search);
  for (const name of ['mine', 'ai'])
    if (!params.has(name) && legacy.has(name)) params.set(name, legacy.get(name) ?? '');
  readSelection(params);

  const selected = (): string[] => {
    const ids = [...fromText.filter((id) => !unpicked.has(id))];
    for (const id of picked) if (!ids.includes(id)) ids.push(id);
    return ids;
  };

  const shareUrl = (): string => {
    const url = new URL(location.href);
    url.search = '';
    const slugs = selected()
      .map((id) => brands.find((b) => b.id === id)?.slug)
      .filter(Boolean);
    const hash = new URLSearchParams();
    if (slugs.length) hash.set('mine', slugs.join(','));
    if (asked.value) hash.set('ai', asked.value);
    url.hash = hash.size > 0 ? hash.toString() : '';
    return url.toString();
  };

  let lastLine = '';
  const checker = document.getElementById('checker')!;
  const status = document.getElementById('result-status')!;
  const carried = document.getElementById('carried')!;
  const clear = document.getElementById('clear')!;
  const manual = document.getElementById('manual-copy') as HTMLTextAreaElement;
  const stats = verdictEl.querySelectorAll<HTMLButtonElement>('[data-stat]');
  const findName = document.getElementById('find-name')!;
  const table = mountTable(brands, (id, checked) => {
    if (checked) {
      unpicked.delete(id);
      if (!fromText.includes(id)) picked.add(id);
    } else {
      picked.delete(id);
      if (fromText.includes(id)) unpicked.add(id);
    }
    const box = document.activeElement;
    const top = box?.getBoundingClientRect().top;
    mode = 'mine';
    update(false, `내 답에서 ${checked ? '선택했어요' : '뺐어요'}. 모두 ${selected().length}개`);
    // Preserve the reader's place if the summary above the table changes height.
    if (box && top !== undefined && box.matches('[data-toggle]')) {
      window.scrollBy(0, box.getBoundingClientRect().top - top);
    }
  });
  let mode: 'preview' | 'example' | 'shared' | 'mine' = 'preview';
  let matches: NameMatch[] = [];
  let timer: number | undefined;

  const update = (reset: boolean, announcement?: string) => {
    const text = textarea.value;
    if (reset) {
      matches = text.trim() ? findNames(text, entries) : [];
      fromText = matchedIds(matches);
    }
    const ids = selected();
    const touched = !!text.trim() || ids.length > 0;
    const source = data.surfaces.find((s) => s.modelId === asked.value);
    const note = document.getElementById('model-note')!;
    note.hidden = !source?.modelName;
    note.textContent = source?.modelName
      ? `${source.name} 측정 모델은 ${source.modelName}입니다. 선택한 모델에 따라 답이 달라질 수 있어요.`
      : '';
    if (!touched) mode = 'preview';
    checker.dataset.mode = mode;
    table?.sync(ids, mode === 'example', reset);
    clear.hidden = !touched && !asked.value;
    manual.hidden = true;
    manual.value = '';
    share.querySelector('.share-status')!.textContent = '';
    verdictEl.hidden = !touched;
    share.hidden = !ids.length || mode === 'example';
    findName.hidden = !table || !text.trim() || ids.length > 0 || (brands[0]?.panel ?? 0) < 3;
    document.getElementById('caution')!.hidden = !ids.length;
    const marked = matches.filter((m) => !unpicked.has(m.id));
    highlight.hidden = !marked.length;
    document.getElementById('mark-key')!.hidden = !marked.length || (brands[0]?.panel ?? 0) < 3;
    renderHighlight(highlight, text, marked, tagOf);
    if (!touched) {
      lastLine = '';
      status.textContent = announcement ?? '';
      verdictEl.querySelector('.verdict-headline')!.textContent = '';
      verdictEl.querySelector('.verdict-missing')!.textContent = '';
      document.getElementById('result-label')!.textContent = '';
      stats.forEach((b) => {
        b.querySelector('b')!.textContent = '0';
        b.querySelector('.names-readout')!.replaceChildren();
      });
      return;
    }
    const verdict = buildVerdict(ids, brands, data.surfaces, { askedModelId: asked.value });
    const comparable = ids.length > 0 && (brands[0]?.panel ?? 0) >= 3;
    document.getElementById('result-label')!.textContent =
      mode === 'example'
        ? `${source?.name} 예시 · ${shortDate(data.weekStart)}`
        : mode === 'shared' && !text.trim()
          ? '공유받은 이름을 맞춰 본 결과'
          : '내 답을 맞춰 본 결과';
    verdictEl.querySelector('.verdict-headline')!.textContent = comparable
      ? `찾은 이름 ${ids.length}개`
      : verdict.headline;
    verdictEl.querySelector<HTMLElement>('.stats')!.hidden = !comparable;
    const counts = {
      together: verdict.together.length,
      split: verdict.split.length,
      solo: verdict.solo.length,
      missing: verdict.missingTotal,
    };
    for (const button of stats) {
      const count = counts[button.dataset.stat as keyof typeof counts];
      button.querySelector('b')!.textContent = String(count);
      button.disabled = !count;
      const rows = verdict[button.dataset.stat as 'together' | 'split' | 'solo' | 'missing'];
      const list = button.querySelector('.names-readout')!;
      list.replaceChildren();
      for (const brand of rows.slice(0, 3)) {
        const row = document.createElement('span');
        row.className = 'finding-name';
        const name = document.createElement('span');
        name.textContent = brand.name;
        const counts = document.createElement('span');
        counts.className = 'counts';
        const meter = document.createElement('span');
        meter.className = 'meter';
        meter.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < brand.panel; i++) {
          const tick = document.createElement('i');
          if (i < brand.saidBy) tick.className = 'on';
          meter.append(tick);
        }
        counts.append(meter, `${brand.saidBy} / ${brand.panel}곳`);
        row.append(name, counts);
        list.append(row);
      }
      if (count > 3) list.append(`외 ${count - 3}개 더 보기`);
    }
    const line = verdictEl.querySelector<HTMLElement>('.verdict-missing')!;
    line.hidden = !verdict.missingLine;
    line.textContent = verdict.missingLine ?? '';
    status.textContent = announcement ?? [verdict.headline, verdict.missingLine].join(' ');
    lastLine = shareLine(verdict, data.questionText, data.weekStart);
  };

  stats.forEach((button) => button.addEventListener('click', () => table?.jump(button.dataset.stat!)));
  findName.addEventListener('click', () => table?.focusFilter());
  const clearSelection = () => {
    window.clearTimeout(timer);
    picked.clear();
    unpicked.clear();
    carried.hidden = true;
  };
  clear.addEventListener('click', () => {
    clearSelection();
    textarea.value = asked.value = '';
    if (params.has('mine') || params.has('ai') || location.hash.includes('mine='))
      history.replaceState(null, '', location.pathname);
    update(true, '모두 지웠어요.');
    textarea.focus();
  });
  textarea.addEventListener('input', () => {
    window.clearTimeout(timer);
    if (!textarea.value.trim()) clearSelection();
    mode = 'mine';
    carried.hidden = true;
    share.hidden = true;
    manual.hidden = true;
    timer = window.setTimeout(() => update(true), 120);
  });
  asked.addEventListener('change', () => {
    if (mode === 'example') mode = 'mine';
    update(false);
  });
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-example]')) {
    btn.addEventListener('click', () => {
      const ex = data.examples.find((e) => e.modelId === btn.dataset.example);
      if (!ex) return;
      clearSelection();
      mode = 'example';
      textarea.value = ex.names.map((n, i) => `${i + 1}. ${n}`).join('\n');
      asked.value = ex.modelId;
      update(true);
      verdictEl.scrollIntoView({ block: 'nearest' });
    });
  }

  const copyStatus = share.querySelector<HTMLElement>('.share-status')!;
  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      manual.hidden = true;
      copyStatus.textContent = done;
    } catch {
      copyStatus.textContent = '자동 복사가 안 돼요. 아래에서 직접 복사해 주세요.';
      manual.value = value;
      manual.hidden = false;
      manual.select();
    }
  };
  share
    .querySelector('[data-share="link"]')
    ?.addEventListener('click', () => void copy(shareUrl(), '링크를 복사했어요.'));
  share
    .querySelector('[data-share="text"]')
    ?.addEventListener('click', () => void copy(`${lastLine}\n${shareUrl()}`, '결과 문장을 복사했어요.'));
  const native = share.querySelector<HTMLButtonElement>('[data-share="native"]');
  if (native && typeof navigator.share === 'function') {
    native.hidden = false;
    native.addEventListener('click', () => {
      navigator.share({ title: '맞장구', text: lastLine, url: shareUrl() }).catch(() => {});
    });
  }

  window.addEventListener('hashchange', () => {
    const hash = new URLSearchParams(location.hash.slice(1));
    if (!hash.has('mine')) return;
    clearSelection();
    textarea.value = '';
    readSelection(hash);
    mode = 'shared';
    update(true);
  });
  try {
    const pending = sessionStorage.getItem(ANSWER_KEY);
    if (pending && !params.has('mine')) {
      sessionStorage.removeItem(ANSWER_KEY);
      textarea.value = pending;
      carried.hidden = false;
    }
  } catch {
    /* The tab may disallow storage. Direct paste still works. */
  }
  if (picked.size) mode = 'shared';
  else if (textarea.value) mode = 'mine';
  update(true);
}
