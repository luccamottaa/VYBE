import { creditIncludes, matchKey } from './sources/match.ts';

export type TodayTrack = { id: string; name: string; artist: string; rank: number; artwork?: string };
export type TodayChart = {
  label: string;
  source: 'apple' | 'spotify';
  date: string;
  tracks: TodayTrack[];
  history: { dates: string[]; ranks: Record<string, (number | null)[]> };
};
export type TodayKind = 'entry' | 'return' | 'rise' | 'peak';
const kinds: Record<TodayKind, number> = { peak: 0, entry: 1, return: 2, rise: 3 };
const day = 86_400_000;

export function recentChartDate(date: string, now: number) {
  const age = Math.floor(now / day) - Date.parse(date) / day;
  return Number.isInteger(age) && age >= -1 && age <= 3;
}

export function canCompareToday(chart: TodayChart, now: number) {
  const { date, history } = chart;
  return recentChartDate(date, now) && history.dates.at(-1) === date
    && Date.parse(date) - Date.parse(history.dates.at(-2) ?? '') === day;
}

/** Só compara publicações diárias consecutivas e com posições consistentes entre histórico e ranking. */
export function chartToday(charts: readonly TodayChart[], artists: readonly string[], songKeys: ReadonlySet<string>, now: number) {
  return charts.flatMap((chart) => {
    if (!canCompareToday(chart, now)) return [];
    const { label, source, date, tracks, history } = chart;
    const last = history.dates.length - 1;

    return tracks.flatMap((song) => {
      if (!songKeys.has(matchKey(song.name, song.artist)) && !artists.some((artist) => creditIncludes(song.artist, artist))) return [];
      const ranks = history.ranks[song.id];
      if (!ranks || ranks[last] !== song.rank) return [];
      const previous = ranks[last - 1];
      if (previous === undefined) return [];
      const earlier = ranks.slice(0, last).filter((rank): rank is number => typeof rank === 'number' && Number.isInteger(rank) && rank > 0);
      const by = typeof previous === 'number' ? previous - song.rank : 0;
      const kind: TodayKind | null = previous === null ? (earlier.length ? 'return' : 'entry')
        : earlier.length && song.rank < Math.min(...earlier) ? 'peak' : by >= 5 ? 'rise' : null;
      return kind ? [{ song, label, source, date, kind, by }] : [];
    });
  }).sort((a, b) => kinds[a.kind] - kinds[b.kind] || b.by - a.by || a.song.rank - b.song.rank);
}
