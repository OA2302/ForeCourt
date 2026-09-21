import { useState, useEffect, useMemo } from 'react';
import { IChevron } from './Icons';

/**
 * Paging for anything long enough to scroll past.
 *
 * A phone gets 20 to a page and a laptop 21, which is not a rounding error:
 * the grid runs two columns narrow and three wide, so those are the numbers
 * that fill the last row instead of leaving a gap in it.
 */
export const MOBILE_PAGE = 20;
export const DESKTOP_PAGE = 21;

const NARROW = '(max-width: 820px)';

/** 20 or 21, following the viewport as it changes (a rotated phone counts). */
export function usePageSize() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(NARROW).matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(NARROW);
    const onChange = (e) => setNarrow(e.matches);
    // Safari below 14 only has the deprecated form.
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  return narrow ? MOBILE_PAGE : DESKTOP_PAGE;
}

/**
 * Slices `rows` into pages. `resetKey` is whatever the caller considers a
 * different list — change the search term or the sort and you belong on page
 * one again, because page 4 of the old results means nothing in the new ones.
 */
export function usePaged(rows, resetKey = '') {
  const size = usePageSize();
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));

  useEffect(() => { setPage(1); }, [resetKey]);
  // Deleting the last car on the last page, or turning a phone sideways,
  // can leave you standing past the end.
  useEffect(() => { setPage((p) => Math.min(p, pages)); }, [pages]);

  const safe = Math.min(page, pages);
  const slice = useMemo(() => rows.slice((safe - 1) * size, safe * size), [rows, safe, size]);

  return { slice, page: safe, pages, setPage, size, total: rows.length };
}

/** 1 … 4 5 6 … 12 — never more than seven slots, however many pages there are. */
function numbers(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pages - 1, page + 1);
  if (from > 2) out.push('…');
  for (let n = from; n <= to; n += 1) out.push(n);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

/**
 * `label` names what is being counted, so the summary reads "64 cars" rather
 * than "64 items" — worth the prop, since this sits under a grid of them.
 */
export default function Pager({ page, pages, setPage, total, size, label = 'results', onMove }) {
  if (pages <= 1) return null;

  const go = (n) => {
    const next = Math.min(pages, Math.max(1, n));
    if (next === page) return;
    setPage(next);
    if (onMove) onMove();
  };

  const first = (page - 1) * size + 1;
  const last = Math.min(total, page * size);

  return (
    <nav className="pager" aria-label={`${label} pages`}>
      <div className="pager-count">{first}–{last} of {total} {label}</div>

      <div className="pager-ctl">
        <button type="button" className="pager-step" onClick={() => go(page - 1)}
          disabled={page === 1} aria-label="Previous page">
          <IChevron style={{ transform: 'rotate(180deg)' }} />
        </button>

        <div className="pager-nums">
          {numbers(page, pages).map((n, i) => (
            n === '…'
              ? <span key={`gap${i}`} className="pager-gap" aria-hidden="true">…</span>
              : (
                <button key={n} type="button" className={`pager-num${n === page ? ' on' : ''}`}
                  onClick={() => go(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}>
                  {n}
                </button>
              )
          ))}
        </div>

        {/* Too many numbers for a phone; it gets its place in the list instead. */}
        <div className="pager-of">Page {page} of {pages}</div>

        <button type="button" className="pager-step" onClick={() => go(page + 1)}
          disabled={page === pages} aria-label="Next page">
          <IChevron />
        </button>
      </div>
    </nav>
  );
}
