// Runs the app with sample data in a temporary database. Nothing is saved, and
// your real database is never touched. Usage: npm run demo
const crypto = require('crypto');

const PASSWORD = 'demo-password';

async function main() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongo = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'development';
  process.env.MONGODB_URI = mongo.getUri('demo');
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  process.env.INVITE_CODE = 'demo-invite';

  await require('../backend/server').start();
  await seed();
  console.log(`\nDemo accounts (password: ${PASSWORD})\n  student@demo.test   a student at rising risk\n  proctor@demo.test\n  admin@demo.test\n`);
}

async function seed() {
  const [User, Task, Grade, CalendarEvent, Signal] = ['User', 'Task', 'Grade', 'CalendarEvent', 'Signal'].map((m) => require(`../backend/models/${m}`));
  const engine = require('../backend/services/engine');
  const { loadStudentData, analyzeStudent } = require('../backend/services/analysis');
  const { dayKey, addDays, startOfDay } = require('../backend/utils/dates');
  const today = dayKey();
  const at = (n, hour = 18) => new Date(startOfDay(addDays(today, n)).getTime() + hour * 3600000);

  const admin = await User.create({ name: 'Demo Admin', email: 'admin@demo.test', password: PASSWORD, role: 'admin', adminLevel: 'super' });
  const proctor = await User.create({ name: 'Dr. Meera Iyer', email: 'proctor@demo.test', password: PASSWORD, role: 'proctor', department: 'CSE', proctorId: 'PROC01' });
  const people = [['Sample Student', 'student@demo.test', 'CSE'], ['Arjun Nair', 'arjun@demo.test', 'CSE'], ['Fatima Shaikh', 'fatima@demo.test', 'ECE'],
    ['Karthik Rao', 'karthik@demo.test', 'IT'], ['Sneha Patil', 'sneha@demo.test', 'CSE']];
  const students = [];
  for (const [i, [name, email, department]] of people.entries()) {
    students.push(await User.create({ name, email, department, password: PASSWORD, role: 'student', semester: 5, batch: '2024',
      rollNumber: `24BCE10${10 + i}`, assignedProctor: i < 4 ? proctor._id : null }));
  }

  await CalendarEvent.insertMany([
    ['Continuous Assessment Test II', 'exam', 5, 9, 'Main block'], ['Course registration closes', 'deadline', 12, 12], ['Winter holiday', 'holiday', 2, 3],
    ['Tech fest', 'event', -8, -6, 'Open ground'], ['Semester registration', 'registration', 16, 17]
  ].map(([title, eventType, from, to, venue]) => ({ title, eventType, startDate: at(from, 0), endDate: at(to, 0), venue, isInstitutional: true, createdBy: admin._id })));

  const [main] = students;
  const past = [[-27, 'assignment', 6], [-25, 'quiz', 3], [-23, 'project', 5], [-20, 'assignment', 5], [-18, 'quiz', 4], [-16, 'assignment', 7], [-13, 'project', 5],
    [-11, 'assignment', 6], [-9, 'quiz', 5], [-6, 'project', 7], [-5, 'assignment', 9], [-4, 'exam', 5], [-3, 'assignment', 8], [-2, 'exam', 5], [-1, 'project', 6]];
  const subjects = ['Operating Systems', 'Computer Networks', 'Database Systems', 'Machine Learning', 'Discrete Mathematics'];
  const make = (studentId, rows) => Task.insertMany(rows.map(([n, type, estimatedEffort, title, s], i) => ({
    studentId, type, estimatedEffort, subject: subjects[s ?? i % 5], title: title || `${subjects[i % 5]} ${type}`, deadline: at(n), completed: n < 0, completedAt: n < 0 ? at(n) : undefined
  })));
  await make(main._id, [...past, [1, 'assignment', 5, 'Scheduling simulator report', 0], [3, 'quiz', 2, 'Subnetting quiz', 1], [5, 'exam', 8, 'Database Systems CAT II', 2],
    [6, 'project', 10, 'ML project milestone', 3], [8, 'exam', 8, 'Discrete Mathematics CAT II', 4], [15, 'assignment', 6, 'Socket programming lab', 1], [19, 'project', 12, 'Final ML submission', 3]]);
  await make(students[1]._id, [...past.map(([n, t, h]) => [n, t, h + 2]), [0, 'exam', 6], [2, 'exam', 9], [3, 'project', 14], [5, 'exam', 9]]);
  await make(students[2]._id, [[2, 'exam', 6], [4, 'project', 8], [5, 'exam', 6]]);
  await make(students[3]._id, [[-4, 'quiz', 2], [6, 'assignment', 3]]);

  const marks = [[-95, 82, 0], [-88, 78, 1], [-66, 74, 2], [-60, 70, 3], [-38, 68, 0], [-30, 63, 4], [-12, 58, 1], [-8, 55, 4]];
  const grade = (studentId, drop) => Grade.insertMany(marks.map(([n, m, s], i) => ({
    studentId, subject: subjects[s], examType: ['cat1', 'quiz', 'assignment', 'mid-term'][i % 4], marks: m - drop, maxMarks: 100, percentage: m - drop, date: at(n), semester: 5
  })));
  await grade(main._id, 0);
  await grade(students[1]._id, 22);
  await grade(students[3]._id, -14);

  for (const student of students) {
    const data = await loadStudentData(student._id);
    await Signal.insertMany(Array.from({ length: 29 }, (_, i) => {
      const r = engine.evaluate(data, addDays(today, i - 29));
      return { studentId: student._id, day: r.day, date: at(i - 29), burnoutScore: r.score, burnoutRisk: r.risk, reasonCodes: r.reasons };
    }));
    await analyzeStudent(student);
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
