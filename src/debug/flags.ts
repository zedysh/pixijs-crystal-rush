/**
 * URL switches for the debug tools. This file is tiny and has no imports, so the game can
 * check them without pulling the tools into the main bundle.
 *
 *   ?debug         stats panel, lil-gui controls and the PixiJS DevTools hook
 *   ?debug=hidden  the same, loaded but out of sight until the debug key is pressed
 *   ?spector       all of that, plus Spector.js watching the WebGL context from the first frame
 *
 * The debug key (` on most keyboards, the one left of 1) reloads the page with ?debug when the
 * tools are off, and shows or hides them once they are on.
 */
const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

export const SPECTOR = params.has('spector');
export const DEBUG_TOOLS = params.has('debug') || SPECTOR;
export const DEBUG_START_HIDDEN = params.get('debug') === 'hidden';

/** `KeyboardEvent.code`, so it is the same physical key whatever the keyboard layout. */
export const DEBUG_KEY = 'Backquote';

export const isDebugKey = (e: KeyboardEvent) =>
  e.code === DEBUG_KEY &&
  !e.ctrlKey &&
  !e.metaKey &&
  !e.altKey &&
  !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement);

/** With the tools off: the debug key reloads the page with ?debug. Returns a cleanup function. */
export function listenForDebugKey() {
  if (DEBUG_TOOLS || typeof window === 'undefined') return () => {};
  const onKey = (e: KeyboardEvent) => {
    if (!isDebugKey(e)) return;
    e.preventDefault();
    const url = new URL(location.href);
    url.search = url.search ? `${url.search}&debug` : '?debug';
    location.href = url.toString();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
