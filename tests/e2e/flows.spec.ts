import { expect, test, type Page } from '@playwright/test';

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('front page says what the service does and where the numbers come from', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('다른 AI도 말할까요');
  await expect(page.getByText('예시 데이터 — 실제 GenRank.com 수치가 아닙니다').first()).toBeVisible();
  await expect(page.locator('.demo')).toContainText('최근 4주');
  await expect(page.locator('.demo')).toContainText('4번씩');
  await expect(page.getByRole('link', { name: /“.+”/ }).first()).toBeVisible();
  await noHorizontalScroll(page);
});

test('example answer → names marked, verdict and share link', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  await page.getByRole('button', { name: 'ChatGPT', exact: true }).click();
  await expect(page.locator('#answer')).not.toHaveValue('');
  await expect(page.locator('#verdict .verdict-headline')).toContainText('찾은 이름');
  await expect(page.locator('#highlight mark').first()).toBeVisible();
  await expect(page.locator('[data-brand-id][data-mine="true"]').first()).toBeVisible();
  await expect(page.locator('#share')).toBeHidden();
  await expect(page.locator('#checker')).toHaveAttribute('data-mode', 'example');
  await page.locator('#answer').fill('예시커피숲');
  await expect(page.locator('#checker')).toHaveAttribute('data-mode', 'mine');
  await expect(page.locator('#share')).toBeVisible();
  await noHorizontalScroll(page);
});

test('typed answer is matched in the browser', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  await page.locator('#answer').fill('1. 예시커피숲 — 콘센트가 많아요\n2. 어딘가 모르는 카페');
  await expect(page.locator('#verdict .verdict-headline')).toContainText('찾은 이름 1개');
  await expect(page.locator('#highlight mark')).toHaveCount(1);
});

test('nothing found → the person is told and can pick by hand', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  await page.locator('#answer').fill('전혀 다른 이야기');
  await expect(page.locator('#verdict')).toContainText('찾지 못했어요');
  await page.getByRole('button', { name: '이름으로 찾기' }).click();
  await expect(page.locator('#filter')).toBeFocused();
  await page.locator('#filter').fill('숲');
  await page.locator('[data-toggle]').first().click();
  await expect(page.locator('#find-name')).toBeHidden();
  await expect(page.locator('#verdict .verdict-headline')).toContainText('찾은 이름 1개');
  await expect(page.locator('[data-toggle]').first()).toBeChecked();
});

test('a shared link restores the picked names', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace?mine=example-cafe-1,example-cafe-9&ai=example/chatgpt');
  await expect(page.locator('[data-brand-id][data-mine="true"]')).toHaveCount(2);
  await expect(page.locator('#asked')).toHaveValue('example/chatgpt');
  await expect(page.locator('#result-label')).toHaveText('공유받은 이름을 맞춰 본 결과');
  await page.locator('#answer').fill('예시커피숲');
  await expect(page.locator('#result-label')).toHaveText('내 답을 맞춰 본 결과');
});

test('a shared link keeps the picked names after "#", away from the server', async ({ page, context }) => {
  await page.goto('/q/example-cafe-workspace#mine=example-cafe-1&ai=example/chatgpt');
  await expect(page.locator('[data-brand-id][data-mine="true"]')).toHaveCount(1);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.locator('[data-share="link"]').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (copied !== null) {
    expect(copied).toContain('#mine=example-cafe-1');
    expect(copied).not.toContain('?mine');
  }
});

test('clearing the answer brings the page back to its first state', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  const first = await page.locator('#verdict').textContent();
  await page.locator('#answer').fill('1. 예시커피숲');
  await expect(page.locator('#share')).toBeVisible();
  await page.locator('#answer').fill('');
  await expect(page.locator('#share')).toBeHidden();
  await expect(page.locator('#verdict')).toHaveText(first ?? '');
});

test('search finds the regional question when a place is named', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('AI에게 뭐라고 물었나요?').fill('강남 카페 추천');
  await page.getByRole('button', { name: '질문 찾기' }).click();
  await expect(page).toHaveURL(/\/find\?q=/);
  await page
    .getByRole('link', { name: /강남 카페/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('강남');
  await expect(page.getByRole('heading', { name: '다른 지역에서는' })).toBeVisible();
});

test('a question outside the stored slice is read live', async ({ page }) => {
  await page.goto('/live/example-dental-implant');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('임플란트');
  await expect(page.getByText('건강·돈·법과 관련된 결정의 근거로 쓰지 마세요')).toBeVisible();
});

test('an unknown question shows a way forward', async ({ page }) => {
  const res = await page.goto('/live/no-such-question');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('기록에 없어요');
  await expect(page.locator('.state-suggest a').first()).toBeVisible();
});

test('buttons and links on a result page are large enough to tap', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 360, height: 760 } : { width: 1280, height: 800 });
  await page.goto('/q/example-cafe-workspace');
  const small = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'main button, main .btn, main .chip, main [data-toggle], main .detail a, main .page-title',
      ),
    ]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ text: el.textContent?.trim(), h: el.getBoundingClientRect().height }))
      .filter((x) => x.h < 44),
  );
  expect(small).toEqual([]);
  await noHorizontalScroll(page);
});

test('pasted answers never become search requests and transfer once inside the tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const searches: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/find') searches.push(r.url());
  });
  await page.goto('/');
  const q = page.locator('#q');
  const raw = '예시커피숲\n' + '긴 추천글 '.repeat(15);
  await page.evaluate((value) => navigator.clipboard.writeText(value), raw);
  await q.focus();
  await q.press('Control+v');
  await expect(page.locator('#search-status')).toContainText('보내지 않았어요');
  await expect(q).toHaveValue('');
  await page.getByRole('button', { name: '질문 찾기' }).click();
  expect(searches).toHaveLength(0);
  expect(page.url()).not.toContain('?');
  await q.fill('노트북 하기 좋은 카페');
  await q.press('Enter');
  await page.locator('a[href="/q/example-cafe-workspace"]').first().click();
  await expect(page.locator('#answer')).toHaveValue(raw);
  expect(await page.evaluate(() => sessionStorage.getItem('mj-answer'))).toBeNull();
  expect(searches).toHaveLength(1);
  expect(decodeURIComponent(searches[0]!)).not.toContain('예시커피숲');
});

test('drop, direct submit and direct URL have independent guards', async ({ page }) => {
  await page.goto('/');
  const q = page.locator('#q');
  await q.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '1. 첫째 2. 둘째');
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }));
  });
  await expect(page.locator('#search-status')).toContainText('보내지 않았어요');
  await page.locator('#discard').click();
  await q.evaluate((el: HTMLInputElement) => {
    el.value = '가'.repeat(70);
    el.form!.requestSubmit();
  });
  await expect(q).toHaveValue('');
  expect(page.url()).not.toContain('/find');
  const secret = '고유한테스트문구';
  const response = await page.goto('/find?q=' + encodeURIComponent(secret + '\n다음 줄'));
  expect(response?.headers()['cache-control']).toContain('no-store');
  expect(response?.headers()['cdn-cache-control']).toBeUndefined();
  const html = await response!.text();
  expect(html).not.toContain(secret);
  expect(html).not.toContain(encodeURIComponent(secret));
  await expect(page).toHaveURL(/\/find$/);
  await expect(page.locator('.notice')).toContainText('검색하지 않았어요');
});

test('keys toggle a matched row without moving focus or immediately removing the row', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  await page.locator('#answer').fill('예시커피숲, 예시커피하늘');
  const mine = page.locator('[data-view="mine"]');
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  const row = page.locator('.item[data-brand-id]:visible').first();
  const box = row.locator('[data-toggle]');
  await box.focus();
  await box.press('Space');
  await expect(box).not.toBeChecked();
  await expect(box).toBeFocused();
  await expect(mine).toHaveText('내 답 1');
  await page.keyboard.press('Tab');
  const detail = row.locator('button');
  await expect(detail).toBeFocused();
  await detail.press('Enter');
  await expect(detail).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.detail:visible')).toContainText('이번 주');
  await expect(row.locator('td.ai').first()).toContainText('ChatGPT,');
  await page.locator('#answer').fill('예시커피숲, 예시커피하늘!');
  await expect(mine).toHaveText('내 답 1');
  await page.locator('#clear').click();
  await expect(page.locator('#checker')).toHaveAttribute('data-mode', 'preview');
  await noHorizontalScroll(page);
});

test('copy fallback contains context and no pasted text', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/q/example-cafe-workspace');
  await page.selectOption('#asked', 'example/chatgpt');
  await page.locator('#answer').fill('예시커피숲, 원문전용내용');
  await page.locator('[data-share="text"]').click();
  const fallback = await page.locator('#manual-copy').inputValue();
  expect(fallback).toContain('최근 4주');
  expect(fallback).toContain('출처: GenRank.com · 측정 주');
  expect(fallback).toContain('ai=example%2Fchatgpt');
  expect(fallback).not.toContain('원문전용내용');
});

test('a search with no match and a one-letter query both offer a next step', async ({ page }) => {
  await page.goto('/find?q=Z');
  await expect(page.getByText('두 글자 이상 적어 주세요.')).toBeVisible();
  await page.goto('/find?q=zzzzzz');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('찾지 못했어요');
  await expect(page.locator('.candidate').first()).toBeVisible();
});

test('a second share link can open on the same question without a reload', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace#mine=example-cafe-1&ai=example/chatgpt');
  await expect(page.locator('#asked')).toHaveValue('example/chatgpt');
  await page.goto('/q/example-cafe-workspace#mine=example-cafe-2&ai=example/gemini');
  await expect(page.locator('#asked')).toHaveValue('example/gemini');
  await expect(page.locator('[data-mine="true"] .name')).toContainText('바다');
  await expect(page.locator('#result-label')).toHaveText('공유받은 이름을 맞춰 본 결과');
  await page.locator('[data-mine="true"] [data-toggle]').uncheck();
  await expect(page.locator('#verdict')).toBeHidden();
});

test('a missing name can be corrected from the counts or the table', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  await page.locator('#answer').fill('예시커피숲, 예시커피 바닷가');
  const missing = page.locator('[data-stat="missing"]');
  const help = page.locator('#missing-help');
  await expect(page.locator('.verdict-missing')).toContainText('이 답에서 찾지 못한 이름');
  await expect(missing).toContainText('답에서 못 찾음');
  await expect(missing.locator('b')).toHaveText('3');
  await expect(missing.locator('.finding-name')).toHaveCount(3);
  await expect(missing.locator('.names-readout')).toContainText('예시커피 바다');
  for (const row of await missing.locator('.finding-name').all()) {
    const saidBy = await row.locator('.on').count();
    const panel = await row.locator('.meter i').count();
    expect(panel).toBeGreaterThan(0);
    await expect(row.locator('.counts')).toHaveText(`${saidBy} / ${panel}곳`);
  }
  await expect(help).toBeHidden();
  await missing.click();
  await expect(help).toBeFocused();
  await expect(help).toBeInViewport({ ratio: 1 });
  await expect(help).toContainText('체크해 주세요');
  await page.getByRole('checkbox', { name: /예시커피 바다/ }).check();
  await expect(missing.locator('b')).toHaveText('2');
  await expect(missing.locator('.names-readout')).not.toContainText('예시커피 바다');
  await expect(page.locator('.verdict-missing')).not.toContainText('예시커피 바다');
  await expect(page.locator('[data-view="mine"]')).toHaveText('내 답 2');
  await page.locator('[data-view="all"]').click();
  await expect(help).toBeHidden();
  await expect(page.locator('#spelling')).toBeVisible();
  await page.locator('[data-view="missing"]').click();
  await expect(help).toBeVisible();
  await noHorizontalScroll(page);
});

test('compact lists stay inside the tab and direct URLs are redacted by the server', async ({ page }) => {
  const lists = ['1.경주 2.전주 3.부산', '① 경주 ② 전주'];
  const searches: string[] = [];
  await page.route('**/find?*', (route) => {
    searches.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  const q = page.locator('#q');
  await expect(q).toBeEnabled();
  for (const raw of lists) {
    await q.evaluate((el: HTMLInputElement, value) => { el.value = value; }, raw);
    await q.press('Enter');
    await expect(page.locator('#search-status')).toContainText('보내지 않았어요');
    await expect(q).toHaveValue('');
    expect(await page.evaluate(() => sessionStorage.getItem('mj-answer'))).toBe(raw);
    await page.locator('#discard').click();
  }
  expect(searches).toEqual([]);
  await page.unroute('**/find?*');
  for (const raw of lists) {
    const response = await page.goto('/find?q=' + encodeURIComponent(raw));
    expect(response?.headers()['cache-control']).toContain('no-store');
    expect(response?.headers()['referrer-policy']).toBe('no-referrer');
    const html = await response!.text();
    expect(html).not.toContain(raw);
    expect(html).not.toContain(encodeURIComponent(raw));
    await expect(page.locator('.notice')).toContainText('검색하지 않았어요');
    await expect(page).toHaveURL(/\/find$/);
  }
});

test('citations show the total and keep four of eight pages folded', async ({ page }) => {
  await page.goto('/q/example-cafe-workspace');
  const sources = page.locator('[aria-labelledby="sources-title"]');
  await expect(sources).toContainText('15개 중 8개입니다. 여러 AI가 함께 인용한 페이지부터');
  await expect(sources.locator('.page:visible')).toHaveCount(4);
  await sources.getByText('인용 페이지 4개 더 보기').click();
  await expect(sources.locator('.page:visible')).toHaveCount(8);
  await noHorizontalScroll(page);
});
