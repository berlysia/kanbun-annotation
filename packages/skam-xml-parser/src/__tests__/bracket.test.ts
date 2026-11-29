import { describe, expect, it } from 'vitest';
import { parse, SKAMXMLParseError } from '../index.js';

const xml = (body: string) =>
  `<skam:doc xmlns:skam="urn:skam:1"><skam:body>${body}</skam:body></skam:doc>`;
const block = (content: string) => `<skam:block xml:id="b1">${content}</skam:block>`;
const span = (content: string, attrs = '') =>
  `<skam:span type="bracket" open="「" close="」"${attrs}>${content}</skam:span>`;
const ku = '<skam:kutoten value="。"/>';
const brackets = (content: string) =>
  parse(xml(block(content))).marks.filter((mark) => mark.type === 'bracket');

describe('bracket の parse', () => {
  it('括弧の字の値は validator に渡す', () => {
    const content = '<skam:span type="bracket" open="" close="二字">天</skam:span>';
    const result = parse(xml(block(content)), { validate: false });
    expect(result.marks[0]).toMatchObject({ type: 'bracket', open: '', close: '二字' });
    expect(() => parse(xml(block(content)))).toThrow();
  });
  it('書名の括弧を読む', () => {
    expect(
      brackets('<skam:span type="bracket" open="『" close="』">天宝遺事</skam:span>云')
    ).toEqual([
      { id: 'm#1', type: 'bracket', anchor: { from: 'b1#1', to: 'b1#4' }, open: '『', close: '』' },
    ]);
  });

  it.each([
    [span(`苦之${ku}`, ' role="quote"'), undefined],
    [span('苦之') + ku, 'outside'],
    [span('苦之', ' punctuation="outside"'), 'outside'],
    [span('苦之', ' punctuation="inside"'), 'inside'],
  ])('句点との順と属性を読む %#', (content, punctuation) => {
    const mark = brackets(content)[0]!;
    expect(mark.punctuation).toBe(punctuation);
    expect(Object.hasOwn(mark, 'punctuation')).toBe(punctuation !== undefined);
  });

  it.each([
    [span(span('之' + ku)), [undefined, undefined]],
    [span(span('之') + ku), [undefined, 'outside']],
    [span(span('之')) + ku, ['outside', 'outside']],
  ])('入れ子の閉じる順を読む %#', (content, expected) => {
    expect(brackets(content).map((mark) => mark.punctuation)).toEqual(expected);
  });

  it.each(['', ' role="" reopen="false"', ' role="quote" reopen="true"'])(
    '対の属性を始まりから読む %s',
    (attrs) => {
      const result = brackets(
        `<skam:span sID="q" type="bracket" open="「" close="」"${attrs}/>苦之<skam:span eID="q"/>${ku}`
      );
      expect(result[0]).toMatchObject({
        anchor: { from: 'b1#1', to: 'b1#2' },
        punctuation: 'outside',
      });
      expect(result[0]!.role).toBe(attrs.includes('quote') ? 'quote' : undefined);
      expect(result[0]!.reopen).toBe(attrs.includes('true') ? true : undefined);
    }
  );

  it.each([true, false])('3 ブロックをまたぐ対を読む reopen=%s', (reopen) => {
    const result = parse(
      xml(
        `<skam:block xml:id="b1"><skam:span sID="q1" type="bracket" open="「" close="」"${reopen ? ' reopen="true"' : ''}/>天</skam:block>` +
          '<skam:block xml:id="b2">地</skam:block>' +
          '<skam:block xml:id="b3">人<skam:span eID="q1"/></skam:block>'
      )
    );
    expect(result.marks[0]).toMatchObject({
      type: 'bracket',
      anchor: { from: 'b1#1', to: 'b3#1' },
    });
    expect(result.marks[0]!.type === 'bracket' && result.marks[0]!.reopen).toBe(
      reopen ? true : undefined
    );
  });

  it.each([
    '<skam:span type="bracket" close="」">天</skam:span>',
    '<skam:span type="bracket" open="「">天</skam:span>',
    span('天', ' reopen="yes"'),
    span('天', ' punctuation="middle"'),
    span('天' + ku, ' punctuation="outside"'),
    span('天', ' punctuation="inside"') + ku,
    '<skam:span sID="q" type="bracket" open="「" close="」"/>天',
    '<skam:span sID="q" type="bracket" open="「" close="」"/>天<skam:span eID="q" role="quote"/>',
    '<skam:span sID="q" type="bracket" open="「" close="」" punctuation="outside"/>天' +
      ku +
      '<skam:span eID="q"/>',
    '<skam:span sID="q" type="bracket" open="「" close="」" punctuation="inside"/>天<skam:span eID="q"/>' +
      ku,
  ])('不正な入力を位置つきで拒む %#', (content) => {
    expect(() => parse(xml(block(content)))).toThrow(SKAMXMLParseError);
    try {
      parse(xml(block(content)));
    } catch (error) {
      expect(error).toMatchObject({ line: 1 });
    }
  });

  it('emphasis の対はブロックをまたがない', () => {
    expect(() =>
      parse(
        xml(
          '<skam:block><skam:span sID="e" type="emphasis"/>天</skam:block><skam:block>地<skam:span eID="e"/></skam:block>'
        )
      )
    ).toThrow(SKAMXMLParseError);
  });

  it('次の字やブロック先頭の句点を閉じた括弧の外側にしない', () => {
    expect(brackets(span('天') + '地' + ku)[0]!.punctuation).toBeUndefined();
    const result = parse(xml(block(span('天')) + `<skam:block>${ku}地</skam:block>`));
    expect(result.marks[0]!.type === 'bracket' && result.marks[0]!.punctuation).toBeUndefined();
  });

  it('未知の span の type は注記にしない', () => {
    expect(parse(xml(block('<skam:span type="future">天</skam:span>'))).marks).toEqual([]);
  });
});
