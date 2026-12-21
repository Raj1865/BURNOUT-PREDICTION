const router = require('express').Router();
const CalendarEvent = require('../models/CalendarEvent');
const { HttpError, wrap } = require('../utils/http');
const { parse, parseId, date, z, event: eventSchema } = require('../utils/validate');
const { analyzeStudent, visibleTo } = require('../services/analysis');

const fields = ({ type, endDate, ...rest }) => ({ ...rest, eventType: type, endDate: endDate || rest.startDate });
const refresh = (user) => (user.role === 'student' ? analyzeStudent(user) : null);

router.get('/', wrap(async (req, res) => {
  const { from, to } = parse(z.object({ from: date.optional(), to: date.optional() }), req.query);
  const events = await CalendarEvent.find({
    ...visibleTo(req.user._id), ...(from && { endDate: { $gte: from } }), ...(to && { startDate: { $lte: to } })
  }).sort({ startDate: 1 }).limit(1000);
  res.json(events.map((e) => e.toClient()));
}));

router.post('/personal', wrap(async (req, res) => {
  const event = await CalendarEvent.create({ ...fields(parse(eventSchema, req.body)), isInstitutional: false, createdBy: req.user._id });
  await refresh(req.user);
  res.status(201).json({ event: event.toClient() });
}));

const own = (req) => ({ _id: parseId(req.params.id), createdBy: req.user._id, isInstitutional: false });

router.put('/personal/:id', wrap(async (req, res) => {
  const event = await CalendarEvent.findOneAndUpdate(own(req), fields(parse(eventSchema, req.body)), { returnDocument: 'after' });
  if (!event) throw new HttpError(404, 'Event not found');
  await refresh(req.user);
  res.json({ event: event.toClient() });
}));

router.delete('/personal/:id', wrap(async (req, res) => {
  if (!(await CalendarEvent.findOneAndDelete(own(req)))) throw new HttpError(404, 'Event not found');
  await refresh(req.user);
  res.json({ ok: true });
}));

module.exports = router;
