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
