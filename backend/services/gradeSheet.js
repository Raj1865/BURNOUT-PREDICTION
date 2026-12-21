// Reads grades from an Excel or CSV file.
const XLSX = require('xlsx');
const { HttpError } = require('../utils/http');
const { dayKey, startOfDay } = require('../utils/dates');

const LETTERS = { S: 95, A: 85, B: 75, C: 65, D: 55, E: 50, P: 50, F: 40, U: 0 };
const TYPES = {
  cat1: 'cat1', cat2: 'cat2', midterm: 'mid-term', mid: 'mid-term', final: 'final', finalexam: 'final', fat: 'final',
  quiz: 'quiz', assignment: 'assignment', project: 'course-project', courseproject: 'course-project', pjt: 'course-project', th: 'mid-term'
};
const COLUMNS = {
  subject: ['subject', 'coursetitle', 'course', 'coursename'],
  examType: ['examtype', 'coursetype', 'type', 'exam'],
  marks: ['marks', 'marksobtained', 'score', 'obtained'],
  maxMarks: ['maxmarks', 'maximummarks', 'max', 'total', 'outof'],
  grade: ['grade', 'lettergrade'],
  date: ['date', 'examdate'],
  semester: ['semester', 'sem']
};

const squash = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function readDate(value) {
  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value);
    value = parts ? `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}` : '';
  }
  const text = String(value ?? '').trim();
  const local = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/); // day first, as used in India
  const key = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : text.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(Date.parse(key)) ? key : dayKey();
}

function readGrades(buffer, semester) {
  let rows;
  try {
    const book = XLSX.read(buffer, { sheetRows: 501, raw: true });
    rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: '' });
  } catch {
    throw new HttpError(400, 'That file could not be read. Upload an .xlsx, .xls or .csv file.');
  }

  const grades = [];
  let skipped = 0;
  for (const row of rows) {
    const cells = Object.fromEntries(Object.entries(row).map(([key, value]) => [squash(key), value]));
    const pick = (name) => COLUMNS[name].map((c) => cells[c]).find((v) => v !== undefined && v !== '');
    const subject = String(pick('subject') ?? '').trim().slice(0, 100);
    const letter = LETTERS[String(pick('grade') ?? '').trim().toUpperCase()];
    const hasMarks = pick('marks') !== undefined;
    const marks = hasMarks ? Number(pick('marks')) : letter;
    const maxMarks = hasMarks ? Number(pick('maxMarks') ?? 100) : 100;
    if (!subject || !Number.isFinite(marks) || !Number.isFinite(maxMarks) || marks < 0 || maxMarks <= 0 || marks > maxMarks) {
      skipped += 1;
      continue;
    }
    const sem = Number(pick('semester'));
    grades.push({
      subject, marks, maxMarks, examType: TYPES[squash(pick('examType'))] || 'assignment',
      date: startOfDay(readDate(pick('date'))), semester: sem >= 1 && sem <= 8 ? Math.round(sem) : semester
    });
  }
  if (!grades.length) throw new HttpError(400, 'No grades found. The file needs Subject, ExamType, Marks and MaxMarks columns.');
  return { grades, skipped };
}

module.exports = { readGrades };
