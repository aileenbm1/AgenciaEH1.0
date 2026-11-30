"use client";
/** Reproduce un video: enlace de YouTube/Vimeo (ventana incrustada) o video subido al sitio (reproductor propio). */
const isFile = (u: string) => /^\/api\/v1\/media\/videos\/.+\.(mp4|webm|mov)$/i.test(u);
export function videoEmbedSrc(url: string): string | null {
  const u = url.trim();
  let m = u.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = u.match(/^(?:https?:\/\/)?(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})/i);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}
export default function VideoPlayer({ url, title = 'Video', poster }: { url: string; title?: string; poster?: string }) {
  if (!url) return null;
  if (isFile(url)) return <div className="vp vp-file"><video src={url} controls playsInline preload="metadata" poster={poster} aria-label={title}>Tu navegador no puede reproducir este video.</video></div>;
  const src = videoEmbedSrc(url);
  if (!src) return null;
  return <div className="vp fp-video"><iframe src={src} title={title} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>;
}
