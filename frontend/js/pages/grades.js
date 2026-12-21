import { h, get, post, del, icon, iconButton, shell, pageHead, panel, table, empty, failed, field, form, dialog, notice, options, toast, attempt, confirmDialog, fmt, dayOf, plural, NAMES, SEMESTERS } from '../core.js';
import { assistant } from '../assistant.js';

const { user, main } = await shell(['student']);
const body = h('div', { class: 'stack' });
const percent = (n) => `${Math.round(n * 10) / 10}%`;

const addDialog = () => dialog('Add grade', (close) => form({ submit: 'Add grade', cancel: close, onsubmit: async (v) => {
  await post('/grades', v); close(); toast('Grade added'); load();
} }, field('Subject', 'subject', { maxLength: 100 }), h('div', { class: 'cols' },
  field('Exam type', 'examType', { options: options('cat1', 'cat2', 'mid-term', 'final', 'quiz', 'assignment', 'course-project') }), field('Date', 'date', { type: 'date', value: dayOf(new Date()) }),
  field('Marks', 'marks', { type: 'number', min: 0, step: 'any' }), field('Out of', 'maxMarks', { type: 'number', min: 1, step: 'any', value: 100 }),
  field('Semester', 'semester', { options: SEMESTERS, value: user.semester }))));

const importDialog = () => dialog('Import grades', (close) => {
  const slot = h('div');
  const pick = () => slot.replaceChildren(form({ submit: 'Read file', cancel: close, onsubmit: async (_, el) => {
    const data = new FormData();
    data.append('file', el.querySelector('input[type=file]').files[0]);
    review(await post('/grades/upload', data));
  } }, h('p', null, 'Use a spreadsheet with the columns ', h('strong', null, 'Subject, ExamType, Marks'), ' and ', h('strong', null, 'MaxMarks'), '. Date and Semester are optional. You check the rows before anything is saved.'),
  field('Excel or CSV file', 'file', { type: 'file', accept: '.xlsx,.xls,.csv' })));
  const review = ({ grades, skipped }) => slot.replaceChildren(h('div', { class: 'stack' }, skipped > 0 && notice('medium', `${plural(skipped, 'row')} could not be read and will be left out.`),
    table([{ label: 'Subject' }, { label: 'Type' }, { label: 'Marks', class: 'right' }, { label: 'Date' }], grades.map((g) => h('tr', null, h('td', null, g.subject), h('td', null, NAMES[g.examType]), h('td', { class: 'right' }, `${g.marks} / ${g.maxMarks}`), h('td', null, fmt(g.date))))),
    form({ submit: `Save ${plural(grades.length, 'grade')}`, cancel: pick, onsubmit: async () => { await post('/grades/bulk', { grades }); close(); toast(`${plural(grades.length, 'grade')} saved`); load(); } })));
  pick();
  return slot;
}, { large: true });

async function load() {
  try {
    const grades = await get('/grades');
    if (!grades.length) {
      body.replaceChildren(h('section', { class: 'panel' }, empty('No grades yet', 'Marks help spot when effort and results drift apart. Add one or import a spreadsheet.', h('button', { class: 'btn primary', type: 'button', onclick: addDialog }, 'Add grade'))));
      return;
    }
    const subjects = new Map();
    for (const g of grades) subjects.set(g.subject.trim().toLowerCase(), [...(subjects.get(g.subject.trim().toLowerCase()) || []), g]);
    const rows = [...subjects.values()].map((list) => ({ name: list[0].subject, count: list.length, average: list.reduce((a, g) => a + g.percentage, 0) / list.length })).sort((a, b) => a.average - b.average);
    const average = grades.reduce((a, g) => a + g.percentage, 0) / grades.length;
    body.replaceChildren(
      h('div', { class: 'duo wide-left' }, panel('Average by subject', 'Lowest first. Below 60% counts towards your burnout score.', null, h('ul', { class: 'factors' }, rows.map((s) => h('li', null,
        h('div', { class: 'row between' }, h('strong', null, s.name), h('span', { class: 'row' }, s.average < 60 && h('span', { class: 'chip medium' }, icon('medium', 15), 'Below 60%'), h('span', { class: 'num' }, percent(s.average)))),
        h('div', { class: 'meter', style: { marginBottom: '2px' } }, h('i', { style: { width: `${s.average}%` } })), h('span', { class: 'small muted' }, plural(s.count, 'result')))))),
      h('dl', { class: 'stats', style: { gridTemplateColumns: '1fr' } }, [['Overall average', percent(average)], ['Results recorded', grades.length], ['Subjects below 60%', rows.filter((r) => r.average < 60).length]].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))))),
      h('section', { class: 'panel flush' }, h('header', null, h('h2', null, 'All results')), table([{ label: 'Subject' }, { label: 'Type', class: 'hide-sm' }, { label: 'Marks', class: 'right hide-sm' }, { label: 'Percent', class: 'right' }, { label: 'Date' }, { class: 'right' }], grades.map((g) => h('tr', null,
        h('td', { style: { fontWeight: 600 } }, g.subject), h('td', { class: 'hide-sm' }, NAMES[g.examType]), h('td', { class: 'right hide-sm' }, `${g.marks} / ${g.maxMarks}`), h('td', { class: 'right' }, percent(g.percentage)), h('td', null, fmt(g.date)),
        h('td', null, h('div', { class: 'actions' }, iconButton('trash', `Delete ${g.subject} ${NAMES[g.examType]}`, attempt(async () => {
          if (!(await confirmDialog('Delete this grade?', `${g.subject}, ${NAMES[g.examType]} will be removed for good.`, 'Delete grade'))) return;
          await del(`/grades/${g._id}`); toast('Grade deleted'); await load();
        })))))))));
  } catch (error) { body.replaceChildren(failed(error, load)); }
}
main.replaceChildren(pageHead('Grades', 'Your results across the semester', h('button', { class: 'btn', type: 'button', onclick: importDialog }, icon('upload', 18), 'Import'),
  h('button', { class: 'btn primary', type: 'button', onclick: addDialog }, icon('plus', 18), 'Add grade')), body);
await load();
assistant();
