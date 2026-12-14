import { DEBUG_TOOLS } from './flags';

/**
 * Only in `npm run dev`: a small button that opens the debug tools (reloads with ?debug), or
 * closes them once they are on. The game renders it behind `import.meta.env.DEV`, so production
 * builds drop it; on the live site the ` key or ?debug does the same job.
 */
export function DevDebugButton() {
  const url = new URL(location.href);
  if (DEBUG_TOOLS) {
    url.searchParams.delete('debug');
    url.searchParams.delete('spector');
  } else {
    url.search = url.search ? `${url.search}&debug` : '?debug';
  }
  return (
    <a
      href={url.toString()}
      title="Dev only. Same as the ` key or ?debug"
      style={{
        position: 'fixed',
        left: 12,
        top: 62,
        zIndex: 1000,
        padding: '6px 11px',
        borderRadius: 999,
        background: DEBUG_TOOLS ? '#2a1f3d' : '#1b1b1f',
        border: '1px solid rgba(255,255,255,0.22)',
        color: '#f2c879',
        font: '600 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace',
        letterSpacing: '0.04em',
        textDecoration: 'none',
        boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
      }}
    >
      {DEBUG_TOOLS ? '× Close debug' : '⚙ Debug'}
    </a>
  );
}
