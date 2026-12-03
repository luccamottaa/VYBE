'use client';

import { useEffect, useState } from 'react';
import { Activity, ExternalLink, Globe2, Headphones } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { artwork, daysSince, fmtCompact, fmtFull, matchKey, releaseLabel, shortDate, tenure, type ChartView, type CrossHit, type ViewTrack } from '@/lib/vybe';
import { Cover, CrossBadges, Movement } from './ui';
import { getLastfm, type LastfmRow, type Point } from '@/lib/data-source';
import { buildDeepLink } from '@/lib/deep-link';
import { FollowButton } from './follow-button';
import { ShareButton } from './share-button';
import { SpotifyAllTime } from './spotify-all-time';
import { StreamCount } from './stream-count';


const periods = [7, 30, 90] as const;

export function TrackSheet({
  track,
  view,
  cross,
  onClose,
  onAllCharts,
}: {
  track: ViewTrack | null;
  view: ChartView | null;
  cross: CrossHit[];
  onClose: () => void;
  /** Abre a página de charts da música em todos os mercados. */
  onAllCharts?: (t: ViewTrack) => void;
}) {
  const [points, setPoints] = useState<Point[]>([]);
  const [lastfm, setLastfm] = useState<Record<string, LastfmRow>>({});
  useEffect(() => {
    getLastfm().then(setLastfm);
  }, []);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState<number>(30);
  const [total, setTotal] = useState<number | null>(null);
  const trackId = track?.id;

  useEffect(() => {
    if (!trackId || !view) return;
    const c = new AbortController();
    setPoints([]);
    setTotal(null);
    setError('');
    setLoading(true);
    view
      .loadHistory(trackId, c.signal)
      .then(setPoints)
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message || 'Não foi possível carregar o histórico');
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [trackId, view]);

  // Recorte relativo ao último registro, não ao relógio do navegador.
  const last = points.length ? Date.parse(points[points.length - 1].date) : 0;
  const history = points.filter((p) => Date.parse(p.date) >= last - period * 86400000);
  const ranks = points.map((p) => p.rank).filter((n): n is number => n !== null);
  const charted = history.filter((p) => p.rank !== null).length;
  const hasStreams = history.some((p) => typeof p.streams === 'number');
  const release = track && view ? releaseLabel(daysSince(track.releaseDate, view.updated)) : null;
  const best = track?.peak ?? (ranks.length ? Math.min(...ranks) : null);
  const spotify = view?.source === 'spotify';

  return (
    <Sheet open={!!track} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto border-slate-800 bg-popover text-slate-100 sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-white">Trajetória da música</SheetTitle>
          <SheetDescription className="text-slate-400">{view?.title} · registros do VYBE</SheetDescription>
        </SheetHeader>

        {track && (
          <div className="space-y-5 px-4 pb-8">
            <div className="relative overflow-hidden rounded-2xl border border-slate-800">
              <Cover src={track.artworkUrl100 ? artwork(track.artworkUrl100) : ''} alt={`Capa de ${track.name}`} className="vy-pop aspect-square w-full rounded-none" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-popover via-popover/80 to-transparent p-4 pt-16">
                <h2 className="text-2xl font-extrabold leading-tight text-white">{track.name}</h2>
                <p className="text-sm text-slate-300">{track.artistName}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[0.625rem]">
                  {track.genre && <Tag>{track.genre}</Tag>}
                  {release && <Tag>{release}</Tag>}
                  {!!track.days && <Tag>{tenure(track.days, !!view?.chartKey?.includes('weekly'))} no chart</Tag>}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <FollowButton
                className="flex-1"
                target={{ kind: 'song', key: matchKey(track.name, track.artistName), name: track.name, artist: track.artistName, artwork: track.artworkUrl100, ...(spotify ? { spotifyId: track.id } : { appleId: track.id }) }}
              />
              <ShareButton
                className="flex-1"
                link={buildDeepLink({ musica: track.name, artista: track.artistName, ...(spotify ? { spotify: track.id } : { apple: track.id }) })}
                data={() => ({
                  kicker: view?.title.split(' · ').reverse().join(' · ') ?? 'vybe',
                  title: track.name,
                  subtitle: track.artistName,
                  artwork: track.artworkUrl100 ? artwork(track.artworkUrl100, 600) : undefined,
                  stats: [
                    { label: 'Posição', value: `#${track.rank}`, tone: 'cyan' as const },
                    ...(best && best !== track.rank ? [{ label: track.peak ? 'Pico' : 'Melhor', value: `#${best}`, tone: 'amber' as const }] : []),
                    ...(total ? [{ label: 'Streams no Spotify', value: fmtCompact(total), tone: 'green' as const }] : typeof track.streams === 'number' ? [{ label: 'Streams no dia', value: fmtCompact(track.streams), tone: 'green' as const }] : []),
                  ],
                  positions: cross.map((c) => ({ label: c.label, rank: c.rank })),
                  date: view ? shortDate(view.updated) : undefined,
                })}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Stat label="Posição atual" value={`#${track.rank}`} />
              <Stat label={track.peak ? 'Pico' : 'Melhor no VYBE'} value={best ? `#${best}` : '—'} />
              <div className="rounded-xl border border-slate-800/60 bg-slate-950/50 p-3">
                <span className="block text-[0.625rem] uppercase tracking-wider text-slate-500">Variação</span>
                <div className="mt-1.5">
                  <Movement change={view?.hasMovement ? track.change : null} isNew={view?.hasMovement && track.isNew} />
                </div>
              </div>
            </div>

            {typeof track.streams === 'number' && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                <div>
                  <span className="block text-[0.625rem] uppercase tracking-wider text-emerald-400/80">{view?.chartKey?.includes('weekly') ? 'Streams na semana' : 'Streams no dia'}</span>
                  <strong className="text-xl font-black text-white">{fmtFull(track.streams)}</strong>
                </div>
                {typeof track.totalStreams === 'number' && (
                  <div>
                    <span className="block text-[0.625rem] uppercase tracking-wider text-emerald-400/80">Total neste chart</span>
                    <strong className="text-xl font-black text-white">{fmtCompact(track.totalStreams)}</strong>
                  </div>
                )}
              </div>
            )}

            {(() => {
              const lf = lastfm[matchKey(track.name, track.artistName)];
              if (!lf || 'missing' in lf) return null;
              return (
                <a href={lf.url} target="_blank" rel="noreferrer" className="block rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 transition-colors hover:border-rose-500/40">
                  <span className="mb-1 flex items-center gap-1.5 text-[0.625rem] uppercase tracking-wider text-rose-400/90">
                    <Headphones className="h-3 w-3" /> Last.fm · todos os tempos
                  </span>
                <span className="mb-1 block text-[0.6875rem] text-slate-400">Dados coletados em {lastfmDate(lf.fetched)}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <strong className="text-xl font-black text-white">{fmtCompact(lf.listeners)}</strong>
                      <span className="block text-[0.625rem] text-slate-400">ouvintes</span>
                    </div>
                    <div>
                      <strong className="text-xl font-black text-white">{fmtCompact(lf.playcount)}</strong>
                      <span className="block text-[0.625rem] text-slate-400">scrobbles</span>
                    </div>
                  </div>
                </a>
              );
            })()}

            <StreamCount onTotal={setTotal} {...(spotify ? { spotifyId: track.id } : { name: track.name, artist: track.artistName, songKey: matchKey(track.name, track.artistName) })} />

            <SpotifyAllTime {...(spotify ? { spotifyId: track.id } : { name: track.name, artist: track.artistName, songKey: matchKey(track.name, track.artistName) })} />

            {cross.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-bold text-slate-300">{spotify ? 'Também na Apple Music' : 'Também no Spotify'}</h3>
                <CrossBadges hits={cross} />
              </div>
            )}

            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Evolução no chart</h3>
                <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950/80 p-1">
                  {periods.map((p) => (
                    <button
                      key={p}
                      onClick={() => setPeriod(p)}
                      className={`rounded-lg px-2.5 py-1 text-xs transition-all ${
                        period === p ? 'bg-cyan-500 font-bold text-[#020617]' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {p}D
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <p className="py-10 text-center text-sm text-slate-400">Carregando histórico…</p>
              ) : error ? (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">{error}</p>
              ) : charted < 2 ? (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-800 p-8 text-center">
                  <Activity className="h-8 w-8 text-cyan-400" />
                  <h4 className="text-sm font-bold text-white">A trajetória começa agora</h4>
                  <p className="text-xs text-slate-400">Precisamos de pelo menos dois registros com posição pra desenhar o gráfico.</p>
                </div>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={history} margin={{ left: -18, right: hasStreams ? -8 : 8, top: 8 }}>
                      <CartesianGrid stroke="#94a3b833" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={shortDate} stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis yAxisId="rank" reversed domain={[1, 'dataMax']} allowDecimals={false} stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                      {hasStreams && (
                        <YAxis yAxisId="streams" orientation="right" stroke="#10b981" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => fmtCompact(Number(v))} />
                      )}
                      <Tooltip
                        labelFormatter={(v) => shortDate(String(v))}
                        formatter={(v, name) => (name === 'Streams' ? [fmtFull(Number(v)), 'Streams'] : [`#${v}`, 'Posição'])}
                        contentStyle={{ backgroundColor: 'var(--popover)', borderColor: 'var(--border)', color: 'var(--popover-foreground)', borderRadius: '0.75rem', fontSize: 12 }}
                      />
                      <Line yAxisId="rank" name="Posição" dataKey="rank" stroke="#06b6d4" strokeWidth={2.5} dot={{ r: 3, fill: '#06b6d4' }} connectNulls={false} />
                      {hasStreams && (
                        <Line yAxisId="streams" name="Streams" dataKey="streams" stroke="#10b981" strokeWidth={2} strokeDasharray="4 4" dot={false} connectNulls={false} />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              <p className="mt-2 text-[0.6875rem] text-slate-500">Buraco no gráfico = a faixa não estava no chart naquele registro. Não significa zero reproduções.</p>
            </div>

            {onAllCharts && (
              <button
                onClick={() => onAllCharts(track)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-5 py-3 text-xs font-bold text-cyan-300 transition-colors hover:bg-cyan-500/20"
              >
                <Globe2 className="h-4 w-4" /> Ver em todos os charts
              </button>
            )}
            <a
              href={track.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-xs font-bold text-[#020617] shadow-lg shadow-cyan-500/20 transition-all hover:from-cyan-400 hover:to-blue-500"
            >
              Abrir no {spotify ? 'Spotify' : 'Apple Music'} <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300">{children}</span>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800/60 bg-slate-950/50 p-3">
      <span className="block text-[0.625rem] uppercase tracking-wider text-slate-500">{label}</span>
      <strong className="mt-1 block text-xl font-black text-white">{value}</strong>
    </div>
  );
}

function lastfmDate(fetched: number) {
  return new Date(fetched).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}
