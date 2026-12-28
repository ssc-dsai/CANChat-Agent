// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportKnowledgeBaseHtml, renderNotebookSection } from './knowledgeBaseExport';
import type { NotebookOverview } from '../shared/types';
import * as conversationExport from './conversationExport';

describe('renderNotebookSection', () => {
  it('empty state does not throw and renders nothing', () => {
    expect(renderNotebookSection(null)).toBe('');
  });

  it('renders overview markdown, topic chips, and suggested questions', () => {
    const overview: NotebookOverview = {
      overviewMarkdown: '## About\nArctic shipping.',
      keyTopics: ['shipping', 'arctic'],
      suggestedQuestions: ['What routes are covered?'],
      docCount: 1,
      chunkCount: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
    };
    const html = renderNotebookSection(overview);
    expect(html).toContain('Arctic shipping');
    expect(html).toContain('shipping');
    expect(html).toContain('What routes are covered?');
    expect(html).toContain('id="overview"');
  });
});

describe('exportKnowledgeBaseHtml', () => {
  afterEach(() => vi.restoreAllMocks());

  it('downloads a standalone HTML file containing the overview', () => {
    const spy = vi.spyOn(conversationExport, 'downloadBlob').mockImplementation(() => {});
    const overview: NotebookOverview = {
      overviewMarkdown: 'Overview text.',
      keyTopics: ['topic1'],
      suggestedQuestions: [],
      docCount: 1,
      chunkCount: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
    };

    exportKnowledgeBaseHtml('My Repo', { notebook: overview });
    expect(spy).toHaveBeenCalledTimes(1);
    const [content, type, filename] = spy.mock.calls[0];
    expect(type).toBe('text/html');
    expect(content).toContain('<!doctype html>');
    expect(content).toContain('id="overview"');
    expect(content).toContain('Overview text.');
    expect(filename).toMatch(/^kb-my-repo-\d{4}-\d{2}-\d{2}\.html$/);
  });

  it('uses AI-generated title as the document heading when available', () => {
    const spy = vi.spyOn(conversationExport, 'downloadBlob').mockImplementation(() => {});
    const overview: NotebookOverview = {
      title: 'Comprehensive Arctic Maritime Strategy',
      overviewMarkdown: 'Overview text.',
      keyTopics: ['topic1'],
      suggestedQuestions: [],
      docCount: 1,
      chunkCount: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
    };

    exportKnowledgeBaseHtml('repo-folder-name', { notebook: overview });
    expect(spy).toHaveBeenCalledTimes(1);
    const [content, _type, filename] = spy.mock.calls[0];
    expect(content).toContain('Comprehensive Arctic Maritime Strategy');
    expect(content).toContain('Repository: repo-folder-name');
    expect(filename).toMatch(/^kb-comprehensive-arctic-maritime-strategy-\d{4}-\d{2}-\d{2}\.html$/);
  });
});
