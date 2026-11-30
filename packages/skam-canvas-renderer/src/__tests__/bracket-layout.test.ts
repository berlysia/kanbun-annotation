import { describe, expect, it } from 'vitest';
import type { Mark, SKAMDocument } from '@kanbun-skam/skam';
import { buildAnnotationIR } from '@kanbun-skam/skam/rendering';
import { convertAIRToCanvasRenderTree } from '../air-adapter.js';
import { layout, resolveOptions } from '../layout.js';
import { draw } from '../draw.js';
import { PROFILES } from '../profiles.js';
import type { CanvasRenderOptions, DocumentLayout, SlotLayout, TokenLayout } from '../types.js';
import { RecordingContext } from './recording-context.js';

function doc(marks?: Mark[]): SKAMDocument {
  const tokens = Array.from('天宝遺事云貴妃嗜茘枝百姓苦之', (text, i) => ({ id: `t${i}`, text }));
  return {
    format: 'skam@0.1',
    tokens,
    blocks: [{ id: 'b0', tokenIds: tokens.map((t) => t.id) }],
    readings: [],
    marks: marks ?? [
      { type: 'bracket', anchor: { from: 't0', to: 't3' }, open: '『', close: '』' },
      { type: 'bracket', anchor: { from: 't5', to: 't13' }, open: '「', close: '」' },
      { type: 'kutoten', position: { blockId: 'b0', after: 't4' }, value: '、' },
      { type: 'kutoten', position: { blockId: 'b0', after: 't9' }, value: '。' },
      { type: 'kutoten', position: { blockId: 'b0', after: 't13' }, value: '。' },
    ],
  };
}
function laid(document = doc(), options: CanvasRenderOptions = {}): DocumentLayout {
  return layout(
    convertAIRToCanvasRenderTree(buildAnnotationIR(document, PROFILES.full)),
    new RecordingContext(),
    options
  );
}
function tokens(document: DocumentLayout): TokenLayout[] {
  return document.columns.flatMap((column) =>
    column.children.filter((child) => child.type === 'token')
  );
}
function brackets(token: TokenLayout): SlotLayout[] {
  return [
    ...(token.slots.bracketOpens ?? []),
    ...(token.slots.bracketClosesBefore ?? []),
    ...(token.slots.bracketClosesAfter ?? []),
  ];
}

describe('bracket canvas layout', () => {
  it.each(['full', 'half', 'solid'] as const)(
    'reserves only the missing space before a mid-line opening (%s)',
    (spacing) => {
      const document = doc([
        { type: 'bracket', anchor: { from: 't2', to: 't3' }, open: '「', close: '」' },
      ]);
      const ts = tokens(laid(document, { spacing }));
      const baseline = tokens(laid(doc([]), { spacing }));
      expect(ts[2]!.slots.bracketOpens![0]!.y + 12).toBeGreaterThanOrEqual(ts[1]!.y + 24);
      expect(ts[2]!.y - baseline[2]!.y).toBe(spacing === 'solid' ? 12 : 0);
    }
  );
  it.each(['full', 'half'] as const)('preserves all base y coordinates (%s)', (spacing) => {
    const document = doc();
    const without = {
      ...document,
      marks: document.marks.filter((mark) => mark.type !== 'bracket'),
    };
    expect(tokens(laid(document, { spacing })).map((t) => t.y)).toEqual(
      tokens(laid(without, { spacing })).map((t) => t.y)
    );
  });
  it('places opens before bases and punctuation before the final close', () => {
    const ts = tokens(laid());
    expect(ts[0]!.slots.bracketOpens?.[0]?.text).toBe('『');
    expect(ts[0]!.slots.bracketOpens![0]!.y).toBeLessThan(ts[0]!.y);
    expect(ts[0]!.slots.bracketOpens![0]!.x).toBe(ts[0]!.x);
    expect(ts[0]!.slots.bracketOpens![0]!.y).toBe(ts[0]!.y - 24);
    const last = ts[13]!;
    expect(last.slots.kutoten!.y).toBeLessThan(last.slots.bracketClosesAfter![0]!.y);
  });
  it.each([
    ['inside', 'inside', ['。', '』', '」']],
    ['outside', 'inside', ['』', '。', '」']],
    ['outside', 'outside', ['』', '」', '。']],
  ] as const)('orders nested closing coordinates (%s, %s)', (inner, outer, expected) => {
    const document = doc([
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
      { type: 'kutoten', position: { blockId: 'b0', after: 't13' }, value: '。' },
    ]);
    const last = tokens(laid(document))[13]!;
    const suffix = [
      ...(last.slots.bracketClosesBefore ?? []),
      last.slots.kutoten!,
      ...(last.slots.bracketClosesAfter ?? []),
    ];
    expect(suffix.map((s) => s.text)).toEqual(expected);
    expect(suffix[0]!.y).toBeLessThan(suffix[1]!.y);
    expect(suffix[1]!.y).toBeLessThan(suffix[2]!.y);
  });
  it('reopens across three blocks', () => {
    const document = doc([
      { type: 'bracket', anchor: { from: 't1', to: 't12' }, open: '「', close: '」', reopen: true },
    ]);
    document.blocks = [
      document.tokens.slice(0, 4),
      document.tokens.slice(4, 9),
      document.tokens.slice(9),
    ].map((ts, i) => ({ id: `b${i}`, tokenIds: ts.map((t) => t.id) }));
    const result = laid(document);
    expect(result.columns).toHaveLength(3);
    for (const column of result.columns.slice(1)) {
      const first = column.children[0] as TokenLayout;
      expect(first.slots.bracketOpens?.[0]?.text).toBe('「');
      expect(first.slots.bracketOpens![0]!.y).toBeLessThan(first.y);
    }
  });
  it('solid spacing keeps the ink half of every full-size bracket clear of neighbouring bases', () => {
    const ts = tokens(laid());
    expect(ts.flatMap(brackets)).toHaveLength(4);
    for (const bracket of ts.flatMap(brackets)) {
      expect(bracket.fontSize).toBe(24);
      const isOpen = ts.some((token) => token.slots.bracketOpens?.includes(bracket));
      const inkTop = bracket.y + (isOpen ? 12 : 0);
      for (const base of ts) expect(inkTop + 12 <= base.y || inkTop >= base.y + 24).toBe(true);
    }
  });
  it('fits punctuation and a closing in a full gap before the following character', () => {
    const document = doc([
      { type: 'bracket', anchor: { from: 't0', to: 't3' }, open: '「', close: '」' },
      { type: 'kutoten', position: { blockId: 'b0', after: 't3' }, value: '。' },
    ]);
    const ts = tokens(laid(document, { spacing: 'full' }));
    const last = ts[3]!;
    const closing = last.slots.bracketClosesAfter![0]!;
    expect(closing.fontSize).toBe(24);
    expect(closing.x).toBe(last.x);
    expect(last.slots.kutoten!.y).toBe(last.y + 24);
    expect(closing.y).toBe(last.y + 36);
    expect(ts[4]!.y).toBe(last.y + 48);
  });
  it('places nested opening boxes so their lower halves precede the base in order', () => {
    const ts = tokens(
      laid(
        doc([
          { type: 'bracket', anchor: { from: 't2', to: 't5' }, open: '「', close: '」' },
          { type: 'bracket', anchor: { from: 't2', to: 't3' }, open: '『', close: '』' },
        ]),
        { spacing: 'full' }
      )
    );
    expect(
      ts[2]!.slots.bracketOpens!.map((slot) => [slot.text, slot.y, slot.fontSize, slot.x])
    ).toEqual([
      ['「', ts[2]!.y - 36, 24, ts[2]!.x],
      ['『', ts[2]!.y - 24, 24, ts[2]!.x],
    ]);
  });
  it('counts a punctuation after a closing before the next opening in the same gap', () => {
    const ts = tokens(
      laid(
        doc([
          {
            type: 'bracket',
            anchor: { from: 't0', to: 't2' },
            open: '「',
            close: '」',
            punctuation: 'outside',
          },
          { type: 'kutoten', position: { blockId: 'b0', after: 't2' }, value: '。' },
          { type: 'bracket', anchor: { from: 't3', to: 't5' }, open: '『', close: '』' },
        ]),
        { spacing: 'full' }
      )
    );
    expect(ts[2]!.slots.bracketClosesBefore![0]!.y).toBe(ts[2]!.y + 24);
    expect(ts[2]!.slots.kutoten!.y).toBe(ts[2]!.y + 36);
    expect(ts[3]!.slots.bracketOpens![0]!.y + 12).toBe(ts[2]!.y + 48);
    expect(ts[3]!.y).toBe(ts[2]!.y + 60);
  });
  it('draws brackets in vertical forms at layout coordinates with the usual ascent offset', () => {
    const result = laid();
    const ctx = new RecordingContext();
    draw(ctx, result, resolveOptions({ emAscentRatio: 0.88 }));
    const calls = ctx.getCalls('fillText');
    const vertical: Record<string, string> = { '『': '﹃', '』': '﹄', '「': '﹁', '」': '﹂' };
    expect(tokens(result).flatMap(brackets)).toHaveLength(4);
    for (const bracket of tokens(result).flatMap(brackets)) {
      const form = vertical[bracket.text]!;
      const call = calls.find((c) => c.args[0] === form);
      expect(call?.args).toEqual([form, bracket.x, bracket.y + bracket.fontSize * 0.88]);
    }
    const drawn = calls.map((c) => c.args[0]);
    for (const original of Object.keys(vertical)) expect(drawn).not.toContain(original);
    expect(ctx.getCalls('rotate')).toHaveLength(0);
  });
  it('rotates a bracket without a vertical form around the centre of its box', () => {
    const result = laid(
      doc([{ type: 'bracket', anchor: { from: 't0', to: 't1' }, open: '<', close: '&' }])
    );
    const ctx = new RecordingContext();
    draw(ctx, result, resolveOptions({ emAscentRatio: 0.88 }));
    const slots = tokens(result).flatMap(brackets);
    expect(slots.map((s) => s.text)).toEqual(['<', '&']);
    for (const slot of slots) {
      const index = ctx.calls.findIndex((c) => c.method === 'fillText' && c.args[0] === slot.text);
      const before = ctx.calls.slice(0, index);
      const translate = before.findLast((c) => c.method === 'translate');
      expect(translate?.args).toEqual([slot.x, slot.y + slot.fontSize / 2]);
      expect(before.findLast((c) => c.method === 'rotate')?.args).toEqual([Math.PI / 2]);
      expect(ctx.calls[index]!.args).toEqual([
        slot.text,
        0,
        -slot.fontSize / 2 + slot.fontSize * 0.88,
      ]);
      const after = ctx.calls.slice(index + 1);
      expect(after.find((c) => c.method === 'restore' || c.method === 'fillText')?.method).toBe(
        'restore'
      );
    }
    const count = (method: string) => ctx.calls.filter((c) => c.method === method).length;
    expect(count('save')).toBe(count('restore'));
  });
  it.each([
    ['甲', '乙'],
    ['×', '÷'],
    ['「́', '」́'],
  ])('keeps an upright bracket upright (%s %s)', (open, close) => {
    const result = laid(doc([{ type: 'bracket', anchor: { from: 't0', to: 't1' }, open, close }]));
    const ctx = new RecordingContext();
    draw(ctx, result, resolveOptions());
    expect(ctx.getCalls('rotate')).toHaveLength(0);
    expect(ctx.getCalls('fillText').map((c) => c.args[0])).toEqual(
      expect.arrayContaining([open, close])
    );
  });
  it('does not rotate anything in a document without brackets', () => {
    const ctx = new RecordingContext();
    draw(ctx, laid(doc([])), resolveOptions());
    expect(ctx.getCalls('rotate')).toHaveLength(0);
  });
});
