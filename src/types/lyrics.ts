export interface WordToken {
  text: string;
  startTime: number;
  endTime: number;
}

export interface LyricLine {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  words?: WordToken[];
  isInstrumental?: boolean;
}

export interface TrackMeta {
  title: string;
  artist: string;
  coverUrl: string | null;
}

export interface ParsedLrc {
  lines: LyricLine[];
  meta: Partial<TrackMeta>;
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  durationText: string;
  thumbnailUrl: string;
}

export interface LyricMatch {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}
