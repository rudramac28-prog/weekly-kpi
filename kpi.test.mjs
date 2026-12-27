import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { axis, change, format, judge, parseCsv, readMetrics, readWeeks, scorecard, summary } from './kpi.mjs';

test('reads quoted cells, empty cells and notes', () => {
  const { rows, notes } = parseCsv('# hello\nweek,"A, b",C\n2026-01-05,"1,200",\n');
  assert.deepEqual(rows, [['week', 'A, b', 'C'], ['2026-01-05', '1,200', '']]);
  assert.deepEqual(notes, ['hello']);
});

test('sorts weeks and keeps gaps as gaps, not zeros', () => {
  const { weeks } = readWeeks('week,Calls\n2026-01-12,\n2026-01-05,"1,200"\n');
  assert.deepEqual(weeks.map((row) => row.values.Calls), [1200, null]);
});

test('explains bad files in plain words', () => {
  assert.throws(() => readWeeks('week,Calls\n12/01/2026,3'), /not a date/);
  assert.throws(() => readWeeks('day,Calls\n2026-01-05,3'), /must be called "week"/);
  assert.throws(() => readWeeks('week,Calls\n2026-01-05,3\n2026-01-05,4'), /twice/);
});

test('judges higher-is-better and lower-is-better measures', () => {
  assert.equal(judge(15, { target: 15, better: 'higher' }), 'good');
  assert.equal(judge(14, { target: 15, better: 'higher' }), 'close');
  assert.equal(judge(10, { target: 15, better: 'higher' }), 'behind');
  assert.equal(judge(3.8, { target: 4, better: 'lower' }), 'good');
  assert.equal(judge(5, { target: 4, better: 'lower' }), 'behind');
  assert.equal(judge(5, { target: null, better: 'higher' }), 'none');
  assert.equal(judge(null, { target: 4, better: 'higher' }), 'none');
});

test('formats numbers and changes', () => {
  assert.equal(format(52500, '$'), '$52,500');
  assert.equal(format(3.6, '%'), '3.6%');
  assert.equal(format(3.8, 'hours'), '3.8 hours');
  assert.equal(change(3.6, 3.3, '%'), 'Up 0.3 points');
  assert.equal(change(14, 19, ''), 'Down 5');
  assert.equal(change(14, null, ''), 'Nothing to compare');
});

test('axis covers the data, starts at zero and uses round steps', () => {
  for (const values of [[2.1, 3.7], [1980, 3260], [81000], [0], [-4, 9]]) {
    const ticks = axis(values);
    assert.ok(ticks[0] <= Math.min(0, ...values) && ticks.at(-1) >= Math.max(...values), values.join());
    assert.ok(ticks.includes(0) && ticks.length >= 2 && ticks.length <= 7, ticks.join());
  }
});

test('the files in data/ are valid and every column has a target', async () => {
  const read = (name) => readFile(new URL(`./data/${name}`, import.meta.url), 'utf8');
  const weeks = readWeeks(await read('weeks.csv'));
  const metrics = readMetrics(await read('metrics.csv'));
  for (const name of weeks.names) assert.ok(metrics.has(name), `${name} is missing from metrics.csv`);
  const rows = scorecard(weeks, metrics, weeks.weeks.at(-1).week);
  assert.equal(rows.length, weeks.names.length);
  assert.match(summary(rows, weeks.weeks.at(-1).week), /^Week of /);
});
