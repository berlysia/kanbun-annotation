import { describe, expect, it } from 'vitest';
import type { BracketMark, Mark, SKAMDocument } from '@kanbun-skam/skam';
import { parse } from '@kanbun-skam/skam-xml-parser';
import { stringify } from '@kanbun-skam/skam-xml-stringify';

const bracket = (from: number, to: number, extra: Partial<BracketMark> = {}): BracketMark => ({
  type: 'bracket',
  anchor: { from: `b1#${from}`, to: `b1#${to}` },
  open: '「',
  close: '」',
  ...extra,
});
const kutoten = (after: number, value = '。'): Mark => ({
  type: 'kutoten',
  position: { blockId: 'b1', after: `b1#${after}` },
  value,
});
const document = (text: string, marks: Mark[]): SKAMDocument => ({
  format: 'skam@0.1',
  tokens: Array.from(text, (text, i) => ({ id: `b1#${i + 1}`, text })),
  blocks: [{ id: 'b1', tokenIds: Array.from(text, (_, i) => `b1#${i + 1}`) }],
  marks,
  readings: [],
});

function normalized(doc: SKAMDocument) {
  return {
    ...doc,
    marks: doc.marks
      .map(({ id: _id, ...mark }) => mark)
      .sort((a, b) => a.type.localeCompare(b.type)),
  };
}

function expectRoundtrip(original: SKAMDocument) {
  const result = parse(stringify(original));
  expect(normalized(result)).toEqual(normalized(original));
  return result;
}

function acrossBlocks(reopen: true | undefined, punctuation?: 'inside' | 'outside'): SKAMDocument {
  const texts = ['引用', '途中', '苦之'];
  return {
    format: 'skam@0.1',
    tokens: texts.flatMap((text, b) =>
      Array.from(text, (text, i) => ({ id: `b${b + 1}#${i + 1}`, text }))
    ),
    blocks: texts.map((text, b) => ({
      id: `b${b + 1}`,
      tokenIds: Array.from(text, (_, i) => `b${b + 1}#${i + 1}`),
    })),
    marks: [
      {
        type: 'bracket',
        anchor: { from: 'b1#1', to: 'b3#2' },
        open: '「',
        close: '」',
        ...(reopen ? { reopen } : {}),
        ...(punctuation ? { punctuation } : {}),
      },
      { type: 'kutoten', position: { blockId: 'b3', after: 'b3#2' }, value: '。' },
    ],
    readings: [],
  };
}

describe('bracket の JSON → SKAM-ML → JSON', () => {
  it('A: 書名と引用が混在する', () => {
    const text = '天宝遺事云貴妃嗜茘枝百姓苦之';
    expectRoundtrip(
      document(text, [
        bracket(1, 4, { open: '『', close: '』' }),
        kutoten(5, '、'),
        bracket(6, text.length),
        kutoten(10),
        kutoten(text.length),
      ])
    );
  });

  it.each([undefined, 'inside', 'outside'] as const)(
    'B: punctuation=%s を句点の有無によらず保つ',
    (punctuation) => {
      for (const withKutoten of [false, true]) {
        expectRoundtrip(
          document('苦之', [
            bracket(1, 2, punctuation ? { punctuation } : {}),
            ...(withKutoten ? [kutoten(2)] : []),
          ])
        );
      }
    }
  );

  it.each([
    [undefined, undefined, false],
    [undefined, undefined, true],
    [undefined, 'outside', true],
    ['outside', 'outside', true],
  ] as const)('C: 入れ子が同じ字で閉じる %#', (outer, inner, withKutoten) => {
    expectRoundtrip(
      document('一以貫之者', [
        bracket(1, 4, outer ? { punctuation: outer } : {}),
        bracket(2, 4, { open: '『', close: '』', ...(inner ? { punctuation: inner } : {}) }),
        ...(withKutoten ? [kutoten(4)] : []),
      ])
    );
  });

  it('D: 読点の後に開き括弧がある', () => {
    expectRoundtrip(document('云貴', [kutoten(1, '、'), bracket(2, 2)]));
  });

  it('E: ブロック先頭と明示の改行直後に開く', () => {
    expectRoundtrip(
      document('貴妃云苦之者', [
        bracket(1, 2),
        { type: 'linebreak', position: { blockId: 'b1', after: 'b1#3' } },
        bracket(4, 5),
        kutoten(5),
        { type: 'linebreak', position: { blockId: 'b1', after: 'b1#5' } },
      ])
    );
  });

  it.each([true, undefined] as const)('F: 3 ブロックにまたがる reopen=%s を保つ', (reopen) => {
    const result = expectRoundtrip(acrossBlocks(reopen));
    expect(result.marks[0]).toMatchObject({
      type: 'bracket',
      anchor: { from: 'b1#1', to: 'b3#2' },
    });
    const mark = result.marks[0]!;
    expect(mark.type === 'bracket' && mark.reopen).toBe(reopen);
  });

  it.each(['inside', 'outside'] as const)(
    'ブロックをまたいでも punctuation=%s を保つ',
    (punctuation) => {
      expectRoundtrip(acrossBlocks(true, punctuation));
    }
  );

  it('傍点と bracket が同じ字で終わる', () => {
    expectRoundtrip(
      document('一貫之', [
        { type: 'emphasis', anchor: { from: 'b1#1', to: 'b1#3' } },
        bracket(2, 3),
        kutoten(3),
      ])
    );
  });

  it('傍点と交差する bracket を対で書く', () => {
    expectRoundtrip(
      document('一貫之', [
        { type: 'emphasis', anchor: { from: 'b1#1', to: 'b1#2' } },
        bracket(2, 3),
        kutoten(3),
      ])
    );
  });

  it('攻撃の文字列を属性から元の値に戻す', () => {
    expectRoundtrip(
      document('天', [bracket(1, 1, { open: '<', close: '"', role: 'a" onload="x<&\'' })])
    );
  });

  it.each(['quote', 'title', 'note', 'emphasis', 'term', '任意の種別'])(
    'role=%s を保つ',
    (role) => {
      expectRoundtrip(document('天', [bracket(1, 1, { role })]));
    }
  );
});
