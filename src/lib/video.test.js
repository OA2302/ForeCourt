import { videoEmbedUrl } from './video';

describe('videoEmbedUrl', () => {
  it('converts a standard YouTube watch link to an embed URL', () => {
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('converts a youtu.be short link', () => {
    expect(videoEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('converts a YouTube Shorts link', () => {
    expect(videoEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('converts a Vimeo link', () => {
    expect(videoEmbedUrl('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789');
  });

  it('returns null for a direct video file — the caller falls back to <video>', () => {
    expect(videoEmbedUrl('https://cdn.example.com/car.mp4')).toBeNull();
  });

  it('returns null for nothing', () => {
    expect(videoEmbedUrl('')).toBeNull();
    expect(videoEmbedUrl(null)).toBeNull();
  });
});
