import { expect, it } from 'vitest';
import { parse } from '../index.js';
import { document } from './fixtures.js';

const brackets = (source: string) =>
  document(source).marks.filter((mark) => mark.type === 'bracket');

it('parses quotations and punctuation', () => {
  const doc = document('『天宝遺事』云、「貴妃嗜茘枝。」');
  expect(doc.marks.filter((mark) => mark.type === 'bracket')).toEqual([
    {
      id: expect.any(String),
      type: 'bracket',
      anchor: { from: 'b#1#1', to: 'b#1#4' },
      open: '『',
      close: '』',
    },
    {
      id: expect.any(String),
      type: 'bracket',
      anchor: { from: 'b#1#6', to: 'b#1#10' },
      open: '「',
      close: '」',
    },
  ]);
  expect(doc.marks.filter((mark) => mark.type === 'kutoten')).toEqual([
    expect.objectContaining({ value: '、', position: { blockId: 'b#1', after: 'b#1#5' } }),
    expect.objectContaining({ value: '。', position: { blockId: 'b#1', after: 'b#1#10' } }),
  ]);
  expect(brackets('「苦之」。')[0]).toMatchObject({ punctuation: 'outside' });
});
it('parses nested brackets', () => {
  expect(brackets('「子曰『一以貫之』」')).toEqual([
    expect.objectContaining({ open: '「', anchor: { from: 'b#1#1', to: 'b#1#6' } }),
    expect.objectContaining({ open: '『', anchor: { from: 'b#1#3', to: 'b#1#6' } }),
  ]);
});
it.each([
  ['「一以貫之』」', 'UNEXPECTED_CLOSE'],
  ['「」', 'EMPTY_VALUE'],
  ['「。」', 'EMPTY_VALUE'],
  ['「甲\n\n「乙」丙」', 'UNEXPECTED_CLOSE'],
  ['習「レ」ふ', 'EMPTY_VALUE'],
])('rejects %s', (source, code) => {
  expect(parse(source).diagnostics.map((entry) => entry.code)).toContain(code);
});
it('continues brackets with or without reopening marks', () => {
  expect(brackets('「甲乙\n\n「丙丁\n\n「戊己」')).toEqual([
    expect.objectContaining({ anchor: { from: 'b#1#1', to: 'b#3#2' }, reopen: true }),
  ]);
  expect(brackets('「甲乙\n\n丙丁\n\n戊己」')[0]).not.toHaveProperty('reopen');
  expect(brackets('「甲『乙\n\n「『丙』丁」')).toEqual([
    expect.objectContaining({ open: '「', anchor: { from: 'b#1#1', to: 'b#2#2' }, reopen: true }),
    expect.objectContaining({ open: '『', anchor: { from: 'b#1#2', to: 'b#2#1' }, reopen: true }),
  ]);
  expect(brackets('「甲乙\n\n丙丁\n\n「戊己」」')).toHaveLength(2);
});
it('reports missing reopen marks and unclosed brackets at their source', () => {
  expect(parse('「甲乙\n\n「丙丁\n\n戊己」').diagnostics).toContainEqual(
    expect.objectContaining({ code: 'INCONSISTENT_REOPEN', line: 5, column: 1 })
  );
  expect(parse('「甲乙\n\n丙丁').diagnostics).toContainEqual(
    expect.objectContaining({ code: 'UNCLOSED_SYMBOL', line: 1, column: 1 })
  );
});
it('keeps escaped brackets as text', () => {
  const doc = document('＼「甲');
  expect(doc.tokens.map((token) => token.text)).toEqual(['「', '甲']);
  expect(doc.marks.filter((mark) => mark.type === 'bracket')).toEqual([]);
});
