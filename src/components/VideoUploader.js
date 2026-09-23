import { useRef, useState } from 'react';
import { IUpload, ITrash } from './Icons';
import { Spinner, toast } from './Ui';
import { videoEmbedUrl } from '../lib/video';

const MAX_MB = 80;

/**
 * One walkaround video per vehicle — a link (YouTube, Vimeo, anywhere else
 * they already host it) always works; a direct file upload is offered too
 * where the backend actually has somewhere to put it (Supabase live mode —
 * demo mode's whole storage budget is a few MB, nowhere near a video file).
 */
export default function VideoUploader({ video, onChange, onUpload, disabled }) {
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      toast(`Keep it under ${MAX_MB} MB, which is a couple of minutes at a normal bitrate.`, 'error');
      return;
    }
    setBusy(true);
    try {
      onChange(await onUpload(file));
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(false);
  };

  const addUrl = () => {
    const value = url.trim();
    if (!value) return;
    if (!/^https?:\/\//i.test(value)) { toast('That does not look like a web address.', 'error'); return; }
    onChange(value);
    setUrl('');
  };

  if (video) {
    const embed = videoEmbedUrl(video);
    return (
      <div className="video-preview">
        {embed
          ? <iframe src={embed} title="Vehicle walkaround" allowFullScreen />
          : <video src={video} controls />}
        <button type="button" className="btn btn-ghost btn-sm" disabled={disabled} onClick={() => onChange('')}>
          <ITrash />Remove video
        </button>
      </div>
    );
  }

  return (
    <div className="video-add">
      <div className="url-add">
        <input className="input" value={url} placeholder="https://youtube.com/watch?v=… or a direct video link"
          disabled={disabled || busy} onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addUrl(); } }} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={addUrl} disabled={disabled || busy}>Add link</button>
      </div>
      {onUpload && (
        <>
          <input ref={fileInput} type="file" accept="video/mp4,video/quicktime,video/webm"
            onChange={pick} style={{ display: 'none' }} />
          <button type="button" className="btn btn-quiet btn-sm" disabled={disabled || busy}
            onClick={() => fileInput.current?.click()}>
            {busy ? <><Spinner size={14} />Uploading…</> : <><IUpload />or upload a file, up to {MAX_MB} MB</>}
          </button>
        </>
      )}
    </div>
  );
}
