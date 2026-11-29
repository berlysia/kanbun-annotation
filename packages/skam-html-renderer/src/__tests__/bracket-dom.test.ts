import { describe, expect, it } from 'vitest';
import type { Mark, SKAMDocument } from '@kanbun-skam/skam';
import { render, getDefaultStyles } from '../index.js';
import { expectCSSRule } from './helpers/css-contract.js';
import { parts } from './helpers/dom-contract.js';

function doc(marks: Mark[]): SKAMDocument {
  const tokens = Array.from('天宝遺事云貴妃嗜茘枝百姓苦之', (text, i) => ({ id: `t${i}`, text }));
  return {
    format: 'skam@0.1',
    tokens,
    blocks: [{ id: 'b0', tokenIds: tokens.map((t) => t.id) }],
    marks,
    readings: [],
  };
}
const bracket = (from: string, to: string, open = '「', close = '」'): Mark => ({
  type: 'bracket',
  anchor: { from, to },
  open,
  close,
});
const punctuation: Mark = {
  type: 'kutoten',
  position: { blockId: 'b0', after: 't13' },
  value: '。',
};
function root(marks: Mark[], rubyMethod: 'grid' | 'ruby'): Element {
  return new DOMParser().parseFromString(
    render(doc(marks), { rubyMethod, interactive: true }).html,
    'text/html'
  ).body;
}
function precedes(a: Element | null, b: Element | null): void {
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  expect(a!.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}
const texts = (r: Element, selector: string) =>
  Array.from(r.querySelectorAll(selector), (el) => el.textContent);

describe('full-size bracket spacing CSS', () => {
  const css = getDefaultStyles({ useLayer: false });
  it('keeps glyphs full-size and removes only the blank half of their advance', () => {
    expectCSSRule(css, ':where(.skam-bracket-open, .skam-bracket-close)', [
      { property: 'font-size', value: '1em' },
      { property: 'inline-size', value: '1em' },
      { property: 'block-size', value: '1em' },
    ]);
    expectCSSRule(css, ':where(.skam-bracket-open)', [
      { property: 'margin-inline-start', value: '-0.5em' },
    ]);
    expectCSSRule(css, ':where(.skam-bracket-close)', [
      { property: 'margin-inline-end', value: '-0.5em' },
    ]);
  });
  it('centres bracket suffixes across the two base rows, leaving punctuation offset separately', () => {
    expectCSSRule(css, ':where(.skam-bracket-suffix)', [
      { property: 'grid-row', value: 'kutoten-start / kaeri-end' },
    ]);
  });
});

describe.each(['grid', 'ruby'] as const)('bracket DOM (%s)', (method) => {
  it('renders acceptance A, with punctuation before the next opening and final closing', () => {
    const r = root(
      [
        bracket('t0', 't3', '『', '』'),
        bracket('t5', 't13'),
        punctuation,
        { type: 'kutoten', position: { blockId: 'b0', after: 't4' }, value: '、' },
      ],
      method
    );
    expect(texts(r, '.skam-bracket-open')).toEqual(['『', '「']);
    expect(texts(r, '.skam-bracket-close')).toEqual(['』', '」']);
    precedes(r.querySelector('.skam-bracket-open'), r.querySelector('[data-token-id="t0"]'));
    precedes(
      r.querySelector('[data-token-id="t3"] .skam-base'),
      r.querySelector('.skam-bracket-close')
    );
    precedes(
      r.querySelector('[data-token-id="t4"] .skam-suffix-kutoten'),
      r.querySelectorAll('.skam-bracket-open')[1]!
    );
    precedes(
      r.querySelector('[data-token-id="t13"] .skam-suffix-kutoten'),
      r.querySelectorAll('.skam-bracket-close')[1]!
    );
  });
  it.each([
    ['inside', 'inside', ['。', '』', '」']],
    ['outside', 'inside', ['』', '。', '」']],
    ['outside', 'outside', ['』', '」', '。']],
  ] as const)('orders nested closing (%s, %s)', (inner, outer, expected) => {
    const r = root(
      [
        {
          type: 'bracket',
          anchor: { from: 't0', to: 't13' },
          open: '「',
          close: '」',
          punctuation: outer,
        },
        {
          type: 'bracket',
          anchor: { from: 't5', to: 't13' },
          open: '『',
          close: '』',
          punctuation: inner,
        },
        punctuation,
      ],
      method
    );
    expect(
      texts(
        r,
        '[data-token-id="t13"] .skam-bracket-close, [data-token-id="t13"] .skam-suffix-kutoten'
      )
    ).toEqual(expected);
  });
  it('puts opening before ref and keeps the ref associated with the token', () => {
    const r = root(
      [bracket('t5', 't13'), { type: 'ref', label: 'R', position: { blockId: 'b0', after: 't5' } }],
      method
    );
    const ref = parts(r, '貴', 'ref')[0]!;
    expect(ref.textContent).toBe('R');
    expect(ref.previousElementSibling?.querySelector('.skam-bracket-open')?.textContent).toBe('「');
    expect(ref.nextElementSibling?.getAttribute('data-token-id')).toBe('t5');
  });
  it('keeps opening after br, closing before br, with no wbr in the unit', () => {
    const r = root(
      [
        bracket('t5', 't5'),
        { type: 'linebreak', position: { blockId: 'b0', after: 't4' } },
        { type: 'linebreak', position: { blockId: 'b0', after: 't5' } },
      ],
      method
    );
    const open = r.querySelector('.skam-bracket-unit')!;
    expect(open.previousElementSibling?.tagName).toBe('BR');
    expect(open.querySelector('[data-token-id="t5"]')).not.toBeNull();
    expect(open.nextElementSibling?.tagName).toBe('BR');
    expect(open.querySelector('.skam-bracket-close')?.textContent).toBe('」');
  });
  it('places an interior closing between the corresponding base segments', () => {
    const r = root(
      [
        { type: 'yomigana', anchor: { from: 't0', to: 't1' }, value: 'てんぽう' },
        bracket('t0', 't0'),
      ],
      method
    );
    const segs = r.querySelectorAll('.skam-base-seg');
    expect(segs[0]?.nextElementSibling?.querySelector('.skam-bracket-close')?.textContent).toBe(
      '」'
    );
    expect(segs[1]?.previousElementSibling?.textContent).toBe('」');
  });
  it('places an interior opening immediately before its base segment', () => {
    const r = root(
      [
        { type: 'yomigana', anchor: { from: 't0', to: 't1' }, value: 'てんぽう' },
        bracket('t1', 't3'),
      ],
      method
    );
    const segs = r.querySelectorAll('.skam-base-seg');
    expect(segs[0]?.nextElementSibling?.querySelector('.skam-bracket-open')?.textContent).toBe(
      '「'
    );
    expect(segs[1]?.previousElementSibling?.textContent).toBe('「');
  });
  it('places range opening before ref and wrapper, and closing after the wrapper', () => {
    const r = root(
      [
        { type: 'yomigana', anchor: { from: 't0', to: 't1' }, value: 'てんぽう' },
        bracket('t0', 't1'),
        { type: 'ref', label: 'R', position: { blockId: 'b0', after: 't0' } },
      ],
      method
    );
    const ref = parts(r, '天宝', 'ref')[0]!;
    expect(ref.textContent).toBe('R');
    expect(ref.previousElementSibling?.querySelector('.skam-bracket-open')?.textContent).toBe('「');
    const wrapper = r.querySelector(method === 'grid' ? '.skam-ruby-grid' : 'ruby')!;
    precedes(ref, wrapper);
    expect(wrapper.contains(r.querySelector('.skam-bracket-close'))).toBe(false);
    precedes(wrapper, r.querySelector('.skam-bracket-close'));
  });
  it('reopens at the start of each subsequent block', () => {
    const document = doc([
      { type: 'bracket', anchor: { from: 't1', to: 't12' }, open: '「', close: '」', reopen: true },
    ]);
    document.blocks = [
      document.tokens.slice(0, 4),
      document.tokens.slice(4, 9),
      document.tokens.slice(9),
    ].map((ts, i) => ({ id: `b${i}`, tokenIds: ts.map((t) => t.id) }));
    const r = new DOMParser().parseFromString(
      render(document, { rubyMethod: method }).html,
      'text/html'
    ).body;
    expect(texts(r, '.skam-bracket-open')).toEqual(['「', '「', '「']);
    for (const block of Array.from(r.querySelectorAll('.skam-block')).slice(1))
      expect(block.firstElementChild?.querySelector('.skam-bracket-open')?.textContent).toBe('「');
  });
  it.each(['tateten', 'highlight'] as const)(
    'keeps bracket boundaries outside ruby containing %s',
    (type) => {
      const r = root(
        [
          { type: 'yomigana', anchor: { from: 't0', to: 't3' }, value: 'てんぽういじ' },
          { type, anchor: { from: 't0', to: 't2' } },
          bracket('t0', 't3'),
        ],
        method
      );
      const ruby = r.querySelector(method === 'grid' ? '.skam-ruby-grid' : 'ruby')!;
      expect(r.querySelectorAll('.skam-bracket-open')).toHaveLength(1);
      expect(r.querySelectorAll('.skam-bracket-close')).toHaveLength(1);
      expect(ruby.contains(r.querySelector('.skam-bracket-open'))).toBe(false);
      expect(ruby.contains(r.querySelector('.skam-bracket-close'))).toBe(false);
      precedes(r.querySelector('.skam-bracket-open'), ruby);
      precedes(ruby, r.querySelector('.skam-bracket-close'));
    }
  );
});
