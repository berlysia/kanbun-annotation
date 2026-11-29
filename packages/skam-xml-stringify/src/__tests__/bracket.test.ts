import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import type { BracketMark, Mark, SKAMDocument } from '@kanbun-skam/skam';
import { stringify, SKAMXMLStringifyError } from '../index.js';

const bracket = (from: number, to: number, extra: Partial<BracketMark> = {}): BracketMark => ({
  type: 'bracket',
  anchor: { from: `b1#${from}`, to: `b1#${to}` },
  open: '「',
  close: '」',
  ...extra,
});
const doc = (marks: Mark[], text = '天宝遺事云貴妃苦之'): SKAMDocument => ({
  format: 'skam@0.1',
  tokens: Array.from(text, (text, i) => ({ id: `b1#${i + 1}`, text })),
  blocks: [{ id: 'b1', tokenIds: Array.from(text, (_, i) => `b1#${i + 1}`) }],
  marks,
  readings: [],
});
const ku = (after: number): Mark => ({
  type: 'kutoten',
  position: { blockId: 'b1', after: `b1#${after}` },
  value: '。',
});

describe('bracket の stringify', () => {
  it('書名と引用を出し、引用の句点を閉じタグより先に出す', () => {
    const xml = stringify(doc([bracket(1, 4, { open: '『', close: '』' }), bracket(6, 9), ku(9)]));
    expect(xml).toContain('<skam:span type="bracket" open="『" close="』">天宝遺事</skam:span>');
    expect(xml).toContain(
      '<skam:span type="bracket" open="「" close="」">貴妃苦之<skam:kutoten value="。"/></skam:span>'
    );
  });

  it.each([undefined, 'inside', 'outside'] as const)(
    'punctuation=%s の属性と順を出す',
    (punctuation) => {
      for (const withKutoten of [false, true]) {
        const extra = punctuation === undefined ? {} : { punctuation };
        const xml = stringify(doc([bracket(1, 1, extra), ...(withKutoten ? [ku(1)] : [])], '之'));
        expect(xml.includes('punctuation=')).toBe(punctuation !== undefined);
        if (punctuation) expect(xml).toContain(`punctuation="${punctuation}"`);
        if (withKutoten) {
          expect(xml.includes('之<skam:kutoten value="。"/></skam:span>')).toBe(
            punctuation !== 'outside'
          );
          expect(xml.includes('之</skam:span><skam:kutoten value="。"/>')).toBe(
            punctuation === 'outside'
          );
        }
      }
    }
  );

  it.each([true, false])('3 ブロックをまたぐ対を出す reopen=%s', (reopen) => {
    const input: SKAMDocument = {
      format: 'skam@0.1',
      tokens: ['天', '地', '人'].map((text, i) => ({ id: `b${i + 1}#1`, text })),
      blocks: [1, 2, 3].map((i) => ({ id: `b${i}`, tokenIds: [`b${i}#1`] })),
      marks: [
        {
          type: 'bracket',
          anchor: { from: 'b1#1', to: 'b3#1' },
          open: '「',
          close: '」',
          ...(reopen ? { reopen: true } : {}),
        },
      ],
      readings: [],
    };
    const xml = stringify(input);
    expect(xml).toContain(
      `<skam:block xml:id="b1"><skam:span type="bracket" open="「" close="」"${reopen ? ' reopen="true"' : ''} sID="r1"/>天</skam:block>`
    );
    expect(xml).toContain('<skam:block xml:id="b2">地</skam:block>');
    expect(xml).toContain('<skam:block xml:id="b3">人<skam:span eID="r1"/></skam:block>');
  });

  it('同じ字で終わる外側の傍点も句点の後で閉じる', () => {
    const xml = stringify(
      doc(
        [{ type: 'emphasis', anchor: { from: 'b1#1', to: 'b1#3' } }, bracket(2, 3), ku(3)],
        '一貫之'
      )
    );
    expect(xml).toContain('之<skam:kutoten value="。"/></skam:span></skam:span>');
  });

  it.each([
    [undefined, undefined, '之<skam:kutoten value="。"/></skam:span></skam:span>'],
    [undefined, 'outside', '之</skam:span><skam:kutoten value="。"/></skam:span>'],
    ['outside', 'outside', '之</skam:span></skam:span><skam:kutoten value="。"/>'],
  ] as const)('同じ字で閉じる入れ子の句点の順を出す %#', (outer, inner, expected) => {
    const xml = stringify(
      doc(
        [
          bracket(1, 3, outer ? { punctuation: outer } : {}),
          bracket(2, 3, { open: '『', close: '』', ...(inner ? { punctuation: inner } : {}) }),
          ku(3),
        ],
        '一貫之'
      )
    );
    expect(xml).toContain(expected);
  });

  it('対で書く bracket の終わりも句点の後に出す', () => {
    const xml = stringify(
      doc(
        [{ type: 'emphasis', anchor: { from: 'b1#1', to: 'b1#2' } }, bracket(2, 3), ku(3)],
        '一貫之'
      )
    );
    expect(xml).toContain('之<skam:kutoten value="。"/><skam:span eID="r1"/>');
  });

  it('閉じ括弧を句点の後、改行の前に出す', () => {
    const xml = stringify(
      doc(
        [bracket(1, 1), ku(1), { type: 'linebreak', position: { blockId: 'b1', after: 'b1#1' } }],
        '之者'
      )
    );
    expect(xml).toContain('之<skam:kutoten value="。"/></skam:span><skam:br/>者');
  });

  it('属性をエスケープして要素と属性が増えない', () => {
    const role = 'a" onload="x<&\'';
    const xml = stringify(doc([bracket(1, 1, { open: '<', close: '"', role })], '天'));
    expect(xml).toContain('open="&lt;" close="&quot;"');
    expect(xml).toContain('role="a&quot; onload=&quot;x&lt;&amp;&apos;"');
    const window = new Window();
    const parsed = new window.DOMParser().parseFromString(xml, 'application/xml');
    const spans = parsed.getElementsByTagName('skam:span');
    expect(spans).toHaveLength(1);
    expect(spans[0]!.attributes).toHaveLength(4);
    expect(spans[0]!.getAttribute('open')).toBe('<');
    expect(spans[0]!.getAttribute('close')).toBe('"');
    expect(spans[0]!.getAttribute('role')).toBe(role);
    expect(parsed.getElementsByTagName('*')).toHaveLength(5);
  });

  it('XML で書けない role を拒む', () => {
    expect(() =>
      stringify(doc([bracket(1, 1, { role: `quote${String.fromCharCode(1)}x` })], '天'))
    ).toThrow(SKAMXMLStringifyError);
  });
});
