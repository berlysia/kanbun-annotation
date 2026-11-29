import { describe, expect, it } from 'vitest';
import { validateSKAMDocument } from '../validator.js';

const bracket = (from = 't1', to = 't4', extra: Record<string, unknown> = {}) => ({
  type: 'bracket',
  anchor: { from, to },
  open: '『',
  close: '』',
  ...extra,
});
const doc = (marks: unknown[], multi = false, reverse = false) => ({
  format: 'skam@0.1',
  tokens: Array.from(multi ? '天宝遺事云貴' : '天宝遺事云貴妃', (text, i) => ({
    id: `t${i + 1}`,
    text,
  })).sort((a, b) => (reverse ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id))),
  blocks: multi
    ? [
        { id: 'b1', tokenIds: ['t1', 't2'] },
        { id: 'b2', tokenIds: ['t3', 't4'] },
        { id: 'b3', tokenIds: ['t5', 't6'] },
      ]
    : [{ id: 'b1', tokenIds: ['t1', 't2', 't3', 't4', 't5', 't6', 't7'] }],
  marks,
  readings: [],
});
const errors = (input: unknown) => {
  const result = validateSKAMDocument(input);
  return result.valid ? [] : result.errors.map(({ kind, path }) => ({ code: kind, path }));
};

describe('bracket の検証', () => {
  it.each([
    bracket(),
    bracket('t1', 't4', { role: 'title' }),
    bracket('t1', 't4', { role: '任意の種別' }),
    bracket('t1', 't4', { open: '<', close: '&', role: '<script>' }),
    bracket('t1', 't4', { open: '👨‍👩‍👧' }),
    bracket('t1', 't4', { futureField: 1, reopen: true }),
  ])('妥当なフィールドを受け入れる %#', (mark) => expect(errors(doc([mark]))).toEqual([]));

  it.each(['<', '&', '"', "'", ';'])('記号 %j と role を変えずに保持する', (symbol) => {
    const input = doc([bracket('t1', 't4', { open: symbol, close: symbol, role: '<script>' })]);
    const result = validateSKAMDocument(input);
    expect(result.valid).toBe(true);
    if (result.valid) expect(result.document).toEqual(input);
  });

  it.each(['', ' ', '\u0007', '」」', '\u200d', '\u202e', '\u2066', '\u200b', '\u00ad', '\ufeff'])(
    'close の不可視または複数の書記素を拒む %j',
    (close) => {
      expect(errors(doc([bracket('t1', 't4', { close })]))).toContainEqual({
        code: 'INVALID_VALUE',
        path: 'marks[0].close',
      });
    }
  );

  it.each(['', ' ', '\u0007', '「「', '\u200d', '\u202e', '\u2066', '\u200b', '\u00ad', '\ufeff'])(
    '不可視または複数の書記素を拒む %j',
    (open) => {
      expect(errors(doc([bracket('t1', 't4', { open })]))).toContainEqual({
        code: 'INVALID_VALUE',
        path: 'marks[0].open',
      });
    }
  );
  it.each(['open', 'close'])('必須の %s を検査する', (field) => {
    const mark: Record<string, unknown> = bracket();
    delete mark[field];
    expect(errors(doc([mark]))).toContainEqual({
      code: 'MISSING_FIELD',
      path: `marks[0].${field}`,
    });
    mark[field] = 1;
    expect(errors(doc([mark]))).toContainEqual({ code: 'INVALID_TYPE', path: `marks[0].${field}` });
  });
  it.each([
    ['role', '', 'INVALID_VALUE'],
    ['role', 1, 'INVALID_TYPE'],
    ['punctuation', 'middle', 'INVALID_VALUE'],
    ['reopen', 'yes', 'INVALID_TYPE'],
  ])('%s の値を検査する', (field, value, code) => {
    expect(errors(doc([bracket('t1', 't4', { [field]: value })]))).toContainEqual({
      code,
      path: `marks[0].${field}`,
    });
  });
  it('文書順にブロックをまたぎ、ほかの型はまたがない', () => {
    expect(errors(doc([bracket('t1', 't6', { reopen: true })], true))).toEqual([]);
    expect(errors(doc([bracket('t5', 't2')], true))).toContainEqual({
      code: 'INVALID_ANCHOR',
      path: 'marks[0].anchor',
    });
    expect(errors(doc([bracket('t1', 't6')], true, true))).toEqual([]);
    expect(errors(doc([bracket('t6', 't1')], true, true))).toContainEqual({
      code: 'INVALID_ANCHOR',
      path: 'marks[0].anchor',
    });
    expect(
      errors(doc([{ type: 'emphasis', anchor: { from: 't1', to: 't3' } }], true))
    ).toContainEqual({ code: 'INVALID_ANCHOR', path: 'marks[0].anchor' });
  });
  it.each([
    [bracket('t1', 't3'), bracket('t2', 't4'), false],
    [bracket('t2', 't4'), bracket('t1', 't3'), false],
    [bracket('t1', 't3'), bracket('t2', 't5'), true],
    [bracket('t1', 't3'), bracket('t3', 't5'), false],
  ])('交差を後の mark に報告する %#', (a, b, multi) => {
    expect(errors(doc([a, b], multi))).toContainEqual({
      code: 'MARK_CONFLICT',
      path: 'marks[1].anchor',
    });
  });
  it('包含と一致を受け入れる', () => {
    expect(errors(doc([bracket('t1', 't4'), bracket('t2', 't3')]))).toEqual([]);
    expect(errors(doc([bracket('t1', 't3'), bracket('t1', 't3')]))).toEqual([]);
    expect(errors(doc([bracket('t1', 't3'), bracket('t1', 't5')]))).toEqual([]);
    expect(errors(doc([bracket('t1', 't2'), bracket('t3', 't5')]))).toEqual([]);
  });
  it('同じ終点の句点の順を検査する', () => {
    expect(
      errors(doc([bracket('t1', 't5', { punctuation: 'outside' }), bracket('t3', 't5')]))
    ).toContainEqual({ code: 'MARK_CONFLICT', path: 'marks[0].anchor' });
    for (const [outer, inner] of [
      [{}, { punctuation: 'outside' }],
      [{ punctuation: 'outside' }, { punctuation: 'outside' }],
      [{}, {}],
    ]) {
      expect(errors(doc([bracket('t1', 't5', outer), bracket('t3', 't5', inner)]))).toEqual([]);
    }
    expect(
      errors(doc([bracket('t1', 't5', { punctuation: 'outside' }), bracket('t1', 't5')]))
    ).toContainEqual({ code: 'MARK_CONFLICT', path: 'marks[0].anchor' });
    expect(
      errors(doc([bracket('t3', 't5'), bracket('t1', 't5', { punctuation: 'outside' })]))
    ).toContainEqual({ code: 'MARK_CONFLICT', path: 'marks[1].anchor' });
    expect(
      errors(doc([bracket('t1', 't5'), bracket('t1', 't5', { punctuation: 'outside' })]))
    ).toEqual([]);
  });
  it('未知の token は参照エラーだけにする', () => {
    expect(errors(doc([bracket('missing', 't4'), bracket('t2', 't4')]))).toEqual([
      { code: 'UNKNOWN_TOKEN_REF', path: 'marks[0].anchor.from' },
    ]);
    expect(errors(doc([bracket('t1', 'missing'), bracket('t2', 't4')]))).toEqual([
      { code: 'UNKNOWN_TOKEN_REF', path: 'marks[0].anchor.to' },
    ]);
  });
});
