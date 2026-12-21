import { useRef, useState } from 'react';

/**
 * Player buffering state mirrors the WebView bridge immediately so the single
 * Kissly spinner appears/disappears together with real playback readiness.
 */
export function usePlayerBuffering() {
  const [videoBuffering, setVideoBuffering] = useState(false);
  const videoBufferingRef = useRef(false);

  const applyVideoBuffering = (next: boolean) => {
    if (videoBufferingRef.current === next) return;
    videoBufferingRef.current = next;
    setVideoBuffering(next);
  };

  const resetVideoBuffering = () => {
    if (!videoBufferingRef.current) return;
    videoBufferingRef.current = false;
    setVideoBuffering(false);
  };

  return { videoBuffering, applyVideoBuffering, resetVideoBuffering };
}