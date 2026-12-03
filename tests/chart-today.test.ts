import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartToday, type TodayChart } from '../lib/chart-today.ts';
import { matchKey } from '../lib/sources/match.ts';

const now = Date.parse('2026-12-03T21:00:00Z');
const sample: TodayChart = {
  label: 'Spotify Global', source: 'spotify', date: '2026-12-02',
  tracks: [
    { id: 'entry', name: 'Primeira', artist: 'CORTIS', rank: 15 },
    { id: 'return', name: 'Segunda', artist: 'CORTIS', rank: 30 },
    { id: 'peak', name: 'Terceira', artist: 'CORTIS', rank: 5 },
    { id: 'rise', name: 'Quarta', artist: 'CORTIS', rank: 35 },
    { id: 'small', name: 'Quinta', artist: 'CORTIS', rank: 10 },
    { id: 'unfollowed', name: 'Outra', artist: 'Alguém', rank: 11 },
    { id: 'mismatch', name: 'Outra edição', artist: 'CORTIS', rank: 40 },
  ],
  history: {
    dates: ['2026-11-30', '2026-12-01', '2026-12-02'],
    ranks: { entry: [null, null, 15], return: [17, null, 30], peak: [6, 20, 5], rise: [20, 42, 35], small: [9, 11, 10], unfollowed: [null, null, 11], mismatch: [20, 50, 18] },
  },
};
test('classifica movimentos observados de artistas ou faixas seguidos sem repetir novo pico como subida', () => {
  const rows = chartToday([sample], ['CORTIS'], new Set([matchKey('Outra', 'Alguém')]), now);
  assert.deepEqual(rows.map(({ kind, song, by }) => [kind, song.id, by]), [
    ['peak', 'peak', 15], ['entry', 'unfollowed', 0], ['entry', 'entry', 0], ['return', 'return', 0], ['rise', 'rise', 7],
  ]);
});
test('não inventa movimentação sem edição anterior consecutiva, posição consistente ou dados recentes', () => {
  const followed = ['CORTIS'];
  const incomplete = structuredClone(sample);
  incomplete.history.dates[1] = '2026-11-29';
  assert.deepEqual(chartToday([incomplete], followed, new Set(), now), []);
  assert.deepEqual(chartToday([sample], followed, new Set(), Date.parse('2026-12-06')), []);
  assert.deepEqual(chartToday([sample], [], new Set(), now), []);
});
