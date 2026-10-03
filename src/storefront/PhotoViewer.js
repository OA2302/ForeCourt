import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { IClose } from '../components/Icons';

/**
 * A car's photos, bigger. Tap one in the detail panel and it opens here on a
 * dark backdrop, as large as the screen allows without cropping. Swipe
 * between them on a phone; arrows or the arrow keys on a laptop. The cross,
 * Escape or a tap on the dark around the photo closes it, and the panel is
 * still there underneath. The same scroll-snap track as the gallery, so a
 * swipe feels the same in both.
 */
export default function PhotoViewer({ images, start = 0, name, onClose }) {
  const track = useRef(null);
  const closeBtn = useRef(null);
  const [i, setI] = useState(start);
  const many = images.length > 1;

  // Open on the photo that was tapped, without sliding there from the first.
  useLayoutEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = start * el.clientWidth;
  }, [start]);

  // Focus moves in, and goes back to the photo that was tapped on the way out.
  useEffect(() => {
    const before = document.activeElement;
    closeBtn.current?.focus();
    return () => before?.focus?.();
  }, []);

  const goTo = useCallback((n) => {
    const el = track.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && i > 0) goTo(i - 1);
      if (e.key === 'ArrowRight' && i < images.length - 1) goTo(i + 1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose, goTo, i, images.length]);

  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const n = Math.max(0, Math.min(images.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (n !== i) setI(n);
  };

  return createPortal(
    <div className="pv" role="dialog" aria-modal="true" aria-label={`${name}, photos`}>
      <div className="pv-bar">
        {many && <span className="pv-count">{i + 1} of {images.length}</span>}
        <button ref={closeBtn} type="button" className="pv-x" onClick={onClose} aria-label="Close photos">
          <IClose />
        </button>
      </div>

      <div className="pv-track" ref={track} onScroll={onScroll}>
        {images.map((src, n) => (
          <div className="pv-slide" key={src + n} aria-hidden={n !== i}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <img src={src} alt={`${name}, ${n + 1} of ${images.length}`} draggable={false} />
          </div>
        ))}
      </div>

      {many && (
        <>
          <button type="button" className="pv-arrow pv-prev" onClick={() => goTo(i - 1)} disabled={i === 0}
            aria-label="Previous photo">‹</button>
          <button type="button" className="pv-arrow pv-next" onClick={() => goTo(i + 1)}
            disabled={i === images.length - 1} aria-label="Next photo">›</button>
        </>
      )}
    </div>,
    document.body,
  );
}
