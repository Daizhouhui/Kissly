import { useEffect, useRef, useState } from 'react';

/**
 * Player buffering indicator with short debounce windows so playback does not
 * flash the spinner on every transient buffer change.
 */
export function usePlayerBuffering() {
  const [videoBuffering, setVideoBuffering] = useState(false);
  const videoBufferingRef = useRef(false);
  const videoBufferingShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoBufferingHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyVideoBuffering = (next: boolean) => {
    if (next) {
      if (videoBufferingHideTimerRef.current) {
        clearTimeout(videoBufferingHideTimerRef.current);
        videoBufferingHideTimerRef.current = null;
      }
      if (videoBufferingRef.current || videoBufferingShowTimerRef.current) return;
      videoBufferingShowTimerRef.current = setTimeout(() => {
        videoBufferingShowTimerRef.current = null;
        videoBufferingRef.current = true;
        setVideoBuffering(true);
      }, 120);
      return;
    }
    if (videoBufferingShowTimerRef.current) {
      clearTimeout(videoBufferingShowTimerRef.current);
      videoBufferingShowTimerRef.current = null;
    }
    if (!videoBufferingRef.current || videoBufferingHideTimerRef.current) return;
    videoBufferingHideTimerRef.current = setTimeout(() => {
      videoBufferingHideTimerRef.current = null;
      videoBufferingRef.current = false;
      setVideoBuffering(false);
    }, 250);
  };

  const resetVideoBuffering = () => {
    if (videoBufferingShowTimerRef.current) {
      clearTimeout(videoBufferingShowTimerRef.current);
      videoBufferingShowTimerRef.current = null;
    }
    if (videoBufferingHideTimerRef.current) {
      clearTimeout(videoBufferingHideTimerRef.current);
      videoBufferingHideTimerRef.current = null;
    }
    videoBufferingRef.current = false;
    setVideoBuffering(false);
  };

  useEffect(
    () => () => {
      if (videoBufferingShowTimerRef.current) {
        clearTimeout(videoBufferingShowTimerRef.current);
      }
      if (videoBufferingHideTimerRef.current) {
        clearTimeout(videoBufferingHideTimerRef.current);
      }
    },
    []
  );

  return { videoBuffering, applyVideoBuffering, resetVideoBuffering };
}