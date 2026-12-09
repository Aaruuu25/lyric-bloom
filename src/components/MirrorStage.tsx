import { useEffect, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import type { MoodTheme } from '../types/theme';

interface MirrorStageProps {
  theme: MoodTheme;
  onExitMirror: () => void;
}

export function MirrorStage({ theme, onExitMirror }: MirrorStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let activeStream: MediaStream | null = null;

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera is not supported in this browser.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        activeStream = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.play().catch(() => {});
          setReady(true);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access to use Sing-Along Mirror.'
            : 'Could not access your camera. Make sure no other app is using it.';
        setError(msg);
      });

    return () => {
      cancelled = true;
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return (
    <div className="mirror-stage-wrap" aria-label="Sing-Along Mirror">
      {error ? (
        <div className="mirror-error-card">
          <CameraOff size={24} />
          <p>{error}</p>
          <button type="button" className="studio-btn-primary" onClick={onExitMirror}>
            Back to Flowers
          </button>
        </div>
      ) : (
        <div className={`mirror-frame ${ready ? 'is-ready' : ''}`}>
          <video
            ref={videoRef}
            className="mirror-video"
            autoPlay
            playsInline
            muted
          />
          {/* Soft atmospheric glow & mood tint over the mirror */}
          <div
            className="mirror-glow-overlay"
            style={{
              background: `radial-gradient(circle at 50% 42%, ${theme.coreGlow} 0%, ${theme.auraRgba} 45%, transparent 78%)`,
            }}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  );
}
