import { useRef, useState } from 'react';
import { IUpload, ITrash } from './Icons';
import { Spinner, toast } from './Ui';
import { uploadError } from './PhotoUploader';
import { prettySize } from '../lib/image';
import { videoEmbedUrl } from '../lib/video';

// The most a free Supabase plan takes in one file. A phone records about
// 100 MB a minute at 1080p, so this is roughly 30 seconds of phone video.
const MAX_MB = 50;
const VIDEO_NAME = /\.(mp4|mov|webm|m4v)$/i;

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
    if (!/^video\/(mp4|quicktime|webm)$/.test(file.type || '') && !VIDEO_NAME.test(file.name || '')) {
      toast('Use an MP4 or MOV video, the kind your phone camera records.', 'error');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      toast(`That video is ${prettySize(file.size)} and the most is ${MAX_MB} MB, about 30 seconds from a phone. `
        + 'Post it on YouTube and paste the link instead: it plays better for buyers on mobile data.', 'error');
      return;
    }
    setBusy(true);
    try {
      onChange(await onUpload(file));
    } catch (err) {
      toast(uploadError(err), 'error');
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
          <input ref={fileInput} type="file" accept="video/*"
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
