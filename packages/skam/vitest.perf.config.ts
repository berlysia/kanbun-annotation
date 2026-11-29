import { defineConfig } from 'vitest/config';

// 時間を測るテスト。pnpm test の並列の負荷の中では揺れるので、test:perf で単独に流す
export default defineConfig({
  test: {
    include: ['src/**/*.perf.ts'],
  },
});
