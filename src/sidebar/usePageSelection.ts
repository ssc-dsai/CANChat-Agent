// Mirrors the text selected in this window's visible tab. Selecting sets it,
// selecting something else replaces it, deselecting (or leaving the page)
// clears it. Runs only while the panel is open.

import { useCallback, useEffect, useState } from 'preact/hooks';
import { installSelectionWatcher, SELECTION_PORT, type SelectionUpdate } from '../content/selectionWatcher';
import { MAX_SELECTION_CHARS, type PageSelection } from '../shared/pageSelection';

export function usePageSelection(): { selection: PageSelection | null; dismiss: () => void } {
  const [selection, setSelection] = useState<PageSelection | null>(null);
  /** Leave the current selection out until the user selects something else. */
  const dismiss = useCallback(() => setSelection(null), []);

  useEffect(() => {
    let windowId: number | undefined;
    let activeTabId: number | undefined;
    let port: chrome.runtime.Port | null = null;
    let attempt = 0; // Outdates an attach still in flight when a newer one starts.

    const detach = () => {
      attempt++;
      port?.disconnect(); // Does not fire our own onDisconnect.
      port = null;
      setSelection(null);
    };

    const attach = async (tabId: number) => {
      detach();
      const mine = attempt;
      activeTabId = tabId;
      try {
        await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          func: installSelectionWatcher,
          args: [SELECTION_PORT, MAX_SELECTION_CHARS],
        });
      } catch {
        return; // Browser page, web store, or a tab that has gone: nothing to watch.
      }
      if (mine !== attempt) return;

      const p = chrome.tabs.connect(tabId, { name: SELECTION_PORT });
      port = p;
      let owner = ''; // The frame the current selection is in.
      p.onMessage.addListener((update: SelectionUpdate) => {
        if (update.text) {
          owner = update.frame;
          void chrome.tabs
            .get(tabId)
            .then((tab) => {
              if (port !== p || owner !== update.frame) return;
              setSelection({
                text: update.text,
                totalChars: update.totalChars,
                tabId,
                title: tab.title ?? '',
                url: tab.url ?? '',
              });
            })
            .catch(() => {});
        } else if (update.frame === owner) {
          owner = '';
          setSelection(null);
        }
      });
      p.onDisconnect.addListener(() => {
        void chrome.runtime.lastError; // Read it so Chrome doesn't log it.
        if (port !== p) return;
        port = null;
        setSelection(null);
      });
    };

    const onActivated = (info: chrome.tabs.TabActiveInfo) => {
      if (info.windowId === windowId) void attach(info.tabId);
    };
    const onUpdated = (tabId: number, change: chrome.tabs.TabChangeInfo) => {
      // 'loading' covers pages that never finish loading (injection waits for
      // the DOM); 'complete' picks up frames added since.
      if (tabId === activeTabId && change.status) void attach(tabId);
    };

    let closed = false;
    void chrome.windows.getCurrent().then(async (win) => {
      if (closed) return;
      windowId = win.id;
      chrome.tabs.onActivated.addListener(onActivated);
      chrome.tabs.onUpdated.addListener(onUpdated);
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (!closed && activeTabId === undefined && tab?.id !== undefined) void attach(tab.id);
    });

    return () => {
      closed = true;
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      detach();
    };
  }, []);

  return { selection, dismiss };
}
