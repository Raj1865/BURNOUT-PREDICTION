// Adds sample people to the database in .env: one proctor and three students at low,
// medium and high risk, plus the VIT Winter Semester 2026-27 calendar.
// Every person, mark and task is invented. Real accounts are never changed.
//   npm run sample-data              add the samples, or restore them
//   npm run sample-data -- --remove  delete the samples and the calendar dates added here
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { config } = require('../backend/config/env');
const { dayKey, addDays, startOfDay } = require('../backend/utils/dates');
const engine = require('../backend/services/engine');

const LOGINS = path.join(__dirname, '../sample-logins.txt');
const DOMAIN = '@sample.test'; // .test can never be a real address
const SOURCE = 'VIT Winter Semester 2026-27 academic calendar.'; // also marks the dates added here
const HISTORY_DAYS = 60;

// ---------- Calendar, from the circular and the student portal ----------
const CALENDAR = [
  ['Course wish list registration', 'registration', '2026-10-05', '2026-10-06'],
  ['Mock course registration for freshers', 'registration', '2026-10-28'],
  ['Course registration', 'registration', '2026-11-01'],
  ['Winter Semester 2026-27 begins', 'academic', '2026-12-02'],
  ['Course add/drop option', 'registration', '2026-12-02', '2026-12-04'],
  ['Last date to pay re-registration fees', 'deadline', '2026-12-11'],
  ['Winter vacation', 'holiday', '2026-12-20', '2027-01-03'],
  ['Classes resume', 'academic', '2027-01-04'],
  ['Instructional Saturday (Friday day order)', 'academic', '2027-01-09'],
  ['Pongal holidays', 'holiday', '2027-01-15', '2027-01-17'],
  ['Thai Poosam', 'holiday', '2027-01-22'],
  ['Continuous Assessment Test I', 'exam', '2027-01-24', '2027-01-31'],
  ['Republic Day (no exam)', 'holiday', '2027-01-26'],
  ['Riviera 2027', 'event', '2027-02-11', '2027-02-14'],
  ['Course withdrawal option', 'registration', '2027-02-22', '2027-02-24'],
  ['Continuous Assessment Test II', 'exam', '2027-03-07', '2027-03-14'],
  ['Ramzan (no exam)', 'holiday', '2027-03-10'],
  ['Instructional Saturday (Friday day order)', 'academic', '2027-03-20'],
  ['Holi', 'holiday', '2027-03-22'],
  ['Good Friday', 'holiday', '2027-03-26'],
  ["Telugu New Year's Day", 'holiday', '2027-04-08'],
  ["Tamil New Year's Day / Dr. B. R. Ambedkar's birthday", 'holiday', '2027-04-14'],
  ['Last instructional day for theory classes', 'academic', '2027-04-16'],
  ['Last date to upload assignments and project reports', 'deadline', '2027-04-16'],
  ['Final Assessment Test for theory begins', 'exam', '2027-04-19'],
  ['Summer Term 2026-27 begins (tentative)', 'academic', '2027-05-10'],
  ['Fall Semester 2027-28 begins (tentative)', 'academic', '2027-07-05']
];

// ---------- Courses, from the B.Tech. IT curriculum ----------
const EARLIER = [ // [course, semester, result date]
  ['Data Structures and Algorithms', 3, '2026-01-02'], ['Computer Programming: Java', 3, '2026-01-03'], ['Complex Variables and Linear Algebra', 3, '2026-01-02'],
  ['Database Systems', 4, '2026-05-29'], ['Web Technologies', 4, '2026-05-29'], ['Software Engineering', 4, '2026-05-29'], ['Probability and Statistics', 4, '2026-05-29']
];
const FALL = ['Operating Systems', 'Machine Learning', 'Computer Networks', 'Artificial Intelligence', 'Cloud Architecture Design'];
const LABS = ['Operating Systems Lab', 'Computer Networks Lab', 'Artificial Intelligence Lab'];
const [NIS, DC, IOT, MAD, BDA] = ['Network and Information Security', 'Distributed Computing', 'Embedded Systems and IoT', 'Mobile Application Development', 'Big Data Analytics'];

// Tasks are [date, type, hours, subject, title, left unfinished].
const STUDENTS = [
  {
    level: 'low', name: 'Ananya Deshmukh', email: `ananya${DOMAIN}`, rollNumber: '24BIT9001',
    about: 'Steady workload and strong marks',
    earlier: [91, 93, 86, 90, 94, 89, 88],
    cat1: [84, 82, 86, 88, 90], cat2: [86, 84, 88, 88, 90], final: [87, 85, 90, 91, 92], labs: [95, 94, 96],
    december: [[NIS, 'quiz', 90, '2026-12-14'], [DC, 'assignment', 92, '2026-12-16'], [MAD, 'quiz', 88, '2026-12-18']],
    fallHours: [3, 3, 3, 3],
    tasks: [
      ['2026-12-05', 'assignment', 3, NIS, 'Digital Assignment 1: Classical ciphers'], ['2026-12-10', 'quiz', 2, DC, 'Quiz 1: Logical clocks'],
      ['2026-12-12', 'assignment', 3, IOT, 'Sensor interfacing worksheet'], ['2026-12-16', 'assignment', 4, DC, 'Digital Assignment 1: RPC and message passing'],
      ['2026-12-18', 'quiz', 2, MAD, 'Quiz 1: Activity lifecycle'], ['2026-12-30', 'other', 3, BDA, 'Read ahead: Hadoop architecture'],
      ['2027-01-07', 'assignment', 4, BDA, 'MapReduce word count exercise'], ['2027-01-12', 'quiz', 2, NIS, 'Quiz 2: Block ciphers'],
      ['2027-01-19', 'assignment', 4, MAD, 'Layout and navigation mini app']
    ]
  },
  {
    level: 'medium', name: 'Rohan Kulkarni', email: `rohan${DOMAIN}`, rollNumber: '24BIT9002',
    about: 'Placement preparation is growing while marks slip',
    earlier: [84, 86, 78, 83, 85, 80, 79],
    cat1: [80, 68, 82, 84, 82], cat2: [72, 56, 78, 80, 78], final: [72, 48, 76, 78, 80], labs: [86, 84, 85],
    december: [[NIS, 'quiz', 62, '2026-12-14'], [DC, 'assignment', 66, '2026-12-16'], [MAD, 'quiz', 60, '2026-12-18']],
    fallHours: [2, 4, 5, 6],
    tasks: [
      ['2026-12-04', 'placement', 5, 'Placement preparation', 'Aptitude practice set 1'], ['2026-12-07', 'assignment', 5, NIS, 'Digital Assignment 1: Classical ciphers'],
      ['2026-12-10', 'quiz', 3, DC, 'Quiz 1: Logical clocks'], ['2026-12-12', 'placement', 6, 'Placement preparation', 'Data structures revision'],
      ['2026-12-14', 'quiz', 3, NIS, 'Quiz 1: Symmetric encryption'], ['2026-12-16', 'assignment', 6, DC, 'Digital Assignment 1: RPC and message passing'],
      ['2026-12-19', 'placement', 5, 'Placement preparation', 'Mock coding test'], ['2026-12-27', 'placement', 6, 'Placement preparation', 'Resume and project portfolio'],
      ['2026-12-31', 'placement', 5, 'Placement preparation', 'Aptitude practice set 2'], ['2027-01-06', 'assignment', 6, BDA, 'MapReduce word count exercise'],
      ['2027-01-09', 'placement', 4, 'Placement preparation', 'Mock interview'], ['2027-01-13', 'assignment', 6, IOT, 'MQTT sensor dashboard'],
      ['2027-01-19', 'assignment', 4, MAD, 'Mobile app review 1']
    ]
  },
  {
    level: 'high', name: 'Kabir Menon', email: `kabir${DOMAIN}`, rollNumber: '24BIT9003',
    about: 'Backlog, a crowded start to January and marks below 60%',
    earlier: [74, 76, 66, 72, 75, 70, 68],
    cat1: [66, 62, 70, 72, 70], cat2: [52, 46, 58, 62, 60], final: [48, 41, 56, 58, 60], labs: [70, 66, 72],
    december: [[NIS, 'quiz', 45, '2026-12-14'], [DC, 'assignment', 50, '2026-12-16'], [MAD, 'quiz', 42, '2026-12-18']],
    fallHours: [2, 5, 7, 9],
    tasks: [
      ['2026-12-05', 'assignment', 5, NIS, 'Digital Assignment 1: Classical ciphers'], ['2026-12-08', 'project', 5, MAD, 'App proposal and wireframes'],
      ['2026-12-10', 'quiz', 5, DC, 'Quiz 1: Logical clocks'], ['2026-12-12', 'hackathon', 6, 'Hackathon', 'Hackathon idea submission'],
      ['2026-12-14', 'quiz', 4, NIS, 'Quiz 1: Symmetric encryption'], ['2026-12-15', 'project', 8, IOT, 'Smart irrigation prototype'],
      ['2026-12-16', 'assignment', 6, DC, 'Digital Assignment 1: RPC and message passing'], ['2026-12-17', 'assignment', 6, BDA, 'HDFS setup report'],
      ['2026-12-18', 'quiz', 5, MAD, 'Quiz 1: Activity lifecycle'], ['2026-12-19', 'project', 6, 'Hackathon', 'Hackathon round 1 build'],
      ['2026-12-21', 'assignment', 5, IOT, 'Sensor interfacing report', true],
      ['2026-12-28', 'placement', 8, 'Placement preparation', 'Internship online assessment'], ['2026-12-30', 'project', 14, IOT, 'IoT project: working model'],
      ['2027-01-01', 'assignment', 7, NIS, 'Digital Assignment 2: AES walkthrough'], ['2027-01-02', 'hackathon', 12, 'Hackathon', 'Hackathon final prototype'],
      ['2027-01-03', 'assignment', 6, BDA, 'MapReduce word count exercise'], ['2027-01-04', 'project', 12, MAD, 'Mobile app review 1'],
      ['2027-01-06', 'quiz', 4, DC, 'Quiz 2: Mutual exclusion'], ['2027-01-08', 'project', 10, DC, 'Chat server with replication'],
      ['2027-01-11', 'assignment', 7, IOT, 'MQTT sensor dashboard'], ['2027-01-13', 'project', 10, BDA, 'Dataset selection and cleaning'],
      ['2027-01-18', 'assignment', 8, NIS, 'Digital Assignment 3: RSA'], ['2027-01-20', 'project', 12, IOT, 'IoT project review 2']
    ]
  }
];

const at = (key, hour = 18) => new Date(startOfDay(key).getTime() + hour * 3600000);

function buildGrades(s) {
  const row = (subject, examType, percentage, maxMarks, day, semester) => ({ subject, examType, maxMarks, marks: (percentage * maxMarks) / 100, percentage, date: at(day, 10), semester });
  return [
    ...EARLIER.map(([course, semester, day], i) => row(course, 'final', s.earlier[i], 100, day, semester)),
    ...FALL.flatMap((course, i) => [
      row(course, 'cat1', s.cat1[i], 50, addDays('2026-08-23', i), 5), row(course, 'cat2', s.cat2[i], 50, addDays('2026-10-11', i), 5),
      row(course, 'final', s.final[i], 100, addDays('2026-11-14', i * 2), 5)
    ]),
    ...LABS.map((course, i) => row(course, 'final', s.labs[i], 100, addDays('2026-11-06', i), 5)),
    ...s.december.map(([course, type, percentage, day]) => row(course, type, percentage, type === 'quiz' ? 10 : 20, day, 6))
  ];
}

function buildTasks(s, today) {
  const fall = ['2026-08', '2026-09', '2026-10', '2026-11'].flatMap((month, m) => ['05', '12', '19', '26'].map((day, i) => {
    const subject = FALL[(m + i) % FALL.length];
    const type = ['assignment', 'quiz', 'assignment', 'project'][i];
    return [`${month}-${day}`, type, s.fallHours[m], subject, `${subject}: ${{ assignment: 'digital assignment', quiz: 'quiz', project: 'project review' }[type]}`];
  }));
  return [...fall, ...s.tasks].map(([day, type, estimatedEffort, subject, title, unfinished]) => {
    const completed = day < today && !unfinished;
    return { title, type, subject, estimatedEffort, deadline: at(day), completed, ...(completed && { completedAt: at(day, 16) }) };
  });
}

const buildEvents = () => CALENDAR.map(([title, eventType, from, to = from]) => ({
  title, eventType, startDate: startOfDay(from), endDate: startOfDay(to), description: SOURCE, isInstitutional: true,
  priority: { exam: 'high', deadline: 'high', holiday: 'low', academic: 'low' }[eventType] || 'medium'
}));

// ---------- Database ----------
const models = () => Object.fromEntries(['User', 'Task', 'Grade', 'CalendarEvent', 'Signal', 'Intervention', 'Notification'].map((m) => [m, require(`../backend/models/${m}`)]));
const SAMPLE = [`proctor${DOMAIN}`, ...STUDENTS.map((s) => s.email)];

async function clearRecords({ User, Task, Grade, CalendarEvent, Signal, Intervention, Notification }) {
  const ids = (await User.find({ email: { $in: SAMPLE } }).select('_id').lean()).map((u) => u._id);
  await Promise.all([
    Task.deleteMany({ studentId: { $in: ids } }), Grade.deleteMany({ studentId: { $in: ids } }), Signal.deleteMany({ studentId: { $in: ids } }),
    Intervention.deleteMany({ studentId: { $in: ids } }), Notification.deleteMany({ userId: { $in: ids } }),
    CalendarEvent.deleteMany({ isInstitutional: false, createdBy: { $in: ids } }), CalendarEvent.deleteMany({ isInstitutional: true, description: SOURCE })
  ]);
  return ids;
}

async function remove(m) {
  const ids = await clearRecords(m);
  await m.User.deleteMany({ _id: { $in: ids } });
  fs.rmSync(LOGINS, { force: true });
  console.log(`Removed ${ids.length} sample accounts and the sample calendar.`);
}

async function add(m) {
  const { loadStudentData, analyzeStudent } = require('../backend/services/analysis');
  const today = dayKey();
  const owner = await m.User.findOne({ role: 'admin', adminLevel: 'super' });
  if (!owner) throw new Error('Create your owner account first');
  await clearRecords(m);

  // Existing sample accounts keep their passwords, so saved sign-ins still work.
  const logins = [];
  const account = async (fields) => {
    const existing = await m.User.findOne({ email: fields.email });
    if (existing) return Object.assign(existing, fields, { isActive: true }).save();
    const password = crypto.randomBytes(9).toString('base64url');
    logins.push(`${fields.role.padEnd(8)} ${(fields.level || '').padEnd(7)} ${fields.email.padEnd(22)} ${password}`);
    return m.User.create({ ...fields, password });
  };

  const proctor = await account({ name: 'Dr. Kavitha Raman', email: SAMPLE[0], role: 'proctor', department: 'IT', proctorId: 'SAMPLE-P01' });
  const have = new Set((await m.CalendarEvent.find({ isInstitutional: true }).lean()).map((e) => `${e.eventType} ${dayKey(e.startDate)}`));
  await m.CalendarEvent.insertMany(buildEvents().filter((e) => !have.has(`${e.eventType} ${dayKey(e.startDate)}`)).map((e) => ({ ...e, createdBy: owner._id })));

  for (const s of STUDENTS) {
    const student = await account({ name: s.name, email: s.email, role: 'student', level: s.level, department: 'IT', rollNumber: s.rollNumber, semester: 6, batch: '2024', assignedProctor: proctor._id });
    const own = (rows) => rows.map((r) => ({ ...r, studentId: student._id }));
    await Promise.all([m.Task.insertMany(own(buildTasks(s, today))), m.Grade.insertMany(own(buildGrades(s)))]);
    const data = await loadStudentData(student._id);
    await m.Signal.insertMany(Array.from({ length: HISTORY_DAYS }, (_, i) => {
      const r = engine.evaluate(data, addDays(today, i - HISTORY_DAYS));
      return { studentId: student._id, day: r.day, date: at(r.day), burnoutScore: r.score, burnoutRisk: r.risk, reasonCodes: r.reasons };
    }));
    const { result } = await analyzeStudent(student);
    console.log(`${s.name.padEnd(18)} ${String(result.score).padStart(3)}  ${result.risk.padEnd(7)} ${s.about}`);
    if (result.risk !== s.level) console.warn(`  Note: planned as ${s.level}. The semester has moved on since these dates were written.`);

    if (s.level === 'medium') {
      await m.Intervention.create({ studentId: student._id, proctorId: proctor._id, type: 'suggestion', status: 'acknowledged', acknowledgedAt: at(addDays(today, -1)), createdAt: at(addDays(today, -2)),
        message: 'Your Machine Learning marks have dropped since CAT 1. Could you keep two evenings a week free of placement practice?', studentResponse: 'Yes, I will keep Tuesday and Thursday for revision.' });
    }
    if (s.level === 'high') {
      await m.Intervention.create({ studentId: student._id, proctorId: proctor._id, type: 'warning', createdAt: at(addDays(today, -1)),
        message: 'You have several deadlines in the first week of January. Please meet me before classes resume so we can decide what can move.' });
    }
  }
  if (logins.length) {
    fs.writeFileSync(LOGINS, `Sample accounts. Keep this file private.\n\n${logins.join('\n')}\n`, { flag: logins.length === SAMPLE.length ? 'w' : 'a' });
    console.log('\nSign-in details are in sample-logins.txt');
  }
}

async function main() {
  if (!config.mongoUri) throw new Error('MONGODB_URI is not set in .env');
  await mongoose.connect(config.mongoUri);
  await (process.argv.includes('--remove') ? remove : add)(models());
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
module.exports = { STUDENTS, buildTasks, buildGrades, buildEvents };
