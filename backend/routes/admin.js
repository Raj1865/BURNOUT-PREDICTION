const router = require('express').Router();
const mongoose = require('mongoose');
const User = require('../models/User');
const Task = require('../models/Task');
const Grade = require('../models/Grade');
const Signal = require('../models/Signal');
const Intervention = require('../models/Intervention');
const Notification = require('../models/Notification');
const CalendarEvent = require('../models/CalendarEvent');
const { currentSignals, analyzeAll } = require('../services/analysis');
const { readCalendar } = require('../services/calendarPdf');
const { requirePermission } = require('../middleware/auth');
const { pdf } = require('../middleware/upload');
const limits = require('../middleware/limits');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, parseId, id, email, password, profile, event: eventSchema } = require('../utils/validate');
const { dayKey, addDays, startOfDay } = require('../utils/dates');

// Department admins only see and manage their own department.
const scope = (req) => (req.user.adminLevel === 'department' ? { department: req.user.department } : {});

// ---------- Users ----------

const canManageUsers = requirePermission('manageUsers');

router.get('/users', canManageUsers, wrap(async (req, res) => {
  const { role, search } = parse(z.object({
    role: z.enum(['student', 'proctor', 'admin']).optional(), search: z.string().trim().max(80).optional()
  }), req.query);
  const pattern = search && { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const users = await User.find({
    ...scope(req), ...(role && { role }),
    ...(pattern && { $or: ['name', 'email', 'rollNumber', 'proctorId'].map((f) => ({ [f]: pattern })) })
  }).sort({ role: 1, name: 1 }).limit(500);
  res.json(users.map((u) => u.toClient()));
}));

const base = { name: profile.name, email };
const byRole = {
  student: z.object({ ...base, department: profile.department, semester: profile.semester, batch: profile.batch,
    rollNumber: profile.rollNumber, assignedProctor: id.nullish() }),
  proctor: z.object({ ...base, department: profile.department, proctorId: profile.proctorId }),
  admin: z.object({ ...base, adminLevel: z.enum(['super', 'department', 'limited']), department: profile.department.optional() })
    .refine((a) => a.adminLevel !== 'department' || a.department, { path: ['department'], message: 'is required for a department admin' })
};

async function checkUser(req, role, data) {
  if (role === 'admin' && !req.user.hasPermission('manageAdmins')) throw new HttpError(403, 'Only a super admin can manage admins');
  if (scope(req).department && data.department !== req.user.department) throw new HttpError(403, 'You can only manage users in your department');
  if (data.assignedProctor && !(await User.exists({ _id: data.assignedProctor, role: 'proctor', ...scope(req) }))) {
    throw new HttpError(400, 'That proctor does not exist');
  }
}

async function findUser(req) {
  const user = await User.findOne({ _id: parseId(req.params.id), ...scope(req) });
  if (!user) throw new HttpError(404, 'User not found');
  if (user.role === 'admin' && !req.user.hasPermission('manageAdmins')) throw new HttpError(403, 'Only a super admin can manage admins');
  return user;
}

const refuseSelf = (req, user, message) => {
  if (user._id.equals(req.user._id)) throw new HttpError(400, message);
};

router.post('/users', canManageUsers, wrap(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(['student', 'proctor', 'admin']) }), req.body);
  const data = { ...parse(byRole[role], req.body), ...parse(z.object({ password }), req.body), role };
  await checkUser(req, role, data);
  if (await User.exists({ email: data.email })) throw new HttpError(409, 'An account with this email already exists');
  res.status(201).json({ user: (await User.create(data)).toClient() });
}));

router.put('/users/:id', canManageUsers, wrap(async (req, res) => {
  const user = await findUser(req);
  const data = parse(byRole[user.role], req.body);
  await checkUser(req, user.role, data);
  if (user.role === 'admin' && data.adminLevel !== user.adminLevel) refuseSelf(req, user, 'You cannot change your own admin level');
  if (await User.exists({ email: data.email, _id: { $ne: user._id } })) throw new HttpError(409, 'An account with this email already exists');
  user.set(data);
  await user.save();
  res.json({ user: user.toClient() });
}));

router.put('/users/:id/status', canManageUsers, wrap(async (req, res) => {
  const { isActive } = parse(z.object({ isActive: z.boolean() }), req.body);
  const user = await findUser(req);
  refuseSelf(req, user, 'You cannot deactivate your own account');
  user.isActive = isActive;
  if (!isActive) user.tokenVersion += 1;
  await user.save();
  res.json({ user: user.toClient() });
}));

router.put('/users/:id/password', canManageUsers, wrap(async (req, res) => {
  const data = parse(z.object({ password }), req.body);
  const user = await findUser(req);
  refuseSelf(req, user, 'Change your own password from your account page');
  user.password = data.password;
  await user.save();
  res.json({ ok: true });
}));

router.delete('/users/:id', canManageUsers, wrap(async (req, res) => {
  const user = await findUser(req);
  refuseSelf(req, user, 'You cannot delete your own account');
  const _id = user._id;
  await Promise.all([
    Task.deleteMany({ studentId: _id }), Grade.deleteMany({ studentId: _id }), Signal.deleteMany({ studentId: _id }),
    Intervention.deleteMany({ studentId: _id }), Notification.deleteMany({ $or: [{ userId: _id }, { studentId: _id }] }),
    CalendarEvent.deleteMany({ createdBy: _id, isInstitutional: false }), User.updateMany({ assignedProctor: _id }, { assignedProctor: null })
  ]);
  await user.deleteOne();
  res.json({ ok: true });
}));

// ---------- Analytics ----------

const canViewAnalytics = requirePermission('viewAnalytics');
const activeStudents = (req) => User.find({ ...scope(req), role: 'student', isActive: true });

router.get('/overview', canViewAnalytics, wrap(async (req, res) => {
  const students = await activeStudents(req);
  const [signals, proctors, upcomingEvents] = await Promise.all([
    currentSignals(students), User.countDocuments({ ...scope(req), role: 'proctor', isActive: true }),
    CalendarEvent.countDocuments({ isInstitutional: true, startDate: { $gte: startOfDay(dayKey()) } })
  ]);
  const empty = () => ({ total: 0, high: 0, medium: 0, low: 0 });
  const risk = empty();
  const departments = {};
  for (const student of students) {
    const level = signals.get(String(student._id))?.burnoutRisk || 'low';
    const row = departments[student.department || 'OTHER'] ||= empty();
    for (const bucket of [risk, row]) { bucket.total += 1; bucket[level] += 1; }
  }
  res.json({
    students: students.length, proctors, upcomingEvents, risk, unassigned: students.filter((s) => !s.assignedProctor).length,
    departments: Object.entries(departments).map(([department, row]) => ({ department, ...row })).sort((a, b) => b.total - a.total)
  });
}));

router.get('/trends', canViewAnalytics, wrap(async (req, res) => {
  const { days } = parse(z.object({ days: z.coerce.number().int().min(7).max(180).default(30) }), req.query);
  const ids = (await activeStudents(req).select('_id').lean()).map((s) => s._id);
  const rows = await Signal.aggregate([
    { $match: { studentId: { $in: ids }, day: { $gte: addDays(dayKey(), -(days - 1)) } } },
    { $group: { _id: '$day', average: { $avg: '$burnoutScore' }, high: { $sum: { $cond: [{ $eq: ['$burnoutRisk', 'high'] }, 1, 0] } } } },
    { $sort: { _id: 1 } }
  ]);
  res.json(rows.map((r) => ({ date: r._id, score: Number(r.average.toFixed(1)), high: r.high })));
}));

// A leading =, +, - or @ would run as a formula when the file is opened in Excel.
const csvCell = (value) => {
  const cell = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell).replace(/"/g, '""')}"`;
};

router.get('/export/students', requirePermission('exportReports'), wrap(async (req, res) => {
  const students = await activeStudents(req).populate('assignedProctor', 'name').sort({ name: 1 });
  const signals = await currentSignals(students);
  const rows = [['Name', 'Email', 'Roll number', 'Department', 'Semester', 'Proctor', 'Score', 'Risk', 'Factors'],
    ...students.map((s) => {
      const signal = signals.get(String(s._id));
      return [s.name, s.email, s.rollNumber, s.department, s.semester, s.assignedProctor?.name, signal?.burnoutScore, signal?.burnoutRisk, signal?.reasonCodes.join('; ')];
    })];
  res.type('text/csv').attachment(`students-${dayKey()}.csv`).send(`\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`);
}));

// ---------- Institutional calendar ----------

const canManageCalendar = requirePermission('manageCalendar');
const fields = ({ type, endDate, ...rest }) => ({ ...rest, eventType: type, endDate: endDate || rest.startDate });

// Shared events change everyone's score, so scores are refreshed afterwards in the background.
let timer;
function refreshSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (mongoose.connection.readyState === 1) analyzeAll().catch((error) => console.error('Refresh failed:', error.message));
  }, 2000);
  timer.unref();
}

router.get('/calendar', canManageCalendar, wrap(async (req, res) => {
  res.json((await CalendarEvent.find({ isInstitutional: true }).sort({ startDate: 1 }).limit(1000)).map((e) => e.toClient()));
}));

router.post('/calendar', canManageCalendar, wrap(async (req, res) => {
  const event = await CalendarEvent.create({ ...fields(parse(eventSchema, req.body)), isInstitutional: true, createdBy: req.user._id });
  refreshSoon();
  res.status(201).json({ event: event.toClient() });
}));

router.post('/calendar/bulk', canManageCalendar, wrap(async (req, res) => {
  const { events } = parse(z.object({ events: z.array(eventSchema).min(1, 'must have at least one row').max(500) }), req.body);
  const saved = await CalendarEvent.insertMany(events.map((e) => ({ ...fields(e), isInstitutional: true, createdBy: req.user._id })));
  refreshSoon();
  res.status(201).json({ count: saved.length });
}));

// Reads the PDF and returns the events for review. Nothing is saved yet.
router.post('/calendar/upload', canManageCalendar, limits.upload, pdf, wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a PDF to upload');
  if (req.file.buffer.subarray(0, 1024).indexOf('%PDF-') === -1) throw new HttpError(400, 'That file is not a PDF');
  const { events, unread, usedOcr } = await readCalendar(req.file.buffer);
  if (!events.length) throw new HttpError(422, 'No dated events were found. Dates should look like 08.04.2026 or 08-04-2026.');
  res.json({ events, unread, usedOcr });
}));

// Clears every shared event.
router.delete('/calendar', canManageCalendar, wrap(async (req, res) => {
  if (req.body?.confirm !== 'DELETE ALL') throw new HttpError(400, 'Type DELETE ALL to confirm');
  const { deletedCount } = await CalendarEvent.deleteMany({ isInstitutional: true });
  refreshSoon();
  res.json({ count: deletedCount });
}));

const shared = (req) => ({ _id: parseId(req.params.id), isInstitutional: true });

router.put('/calendar/:id', canManageCalendar, wrap(async (req, res) => {
  const event = await CalendarEvent.findOneAndUpdate(shared(req), fields(parse(eventSchema, req.body)), { returnDocument: 'after' });
  if (!event) throw new HttpError(404, 'Event not found');
  refreshSoon();
  res.json({ event: event.toClient() });
}));

router.delete('/calendar/:id', canManageCalendar, wrap(async (req, res) => {
  if (!(await CalendarEvent.findOneAndDelete(shared(req)))) throw new HttpError(404, 'Event not found');
  refreshSoon();
  res.json({ ok: true });
}));

module.exports = router;
