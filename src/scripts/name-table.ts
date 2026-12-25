import { normalize } from '../lib/domain/matchNames';
import type { WidgetPayload } from '../lib/view/questionView';

type View = 'mine' | 'missing' | 'all';

export function mountTable(brands: WidgetPayload['brands'], toggle: (id: string, checked: boolean) => void) {
  const root = document.getElementById('comparison');
  if (!root) return null;
  const filter = root.querySelector<HTMLInputElement>('#filter')!;
  const missingHelp = root.querySelector<HTMLElement>('#missing-help')!;
  const more = root.querySelector<HTMLButtonElement>('#more-names')!;
  const views = root.querySelectorAll<HTMLButtonElement>('[data-view]');
  const byId = new Map(brands.map((b) => [b.id, b]));
  const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-brand-id]'), (row) => {
    const box = row.querySelector<HTMLInputElement>('[data-toggle]')!;
    const button = row.querySelector<HTMLButtonElement>('[aria-controls]')!;
    const detail = document.getElementById(button.getAttribute('aria-controls')!)!;
    const brand = byId.get(box.dataset.toggle!)!;
    const name = normalize(brand.name).text;
    box.hidden = button.hidden = false;
    detail.hidden = true;
    button.addEventListener('click', () => {
      detail.hidden = !detail.hidden;
      button.setAttribute('aria-expanded', String(!detail.hidden));
    });
    box.addEventListener('change', () => toggle(brand.id, box.checked));
    return { row, box, button, detail, brand, name };
  });
  let view: View = 'all';
  let limit = 10;
  let selected = new Set<string>();
  const missing = (b: (typeof brands)[number]) => b.tag === 'together' && !selected.has(b.id);
  const render = (keepRows = false) => {
    const term = normalize(filter.value).text;
    let total = 0;
    const counts = new Map<string, number>();
    for (const { row, detail, button, name, brand } of rows) {
      const match = view === 'all' ? name.includes(term) : view === 'mine' ? selected.has(brand.id) : missing(brand);
      if (match) {
        total++;
        counts.set(brand.tag, (counts.get(brand.tag) ?? 0) + 1);
      }
      if (!keepRows) row.hidden = !match || total > limit;
      detail.hidden = row.hidden || button.getAttribute('aria-expanded') !== 'true';
    }
    for (const group of root.querySelectorAll<HTMLElement>('[data-group]')) {
      group.hidden = !group.querySelector('[data-brand-id]:not([hidden])');
      group.querySelector('[data-size]')!.textContent = String(counts.get(group.dataset.group!) ?? 0);
    }
    views.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    root.querySelector<HTMLElement>('.tools')!.hidden = view !== 'all';
    root.querySelector<HTMLElement>('#spelling')!.hidden = view !== 'all';
    missingHelp.hidden = view !== 'missing' || (!total && !keepRows);
    const empty = root.querySelector<HTMLElement>('#no-rows')!;
    empty.hidden = total !== 0 || keepRows;
    empty.textContent =
      view === 'missing'
        ? '빠진 이름이 없어요.'
        : view === 'mine'
          ? '전체에서 내 답에 있는 이름을 골라 주세요.'
          : '조건에 맞는 이름이 없어요. 다른 이름으로 찾아보세요.';
    more.hidden = total <= limit;
    more.textContent = `이름 ${Math.min(30, Math.max(0, total - limit))}개 더 보기`;
  };
  const show = (next: View) => {
    view = next;
    limit = view === 'mine' ? 30 : 10;
    filter.value = '';
    render();
  };
  views.forEach((b) => b.addEventListener('click', () => show(b.dataset.view as View)));
  filter.addEventListener('input', () => {
    limit = 10;
    render();
  });
  more.addEventListener('click', () => {
    const previous = rows.filter(({ row }) => !row.hidden).length;
    limit += 30;
    render();
    rows.filter(({ row }) => !row.hidden)[previous]?.box.focus();
  });
  root.querySelector<HTMLElement>('.views')!.hidden = false;
  return {
    sync(ids: string[], example: boolean, reset: boolean) {
      selected = new Set(ids);
      const label = example ? '예시 답' : '내 답';
      root.querySelector('#pick-title')!.textContent = label;
      for (const { row, box, brand } of rows) {
        box.checked = selected.has(brand.id);
        row.dataset.mine = String(box.checked);
        box.setAttribute('aria-label', `${brand.name} ${label}에 있음`);
      }
      const labels = {
        mine: `${label} ${ids.length}`,
        missing: `빠진 이름 ${brands.filter(missing).length}`,
        all: `전체 ${brands.length}`,
      };
      for (const b of views) {
        const key = b.dataset.view as View;
        b.textContent = labels[key];
        b.hidden = !ids.length && key !== 'all' && (reset || view === 'all');
      }
      if (reset) {
        for (const { button } of rows) button.setAttribute('aria-expanded', 'false');
        if (example) rows.find(({ brand }) => selected.has(brand.id))?.button.setAttribute('aria-expanded', 'true');
        show(ids.length ? 'mine' : 'all');
      } else {
        render(true);
      }
    },
    focusFilter() {
      show('all');
      filter.focus();
    },
    jump(tag: string) {
      if (tag === 'missing') {
        show('missing');
        missingHelp.focus({ preventScroll: true });
        missingHelp.scrollIntoView({ block: 'start' });
        return;
      }
      show('mine');
      const group = root.querySelector<HTMLElement>(`[data-group="${tag}"]`)!;
      if (group.hidden) {
        // A very long answer can fill the first page with just one category.
        const before = rows.filter(({ brand }) => selected.has(brand.id)).findIndex(({ brand }) => brand.tag === tag);
        limit = Math.max(limit, before + 10);
        render();
      }
      const heading = group.querySelector<HTMLElement>('.group')!;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    },
  };
}
