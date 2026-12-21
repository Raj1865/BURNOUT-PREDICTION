const router = require('express').Router();
const User = require('../models/User');
const Grade = require('../models/Grade');
const Signal = require('../models/Signal');
const Intervention = require('../models/Intervention');
const Notification = require('../models/Notification');
const engine = require('../services/engine');
const { analyzeStudent, currentSignals } = require('../services/analysis');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, parseId, id, text } = require('../utils/validate');
const { dayKey, addDays } = require('../utils/dates');
const { INTERVENTION_TYPES } = require('../config/constants');

// A proctor only ever reaches students assigned to them.
async function assigned(req, studentId) {
  const student = await User.findOne({ _id: parseId(studentId), role: 'student', assignedProctor: req.user._id });
  if (!student) throw new HttpError(404, 'Student not found');
  return student;
}

router.get('/students', wrap(async (req, res) => {
  const students = await User.find({ role: 'student', isActive: true, assignedProctor: req.user._id });
  const signals = await currentSignals(students);
  const open = new Map((await Intervention.aggregate([
    { $match: { proctorId: req.user._id, status: 'pending' } }, { $group: { _id: '$studentId', count: { $sum: 1 } } }
  ])).map((r) => [String(r._id), r.count]));
  res.json(students.map((s) => {
    const signal = signals.get(String(s._id));
    return {
      id: s._id, name: s.name, email: s.email, rollNumber: s.rollNumber, department: s.department, semester: s.semester,
      score: signal?.burnoutScore ?? 0, risk: signal?.burnoutRisk ?? 'low', reasons: signal?.reasonCodes ?? [],
      pendingMessages: open.get(String(s._id)) || 0
    };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)));
}));

router.get('/students/:id', wrap(async (req, res) => {
  const student = await assigned(req, req.params.id);
  const { result, data } = await analyzeStudent(student);
  const [interventions, history, grades] = await Promise.all([
    Intervention.find({ studentId: student._id, proctorId: req.user._id }).sort({ createdAt: -1 }).limit(20).lean(),
    Signal.find({ studentId: student._id, day: { $gte: addDays(dayKey(), -29) } }).sort({ day: 1 }).select('day burnoutScore -_id').lean(),
    Grade.find({ studentId: student._id }).sort({ date: -1 }).limit(8).select('subject examType percentage date').lean()
  ]);
  res.json({
    student: student.toClient(), score: result.score, risk: result.risk, factors: result.factors, outlook: engine.outlook(data),
    history: history.map((s) => ({ date: s.day, score: s.burnoutScore })), grades, interventions
  });
}));

const messageSchema = z.object({ studentId: id, type: z.enum(INTERVENTION_TYPES), message: text(1000) });

router.post('/interventions', wrap(async (req, res) => {
  const { studentId, ...data } = parse(messageSchema, req.body);
  const student = await assigned(req, studentId);
  const item = await Intervention.create({ ...data, studentId: student._id, proctorId: req.user._id });
  await Notification.create({
    userId: student._id, studentId: student._id, kind: 'intervention', title: `New message from ${req.user.name}`, body: data.message.slice(0, 200)
  });
  res.status(201).json(item);
}));

router.put('/interventions/:id', wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['pending', 'resolved']) }), req.body);
  const item = await Intervention.findOneAndUpdate(
    { _id: parseId(req.params.id), proctorId: req.user._id }, { status }, { returnDocument: 'after' });
  if (!item) throw new HttpError(404, 'Message not found');
  res.json(item);
}));

module.exports = router;
