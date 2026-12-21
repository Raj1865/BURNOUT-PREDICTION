// Views of a burnout score shared by the student and proctor pages.
import { h, riskChip, dateRange, plural, shortDate } from './core.js';

// The server words reasons for the student; proctors read about someone else.
export const aboutThem = (text) => text.replace(/\byour\b/g, 'their').replace(/\bYour\b/g, 'Their').replace('You have', 'They have');

export const track = (score) => h('div', { class: 'track', role: 'img', 'aria-label': `Score ${score} out of 100. Medium starts at 30, high at 60.` },
  h('div', { class: 'track-bar' }, h('i'), h('i'), h('i')), h('span', { class: 'track-pin', style: { left: `clamp(3px, ${score}%, calc(100% - 3px))` } }),
  h('div', { class: 'track-scale' }, [0, 30, 60, 100].map((v) => h('span', { style: { left: `${v}%` } }, v))));

export const riskPanel = ({ score, risk, outlook }, summary) => h('section', { class: 'panel risk', 'aria-label': 'Burnout risk' },
  h('div', { class: 'risk-now' }, h('div', { class: 'row between' }, h('h2', null, 'Burnout score today'), riskChip(risk)),
    h('div', { class: 'hero' }, score, h('small', null, 'of 100')), track(score), summary && h('p', { class: 'muted', style: { marginTop: '14px' } }, summary)),
  h('div', { class: 'risk-next' }, h('h2', null, 'The next three weeks'), h('p', { class: 'small muted' }, 'Highest score expected each week, based on what is already scheduled'),
    h('ol', { class: 'weeks' }, outlook.map((w) => h('li', null, h('div', { class: 'small muted' }, dateRange(w.from, w.to).replace(/ \d{4}$/, '')),
      h('b', null, w.score), riskChip(w.risk, `${w.risk[0].toUpperCase()}${w.risk.slice(1)}`),
      h('p', null, `${plural(w.taskCount, 'task')} due, workload ${w.load}.${w.risk === 'low' ? '' : ` Peaks ${shortDate(w.peakDay)}.`}`))))));

export const factorList = (factors) => h('ul', { class: 'factors' }, factors.map((f) => h('li', null,
  h('div', { class: 'row between' }, h('strong', null, f.label), h('span', { class: 'num small muted' }, f.points < 0 ? `${f.points}` : `${f.points} of ${f.max}`)),
  h('div', { class: 'meter' }, h('i', { style: { width: `${Math.max(0, (f.points / f.max) * 100)}%` } })), h('p', { class: 'small muted' }, f.detail))));
