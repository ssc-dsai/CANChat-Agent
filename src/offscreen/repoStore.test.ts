import { beforeEach, describe, expect, it, vi } from 'vitest';

// repoIngestLocalBatch dynamically imports localEmbed.ts, which needs a real
// browser (LiteRT/WASM, chrome.runtime.getURL) — mock it with a deterministic
// per-text embedder so the fused offscreen op can be tested against the same
// "two separate calls" reference path without a real model.
const embedTextsLocalMock = vi.fn(async (texts: string[], model?: string) => ({
  vectors: texts.map((t) => Array.from({ length: 8 }, (_, i) => Math.sin(t.length + i) + 1.5)),
  model: model ?? 'all-MiniLM-L6-v2-litert',
}));
vi.mock('./localEmbed', () => ({
  embedTextsLocal: (texts: string[], model?: string) => embedTextsLocalMock(texts, model),
  DEFAULT_LOCAL_MODEL: 'all-MiniLM-L6-v2-litert',
}));

import {
  repoAdd,
  repoAddBatch,
  repoDeleteDoc,
  repoExportOne,
  repoImportOne,
  repoIngestLocalBatch,
  repoList,
  repoNotebookGet,
  repoNotebookSample,
  repoNotebookSet,
  repoSearch,
} from './repoStore';
import type { NotebookOverview } from '../shared/types';
import { installFakeOpfs } from './fakeOpfs';

const vec = (n: number, seed: number): number[] => Array.from({ length: n }, (_, i) => Math.sin(seed + i) + 1.5);

beforeEach(() => {
  // repoStore consults the vault (chrome.storage) to decide whether to
  // encrypt. Empty storage ⇒ no vault ⇒ plaintext, so these existing tests are
  // unaffected. (Encryption behavior is covered in repoEncryption.test.ts.)
  installFakeOpfs();
  embedTextsLocalMock.mockClear();
});

describe('repoStore model lock', () => {
  it('refuses an add from a different embedder than the repo was built with', async () => {
    await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm' });
    await expect(
      repoAdd('r', { name: 'b', url: 'file:///b' }, ['world'], [vec(8, 2)], { embedModel: 'external:te3' }),
    ).rejects.toThrow(/built with embedder "local:minilm".*"external:te3"/);
  });

  it('allows further adds from the same embedder', async () => {
    await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm' });
    const res = await repoAdd('r', { name: 'b', url: 'file:///b' }, ['world'], [vec(8, 2)], { embedModel: 'local:minilm' });
    expect(res.chunkCount).toBe(2);
  });

  it('refuses a query embedded by a different model', async () => {
    await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm' });
    await expect(repoSearch('r', vec(8, 3), 3, 'external:te3')).rejects.toThrow(/Re-index the repo/);
  });

  it('clears the model lock after the repo is emptied, allowing a re-index with a new model', async () => {
    const { docId } = await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], {
      embedModel: 'local:minilm',
    });
    await repoDeleteDoc('r', docId);
    // Now a different embedder is accepted (re-index).
    const res = await repoAdd('r', { name: 'b', url: 'file:///b' }, ['world'], [vec(8, 2)], { embedModel: 'external:te3' });
    expect(res.chunkCount).toBe(1);
  });
});

describe('repoSearch redundant-normalization skip', () => {
  it('skips query normalization for a local: embedModel repo but not for an external: one', async () => {
    // The local embedder's own model graph already normalizes its output, so
    // repoSearch is expected to pass an un-normalized query straight through
    // for a `local:`-tagged repo, and to still normalize it for `external:`.
    await repoAdd('r-local', { name: 'a', url: 'file:///a' }, ['alpha'], [[1, 0]], { embedModel: 'local:minilm' });
    await repoAdd('r-ext', { name: 'a', url: 'file:///a' }, ['alpha'], [[1, 0]], { embedModel: 'external:te3' });

    const nonUnitQuery = [0.9, 0]; // magnitude 0.9 -- deliberately not unit-norm
    const localRes = await repoSearch('r-local', nonUnitQuery, 1, 'local:minilm');
    const extRes = await repoSearch('r-ext', nonUnitQuery, 1, 'external:te3');

    // Same single chunk either way, but the un-normalized query yields a
    // score scaled by ~0.9 relative to the normalized (external) computation
    // -- proof the local path genuinely skipped normalization end-to-end,
    // not just that scoreVectors' own unit test passed in isolation. Ratio
    // (not absolute score) comparison, since int8 quantization rounding adds
    // discrete noise absolute scores don't tolerate at this precision.
    expect(localRes.results[0].score / extRes.results[0].score).toBeCloseTo(0.9, 1);
  });
});

describe('repoIngestLocalBatch', () => {
  const docs = [
    { doc: { name: 'a', url: 'file:///a' }, chunks: ['alpha one', 'alpha two'] },
    { doc: { name: 'b', url: 'file:///b' }, chunks: ['beta one'] },
  ];

  it('produces the same stored chunks/vectors as calling embedTextsLocal then repoAddBatch separately', async () => {
    // Reference path: the two-step sequence repoIngestLocalBatch replaces.
    const allChunks = docs.flatMap((d) => d.chunks);
    const { vectors } = await embedTextsLocalMock(allChunks);
    let offset = 0;
    const withVectors = docs.map((d) => {
      const v = vectors.slice(offset, offset + d.chunks.length);
      offset += d.chunks.length;
      return { doc: d.doc, chunks: d.chunks, vectors: v };
    });
    await repoAddBatch('repo-reference', withVectors, { embedModel: 'local:all-MiniLM-L6-v2-litert' });

    // Fused path under test.
    const results = await repoIngestLocalBatch('repo-fused', docs, { model: 'all-MiniLM-L6-v2-litert' });
    expect(results.every((r) => r.ok)).toBe(true);

    const reference = await repoExportOne('repo-reference');
    const fused = await repoExportOne('repo-fused');
    expect(fused?.vectorsB64).toBe(reference?.vectorsB64); // same embeddings, same quantization
    expect((fused?.chunks as Array<{ text: string }>).map((c) => c.text)).toEqual(
      (reference?.chunks as Array<{ text: string }>).map((c) => c.text),
    );
    expect(fused?.meta).toMatchObject({ embedModel: 'local:all-MiniLM-L6-v2-litert', chunkCount: 3 });
  });

  it('embeds every document\'s chunks in a single embedTextsLocal call, not once per document', async () => {
    await repoIngestLocalBatch('repo-x', docs, { model: 'all-MiniLM-L6-v2-litert' });
    expect(embedTextsLocalMock).toHaveBeenCalledTimes(1);
    expect(embedTextsLocalMock.mock.calls[0][0]).toEqual(['alpha one', 'alpha two', 'beta one']);
  });

  it('degrades every document to a per-doc error when the embed call fails, instead of throwing', async () => {
    embedTextsLocalMock.mockRejectedValueOnce(new Error('model load failed'));
    const results = await repoIngestLocalBatch('repo-y', docs, { model: 'all-MiniLM-L6-v2-litert' });
    expect(results).toHaveLength(2);
    expect(results.every((r) => !r.ok && r.error.includes('model load failed'))).toBe(true);
  });

  it('returns [] for an empty batch without calling the embedder', async () => {
    const results = await repoIngestLocalBatch('repo-z', []);
    expect(results).toEqual([]);
    expect(embedTextsLocalMock).not.toHaveBeenCalled();
  });
});

describe('repoStore folder metadata', () => {
  it('stamps kind:folder and per-doc path/mtime/size for incremental sync', async () => {
    await repoAdd('f', { name: 'notes/a.md', url: 'file:///notes/a.md' }, ['hi'], [vec(8, 1)], {
      embedModel: 'local:minilm',
      kind: 'folder',
      docExtra: { path: 'notes/a.md', mtime: 1234, size: 99 },
    });
    const list = await repoSearch('f', vec(8, 1), 1, 'local:minilm');
    expect(list.results.length).toBe(1);
  });
});

describe('notebook overview', () => {
  const overview: NotebookOverview = {
    overviewMarkdown: '## About\nArctic shipping.',
    keyTopics: ['shipping', 'arctic'],
    suggestedQuestions: ['What routes are covered?'],
    docCount: 1,
    chunkCount: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('returns null when no overview has been generated', async () => {
    await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm' });
    expect(await repoNotebookGet('r')).toBeNull();
  });

  it('round-trips a stored overview', async () => {
    await repoAdd('r', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm' });
    await repoNotebookSet('r', overview);
    expect(await repoNotebookGet('r')).toEqual(overview);
  });

  it('samples chunks strided across the corpus, with docs and total count', async () => {
    const five = (p: string) => [p + '0', p + '1', p + '2', p + '3', p + '4'];
    await repoAdd('r', { name: 'a', url: 'file:///a' }, five('a'), five('a').map((_, i) => vec(8, i)), { embedModel: 'local:minilm' });
    await repoAdd('r', { name: 'b', url: 'file:///b' }, five('b'), five('b').map((_, i) => vec(8, i + 5)), { embedModel: 'local:minilm' });

    const s = await repoNotebookSample('r', 4);
    expect(s.chunkCount).toBe(10);
    expect(s.docs.map((d) => d.name)).toEqual(['a', 'b']);
    expect(s.samples.length).toBe(4); // stride = floor(10/4) = 2 → indices 0,2,4,6
    expect(s.samples[0].text).toBe('a0');
  });

  it('handles an empty repo', async () => {
    expect(await repoNotebookSample('empty')).toEqual({ docs: [], chunkCount: 0, samples: [] });
  });
});

describe('repoList', () => {
  it('excludes the reserved kind:memory repo (internal plumbing, not a user knowledge base)', async () => {
    await repoAdd('notes', { name: 'a', url: 'file:///a' }, ['hello'], [vec(8, 1)], { embedModel: 'local:minilm', kind: 'page' });
    await repoAdd('__memory__', { name: 'Fact', url: 'memory:m1' }, ['fact'], [vec(8, 2)], { embedModel: 'local:minilm', kind: 'memory' });
    const list = await repoList();
    expect(list.map((r) => r.name)).toEqual(['notes']);
  });
});

describe('repoExportOne and repoImportOne', () => {
  it('round-trips a single repository with metadata, chunks, and overview', async () => {
    await repoAdd('Original Repo', { name: 'doc1.md', url: 'file:///doc1.md' }, ['Content chunk text.'], [vec(8, 1)], { embedModel: 'local:minilm' });

    const overview: NotebookOverview = {
      title: 'AI Notebook Title',
      overviewMarkdown: 'Overview content.',
      keyTopics: ['topic1'],
      suggestedQuestions: ['Q1?'],
      docCount: 1,
      chunkCount: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
    };
    await repoNotebookSet('Original Repo', overview);

    const exported = await repoExportOne('Original Repo');
    expect(exported).not.toBeNull();
    expect(exported?.name).toBe('Original Repo');
    expect(exported?.notebook).toEqual(overview);
    expect((exported?.meta as { corpusRevision?: number }).corpusRevision).toBe(1);

    // Import under a new target name
    const impRes = await repoImportOne(exported!, 'Imported Repo');
    expect(impRes.ok).toBe(true);
    expect(impRes.name).toBe('Imported Repo');
    expect(await repoNotebookGet('Imported Repo')).toEqual(overview);

    // Verify search works in imported repo
    const searchRes = await repoSearch('Imported Repo', vec(8, 1), 5);
    expect(searchRes.results).toHaveLength(1);
    expect(searchRes.results[0].text).toBe('Content chunk text.');
  });

  it('imports an older archive that still carries graph/studio fields, ignoring them', async () => {
    await repoAdd('Legacy', { name: 'doc.md', url: 'file:///doc.md' }, ['Legacy content.'], [vec(8, 1)], { embedModel: 'local:minilm' });
    const exported = await repoExportOne('Legacy');
    const legacy = { ...exported!, graph: { nodes: [{ label: 'Old' }] }, studio: { outputs: {} } };

    const impRes = await repoImportOne(legacy, 'Legacy Imported');
    expect(impRes.ok).toBe(true);
    const reExported = await repoExportOne('Legacy Imported');
    expect(reExported).not.toHaveProperty('graph');
    expect(reExported).not.toHaveProperty('studio');
    expect((await repoSearch('Legacy Imported', vec(8, 1), 5)).results[0].text).toBe('Legacy content.');
  });
});
