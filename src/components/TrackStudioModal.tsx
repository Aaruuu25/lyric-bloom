import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  ImagePlus,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { LyricLine, TrackMeta } from '../types/lyrics';
import { exportLrc, formatLrcTime, parseLrc } from '../utils/lrcParser';

interface TrackStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  meta: TrackMeta;
  lrcText: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  hasAudio: boolean;
  onUpdateMeta: (meta: TrackMeta) => void;
  onUploadAudio: (file: File) => void;
  onApplyLrc: (lrcText: string, lines: LyricLine[], parsedMeta: Partial<TrackMeta>) => void;
  onLoadDemo: () => void;
  onPlayFromStart: () => Promise<void>;
  onPause: () => void;
}

type StudioTab = 'files' | 'tap';

interface TappedEntry {
  text: string;
  startTime: number;
  isInstrumental?: boolean;
}

export function TrackStudioModal({
  isOpen,
  onClose,
  meta,
  lrcText,
  currentTime,
  duration,
  isPlaying,
  hasAudio,
  onUpdateMeta,
  onUploadAudio,
  onApplyLrc,
  onLoadDemo,
  onPlayFromStart,
  onPause,
}: TrackStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>('files');
  const [draftTitle, setDraftTitle] = useState(meta.title);
  const [draftArtist, setDraftArtist] = useState(meta.artist);
  const [draftCover, setDraftCover] = useState<string | null>(meta.coverUrl);
  const [draftLrc, setDraftLrc] = useState(lrcText);

  // Tap-along state
  const [plainLyrics, setPlainLyrics] = useState(
    'Midnight settles on the quiet glass\nA single breath before the shadows pass\nBeneath the silver weight of sleeping trees\nEvery petal waits to hear your name'
  );
  const [isTapping, setIsTapping] = useState(false);
  const [tapIndex, setTapIndex] = useState(0);
  const [tapped, setTapped] = useState<TappedEntry[]>([]);

  useEffect(() => {
    if (isOpen) {
      setDraftTitle(meta.title);
      setDraftArtist(meta.artist);
      setDraftCover(meta.coverUrl);
      setDraftLrc(lrcText);
    }
  }, [isOpen, meta, lrcText]);

  const plainLines = useMemo(
    () =>
      plainLyrics
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0),
    [plainLyrics]
  );

  const handleTapLine = () => {
    if (!isTapping || tapIndex >= plainLines.length) return;
    const entry: TappedEntry = {
      text: plainLines[tapIndex],
      startTime: currentTime,
    };
    setTapped((prev) => [...prev, entry]);
    setTapIndex((i) => i + 1);
  };

  const handleTapInstrumental = () => {
    if (!isTapping) return;
    setTapped((prev) => [
      ...prev,
      { text: '', startTime: currentTime, isInstrumental: true },
    ]);
  };

  const handleUndoTap = () => {
    if (tapped.length === 0) return;
    const last = tapped[tapped.length - 1];
    setTapped((prev) => prev.slice(0, -1));
    if (!last.isInstrumental) {
      setTapIndex((i) => Math.max(0, i - 1));
    }
  };

  // Keyboard shortcut during tap-along
  useEffect(() => {
    if (!isOpen || tab !== 'tap' || !isTapping) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') return;
        e.preventDefault();
        handleTapLine();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen) return null;

  const handleAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadAudio(file);
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    if (!draftTitle || draftTitle === 'Nocturne in Bloom') {
      setDraftTitle(cleanName);
    }
  };

  const handleLrcFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDraftLrc(text);
    const parsed = parseLrc(text, duration);
    if (parsed.meta.title) setDraftTitle(parsed.meta.title);
    if (parsed.meta.artist) setDraftArtist(parsed.meta.artist);
  };

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setDraftCover(url);
  };

  const handleSaveFiles = () => {
    onUpdateMeta({
      title: draftTitle.trim() || 'Untitled Track',
      artist: draftArtist.trim() || 'Unknown Artist',
      coverUrl: draftCover,
    });
    const parsed = parseLrc(draftLrc, duration);
    onApplyLrc(draftLrc, parsed.lines, parsed.meta);
    onClose();
  };

  const handleStartTapAlong = async () => {
    if (plainLines.length === 0 || !hasAudio) return;
    setTapped([]);
    setTapIndex(0);
    setIsTapping(true);
    await onPlayFromStart();
  };

  const handleFinishTapAlong = (andClose: boolean) => {
    setIsTapping(false);
    onPause();
    const lrcLines = tapped.map(
      (t) => `[${formatLrcTime(t.startTime)}]${t.isInstrumental ? '' : t.text}`
    );
    const generatedLrc = lrcLines.join('\n');
    setDraftLrc(generatedLrc);

    const parsed = parseLrc(generatedLrc, duration);
    onUpdateMeta({
      title: draftTitle.trim() || 'Untitled Track',
      artist: draftArtist.trim() || 'Unknown Artist',
      coverUrl: draftCover,
    });
    onApplyLrc(generatedLrc, parsed.lines, {});
    if (andClose) {
      onClose();
    } else {
      setTab('files');
    }
  };

  const handleDownloadLrc = () => {
    const linesToExport: LyricLine[] = tapped.map((t, idx) => ({
      id: `tap-${idx}`,
      startTime: t.startTime,
      endTime: t.startTime + 3,
      text: t.text,
      isInstrumental: t.isInstrumental,
    }));
    const content = exportLrc(linesToExport, { title: draftTitle, artist: draftArtist });
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draftTitle || 'lyrics').replace(/[^a-z0-9-_ ]/gi, '_')}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="studio-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Track and Lyrics Studio">
      <div className="studio-modal" onClick={(e) => e.stopPropagation()}>
        <div className="studio-header">
          <div>
            <h2>Track &amp; Lyrics</h2>
            <p>Upload your audio and .lrc file, or tap along to time plain lyrics.</p>
          </div>
          <button type="button" className="studio-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="studio-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'files'}
            className={`studio-tab ${tab === 'files' ? 'is-active' : ''}`}
            onClick={() => setTab('files')}
          >
            Audio &amp; .lrc
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'tap'}
            className={`studio-tab ${tab === 'tap' ? 'is-active' : ''}`}
            onClick={() => setTab('tap')}
          >
            Tap-Along Timer
          </button>
        </div>

        {tab === 'files' ? (
          <div className="studio-body">
            <div className="studio-upload-row">
              <label className="studio-file-btn">
                <Music size={16} />
                <span>Upload Audio (MP3 / M4A)</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
                  onChange={handleAudioChange}
                />
              </label>

              <label className="studio-file-btn">
                <Upload size={16} />
                <span>Upload .lrc File</span>
                <input type="file" accept=".lrc,.txt" onChange={handleLrcFileChange} />
              </label>
            </div>

            <div className="studio-meta-grid">
              <div className="studio-cover-picker">
                <label className="studio-cover-preview" title="Upload cover art">
                  {draftCover ? (
                    <img src={draftCover} alt="Cover preview" />
                  ) : (
                    <ImagePlus size={22} />
                  )}
                  <input type="file" accept="image/*" onChange={handleCoverChange} />
                </label>
                {draftCover && (
                  <button
                    type="button"
                    className="studio-link-btn"
                    onClick={() => setDraftCover(null)}
                  >
                    Remove cover
                  </button>
                )}
              </div>

              <div className="studio-fields">
                <label className="studio-field">
                  <span>Title</span>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Song title"
                  />
                </label>
                <label className="studio-field">
                  <span>Artist</span>
                  <input
                    type="text"
                    value={draftArtist}
                    onChange={(e) => setDraftArtist(e.target.value)}
                    placeholder="Artist name"
                  />
                </label>
              </div>
            </div>

            <label className="studio-field">
              <span>Timed Lyrics (.lrc)</span>
              <textarea
                rows={7}
                value={draftLrc}
                onChange={(e) => setDraftLrc(e.target.value)}
                placeholder="[00:04.00]Paste .lrc timestamps here, or use Tap-Along Timer..."
                spellCheck={false}
              />
            </label>

            <div className="studio-footer">
              <button
                type="button"
                className="studio-btn-ghost"
                onClick={() => {
                  onLoadDemo();
                  onClose();
                }}
              >
                <Sparkles size={15} />
                <span>Load Demo</span>
              </button>

              <div className="studio-footer-right">
                <button type="button" className="studio-btn-ghost" onClick={onClose}>
                  Cancel
                </button>
                <button type="button" className="studio-btn-primary" onClick={handleSaveFiles}>
                  <Check size={15} />
                  <span>Apply &amp; Play</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="studio-body">
            {!isTapping ? (
              <>
                <label className="studio-field">
                  <span>Paste Plain Lyrics (one line per phrase)</span>
                  <textarea
                    rows={8}
                    value={plainLyrics}
                    onChange={(e) => setPlainLyrics(e.target.value)}
                    placeholder="Paste your song lyrics here, one line per line..."
                  />
                </label>
                <p className="studio-hint">
                  Press <strong>Start Tap-Along</strong> to play the current audio from the start.
                  Tap the button (or press <kbd>Space</kbd>) right as each line begins.
                </p>
                <div className="studio-footer">
                  <span className="studio-count">{plainLines.length} lines ready</span>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={plainLines.length === 0 || !hasAudio}
                    onClick={handleStartTapAlong}
                  >
                    <Play size={15} />
                    <span>Start Tap-Along</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="tap-stage">
                <div className="tap-status-row">
                  <span>
                    Line {Math.min(tapIndex + 1, plainLines.length)} of {plainLines.length}
                  </span>
                  <span className="tap-clock">
                    {formatLrcTime(currentTime)} {isPlaying ? '• Playing' : '• Paused'}
                  </span>
                </div>

                <div className="tap-cue-card">
                  <div className="tap-cue-label">
                    {tapIndex < plainLines.length ? 'Tap when this line begins:' : 'All lines timed!'}
                  </div>
                  <div className="tap-cue-current">
                    {tapIndex < plainLines.length
                      ? plainLines[tapIndex]
                      : 'Ready to apply your timestamps.'}
                  </div>
                  {tapIndex + 1 < plainLines.length && (
                    <div className="tap-cue-next">Next: {plainLines[tapIndex + 1]}</div>
                  )}
                </div>

                <div className="tap-actions">
                  {tapIndex < plainLines.length && (
                    <button type="button" className="tap-big-btn" onClick={handleTapLine}>
                      Tap Line (Space)
                    </button>
                  )}

                  <div className="tap-secondary-row">
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      onClick={handleTapInstrumental}
                    >
                      + Instrumental Break
                    </button>
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      disabled={tapped.length === 0}
                      onClick={handleUndoTap}
                    >
                      <Undo2 size={14} />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      onClick={handleStartTapAlong}
                    >
                      <RotateCcw size={14} />
                      <span>Restart</span>
                    </button>
                  </div>
                </div>

                <div className="studio-footer">
                  <button
                    type="button"
                    className="studio-btn-ghost"
                    disabled={tapped.length === 0}
                    onClick={handleDownloadLrc}
                  >
                    <Download size={15} />
                    <span>Download .lrc</span>
                  </button>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={tapped.length === 0}
                    onClick={() => handleFinishTapAlong(true)}
                  >
                    <Check size={15} />
                    <span>Apply Timestamps</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
