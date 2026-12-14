/** Marks the moment the game is playable, so the debug panel can show how long loading took. */
export const READY_MARK = 'game:ready';

export interface LoadCounts {
  /** From navigation start to the game being playable, in ms. */
  readyMs: number | null;
  domContentLoadedMs: number | null;
  /**
   * Bytes over the network (compressed) for what the page itself fetched: JS, and everything else
   * (HTML, CSS, fonts, sound, Spine data, CSS images). PixiJS decodes its textures in a Web Worker,
   * whose requests the page cannot see; they show up under GPU textures instead. A file from the
   * cache (a reload) has no size recorded; the panel then says "+ cached".
   */
  bytes: { js: number; other: number };
  jsFiles: number;
  /** Some scripts came from a cache with no size recorded (a reload does this), so the JS total is low. */
  partial: boolean;
  /** Main-thread tasks over 50 ms since the page opened: the stalls a player feels as jank. */
  longTasks: number;
  longTaskMs: number;
}

const JS = /\.(m?js)(\?|$)/i;

/**
 * Loading and main-thread numbers from the browser's own Performance APIs: Navigation Timing,
 * Resource Timing and the Long Tasks observer (buffered, so stalls from before the panel opened
 * count too). Chrome and Edge report long tasks; elsewhere that row says so.
 */
export class LoadStats {
  private longTasks = 0;
  private longTaskMs = 0;
  readonly longTasksSupported: boolean;
  private readonly observer?: PerformanceObserver;

  constructor() {
    const types = typeof PerformanceObserver === 'undefined' ? [] : PerformanceObserver.supportedEntryTypes;
    this.longTasksSupported = types.includes('longtask');
    if (!this.longTasksSupported) return;
    this.observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        this.longTasks++;
        this.longTaskMs += entry.duration;
      }
    });
    this.observer.observe({ type: 'longtask', buffered: true });
  }

  read(): LoadCounts {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const ready = performance.getEntriesByName(READY_MARK)[0] as PerformanceEntry | undefined;
    const bytes = { js: 0, other: 0 };
    let jsFiles = 0;
    const entries = [...(nav ? [nav] : []), ...(performance.getEntriesByType('resource') as PerformanceResourceTiming[])];
    let partial = false;
    for (const e of entries) {
      // The compressed body size. 0 when the body came from a cache (a 304 or the memory cache).
      const size = e.encodedBodySize;
      if (JS.test(e.name)) {
        if (!size) partial = true;
        bytes.js += size;
        jsFiles++;
      } else bytes.other += size;
    }
    const scripts = [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map((el) => el.src);
    if (scripts.some((src) => performance.getEntriesByName(src).length === 0)) partial = true;
    return {
      partial,
      readyMs: ready ? ready.startTime : null,
      domContentLoadedMs: nav ? nav.domContentLoadedEventEnd : null,
      bytes,
      jsFiles,
      longTasks: this.longTasks,
      longTaskMs: this.longTaskMs,
    };
  }

  destroy() {
    this.observer?.disconnect();
  }
}
