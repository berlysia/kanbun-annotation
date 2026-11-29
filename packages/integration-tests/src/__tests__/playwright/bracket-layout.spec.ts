import { test, expect, type Page } from '@playwright/test';
import type { SKAMDocument } from '@kanbun-skam/skam';
import { render } from '@kanbun-skam/skam-html-renderer';
import { buildHTMLPage, calibrateGridBaselineInPage } from '@kanbun-skam/skam-screenshot';

const tokens = Array.from('天宝遺事云貴妃嗜茘枝百姓苦之', (text, i) => ({ id: `t${i}`, text }));
const acceptanceA: SKAMDocument = {
  format: 'skam@0.1',
  tokens,
  blocks: [{ id: 'b0', tokenIds: tokens.map((t) => t.id) }],
  readings: [],
  marks: [
    { type: 'bracket', anchor: { from: 't0', to: 't3' }, open: '『', close: '』' },
    { type: 'bracket', anchor: { from: 't5', to: 't13' }, open: '「', close: '」' },
    { type: 'kutoten', position: { blockId: 'b0', after: 't4' }, value: '、' },
    { type: 'kutoten', position: { blockId: 'b0', after: 't9' }, value: '。' },
    { type: 'kutoten', position: { blockId: 'b0', after: 't13' }, value: '。' },
  ],
};
async function mount(page: Page, doc: SKAMDocument, spacing?: 'full' | 'half'): Promise<void> {
  const { html, css } = render(doc, spacing ? { spacing } : {});
  await page.setContent(buildHTMLPage(html, css), { waitUntil: 'networkidle' });
  await page.evaluate('document.fonts.ready');
  await calibrateGridBaselineInPage(page);
}
async function tops(page: Page): Promise<number[]> {
  return page
    .locator('.skam-base')
    .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().top));
}
for (const spacing of ['full', 'half'] as const) {
  test(`acceptance A preserves every base position (${spacing})`, async ({ page }) => {
    await mount(
      page,
      { ...acceptanceA, marks: acceptanceA.marks.filter((m) => m.type !== 'bracket') },
      spacing
    );
    const without = await tops(page);
    await mount(page, acceptanceA, spacing);
    const withBrackets = await tops(page);
    expect(withBrackets).toHaveLength(without.length);
    withBrackets.forEach((top, index) => expect(Math.abs(top - without[index]!)).toBeLessThan(0.5));
  });
}
test('solid spacing keeps bracket ink halves clear of every base', async ({ page }) => {
  await mount(page, acceptanceA);
  const overlaps = await page.evaluate(() => {
    const bases = Array.from(document.querySelectorAll('.skam-base'), (el) =>
      el.getBoundingClientRect()
    );
    return Array.from(document.querySelectorAll('.skam-bracket-open, .skam-bracket-close')).flatMap(
      (el) => {
        const box = el.getBoundingClientRect();
        const isOpen = el.classList.contains('skam-bracket-open');
        const inkTop = box.top + (isOpen ? box.height * 0.5 : 0);
        const inkBottom = inkTop + box.height * 0.5;
        return bases.map((base) => ({
          inline: Math.min(inkBottom, base.bottom) - Math.max(inkTop, base.top),
          block: Math.min(box.right, base.right) - Math.max(box.left, base.left),
        }));
      }
    );
  });
  for (const overlap of overlaps) expect(overlap.inline <= 0.5 || overlap.block <= 0.5).toBe(true);
});
test('brackets use the base font size and column centre', async ({ page }) => {
  await mount(page, acceptanceA, 'full');
  const boxes = await page
    .locator('.skam-bracket-open, .skam-bracket-close')
    .evaluateAll((elements) =>
      elements.map((el) => {
        const owner = el.closest('.skam-token') ?? el.closest('.skam-bracket-unit');
        const base = owner!.querySelector('.skam-base')!;
        const box = el.getBoundingClientRect();
        const baseBox = base.getBoundingClientRect();
        return {
          font: parseFloat(getComputedStyle(el).fontSize),
          baseFont: parseFloat(getComputedStyle(base).fontSize),
          centre: (box.left + box.right) / 2,
          baseCentre: (baseBox.left + baseBox.right) / 2,
        };
      })
    );
  expect(boxes).toHaveLength(4);
  for (const box of boxes) {
    expect(box.font).toBe(box.baseFont);
    expect(Math.abs(box.centre - box.baseCentre)).toBeLessThan(0.5);
  }
});
test('a punctuation and closing share a full gap before the next base', async ({ page }) => {
  const document: SKAMDocument = {
    ...acceptanceA,
    marks: [
      { type: 'bracket', anchor: { from: 't0', to: 't3' }, open: '『', close: '』' },
      { type: 'kutoten', position: { blockId: 'b0', after: 't3' }, value: '。' },
    ],
  };
  await mount(page, document, 'full');
  const positions = await tops(page);
  const font = await page
    .locator('.skam-base')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(Math.abs(positions[4]! - positions[3]! - 2 * font)).toBeLessThan(0.5);
  const suffix = await page.locator('.skam-bracket-suffix').evaluate((el) => {
    const punctuation = el.querySelector('.skam-suffix-kutoten')!.getBoundingClientRect();
    const closing = el.querySelector('.skam-bracket-close')!.getBoundingClientRect();
    return closing.top - punctuation.top;
  });
  expect(Math.abs(suffix - font * 0.5)).toBeLessThan(0.5);
});
test('captures acceptance A and line-start openings for visual review', async ({
  page,
}, testInfo) => {
  for (const spacing of [undefined, 'half', 'full'] as const) {
    await mount(page, acceptanceA, spacing);
    await page.screenshot({ path: testInfo.outputPath(`acceptance-a-${spacing ?? 'solid'}.png`) });
  }
  await mount(page, acceptanceA);
  await testInfo.attach('acceptance-a', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  const lineStart: SKAMDocument = {
    ...acceptanceA,
    marks: [...acceptanceA.marks, { type: 'linebreak', position: { blockId: 'b0', after: 't4' } }],
  };
  await mount(page, lineStart, 'full');
  await page.screenshot({ path: testInfo.outputPath('line-start-opening-full.png') });
  await mount(page, lineStart);
  await testInfo.attach('line-start-opening', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});
