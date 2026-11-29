import { describe, expect, it } from 'vitest';
import type { Mark, SKAMDocument } from '../../index.js';
import { buildAnnotationIR } from '../build-annotation-ir.js';
import type { AIRBlockChild, AIRRenderProfile, AIRTokenSlots } from '../air-types.js';

const profile: AIRRenderProfile = {
  yomigana: true,
  okurigana: true,
  kaeriten: true,
  kutoten: true,
  saidoku: true,
  okototen: true,
  tateten: true,
  emphasis: true,
  okimoji: true,
  joji: true,
  soegana: true,
  highlight: true,
  ref: true,
  linebreak: true,
};
function doc(marks: Mark[], multi = false): SKAMDocument {
  const tokens = Array.from('天宝遺事云貴妃嗜茘枝百姓苦之', (text, i) => ({ id: `t${i}`, text }));
  return {
    format: 'skam@0.1',
    tokens,
    marks,
    readings: [],
    blocks: multi
      ? [tokens.slice(0, 4), tokens.slice(4, 9), tokens.slice(9)].map((ts, i) => ({
          id: `b${i}`,
          tokenIds: ts.map((t) => t.id),
        }))
      : [{ id: 'b0', tokenIds: tokens.map((t) => t.id) }],
  };
}
function slots(document: SKAMDocument): Map<string, AIRTokenSlots> {
  const result = new Map<string, AIRTokenSlots>();
  function visit(node: AIRBlockChild): void {
    if (node.type === 'token') result.set(node.token.id, node.slots);
    else if ('children' in node) node.children.forEach(visit);
  }
  buildAnnotationIR(document, profile).blocks.forEach((b) => b.children.forEach(visit));
  return result;
}
const bracket = (from: string, to: string, open = '「', close = '」'): Mark => ({
  type: 'bracket',
  anchor: { from, to },
  open,
  close,
});

describe('bracket slots', () => {
  it('ignores missing and reversed endpoints without throwing', () => {
    const actual = slots(doc([bracket('missing', 't3'), bracket('t3', 't0')]));
    expect(
      [...actual.values()].some(
        (slot) => slot.bracketOpens || slot.bracketClosesBefore || slot.bracketClosesAfter
      )
    ).toBe(false);
  });
  it('resolves acceptance example A without changing punctuation', () => {
    const actual = slots(
      doc([
        bracket('t0', 't3', '『', '』'),
        bracket('t5', 't13'),
        { type: 'kutoten', position: { blockId: 'b0', after: 't4' }, value: '、' },
        { type: 'kutoten', position: { blockId: 'b0', after: 't13' }, value: '。' },
      ])
    );
    expect(actual.get('t0')?.bracketOpens).toEqual(['『']);
    expect(actual.get('t3')?.bracketClosesAfter).toEqual(['』']);
    expect(actual.get('t5')?.bracketOpens).toEqual(['「']);
    expect(actual.get('t13')?.kutotenValues).toEqual(['。']);
    expect(actual.get('t13')?.bracketClosesAfter).toEqual(['」']);
  });
  it.each([
    ['inside', 'inside', [], ['』', '」']],
    ['outside', 'inside', ['』'], ['」']],
    ['outside', 'outside', ['』', '」'], []],
  ] as const)('orders nested closes (%s, %s)', (inner, outer, before, after) => {
    const actual = slots(
      doc([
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
      ])
    ).get('t13')!;
    expect(actual.bracketClosesBefore ?? []).toEqual(before);
    expect(actual.kutotenValues).toEqual(['。']);
    expect(actual.bracketClosesAfter ?? []).toEqual(after);
  });
  it.each([true, false])('reopens across blocks only when requested (%s)', (reopen) => {
    const emphasis: Mark = {
      type: 'emphasis',
      anchor: { from: 't4', to: 't5' },
      style: 'filled dot',
    };
    const without = slots(doc([emphasis], true));
    const actual = slots(
      doc(
        [
          { type: 'bracket', anchor: { from: 't2', to: 't12' }, open: '「', close: '」', reopen },
          emphasis,
        ],
        true
      )
    );
    expect(actual.get('t2')?.bracketOpens).toEqual(['「']);
    for (const id of ['t4', 't9'])
      expect(actual.get(id)?.bracketOpens).toEqual(reopen ? ['「'] : undefined);
    expect(actual.get('t12')?.bracketClosesAfter).toEqual(['」']);
    expect(actual.get('t4')?.emphasis).toEqual(without.get('t4')?.emphasis);
    expect(actual.get('t5')?.emphasis).toEqual(without.get('t5')?.emphasis);
  });
  it('uses range length and mark order, tolerating crossing ranges', () => {
    const actual = slots(
      doc([
        bracket('t0', 't3', 'a', 'A'),
        bracket('t0', 't5', 'b', 'B'),
        bracket('t0', 't3', 'c', 'C'),
        bracket('t2', 't6', 'd', 'D'),
      ])
    );
    expect(actual.get('t0')?.bracketOpens).toEqual(['b', 'a', 'c']);
    expect(actual.get('t3')?.bracketClosesAfter).toEqual(['C', 'A']);
  });
});
