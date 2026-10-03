import { useRef, useState } from 'react';
import { IUpload, ITrash, IPlus, IArrow, ICheck } from './Icons';
import { Spinner, toast } from './Ui';
import { preparePhotos } from '../lib/image';

/**
 * Vehicle photography, the way a dealer actually works: drop a folder of shots
 * in, drag the best one to the front, delete the blurry one. The first photo is
 * the cover — the only one most shoppers ever see — so it is labelled, not
 * merely first.
 *
 * Pasting a URL still works for stock photography, but it is the side door now.
 */
/** What went wrong, in words a dealer can act on rather than the storage error. */
export function uploadError(err) {
  const m = String(err?.message || err || '');
  if (/exceeded the maximum allowed size|payload too large|413/i.test(m)) return 'That file is too big to upload.';
  if (/mime type|not supported/i.test(m)) return 'That type of file can\'t be uploaded. Use a JPG or PNG photo.';
  if (/failed to fetch|network|load failed|timed? ?out/i.test(m)) {
    return 'The upload didn\'t get through. Check your connection and try again.';
  }
  return m.replace(/^upload(Photo|Video): /, '') || 'That didn\'t upload. Try again.';
}

export default function PhotoUploader({ photos = [], onChange, onUpload, disabled, max = 12 }) {
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [url, setUrl] = useState('');
  const [showUrl, setShowUrl] = useState(false);

  const room = max - photos.length;

  const accept = async (files) => {
    const list = Array.from(files || []).slice(0, Math.max(0, room));
    if (!list.length) {
      if (room <= 0) toast(`Your plan takes up to ${max} photos per car.`, 'error');
      return;
    }
    setBusy(list.length);
    const added = [];
    for (const file of list) {
      try {
        const { full, card } = await preparePhotos(file);
        added.push(await onUpload(full, card));
      } catch (err) {
        toast(uploadError(err), 'error');
      }
      setBusy((n) => n - 1);
    }
    if (added.length) onChange([...photos, ...added]);
  };

  const pick = (e) => { const { files } = e.target; e.target.value = ''; accept(files); };

  const drop = (e) => {
    e.preventDefault();
    setOver(false);
    if (disabled) return;
    if (e.dataTransfer?.files?.length) accept(e.dataTransfer.files);
  };

  const move = (from, to) => {
    if (to < 0 || to >= photos.length) return;
    const next = [...photos];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const addUrl = () => {
    const value = url.trim();
    if (!value) return;
    if (!/^https?:\/\//i.test(value)) { toast('That does not look like a web address.', 'error'); return; }
    onChange([...photos, value]);
    setUrl('');
  };

  return (
    <div className="photos">
      <div
        className={`dropzone${over ? ' over' : ''}${disabled ? ' off' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        {/* image/* so a phone opens its own photo picker, gallery and camera,
            rather than a file browser that greys out half the photos. */}
        <input ref={fileInput} type="file" accept="image/*"
          multiple onChange={pick} style={{ display: 'none' }} />

        {busy > 0 ? (
          <><Spinner size={20} /><div className="dropzone-h">Uploading {busy} photo{busy !== 1 ? 's' : ''}…</div></>
        ) : (
          <>
            <span className="dropzone-ic"><IUpload /></span>
            <div className="dropzone-h drag-only">Drag photos here, or</div>
            <button type="button" className="btn btn-primary btn-sm" disabled={disabled || room <= 0}
              onClick={() => fileInput.current?.click()}>
              Choose photos
            </button>
            <div className="hint" style={{ marginTop: 8 }}>
              {room > 0
                ? `JPG, PNG or WEBP. ${photos.length ? `${room} more` : `Up to ${max}`}. The first one is your cover shot.`
                : `You have hit the ${max}-photo limit.`}
            </div>
          </>
        )}
      </div>

      {photos.length > 0 && (
        <div className="shot-grid">
          {photos.map((src, i) => (
            <figure
              key={`${src}-${i}`}
              className={`shot${i === 0 ? ' cover' : ''}${dragging === i ? ' dragging' : ''}`}
              draggable={!disabled}
              onDragStart={() => setDragging(i)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (dragging !== null) move(dragging, i); setDragging(null); }}
            >
              <img src={src} alt={i === 0 ? 'Cover shot' : `Photo ${i + 1}`} />

              {i === 0 && <figcaption className="shot-flag"><ICheck />Cover</figcaption>}

              <div className="shot-acts">
                <button type="button" className="mini" title="Move earlier" disabled={disabled || i === 0}
                  onClick={() => move(i, i - 1)} style={{ transform: 'rotate(180deg)' }}><IArrow /></button>
                <button type="button" className="mini" title="Move later" disabled={disabled || i === photos.length - 1}
                  onClick={() => move(i, i + 1)}><IArrow /></button>
                <button type="button" className="mini danger" title="Remove" disabled={disabled}
                  onClick={() => onChange(photos.filter((_, n) => n !== i))}><ITrash /></button>
              </div>
            </figure>
          ))}
        </div>
      )}

      {showUrl ? (
        <div className="url-add">
          <input className="input" value={url} placeholder="https://…/photo.jpg" disabled={disabled}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addUrl(); } }} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={addUrl} disabled={disabled}>Add</button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShowUrl(false)}>Cancel</button>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShowUrl(true)} disabled={disabled}>
          <IPlus />Add one by web address instead
        </button>
      )}
    </div>
  );
}
