// Reads the two CSV files and works out how the week went. No drawing in here.

export function parseCsv(text) {
  const rows = [];
  const notes = [];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      notes.push(line.replace(/^#\s*/, ''));
      continue;
    }
    const cells = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, plain]) =>
      (quoted === undefined ? plain : quoted.replaceAll('""', '"')).trim());
    rows.push(cells);
  }
  return { rows, notes };
}

const toNumber = (cell) => {
  const bare = (cell ?? '').replace(/[,\s$€£₹%]/g, '');
  return bare === '' || Number.isNaN(Number(bare)) ? null : Number(bare);
};

export function readWeeks(text) {
  const { rows, notes } = parseCsv(text);
  if (rows.length < 2) throw new Error('The weeks file needs a header row and at least one week.');
  const [header, ...body] = rows;
  if (header[0].toLowerCase() !== 'week') throw new Error('The first column of the weeks file must be called "week".');
  const names = header.slice(1).filter(Boolean);
  if (!names.length) throw new Error('The weeks file has no numbers to show. Add a column for each one.');
  const weeks = body.map((cells) => {
    const date = new Date(`${cells[0]}T00:00:00Z`);
    if (!/^\d{4}-\d\d-\d\d$/.test(cells[0]) || Number.isNaN(date.getTime())) {
      throw new Error(`"${cells[0]}" is not a date. Write weeks as 2026-12-21.`);
    }
    return { week: cells[0], values: Object.fromEntries(names.map((name, i) => [name, toNumber(cells[i + 1])])) };
  });
  weeks.sort((a, b) => a.week.localeCompare(b.week));
  const twice = weeks.find((row, i) => i && row.week === weeks[i - 1].week);
  if (twice) throw new Error(`The week ${twice.week} is in the file twice.`);
  return { names, weeks, notes };
}

export function readMetrics(text) {
  const [, ...body] = parseCsv(text).rows;
  return new Map(body.map(([name, unit = '', target, better = 'higher', owner = '']) => [
    name,
    { unit, target: toNumber(target), better: better.toLowerCase() === 'lower' ? 'lower' : 'higher', owner },
  ]));
}

export function judge(value, { target, better } = {}) {
  if (value === null || target === null || target === undefined) return 'none';
  if (better === 'lower' ? value <= target : value >= target) return 'good';
  const slack = Math.abs(target) * 0.1;
  return (better === 'lower' ? value <= target + slack : value >= target - slack) ? 'close' : 'behind';
}

export const STATUS = { good: 'On target', close: 'Close', behind: 'Behind', none: 'No target' };

export function format(value, unit = '') {
  if (value === null || value === undefined) return 'No figure';
  const sign = value < 0 ? '-' : '';
  const size = Math.abs(value);
  const text = size.toLocaleString('en-US', { maximumFractionDigits: size < 100 ? 1 : 0 });
  if (unit === '%') return `${sign}${text}%`;
  if (/^[$€£₹]$/.test(unit)) return `${sign}${unit}${text}`;
  return `${sign}${text}${unit ? ` ${unit}` : ''}`;
}

export const showWeek = (week, withYear = true) =>
  new Date(`${week}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }), timeZone: 'UTC',
  });

export function change(now, before, unit) {
  if (now === null || before === null || before === undefined) return 'Nothing to compare';
  const gap = Math.round((now - before) * 100) / 100;
  if (gap === 0) return 'Same as last week';
  const size = unit === '%' ? `${format(Math.abs(gap))} points` : format(Math.abs(gap), unit);
  return `${gap > 0 ? 'Up' : 'Down'} ${size}`;
}

export function scorecard({ names, weeks }, metrics, week) {
  const index = weeks.findIndex((row) => row.week === week);
  const at = index === -1 ? weeks.length - 1 : index;
  return names.map((name) => {
    const metric = metrics.get(name) ?? { unit: '', target: null, better: 'higher', owner: '' };
    const value = weeks[at].values[name];
    return {
      name,
      ...metric,
      value,
      status: judge(value, metric),
      change: change(value, weeks[at - 1]?.values[name] ?? null, metric.unit),
      history: weeks.slice(Math.max(0, at - 11), at + 1).map((row) => ({ week: row.week, value: row.values[name] })),
    };
  });
}

export function summary(rows, week) {
  const lines = [`Week of ${showWeek(week)}`];
  for (const status of ['behind', 'close', 'good', 'none']) {
    const group = rows.filter((row) => row.status === status);
    if (!group.length) continue;
    lines.push('', STATUS[status]);
    for (const row of group) {
      const target = row.target === null ? '' : ` against a target of ${format(row.target, row.unit)}`;
      const owner = row.owner ? ` (${row.owner})` : '';
      lines.push(`- ${row.name}: ${format(row.value, row.unit)}${target}. ${row.change}.${owner}`);
    }
  }
  return lines.join('\n');
}

// Round axis numbers that always include zero, so small wobbles never look dramatic.
export function axis(values) {
  const top = Math.max(...values, 0);
  const bottom = Math.min(...values, 0);
  const rough = (top - bottom || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const first = Math.floor(bottom / step);
  // A measure that is zero every week still needs an axis with some height.
  const last = Math.max(Math.ceil(top / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}
