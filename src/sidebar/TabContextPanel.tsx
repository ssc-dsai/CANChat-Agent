import { memo } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { SidebarCommand } from '../shared/messages';
import type { TabContextSummary } from '../shared/types';
import { UPLOAD_ACCEPT } from '../shared/uploadFile';
import { useT } from './i18n';

interface Props {
  context: TabContextSummary | null;
  send: (command: SidebarCommand) => void;
  /** Files picked with "+ Files" — the parent opens the knowledge-base uploader with them. */
  onFiles: (files: File[]) => void;
  /** True until a model is configured. */
  disabled: boolean;
}

const STALE_AFTER_MS = 5 * 60 * 1000;
// The last knowledge base something was saved to, so the next save is one click.
const LAST_REPO_KEY = 'ba_last_repo';

export const TabContextPanel = memo(function TabContextPanel({ context, send, onFiles, disabled }: Props) {
  const t = useT();
  // Re-render every 30s so staleness indicators stay honest.
  const [, setTick] = useState(0);
  const [repo, setRepo] = useState(() => localStorage.getItem(LAST_REPO_KEY) ?? '');
  const [repoNames, setRepoNames] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  // Populate the dropdown with existing knowledge-base names. Re-fetched when
  // the field is focused so deletions made elsewhere are reflected.
  const loadRepoNames = () => {
    chrome.runtime
      .sendMessage({ type: 'repo_list' })
      .then((list: Array<{ name: string }> | undefined) => {
        if (Array.isArray(list)) setRepoNames(list.map((r) => r.name));
      })
      .catch(() => {});
  };
  useEffect(() => {
    loadRepoNames();
  }, []);

  const addToRepo = (scope: 'tab' | 'group') => {
    const name = repo.trim();
    if (!name) return;
    localStorage.setItem(LAST_REPO_KEY, name);
    send({ type: 'capture_to_repo', repo: name, scope });
  };

  const isStale = (capturedAt: string) =>
    Date.now() - new Date(capturedAt).getTime() > STALE_AFTER_MS;

  const tabs = context?.tabs ?? [];

  return (
    <div class="context-panel">
      <div class="repo-actions">
        <div class="repo-input-wrap">
          <input
            class="repo-input"
            type="text"
            list="repo-names"
            aria-label={t('context.knowledgeBase')}
            placeholder={t('context.knowledgeBase')}
            value={repo}
            onFocus={loadRepoNames}
            onInput={(e) => setRepo((e.target as HTMLInputElement).value)}
          />
          {repo && (
            <button
              class="repo-clear"
              type="button"
              aria-label={t('context.clear')}
              title={t('context.clear')}
              onClick={() => setRepo('')}
            >
              ✕
            </button>
          )}
        </div>
        <datalist id="repo-names">
          {repoNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button
          class="btn btn-small"
          title={repo.trim() ? t('context.addTabHint') : t('context.nameFirst')}
          disabled={!repo.trim()}
          onClick={() => addToRepo('tab')}
        >
          {t('context.addTab')}
        </button>
        <button
          class="btn btn-small"
          title={repo.trim() ? t('context.addGroupHint') : t('context.nameFirst')}
          disabled={!repo.trim()}
          onClick={() => addToRepo('group')}
        >
          {t('context.addGroup')}
        </button>
        <button
          class="btn btn-small"
          data-testid="attach"
          title={t('repos.upload.attach')}
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
        >
          {t('context.addFiles')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={UPLOAD_ACCEPT}
          data-testid="attach-input"
          style="display:none"
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            onFiles(Array.from(input.files ?? []));
            input.value = '';
          }}
        />
      </div>
      {tabs.length > 0 && (
        <div class="context-head">
          <span>{t('context.reading', { n: String(tabs.length) })}</span>
          <button class="link-btn" onClick={() => send({ type: 'refresh_context' })}>
            {t('context.refresh')}
          </button>
        </div>
      )}
      {tabs.length > 0 && (
        <ul class="context-tabs">
          {tabs.map((ct) => (
            <li key={ct.tabId} class="context-tab" title={ct.url}>
              <span class={`dot dot-${ct.extractionStatus}`} />
              <span class="context-tab-title">{ct.title || ct.url}</span>
              {isStale(ct.capturedAt) && <span class="stale-tag">{t('context.stale')}</span>}
              {ct.extractionStatus !== 'ok' && ct.extractionStatus !== 'partial' && (
                <span class="stale-tag">{ct.extractionStatus}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
