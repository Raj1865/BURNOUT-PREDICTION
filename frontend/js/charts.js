import { h, shortDate, fmt, table } from './core.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};

function niceTicks(max) {
  const raw = Math.max(max, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= raw);
  return Array.from({ length: Math.ceil(max / step) + 1 || 2 }, (_, i) => Number((i * step).toFixed(2)));
}

// Draws at the real pixel width and redraws when the container changes size.
function frame(height, draw) {
  const holder = h('div', { class: 'chart' });
  let last = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (!width || width === last) return;
    last = width;
    holder.replaceChildren(draw(width, height, holder));
  }).observe(holder);
  return holder;
}

function hover(svg, holder, { x, y, width, height, label, content, tipX, tipY }) {
  const hit = s('rect', { class: 'hit', x, y, width, height, tabindex: -1, 'aria-label': label });
  let tip;
  const show = () => {
    tip?.remove();
    tip = h('div', { class: 'tip' }, content);
    holder.append(tip);
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(holder.clientWidth - half, tipX))}px`;
    tip.style.top = `${tipY}px`;
  };
  const hide = () => { tip?.remove(); tip = null; };
  hit.addEventListener('pointerenter', show);
  hit.addEventListener('pointerleave', hide);
  svg.append(hit);
}

function axes(svg, { ticks, scaleY, left, right }) {
  for (const t of ticks) {
    svg.append(s('line', { class: t === 0 ? 'base' : 'grid', x1: left, x2: right, y1: scaleY(t), y2: scaleY(t) }),
      s('text', { x: left - 8, y: scaleY(t) + 4, 'text-anchor': 'end' }, t));
  }
}
const dateLabels = (svg, days, position, width, bottom) => {
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(width / 76))));
  days.forEach((d, i) => {
    if ((days.length - 1 - i) % every) return;
    const x = position(i);
    svg.append(s('text', { x: Math.min(x, width - 18), y: bottom + 20, 'text-anchor': 'middle' }, shortDate(d.date)));
  });
};
const dataTable = (columns, rows) => h('details', { class: 'data' }, h('summary', null, 'View as table'),
  table(columns.map((label, i) => ({ label, class: i ? 'right' : '' })), rows.map((r) => h('tr', null, r.map((c, i) => h('td', { class: i ? 'right' : '' }, String(c)))))));

export function workloadChart(days, highLoad) {
  const chart = frame(240, (width, height, holder) => {
    const [left, top, bottom] = [34, 12, height - 28];
    const ticks = niceTicks(Math.max(highLoad * 1.3, ...days.map((d) => d.total)));
    const scaleY = (v) => bottom - (v / ticks.at(-1)) * (bottom - top);
    const band = (width - left) / days.length;
    const bar = Math.min(24, Math.max(3, band - Math.max(2, band * 0.3)));
    const svg = s('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Daily workload from tasks and events. A table follows.' });
    axes(svg, { ticks, scaleY, left, right: width });
    days.forEach((d, i) => {
      const x = left + band * i + (band - bar) / 2;
      let base = bottom;
      const parts = [['s1', d.taskScore], ['s2', d.eventScore]].filter(([, v]) => v > 0);
      parts.forEach(([name, value], p) => {
        const size = Math.max(1, (value / ticks.at(-1)) * (bottom - top) - (p ? 2 : 0));
        const yTop = base - (p ? 2 : 0) - size;
        const r = p === parts.length - 1 ? Math.min(4, bar / 2, size) : 0;
        svg.append(s('path', { class: name, d: `M${x} ${yTop + size}V${yTop + r}Q${x} ${yTop} ${x + r} ${yTop}H${x + bar - r}Q${x + bar} ${yTop} ${x + bar} ${yTop + r}V${yTop + size}Z` }));
        base = yTop;
      });
    });
    const y = scaleY(highLoad);
    svg.append(s('line', { class: 'ref', x1: left, x2: width, y1: y, y2: y }));
    dateLabels(svg, days, (i) => left + band * (i + 0.5), width, bottom);
    days.forEach((d, i) => hover(svg, holder, {
      x: left + band * i, y: top, width: band, height: bottom - top, label: `${fmt(d.date)}: ${d.total}`, tipX: left + band * (i + 0.5), tipY: scaleY(d.total),
      content: [h('b', null, `${fmt(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.total}`), `Tasks ${d.taskScore}, events ${d.eventScore}`]
    }));
    return svg;
  });
  return h('div', null, h('div', { class: 'legend', style: { marginBottom: '8px' } }, h('span', null, h('i', { class: 's1' }), 'Tasks'), h('span', null, h('i', { class: 's2' }), 'Events'), h('span', null, h('i', { class: 'dash' }), `Heavy day, over ${highLoad}`)),
    chart, dataTable(['Date', 'Tasks', 'Events', 'Total'], [...days].reverse().map((d) => [fmt(d.date), d.taskScore, d.eventScore, d.total])));
}

export function scoreChart(points, { label = 'Burnout score', height: tall = 200 } = {}) {
  const chart = frame(tall, (width, height, holder) => {
    const [left, top, bottom, right] = [34, 14, height - 28, width - 10];
    const scaleY = (v) => bottom - (v / 100) * (bottom - top);
    const start = new Date(points[0].date).getTime();
    const span = Math.max(1, new Date(points.at(-1).date).getTime() - start);
    const scaleX = (i) => (points.length === 1 ? (left + right) / 2 : left + 6 + ((new Date(points[i].date) - start) / span) * (right - left - 6));
    const svg = s('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${label} over time. A table follows.` });
    axes(svg, { ticks: [0, 50, 100], scaleY, left, right: width });
    for (const [value, name] of [[30, 'Medium from 30'], [60, 'High from 60']]) {
      svg.append(s('line', { class: 'ref', x1: left, x2: width, y1: scaleY(value), y2: scaleY(value) }), s('text', { class: 'ref-label', x: left + 6, y: scaleY(value) - 6 }, name));
    }
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${scaleX(i)} ${scaleY(p.score)}`).join('');
    if (points.length > 1) {
      svg.append(s('path', { class: 'area', d: `${line}L${scaleX(points.length - 1)} ${bottom}L${scaleX(0)} ${bottom}Z` }), s('path', { class: 'line', d: line }));
    }
    svg.append(s('circle', { class: 'dot', cx: scaleX(points.length - 1), cy: scaleY(points.at(-1).score), r: 5 }));
    dateLabels(svg, points, scaleX, width, bottom);
    const step = points.length > 1 ? (right - left) / points.length : right - left;
    points.forEach((p, i) => hover(svg, holder, { x: scaleX(i) - step / 2, y: top, width: step, height: bottom - top, label: `${fmt(p.date)}: ${p.score}`,
      tipX: scaleX(i), tipY: scaleY(p.score), content: [h('b', null, `${label}: ${p.score}`), fmt(p.date)] }));
    return svg;
  });
  return h('div', null, chart, dataTable(['Date', label], [...points].reverse().map((p) => [fmt(p.date), p.score])));
}
