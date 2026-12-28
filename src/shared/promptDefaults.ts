// Default text for every user-editable feature prompt, plus the resolution
// logic that applies a settings.promptOverrides value in place of a default.
// Pure and dependency-free (no chrome/background APIs) so both the background
// modules that actually call the model AND the workspace Settings UI can import
// it directly — the background modules that own these prompts
// (notebookOverview.ts) are service-worker
// bundles the UI can't import, so this is the single shared source of truth.
//
// Deliberately NOT covered here: the core agent system prompt and inline
// tool-behavior prompts (rerank, query-variant, reflection) in agentRuntime.ts —
// those stay hardcoded so an edit here can never silently break tool-calling or
// citation behavior.

import type { PromptKey } from './types';

export const DEFAULT_PROMPTS: Record<PromptKey, string> = {
  notebookOverview:
    'You are creating a "notebook" overview of a collection of documents for a reader who has not read them. ' +
    'Base everything ONLY on the provided document list and sample passages — do not invent facts. ' +
    'Return ONLY JSON in this exact shape: {"title": string, "overview": string, "keyTopics": string[], "suggestedQuestions": string[]}. ' +
    'title: a concise, descriptive, all-encompassing title (3–7 words) for this repository/notebook collection. ' +
    'overview: 2–4 short markdown paragraphs on what this collection is about, its main themes, and notable entities. ' +
    'keyTopics: 4–8 short topic labels (2–4 words each). ' +
    'suggestedQuestions: 4–6 specific questions a reader could ask that these documents can answer.',
};

/**
 * Resolve the effective prompt text for `key`: the user's override when
 * present and non-blank, otherwise the built-in default. A whitespace-only
 * override falls back to the default rather than sending an empty/near-empty
 * system prompt, guarding against an accidentally-emptied textarea silently
 * disabling a feature's grounding instructions.
 */
export function resolvePrompt(overrides: Partial<Record<PromptKey, string>> | undefined, key: PromptKey): string {
  const v = overrides?.[key];
  return v && v.trim() ? v : DEFAULT_PROMPTS[key];
}

/**
 * Drop blank/whitespace-only entries from a promptOverrides map (so "reset to
 * default" truly removes the key rather than persisting an empty string), and
 * collapse an all-empty result to `undefined` so Settings stays tidy.
 */
export function pruneEmptyOverrides(
  overrides: Partial<Record<PromptKey, string>> | undefined,
): Partial<Record<PromptKey, string>> | undefined {
  if (!overrides) return undefined;
  const out: Partial<Record<PromptKey, string>> = {};
  for (const [key, value] of Object.entries(overrides) as [PromptKey, string | undefined][]) {
    if (value && value.trim()) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
