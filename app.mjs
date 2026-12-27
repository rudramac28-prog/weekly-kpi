import { STATUS, axis, format, readMetrics, readWeeks, scorecard, showWeek, summary } from './kpi.mjs';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const MARKS = { good: 'M3 8.5l3.2 3.2L13 5', close: 'M3.5 8h9', behind: 'M4 4l8 8M12 4l-8 8', none: 'M8 8h.01' };

const make = (tag, options = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), options);
  node.append(...children);
  return node;
};
const draw = (tag, attributes = {}, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

let weeks;
let metrics;
let state = { week: null, metric: null };

const readAddress = () => {
  const query = new URLSearchParams(location.search);
  state = { week: query.get('week'), metric: query.get('metric') };
};
const writeAddress = () => history.replaceState(null, '', `?${new URLSearchParams(state)}`);

function badge(status) {
  const mark = draw('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, draw('path', { d: MARKS[status] }));
  const node = make('span', { className: 'badge' }, mark, STATUS[status]);
  node.dataset.status = status;
  return node;
}

function sparkline(points) {
  const known = points.filter((point) => point.value !== null);
  if (known.length < 2) return '';
  const values = known.map((point) => point.value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (i) => 4 + (i * 112) / (points.length - 1);
  const y = (value) => 26 - ((value - low) / span) * 20;
  const path = points.flatMap((point, i) => (point.value === null ? [] : [`${x(i)},${y(point.value)}`]));
  const [endX, endY] = path.at(-1).split(',');
  return draw('svg', { viewBox: '0 0 120 32', class: 'spark', 'aria-hidden': 'true' },
    draw('polyline', { points: path.join(' ') }), draw('circle', { cx: endX, cy: endY, r: 4 }));
}

function drawTable(rows) {
  $('rows').replaceChildren(...rows.map((row) => {
    const pick = make('button', { type: 'button', textContent: row.name });
    pick.setAttribute('aria-pressed', String(row.name === state.metric));
    pick.addEventListener('click', () => {
      state.metric = row.name;
      show();
      [...$('rows').querySelectorAll('button')].find((button) => button.textContent === row.name)?.focus();
    });
    const line = make('tr', {},
      make('th', { scope: 'row' }, pick, make('span', { textContent: row.owner })),
      make('td', { className: 'figure', textContent: format(row.value, row.unit) }),
      make('td', { className: 'target', textContent: row.target === null ? 'None set' : format(row.target, row.unit) }),
      make('td', {}, badge(row.status)),
      make('td', { className: 'change', textContent: row.change }),
      make('td', { className: 'trend' }, sparkline(row.history)));
    line.classList.toggle('picked', row.name === state.metric);
    return line;
  }));
}

function drawChart(row) {
  $('chart-title').textContent = `${row.name}, last ${row.history.length} weeks`;
  const box = $('chart');
  const width = Math.max(280, box.clientWidth);
  const height = 260;
  const edge = { top: 22, right: 64, bottom: 30, left: 56 };
  const points = row.history;
  const numbers = points.map((point) => point.value).filter((value) => value !== null);
  if (!numbers.length) {
    box.replaceChildren(make('p', { textContent: 'No figures for these weeks yet.' }));
    return;
  }
  const ticks = axis(row.target === null ? numbers : [...numbers, row.target]);
  const x = (i) => edge.left + (i * (width - edge.left - edge.right)) / Math.max(1, points.length - 1);
  const y = (value) => height - edge.bottom - ((value - ticks[0]) / (ticks.at(-1) - ticks[0])) * (height - edge.top - edge.bottom);
  const label = (text, attributes) => draw('text', attributes, text);

  const svg = draw('svg', { width, height, viewBox: `0 0 ${width} ${height}`, tabindex: 0, role: 'img',
    'aria-label': `${row.name} by week. Use the left and right arrow keys to read each week.` });
  for (const tick of ticks) {
    svg.append(draw('line', { class: 'grid', x1: edge.left, x2: width - edge.right, y1: y(tick), y2: y(tick) }),
      label(format(tick, row.unit.length === 1 ? row.unit : ''), { x: edge.left - 10, y: y(tick) + 4, 'text-anchor': 'end' }));
  }
  const every = Math.ceil(points.length / Math.max(2, Math.floor((width - 120) / 70)));
  points.forEach((point, i) => {
    if ((points.length - 1 - i) % every === 0) svg.append(label(showWeek(point.week, false), { x: x(i), y: height - 8, 'text-anchor': 'middle' }));
  });
  if (row.target !== null) {
    svg.append(draw('line', { class: 'target-line', x1: edge.left, x2: width - edge.right, y1: y(row.target), y2: y(row.target) }),
      label(`Target ${format(row.target, row.unit)}`, { x: edge.left + 6, y: y(row.target) - 7 }));
  }
  // A missing week breaks the line instead of being drawn as zero.
  const runs = points.reduce((all, point, i) => {
    if (point.value === null) all.push([]);
    else all.at(-1).push(`${x(i)},${y(point.value)}`);
    return all;
  }, [[]]);
  for (const run of runs) if (run.length) svg.append(draw('polyline', { class: 'series', points: run.join(' ') }));
  const last = points.findLastIndex((point) => point.value !== null);
  svg.append(draw('circle', { class: 'dot', cx: x(last), cy: y(points[last].value), r: 5 }),
    label(format(points[last].value, row.unit), { class: 'end', x: x(last) + 10, y: y(points[last].value) + 4 }));

  const hair = draw('line', { class: 'hair', y1: edge.top, y2: height - edge.bottom, visibility: 'hidden' });
  const dot = draw('circle', { class: 'dot', r: 5, visibility: 'hidden' });
  svg.append(hair, dot);
  const tip = make('div', { className: 'tip', hidden: true });
  tip.setAttribute('role', 'status');
  let at = last;
  const point = (i) => {
    at = Math.min(points.length - 1, Math.max(0, i));
    const { week, value } = points[at];
    for (const node of [hair, dot]) node.setAttribute('visibility', 'visible');
    hair.setAttribute('x1', x(at));
    hair.setAttribute('x2', x(at));
    if (value === null) dot.setAttribute('visibility', 'hidden');
    else { dot.setAttribute('cx', x(at)); dot.setAttribute('cy', y(value)); }
    const lines = [make('strong', { textContent: format(value, row.unit) }), make('span', { textContent: `Week of ${showWeek(week)}` })];
    if (row.target !== null) lines.push(make('span', { textContent: `Target ${format(row.target, row.unit)}` }));
    tip.replaceChildren(...lines);
    tip.hidden = false;
    const left = x(at) + 14 + tip.offsetWidth > width ? x(at) - 14 - tip.offsetWidth : x(at) + 14;
    tip.style.transform = `translate(${left}px, ${edge.top}px)`;
  };
  const leave = () => {
    tip.hidden = true;
    for (const node of [hair, dot]) node.setAttribute('visibility', 'hidden');
  };
  svg.addEventListener('pointermove', (event) => {
    const across = event.clientX - svg.getBoundingClientRect().left - edge.left;
    point(Math.round((across / (width - edge.left - edge.right)) * (points.length - 1)));
  });
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('focus', () => point(at));
  svg.addEventListener('blur', leave);
  svg.addEventListener('keydown', (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    point(at + move);
  });
  box.replaceChildren(svg, tip);
}

function drawHistory(rows) {
  $('all-head').replaceChildren(make('th', { scope: 'col', textContent: 'Week of' }),
    ...rows.map((row) => make('th', { scope: 'col', textContent: row.name })));
  $('all-rows').replaceChildren(...weeks.weeks.toReversed().map((week) => make('tr', {},
    make('th', { scope: 'row', textContent: showWeek(week.week) }),
    ...rows.map((row) => make('td', { textContent: format(week.values[row.name], row.unit) })))));
}

let rows = [];
function show() {
  if (!weeks.weeks.some((row) => row.week === state.week)) state.week = weeks.weeks.at(-1).week;
  rows = scorecard(weeks, metrics, state.week);
  if (!rows.some((row) => row.name === state.metric)) {
    state.metric = (rows.find((row) => row.status === 'behind') ?? rows[0]).name;
  }
  const good = rows.filter((row) => row.status === 'good').length;
  const judged = rows.filter((row) => row.status !== 'none').length;
  $('headline').textContent = judged ? `${good} of ${judged} on target` : 'No targets set yet';
  $('note').textContent = weeks.notes.join(' ');
  $('note').hidden = !weeks.notes.length;
  $('week').replaceChildren(...weeks.weeks.toReversed().map((row) =>
    make('option', { value: row.week, textContent: showWeek(row.week), selected: row.week === state.week })));
  $('message').hidden = true;
  $('board').hidden = false;
  drawTable(rows);
  drawChart(rows.find((row) => row.name === state.metric));
  drawHistory(rows);
  writeAddress();
}

function fail(text) {
  $('board').hidden = true;
  $('message').hidden = false;
  $('message').textContent = text;
}

async function start() {
  readAddress();
  try {
    const files = await Promise.all(['data/weeks.csv', 'data/metrics.csv'].map(async (path) => {
      const response = await fetch(path, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${path} is missing. Add it, then reload.`);
      return response.text();
    }));
    metrics = readMetrics(files[1]);
    weeks = readWeeks(files[0]);
    show();
  } catch (error) {
    fail(error instanceof TypeError ? 'The data files could not be loaded. Run "npx serve" in this folder instead of opening the file directly.' : error.message);
  }
}

$('week').addEventListener('change', (event) => { state.week = event.target.value; show(); });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(summary(rows, state.week));
    $('copied').textContent = 'Summary copied';
  } catch {
    $('copied').textContent = 'Your browser blocked copying';
  }
  setTimeout(() => { $('copied').textContent = ''; }, 3000);
});
$('file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const next = readWeeks(await file.text());
    metrics ??= new Map();
    weeks = next;
    state = { week: null, metric: null };
    show();
    $('copied').textContent = `Showing ${file.name}, only in this browser`;
  } catch (error) {
    $('copied').textContent = error.message;
  }
  event.target.value = '';
});
let width = 0;
new ResizeObserver(([entry]) => {
  const next = Math.round(entry.contentRect.width);
  if (next === width || !rows.length) return;
  width = next;
  drawChart(rows.find((row) => row.name === state.metric));
}).observe($('chart'));

start();
