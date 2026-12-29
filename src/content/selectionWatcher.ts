// =============================================================================
// Selection watcher — injected by the side panel into every frame of the tab
// the user is looking at (chrome.scripting.executeScript with `func`).
//
// It does nothing until the panel opens a port to it, and stops when that port
// closes, so no page is watched while the panel is shut. Traffic runs only over
// that panel-initiated port: content scripts still never send runtime messages
// (see shared/senderTrust.ts).
//
// The function is serialized into the page, so it must not reference anything
// outside its own body.
// =============================================================================

export const SELECTION_PORT = 'ba_selection';

/** Posted by a frame whenever its selection changes ('' = nothing selected). */
export interface SelectionUpdate {
  frame: string;
  text: string;
  totalChars: number;
}

export function installSelectionWatcher(portName: string, maxChars: number): void {
  const w = window as unknown as { __baSelectionConnect?: (port: chrome.runtime.Port) => void };
  // Replace any earlier copy: after an extension reload it is orphaned.
  if (w.__baSelectionConnect) {
    try {
      chrome.runtime.onConnect.removeListener(w.__baSelectionConnect);
    } catch {
      // Prior context already invalidated.
    }
  }

  const readSelection = (): string => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (active instanceof HTMLTextAreaElement) {
      const picked = active.value.slice(active.selectionStart, active.selectionEnd);
      if (picked.trim()) return picked.trim();
    }
    // Single-line fields are skipped: many select their content on focus, and
    // they hold passwords, card numbers and one-time codes.
    if (
      active instanceof HTMLInputElement &&
      !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(active.type)
    ) {
      return '';
    }
    return (window.getSelection()?.toString() ?? '').trim();
  };

  const onConnect = (port: chrome.runtime.Port): void => {
    if (port.name !== portName) return;
    const frame = Math.random().toString(36).slice(2);
    let last = '';
    let timer: ReturnType<typeof setTimeout> | undefined;

    const post = (text: string): void => {
      if (text === last) return;
      last = text;
      try {
        port.postMessage({ frame, text: text.slice(0, maxChars), totalChars: text.length });
      } catch {
        stop();
      }
    };
    const check = (): void => {
      clearTimeout(timer);
      // Wait for a drag to settle rather than posting every intermediate range.
      timer = setTimeout(() => post(readSelection()), 150);
    };
    const onPageHide = (): void => post('');
    const events = ['selectionchange', 'select', 'mouseup', 'keyup'];
    const stop = (): void => {
      clearTimeout(timer);
      for (const e of events) document.removeEventListener(e, check, true);
      window.removeEventListener('pagehide', onPageHide);
    };

    for (const e of events) document.addEventListener(e, check, true);
    window.addEventListener('pagehide', onPageHide);
    port.onDisconnect.addListener(stop);
    post(readSelection()); // Text may already be selected when the panel opens.
  };

  w.__baSelectionConnect = onConnect;
  chrome.runtime.onConnect.addListener(onConnect);
}
