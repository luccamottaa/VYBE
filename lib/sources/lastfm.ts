// Last.fm: ouvintes e scrobbles por faixa. API oficial (precisa de LASTFM_API_KEY).
export type LastfmStats = { listeners: number; playcount: number; url: string; fetched: number };
export type LastfmRow = LastfmStats | { missing: true; fetched: number };
type Failure = 'credencial recusada' | 'limite atingido' | 'serviço indisponível' | 'rede ou timeout' | 'resposta inválida' | 'requisição recusada';

class LastfmError extends Error {
  readonly reason: Failure;
  readonly stop: boolean;

  constructor(reason: Failure, stop = false) {
    super(reason);
    this.reason = reason;
    this.stop = stop;
  }
}

const API = 'https://ws.audioscrobbler.com/2.0/';
const HOUR = 3_600_000;

/** null só para um resultado de faixa explicitamente não encontrada. */
export async function fetchLastfmTrack(apiKey: string, artist: string, track: string): Promise<LastfmStats | null> {
  const qs = new URLSearchParams({ method: 'track.getInfo', api_key: apiKey, artist, track, autocorrect: '1', format: 'json' });
  let r: Response;
  try {
    r = await fetch(`${API}?${qs}`, { headers: { 'User-Agent': 'vybe-charts/1.0' }, signal: AbortSignal.timeout(10000) });
  } catch {
    // Não propagar URLs, mensagens ou causas do provedor: podem conter a chave.
    throw new LastfmError('rede ou timeout');
  }
  if (r.status === 429) throw new LastfmError('limite atingido', true);
  if (r.status === 401 || r.status === 403) throw new LastfmError('credencial recusada', true);
  if (r.status >= 500) throw new LastfmError('serviço indisponível');

  const d = await r.json().catch(() => null) as null | { error?: number; message?: string; track?: { listeners?: string; playcount?: string; url?: string } };
  const code = Number(d?.error);
  if ([4, 9, 10, 26].includes(code)) throw new LastfmError('credencial recusada', true);
  if (code === 29) throw new LastfmError('limite atingido', true);
  if ([8, 11, 16].includes(code)) throw new LastfmError('serviço indisponível');
  if (code === 6 && typeof d?.message === 'string' && /^track not found[.!]?$/i.test(d.message.trim())) return null;
  if (!r.ok || d?.error) throw new LastfmError('requisição recusada');

  const parseCount = (v: unknown) => typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  const listeners = parseCount(d?.track?.listeners);
  const playcount = parseCount(d?.track?.playcount);
  if (!Number.isSafeInteger(listeners) || !Number.isSafeInteger(playcount)) throw new LastfmError('resposta inválida');
  return { listeners, playcount, url: typeof d?.track?.url === 'string' ? d.track.url : '', fetched: Date.now() };
}

/** Limita o custo e preserva a última leitura válida quando a fonte falha. */
export async function refreshLastfm(
  db: Record<string, LastfmRow>,
  tracks: Iterable<readonly [string, { artist: string; name: string }]>,
  lookup: (artist: string, name: string) => Promise<LastfmStats | null>,
  wait = () => new Promise<unknown>((resolve) => setTimeout(resolve, 250)),
  now = Date.now(),
): Promise<string> {
  const active = new Map(tracks);
  const queue = [...active]
    .filter(([k, t]) => t.artist.trim() && t.name.trim() && (!db[k] || db[k].fetched <= now - 48 * HOUR))
    .sort(([a], [b]) => (db[a]?.fetched ?? 0) - (db[b]?.fetched ?? 0))
    .slice(0, 250);
  let ok = 0, missing = 0, failed = 0, consecutiveFailures = 0;
  const reasons = new Set<Failure>();
  for (const [k, t] of queue) {
    try {
      const stats = await lookup(t.artist, t.name);
      consecutiveFailures = 0;
      if (stats) {
        db[k] = stats;
        ok++;
      } else {
        // Uma nova correspondência ausente não apaga números já coletados.
        if (!db[k] || 'missing' in db[k]) db[k] = { missing: true, fetched: now };
        missing++;
      }
    } catch (e) {
      failed++;
      consecutiveFailures++;
      reasons.add(e instanceof LastfmError ? e.reason : 'resposta inválida');
      if ((e instanceof LastfmError && e.stop) || consecutiveFailures >= 3) break;
    }
    if (ok + missing + failed < queue.length) await wait();
  }

  if (!failed) {
    for (const [k, v] of Object.entries(db)) {
      if (!active.has(k) && v.fetched < now - 30 * 24 * HOUR) delete db[k];
    }
  }

  const state = failed ? (ok + missing ? 'PARCIAL' : 'ERRO') : queue.length ? 'ok' : 'sem atualizações pendentes';
  const skipped = queue.length - ok - missing - failed;
  const detail = failed ? `; ${[...reasons].join(', ')}; ${skipped} não consultadas` : '';
  return `lastfm ${state} (${ok} atualizadas, ${missing} não encontradas, ${failed} falhas${detail}, ${Object.keys(db).length} no total)`;
}
