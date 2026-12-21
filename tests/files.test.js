const { startApp } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const PDFDocument = require('pdfkit');
const XLSX = require('xlsx');
const { createCanvas } = require('@napi-rs/canvas');

let app;
let admin;
let student;
before(async () => {
  app = await startApp();
  [admin, student] = [await app.signIn('admin'), await app.signIn('student')];
});
after(() => app.stop());

const ROWS = [
  ['1', '05.01.2026', 'Monday', 'First instructional day'],
  ['2', '14.01.2026 to 17.01.2026', 'Wednesday to Saturday', 'Pongal holidays'],
  ['3', '01.02.2026 to 08.02.2026', 'Sunday to Sunday', 'Continuous Assessment Test - I'],
  ['4', '20.04.2026', 'Monday', 'Last date for course withdrawal']
];
const EXPECTED = [['academic', '2026-01-04'], ['holiday', '2026-01-13'], ['exam', '2026-01-31'], ['deadline', '2026-04-19']];

function pdf(draw) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4' });
    const parts = [];
    doc.on('data', (p) => parts.push(p)).on('end', () => resolve(Buffer.concat(parts)));
    draw(doc);
    doc.end();
  });
}
const send = (http, path, field, buffer, name) => {
  const form = new FormData();
  form.append(field, new Blob([buffer]), name);
  return http.post(path, form);
};
const check = (events) => {
  assert.deepEqual(events.map((e) => [e.type, e.startDate.slice(0, 10)]), EXPECTED);
  assert.match(events[1].title, /^Pongal holidays$/i);
};

test('text PDF calendar', async () => {
  const file = await pdf((doc) => ROWS.forEach((row, i) => row.forEach((cell, c) =>
    doc.fontSize(10).text(cell, [40, 70, 220, 360][c], 100 + i * 30, { lineBreak: false }))));
  const { status, data } = await send(admin, '/api/admin/calendar/upload', 'calendar', file, 'calendar.pdf');
  assert.equal(status, 200);
  assert.equal(data.usedOcr, false);
  check(data.events);
  assert.equal((await admin.get('/api/admin/calendar')).data.length, 0); // preview only
  assert.equal((await admin.post('/api/admin/calendar/bulk', { events: data.events })).data.count, 4);
});

test('scanned PDF calendar goes through OCR', async () => {
  const canvas = createCanvas(1240, 700);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1240, 700); ctx.fillStyle = '#000'; ctx.font = '26px Arial';
  ROWS.forEach((row, i) => ctx.fillText(`${row[1]}   ${row[3]}`, 60, 120 + i * 90));
  const file = await pdf((doc) => doc.image(canvas.toBuffer('image/png'), 20, 40, { width: 555 }));
  const { status, data } = await send(admin, '/api/admin/calendar/upload', 'calendar', file, 'scan.pdf');
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.usedOcr, true);
  check(data.events);
});

test('grade sheets: Excel, CSV, letter grades and bad rows', async () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([
    { Subject: 'Physics', ExamType: 'CAT 1', Marks: 41, MaxMarks: 50 }, { Subject: 'Maths', ExamType: 'FAT', Marks: 0, MaxMarks: 100 },
    { Subject: 'Broken', ExamType: 'quiz', Marks: 60, MaxMarks: 50 }
  ]), 'S');
  const excel = await send(student, '/api/grades/upload', 'file', XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), 'g.xlsx');
  assert.equal(excel.status, 200);
  assert.deepEqual(excel.data.grades.map((g) => [g.subject, g.examType, g.marks]), [['Physics', 'cat1', 41], ['Maths', 'final', 0]]);
  assert.equal(excel.data.skipped, 1);
  const csv = await send(student, '/api/grades/upload', 'file', 'Course Title,Grade,Date\nNetworks,A,08.04.2026\n', 'g.csv');
  assert.deepEqual([csv.data.grades[0].marks, csv.data.grades[0].date], [85, '2026-04-07T18:30:00.000Z']);
  assert.equal((await student.post('/api/grades/bulk', { grades: [...excel.data.grades, ...csv.data.grades] })).data.count, 3);
});

test('unsafe or unusable uploads are refused', async () => {
  assert.equal((await send(admin, '/api/admin/calendar/upload', 'calendar', 'hello', 'a.pdf')).status, 400);
  assert.equal((await send(admin, '/api/admin/calendar/upload', 'calendar', '%PDF-1.4 broken', 'a.pdf')).status, 400);
  assert.equal((await send(admin, '/api/admin/calendar/upload', 'calendar', 'MZ', 'a.exe')).status, 400);
  assert.equal((await send(admin, '/api/admin/calendar/upload', 'calendar', Buffer.alloc(9 * 1024 * 1024), 'a.pdf')).status, 400);
  assert.equal((await send(student, '/api/admin/calendar/upload', 'calendar', '%PDF-', 'a.pdf')).status, 403);
  assert.equal((await send(student, '/api/grades/upload', 'file', 'just text', 'a.csv')).status, 400);
  assert.equal((await send(student, '/api/grades/upload', 'file', 'x', 'a.html')).status, 400);
});

test('calendar rows from a real scanned circular', () => {
  const { parseEvents } = require('../backend/services/calendarPdf');
  const { dayKey } = require('../backend/utils/dates');
  const { events, unread } = parseEvents([
    'VIT/VLR/Acad/2026/011 07-09-2026',
    '05.10.2026 & 06.10.2026 | Monday & Tuesday Course wish list registration by students',
    '07.03.2027 to 14.03.2027 | Sunday to Sunday Continuous Assessment Test — IT',
    '10.03.2027 Wednesday Ramzan',
    '26.03.2027 Friday Good Friday (No Instructional Day)',
    '14.04.2027 Wednesday Tamil New Year’s Day/ Dr. B. R. Ambedkar Birthday', '(Holiday)',
    '22.03.2027 Monday',
    'e Last date for the upload of the assignments and project reports is 16-04-2027 (Friday).',
    'e FAT schedule will be announced by CoE at the appropriate time.'
  ]);
  assert.deepEqual(events.map((e) => [dayKey(e.startDate), dayKey(e.endDate), e.type, e.title]), [
    ['2026-10-05', '2026-10-06', 'registration', 'Course wish list registration by students'],
    ['2027-03-07', '2027-03-14', 'exam', 'Continuous Assessment Test - II'],
    ['2027-03-10', '2027-03-10', 'holiday', 'Ramzan'],
    ['2027-03-26', '2027-03-26', 'holiday', 'Good Friday (No Instructional Day)'],
    ['2027-04-14', '2027-04-14', 'holiday', "Tamil New Year's Day/ Dr. B. R. Ambedkar Birthday (Holiday)"],
    ['2027-04-16', '2027-04-16', 'deadline', 'Last date for the upload of the assignments and project reports']
  ]);
  assert.deepEqual(unread.map(dayKey), ['2027-03-22']);
});
