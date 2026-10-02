import { useRef, useState } from 'react';
import { IUpload, ITrash } from './Icons';
import { Spinner, toast } from './Ui';
import { videoEmbedUrl } from '../lib/video';

// The most a free Supabase plan takes in one file, and about two minutes at 720p.
const MAX_MB = 50;

/**
 * One walkaround video per vehicle — a link (YouTube, Vimeo, anywhere else
 * they already host it) always works; a direct file upload is offered too
 * where the backend actually has somewhere to put it, and the platform has
 * switched uploads on (platform_settings.video_uploads). A link is the
 * better choice anyway on mobile data: YouTube picks the quality to suit the
 * buyer's connection, and the file costs this platform nothing to serve.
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
      {!onUpload && (
        <span className="hint">Paste a YouTube or Vimeo link. It plays on any phone and uses less of your buyers’ data.</span>
      )}
    </div>
  );
}
