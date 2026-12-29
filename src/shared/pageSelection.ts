// =============================================================================
// Text the user has highlighted on the page, as context for the next message.
//
// The side panel mirrors the live selection (sidebar/usePageSelection) and sends
// it with each message, so the model gets exactly what the panel shows. It is
// the top-priority source for that one turn. On the next turn the old block is
// cut out of the history (stripSelectionBlocks): text that is no longer selected
// is no longer in context, and a new selection replaces the old one.
// =============================================================================

import { wrapUntrusted } from './untrustedContent';

/** Longest selection sent to the model. Longer ones are cut, and say so. */
export const MAX_SELECTION_CHARS = 12_000;

export interface PageSelection {
  /** The selected text, at most MAX_SELECTION_CHARS. */
  text: string;
  /** Length before cutting. */
  totalChars: number;
  tabId: number;
  title: string;
  url: string;
}

const BLOCK_START = '[Selected text — the user has this highlighted on the page right now]';
const BLOCK_END = '[End of selected text]';
const REMOVED = '[Text that was selected for this message is no longer in context.]';

/** Check and trim a selection arriving over the port. Null when there is nothing usable. */
export function normalizeSelection(raw: unknown): PageSelection | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<PageSelection>;
  if (typeof s.text !== 'string' || !s.text.trim() || typeof s.tabId !== 'number') return null;
  return {
    text: s.text.slice(0, MAX_SELECTION_CHARS),
    totalChars: Math.max(s.text.length, typeof s.totalChars === 'number' ? s.totalChars : 0),
    tabId: s.tabId,
    title: typeof s.title === 'string' ? s.title : '',
    url: typeof s.url === 'string' ? s.url : '',
  };
}

/**
 * The selection plus the order in which to use sources. `repoOnly` turns (the
 * user picked a #knowledge-base) keep that repository as the evidence; the
 * selection then only says what the question is about.
 */
export function selectionBlock(selection: PageSelection, opts: { repoOnly: boolean }): string {
  const cut =
    selection.totalChars > selection.text.length
      ? `\n(First ${selection.text.length} of ${selection.totalChars} characters.)`
      : '';
  // Title and URL are page-controlled too, so they go inside the markers.
  const body = wrapUntrusted(
    'selected_text',
    `Page: "${selection.title}" ${selection.url}\n\n${selection.text}${cut}`,
  );
  const priority = opts.repoOnly
    ? 'The selected text tells you what the request is about ("this", "it", "here" mean the selection). Take the evidence for your answer from the selected repository.'
    : 'Use sources in this order: ' +
      '(1) The selected text. "This", "it" or "here" mean the selection, and it takes precedence over everything else. ' +
      `(2) The rest of the page it came from, for surrounding context: call get_tab_content with tabId ${selection.tabId}, unless that page's text is already in this message ` +
      'or the request only concerns the wording of the selection (translate, rewrite, fix grammar). ' +
      '(3) Your general knowledge, only for what the selection and page do not cover; say when you rely on it. ' +
      'Search the web only if the user asks, or if the answer needs current facts none of these can give. ' +
      'If the request is clearly unrelated to the selection, ignore the selection.';
  return `${BLOCK_START}\n${body}\n${priority}\n${BLOCK_END}`;
}

function stripText(text: string): string {
  const start = text.indexOf(BLOCK_START);
  if (start < 0) return text;
  // The selection itself could contain the end marker, so look for it only
  // after the wrapper closes (wrapUntrusted defangs closing tags in its body).
  const close = text.indexOf('</untrusted_content>', start);
  const end = close < 0 ? -1 : text.indexOf(BLOCK_END, close);
  if (end < 0) return text;
  return text.slice(0, start) + REMOVED + text.slice(end + BLOCK_END.length);
}

/** Remove earlier turns' selections from the history. Message count is unchanged. */
export function stripSelectionBlocks<M extends { role: string; content?: unknown }>(messages: M[]): void {
  messages.forEach((m, i) => {
    if (m.role !== 'user') return;
    if (typeof m.content === 'string') {
      const content = stripText(m.content);
      if (content !== m.content) messages[i] = { ...m, content };
    } else if (Array.isArray(m.content)) {
      messages[i] = {
        ...m,
        content: m.content.map((p: { type?: string; text?: string }) =>
          p.type === 'text' && typeof p.text === 'string' ? { ...p, text: stripText(p.text) } : p,
        ),
      };
    }
  });
}
