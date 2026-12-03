import { useCallback, useEffect, useRef, useState } from 'react';

export type MediaPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'mic-only'
  | 'denied'
  | 'unavailable';

export interface MediaState {
  status: MediaPermissionStatus;
  hasVideo: boolean;
  hasAudio: boolean;
  errorMessage: string | null;
}

export function useCameraAndMic() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [mediaState, setMediaState] = useState<MediaState>({
    status: 'idle',
    hasVideo: false,
    hasAudio: false,
    errorMessage: null,
  });

  const attachStreamToVideo = useCallback((stream: MediaStream | null) => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (stream && stream.getVideoTracks().length > 0) {
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => {
        // Autoplay may be deferred until next user gesture on some mobile browsers
      });
    } else {
      videoEl.srcObject = null;
    }
  }, []);

  const stopMedia = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    attachStreamToVideo(null);
  }, [attachStreamToVideo]);

  const requestPermissions = useCallback(async (): Promise<{
    stream: MediaStream | null;
    hasVideo: boolean;
    hasAudio: boolean;
    error: string | null;
  }> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const msg =
        'Camera and microphone are unavailable in this browser. You can still play using the keyboard or touch controls.';
      setMediaState({
        status: 'unavailable',
        hasVideo: false,
        hasAudio: false,
        errorMessage: msg,
      });
      return { stream: null, hasVideo: false, hasAudio: false, error: msg };
    }

    if (streamRef.current && streamRef.current.active) {
      const hasVideo = streamRef.current.getVideoTracks().length > 0;
      const hasAudio = streamRef.current.getAudioTracks().length > 0;
      attachStreamToVideo(streamRef.current);
      return { stream: streamRef.current, hasVideo, hasAudio, error: null };
    }

    setMediaState((prev) => ({
      ...prev,
      status: 'requesting',
      errorMessage: null,
    }));

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
        audio: audioConstraints,
      });
      streamRef.current = stream;
      attachStreamToVideo(stream);
      setMediaState({
        status: 'granted',
        hasVideo: stream.getVideoTracks().length > 0,
        hasAudio: stream.getAudioTracks().length > 0,
        errorMessage: null,
      });
      return {
        stream,
        hasVideo: stream.getVideoTracks().length > 0,
        hasAudio: stream.getAudioTracks().length > 0,
        error: null,
      };
    } catch (primaryErr) {
      // Fallback: try microphone-only if front camera is missing or blocked
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
        streamRef.current = audioStream;
        setMediaState({
          status: 'mic-only',
          hasVideo: false,
          hasAudio: true,
          errorMessage:
            'Front camera was unavailable — running with live microphone pitch control.',
        });
        return { stream: audioStream, hasVideo: false, hasAudio: true, error: null };
      } catch {
        const errName = primaryErr instanceof DOMException ? primaryErr.name : '';
        const isDenied = errName === 'NotAllowedError' || errName === 'PermissionDeniedError';
        const message = isDenied
          ? 'Camera & microphone access was denied. Enable permissions in your browser bar to play with your voice, or use Practice Mode.'
          : 'No camera or microphone detected on this device. You can still play in Practice Mode using Up/Down keys.';
        setMediaState({
          status: isDenied ? 'denied' : 'unavailable',
          hasVideo: false,
          hasAudio: false,
          errorMessage: message,
        });
        return { stream: null, hasVideo: false, hasAudio: false, error: message };
      }
    }
  }, [attachStreamToVideo]);

  useEffect(() => {
    return () => {
      stopMedia();
    };
  }, [stopMedia]);

  return {
    videoRef,
    streamRef,
    mediaState,
    requestPermissions,
    stopMedia,
  };
}
