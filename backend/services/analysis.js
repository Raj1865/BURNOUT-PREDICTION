// Loads a student's data, runs the engine, stores the result and raises alerts.
const Task = require('../models/Task');
const Grade = require('../models/Grade');
const CalendarEvent = require('../models/CalendarEvent');
const Signal = require('../models/Signal');
const Notification = require('../models/Notification');
const User = require('../models/User');
const engine = require('./engine');
const { DAY, dayKey, addDays, startOfDay, endOfDay } = require('../utils/dates');

const visibleTo = (userId) => ({ $or: [{ isInstitutional: true }, { createdBy: userId, isInstitutional: false }] });

async function loadStudentData(studentId, today = dayKey()) {
  const from = startOfDay(addDays(today, -190));
  const to = endOfDay(addDays(today, 60));
  const [tasks, events, grades] = await Promise.all([
    Task.find({ studentId, deadline: { $gte: from, $lte: to } }).lean(),
    CalendarEvent.find({ ...visibleTo(studentId), startDate: { $lte: to }, endDate: { $gte: from } }).lean(),
    Grade.find({ studentId }).sort({ date: -1 }).limit(500).lean()
  ]);
  return { tasks, events, grades };
}

async function saveSignal(studentId, result) {
  const update = {
    $set: {
      date: new Date(), burnoutScore: result.score, burnoutRisk: result.risk, reasonCodes: result.reasons,
      factors: result.factors.map(({ key, label, points }) => ({ key, label, points }))
    }
  };
  const save = () => Signal.findOneAndUpdate({ studentId, day: result.day }, update, { upsert: true, returnDocument: 'before' });
  // Two first-of-the-day requests can race to insert; the loser simply updates.
  return save().catch((error) => (error.code === 11000 ? save() : Promise.reject(error)));
}

// Alerts the student and their proctor when risk becomes high, not every day it stays high.
async function alertIfNewlyHigh(student, result, before) {
  if (result.risk !== 'high' || before?.burnoutRisk === 'high') return;
  const previous = before || await Signal.findOne({ studentId: student._id, day: { $lt: result.day } }).sort({ day: -1 });
  if (previous?.burnoutRisk === 'high') return;
  const recent = await Notification.exists({
    kind: 'high-risk', studentId: student._id, createdAt: { $gte: new Date(Date.now() - 3 * DAY) }
  });
  if (recent) return;

  const alerts = [{
    userId: student._id, studentId: student._id, kind: 'high-risk', title: `Your burnout risk is high (${result.score}/100)`,
    body: `${result.reasons.join('. ')}. Your dashboard has suggested next steps.`
  }];
  if (student.assignedProctor) {
    alerts.push({
      userId: student.assignedProctor, studentId: student._id, kind: 'high-risk',
      title: `${student.name} is at high risk (${result.score}/100)`, body: `${result.reasons.join('. ')}.`
    });
  }
  await Notification.insertMany(alerts);
}

async function analyzeStudent(student, data) {
  const loaded = data || await loadStudentData(student._id);
  const result = engine.evaluate(loaded);
  const before = await saveSignal(student._id, result);
  await alertIfNewlyHigh(student, result, before);
  return { result, data: loaded };
}

async function inBatches(list, size, work) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(...await Promise.all(list.slice(i, i + size).map(work)));
  return out;
}

// Latest score per student, analysing anyone who has not been scored today.
async function currentSignals(students) {
  const today = dayKey();
  const ids = students.map((s) => s._id);
  const known = new Set((await Signal.find({ studentId: { $in: ids }, day: today }).select('studentId').lean())
    .map((s) => String(s.studentId)));
  await inBatches(students.filter((s) => !known.has(String(s._id))), 5, (s) => analyzeStudent(s));
  const signals = await Signal.find({ studentId: { $in: ids }, day: today }).select('-aiAdvice').lean();
  return new Map(signals.map((s) => [String(s.studentId), s]));
}

async function analyzeAll() {
  const students = await User.find({ role: 'student', isActive: true });
  let failed = 0;
  await inBatches(students, 5, (s) => analyzeStudent(s).catch((error) => {
    failed += 1;
    console.error('Analysis failed for one student:', error.message);
  }));
  return { analyzed: students.length - failed, failed };
}

module.exports = { visibleTo, loadStudentData, analyzeStudent, currentSignals, analyzeAll };
