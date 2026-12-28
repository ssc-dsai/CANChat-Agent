import { describe, expect, it } from 'vitest';
import {
  RETRIEVAL_BENCHMARK_THRESHOLDS,
  RETRIEVAL_BENCHMARK_VERSION,
  runRetrievalBenchmark,
} from './retrievalBenchmark';

describe('retrieval benchmark', () => {
  it('keeps hybrid retrieval above its threshold without invalid references', () => {
    const result = runRetrievalBenchmark();

    expect(result.version).toBe(RETRIEVAL_BENCHMARK_VERSION);
    expect(result.variants.hybrid.at1.hitRateAtK).toBeGreaterThanOrEqual(RETRIEVAL_BENCHMARK_THRESHOLDS.hybridHitAt1);
    expect(result.variants.multiQuery.at1.hitRateAtK).toBeGreaterThanOrEqual(RETRIEVAL_BENCHMARK_THRESHOLDS.hybridHitAt1);
    expect(Object.values(result.variants).every((variant) => variant.at3.invalidResultCount === 0)).toBe(true);
  });
});
