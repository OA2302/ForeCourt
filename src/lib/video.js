/**
 * A dealer's "walkaround video" is as likely to be a YouTube link as an
 * actual file — this tells the two apart so the player can pick an <iframe>
 * embed or a plain <video> tag without the caller having to know which.
 */
export function videoEmbedUrl(url) {
  const u = String(url || '').trim();
  const yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vimeo = u.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return null; // not a known embed host — treat as a direct video file
}
