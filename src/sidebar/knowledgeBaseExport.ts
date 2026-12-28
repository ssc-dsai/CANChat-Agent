// Single-file HTML export of a notebook's generated overview.
// Reuses the standalone-HTML pattern from conversationExport.ts —
// this module is a pure renderer (no chrome.* calls); the caller fetches the
// data and passes it in, matching how exportConversationHtml is invoked.

import type { NotebookOverview } from '../shared/types';
import { escapeHtml, renderMarkdown, downloadBlob } from './conversationExport';
import { EXPORT_CSP_META } from './safeHtml';

export function renderNotebookSection(overview: NotebookOverview | null): string {
  if (!overview) return '';
  const topics = overview.keyTopics.length
    ? `<div class="kb-chips">${overview.keyTopics.map((t) => `<span class="kb-chip">${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  const questions = overview.suggestedQuestions.length
    ? `<ul class="kb-questions-list">${overview.suggestedQuestions.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
    : '';
  return (
    `<section class="kb-section" id="overview">` +
    `<div class="kb-section-header"><h2>Overview</h2></div>` +
    `<div class="kb-card">` +
    `<div class="md">${renderMarkdown(overview.overviewMarkdown)}</div>` +
    topics +
    (questions ? `<div class="kb-suggested"><h3>Suggested questions</h3>${questions}</div>` : '') +
    `</div>` +
    `</section>`
  );
}

const KB_STYLE = `
  html { scroll-behavior: smooth; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.6;
    color: #1e293b;
    background: #f8fafc;
    margin: 0;
    padding: 0;
  }
  .wrap {
    max-width: 880px;
    margin: 32px auto;
    padding: 32px 40px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);
  }
  .doc-head {
    margin-bottom: 28px;
    padding-bottom: 16px;
    border-bottom: 2px solid #e2e8f0;
  }
  .doc-head h1 {
    margin: 0 0 6px;
    font-size: 26px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.02em;
  }
  .doc-head .meta {
    font-size: 13px;
    color: #64748b;
  }

  /* Sections & Cards */
  .kb-section {
    margin: 36px 0;
    scroll-margin-top: 20px;
  }
  .kb-section-header {
    border-bottom: 2px solid #e2e8f0;
    padding-bottom: 8px;
    margin-bottom: 16px;
  }
  .kb-section h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
  }
  .kb-section h3 {
    margin: 20px 0 10px;
    font-size: 15px;
    font-weight: 700;
    color: #334155;
  }

  .kb-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 20px;
  }

  .kb-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 16px 0 8px;
  }
  .kb-chip {
    font-size: 12px;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: 12px;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
  }

  .kb-suggested {
    margin-top: 18px;
    padding-top: 12px;
    border-top: 1px solid #f1f5f9;
  }
  .kb-questions-list {
    padding-left: 1.2em;
    margin: 6px 0;
    font-size: 13.5px;
    color: #334155;
  }
  .kb-questions-list li {
    margin-bottom: 4px;
  }

  .kb-note {
    font-size: 12px;
    color: #64748b;
    margin-top: 4px;
  }

  /* Print Stylesheet */
  @media print {
    body { background: #ffffff; }
    .wrap { border: none; box-shadow: none; padding: 0; margin: 0; max-width: 100%; }
    .kb-section { page-break-inside: avoid; }
  }
`;

export interface KnowledgeBaseExportData {
  notebook: NotebookOverview | null;
}

/** A filename-safe slug for a repo/notebook name. */
function slug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'notebook';
}

/** Clean up raw repo names when an AI title is not present (strips emoji/prefixes/underscores). */
function cleanTitleFallback(repo: string): string {
  let name = repo.replace(/^(?:☁|📁|📧|📄|\u2601|\uD83C[\uDF00-\uDFFF]|\uD83D[\uDC00-\uDDFF])\s*/u, '');
  name = name.replace(/^(?:SharePoint\s*-\s*|Mailbox\s*-\s*)/i, '');
  name = name.replace(/[_-]+/g, ' ').trim();
  if (name) {
    return name.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return repo;
}

/** Build a standalone HTML document for a notebook's Knowledge Base artifacts and download it. */
export function exportKnowledgeBaseHtml(repo: string, data: KnowledgeBaseExportData): void {
  const now = new Date();

  const aiTitle = data.notebook?.title?.trim();
  const displayTitle = aiTitle || cleanTitleFallback(repo);

  const body = renderNotebookSection(data.notebook) || '<p class="kb-note">Nothing has been generated for this notebook yet.</p>';

  const subtitleMeta = `<div class="meta">Repository: ${escapeHtml(repo)} &bull; Exported ${escapeHtml(now.toLocaleString())}</div>`;

  const html =
    `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n${EXPORT_CSP_META}\n` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<title>${escapeHtml(displayTitle)} &mdash; Knowledge Base export</title>\n` +
    `<style>${KB_STYLE}</style>\n</head>\n<body>\n<div class="wrap">\n` +
    `<div class="doc-head"><h1>${escapeHtml(displayTitle)}</h1>` +
    `${subtitleMeta}</div>\n` +
    body +
    `\n</div>\n</body>\n</html>\n`;

  downloadBlob(html, 'text/html', `kb-${slug(displayTitle)}-${now.toISOString().slice(0, 10)}.html`);
}
