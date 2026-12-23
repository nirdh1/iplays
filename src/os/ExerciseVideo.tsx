import { useState } from 'react';
import { youtubeId } from './pitch/video';
import { tx } from '../i18n';

/** Video for an exercise. YouTube loads only after a tap (privacy-enhanced embed); other links open in a new tab. */
export function ExerciseVideo({ url, title }: { url: string; title: string }) {
  const [open, setOpen] = useState(false);
  const id = youtubeId(url);
  if (!id) {
    return (
      <a className="os-btn os-btn--ghost os-btn--sm" href={url} target="_blank" rel="noopener noreferrer">
        {tx('os.ExerciseVideo.0')}
      </a>
    );
  }
  if (!open) {
    return (
      <button type="button" className="os-btn os-btn--ghost os-btn--sm" onClick={() => setOpen(true)}>
        {tx('os.ExerciseVideo.1')}
      </button>
    );
  }
  return (
    <div className="os-video">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
        title={tx('os.ExerciseVideo.2', { v0: title })}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      <a className="os-small" href={url} target="_blank" rel="noopener noreferrer">
        {tx('os.ExerciseVideo.3')}
      </a>
    </div>
  );
}
