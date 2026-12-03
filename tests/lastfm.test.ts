import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fetchLastfmTrack, refreshLastfm, type LastfmRow } from '../lib/sources/lastfm.ts';

const now = Date.UTC(2026, 11, 3);
const old = { listeners: 12, playcount: 38, url: '', fetched: now - 31 * 86_400_000 };
const tracks = Array.from({ length: 10 }, (_, n) => [String(n), { artist: 'Artista', name: `Faixa ${n}` }] as const);
const noWait = async () => {};

test('403 stops the batch after one request and preserves cached readings', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('denied', { status: 403 }));
  const db: Record<string, LastfmRow> = { 0: old, other: old };
  const result = await refreshLastfm(db, tracks, (a, n) => fetchLastfmTrack('secret', a, n), noWait, now);
  assert.match(result, /ERRO.*1 falhas.*credencial recusada.*9 não consultadas/);
  assert.doesNotMatch(result, /secret/);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(db, { 0: old, other: old });
});

test('Last.fm error 29 in JSON stops even when the HTTP request succeeded', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 29, message: 'do not log this' }));
  const result = await refreshLastfm({}, tracks, (a, n) => fetchLastfmTrack('secret', a, n), noWait, now);
  assert.match(result, /ERRO.*limite atingido.*9 não consultadas/);
  assert.doesNotMatch(result, /do not log/);
});

test('explicit missing tracks are distinct from parameter errors and preserve numbers', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 6, message: 'Track not found' }, { status: 400 }));
  const db: Record<string, LastfmRow> = { 0: old };
  const result = await refreshLastfm(db, tracks.slice(0, 2), (a, n) => fetchLastfmTrack('secret', a, n), noWait, now);
  assert.match(result, /ok.*2 não encontradas.*0 falhas/);
  assert.deepEqual(db, { 0: old, 1: { missing: true, fetched: now } });
  mock.mock.mockImplementation(async () => Response.json({ error: 6, message: 'Missing parameter' }, { status: 400 }));
  await assert.rejects(fetchLastfmTrack('secret', 'A', 'N'), /requisição recusada/);
});

test('network outages stop after three consecutive failures without leaking URLs', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('https://example.test/?api_key=secret'); });
  const report = await refreshLastfm({}, tracks, (a, n) => fetchLastfmTrack('secret', a, n), noWait, now);
  assert.equal(mock.mock.callCount(), 3);
  assert.match(report, /ERRO.*3 falhas.*rede ou timeout.*7 não consultadas/);
  assert.doesNotMatch(report, /secret/);
});

test('a valid zero is stored and malformed counts cannot overwrite it', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ track: { listeners: '0', playcount: '0' } }));
  const result = await fetchLastfmTrack('secret', 'A', 'N');
  assert.equal(result?.playcount, 0);
  mock.mock.mockImplementation(async () => Response.json({ track: { listeners: null, playcount: '' } }));
  await assert.rejects(fetchLastfmTrack('secret', 'A', 'N'), /resposta inválida/);
});

test('mixing updates and failures is marked partial; fresh rows do not trigger work', async () => {
  const db: Record<string, LastfmRow> = { other: old, 2: { ...old, fetched: now } };
  const digits: string[] = [];
  const report = await refreshLastfm(db, tracks.slice(0, 3), async (_a, n) => {
    digits.push(n);
    if (n === 'Faixa 1') throw new Error('secret');
    return { ...old, fetched: now };
  }, noWait, now);
  assert.deepEqual(digits, ['Faixa 0', 'Faixa 1']);
  assert.match(report, /PARCIAL.*1 atualizadas.*1 falhas/);
  assert.equal(db.other, old);
  assert.match(await refreshLastfm(db, [['2', tracks[2][1]]], async () => { throw new Error('must not run'); }, noWait, now),
    /sem atualizações pendentes/);
});
