/**
 * bracket の範囲の検査の時間の伸び方。pnpm test には入れず、手で流す:
 *   pnpm --filter @kanbun-skam/skam test:perf
 * 全パッケージを並列に流す負荷の中では時間が 13〜19 倍揺れ、閾値も比も安定しなかった。
 * 単独で流すと、n と 4n の時間の比は O(n log n) で約 4.6、全組を比べる O(n²) で 16 になる。
 */
import { describe, expect, it } from 'vitest';
import { validateSKAMDocument } from '../validator.js';
import { largeBracketInput } from './helpers/large-bracket-input.js';

const timeMs = (input: unknown): number => {
  const start = performance.now();
  validateSKAMDocument(input);
  return performance.now() - start;
};

// 小さい方と大きい方を交互に測り、それぞれの最小値を比べる
const growthRatio = (small: unknown, large: unknown): number => {
  let bestSmall = Infinity;
  let bestLarge = Infinity;
  for (let run = 0; run < 5; run++) {
    bestSmall = Math.min(bestSmall, timeMs(small));
    bestLarge = Math.min(bestLarge, timeMs(large));
  }
  return bestLarge / bestSmall;
};

describe('bracket の範囲の検査の時間', () => {
  it.each(['nested', 'same-start', 'crossing'] as const)(
    '%s は bracket の数にほぼ比例して伸びる',
    (kind) => {
      expect(
        growthRatio(largeBracketInput(kind, 5_000), largeBracketInput(kind, 20_000))
      ).toBeLessThan(10);
    }
  );
});
