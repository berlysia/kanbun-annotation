/**
 * 多数の bracket を持つ文書。validator の判定の結果と、時間の伸び方の検査で使う。
 *
 * - nested: count 個のブロックに 1 字ずつ置き、i 番目の bracket は t_i から最後の字まで（入れ子）
 * - same-start: 1 ブロック、i 番目の bracket は t0 から t_(i+1) まで（同じ from の入れ子）
 * - crossing: 1 ブロック、i 番目の bracket は t_i から t_(count/2+i) まで（隣り合う組が交差する）
 */
export type LargeBracketKind = 'nested' | 'same-start' | 'crossing';

export function largeBracketInput(kind: LargeBracketKind, count: number): Record<string, unknown> {
  const tokenCount = kind === 'crossing' ? count + count / 2 : count + 1;
  const tokens = Array.from({ length: tokenCount }, (_, i) => ({ id: `t${i}`, text: '天' }));
  const marks = Array.from({ length: count }, (_, i) => {
    const anchor =
      kind === 'nested'
        ? { from: `t${i}`, to: `t${count}` }
        : kind === 'same-start'
          ? { from: 't0', to: `t${i + 1}` }
          : { from: `t${i}`, to: `t${count / 2 + i}` };
    return { type: 'bracket', anchor, open: '「', close: '」' };
  });
  const blocks =
    kind === 'nested'
      ? tokens.map(({ id }, i) => ({ id: `b${i}`, tokenIds: [id] }))
      : [{ id: 'b1', tokenIds: tokens.map(({ id }) => id) }];
  return { format: 'skam@0.1', tokens, blocks, marks, readings: [] };
}
