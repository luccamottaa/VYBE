'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { canCompareToday, chartToday, recentChartDate, type TodayChart, type TodayKind } from '@/lib/chart-today';
import { getHistoryFile } from '@/lib/data-source';
import type { All } from '@/lib/chart-hits';
import { marketName } from '@/lib/sources/markets';
import type { Follow } from '@/lib/follow';
import { songFrom, type Song } from '@/lib/search';
import { markets, shortDate } from '@/lib/vybe';
import { Cover, Panel } from './ui';

const movement: Record<TodayKind, string> = {
  peak: 'Nova melhor posição', rise: 'Subiu', entry: 'Entrada no histórico', return: 'Voltou ao chart',
};

async function comparison(all: All, market: string, now: number) {
  const jobs: Promise<TodayChart>[] = [];
  const apple = all.apple[market];
  const spotify = all.spotify[market];
  if (apple && !apple.stale && apple.historyAvailable && recentChartDate(apple.date, now)) {
    jobs.push(getHistoryFile(`apple/${market}/history.json`).then((history) => ({
      history, label: marketName(`ap:${market}`), source: 'apple', date: apple.date,
      tracks: apple.tracks.map((t) => ({ id: t.id, name: t.name, artist: t.artistName, rank: t.rank, artwork: t.artworkUrl100 })),
    })));
  }
  if (spotify && !spotify.stale && spotify.historyAvailable && !spotify.chart.includes('weekly') && recentChartDate(spotify.date, now)) {
    jobs.push(getHistoryFile(`spotify/${spotify.chart}/history.json`).then((history) => ({
      history, label: marketName(`sp:${market}`), source: 'spotify', date: spotify.date,
      tracks: spotify.entries.map((t) => ({ id: t.spotifyId, name: t.trackName, artist: t.artist, rank: t.rank, artwork: t.artworkUrl ?? undefined })),
    })));
  }
  return Promise.allSettled(jobs).then((results) => results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : []));
}

export function ChartToday({ all, follows, onSong }: { all: All | null; follows: Follow[]; onSong: (song: Song) => void }) {
  const [market, setMarket] = useState('global');
  const [data, setData] = useState<{ all: All; market: string; charts: TodayChart[]; at: number } | null>(null);
  const following = follows.length > 0;
  useEffect(() => {
    if (!all || !following) return;
    let active = true;
    const at = Date.now();
    void comparison(all, market, at).then((charts) => { if (active) setData({ all, market, charts, at }); });
    return () => { active = false; };
  }, [all, following, market]);
  const current = data?.market === market && data.all === all ? data : null;
  const rows = useMemo(() => current ? chartToday(current.charts,
    follows.flatMap((f) => f.kind === 'artist' ? [f.name] : []),
    new Set(follows.flatMap((f) => f.kind === 'song' ? [f.key] : [])), current.at).slice(0, 8) : [], [current, follows]);

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white"><Activity aria-hidden="true" className="h-4 w-4 text-cyan-400" /> Hoje nos charts</h3>
          <p className="mt-1 text-xs text-slate-400">Movimentações de quem você segue nos últimos rankings diários disponíveis.</p>
        </div>
        {following && (
          <select aria-label="Mercado de Hoje nos charts" className="h-10 max-w-full rounded-xl border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200" value={market} onChange={(e) => setMarket(e.target.value)}>
            <option value="global">🌍 Global</option>
            {Object.entries(markets).map(([id, { flag, name }]) => <option key={id} value={id}>{flag} {name}</option>)}
          </select>
        )}
      </div>
      {!rows.length ? (
        <p role="status" className="mt-4 rounded-xl border border-dashed border-slate-700 px-3 py-4 text-xs text-slate-400">
          {!following ? 'Siga uma música ou artista pra ver as movimentações aqui.'
            : !current ? 'Buscando a última atualização…'
            : !current.charts.some((chart) => canCompareToday(chart, current.at))
              ? 'Ainda não há duas edições diárias consecutivas pra comparar neste mercado.'
              : 'Sem novas entradas, picos ou subidas de 5 posições pra quem você segue.'}
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rows.map(({ song, label, source, date, kind, by }) => (
            <li key={`${source}:${song.id}`}>
              <button type="button" onClick={() => onSong(songFrom({ ...song, ...(source === 'apple' ? { appleId: song.id } : { spotifyId: song.id }) }))}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/40 p-2.5 text-left hover:border-cyan-500/40">
                <Cover src={song.artwork ?? ''} alt="" className="h-10 w-10 shrink-0" />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm text-white">{song.name}</strong>
                  <span className="block truncate text-xs text-slate-400">{song.artist}</span>
                  <span className="block text-[0.6875rem] text-slate-400">{label} · {shortDate(date)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <strong className="block text-sm text-white">#{song.rank}</strong>
                  <span className="block max-w-24 text-[0.6875rem] text-cyan-300">{movement[kind]}{by > 0 ? ` +${by}` : ''}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
