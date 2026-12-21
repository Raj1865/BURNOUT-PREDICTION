// The student's own burnout data, AI help and messages from their proctor.
const router = require('express').Router();
const Signal = require('../models/Signal');
const Intervention = require('../models/Intervention');
const Notification = require('../models/Notification');
const engine = require('../services/engine');
const { analyzeStudent } = require('../services/analysis');
const { buildActions } = require('../services/recommendations');
const ai = require('../services/ai');
const limits = require('../middleware/limits');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, parseId, optionalText } = require('../utils/validate');
const { dayKey, addDays } = require('../utils/dates');

const days = z.object({ days: z.coerce.number().int().min(7).max(180).default(30) });

router.get('/burnout', wrap(async (req, res) => {
  const { result, data } = await analyzeStudent(req.user);
  const { score, risk, factors, reasons, signals } = result;
  res.json({
    score, risk, factors, reasons, collision: signals.collision.window,
    outlook: engine.outlook(data), ...buildActions(result), analyzedAt: new Date(), aiEnabled: ai.aiEnabled()
  });
}));

router.get('/burnout/history', wrap(async (req, res) => {
  const range = parse(days, req.query).days;
  const signals = await Signal.find({ studentId: req.user._id, day: { $gte: addDays(dayKey(), -(range - 1)) } })
    .sort({ day: 1 }).select('day burnoutScore burnoutRisk -_id').lean();
  res.json(signals.map((s) => ({ date: s.day, score: s.burnoutScore, risk: s.burnoutRisk })));
}));

router.get('/workload', wrap(async (req, res) => {
  const { data } = await analyzeStudent(req.user);
  res.json(engine.workloadSummary(data, dayKey(), parse(days, req.query).days));
}));

// AI advice is saved for the day and reused until the student asks for a new one.
router.get('/advice', wrap(async (req, res) => {
  const signal = await Signal.findOne({ studentId: req.user._id, day: dayKey() }).select('aiAdvice').lean();
  res.json({ enabled: ai.aiEnabled(), advice: signal?.aiAdvice || null });
}));

router.post('/advice', limits.ai, wrap(async (req, res) => {
  const analysis = await analyzeStudent(req.user);
  const advice = { recommendations: await ai.generateAdvice(req.user, analysis), score: analysis.result.score, generatedAt: new Date() };
  await Signal.updateOne({ studentId: req.user._id, day: analysis.result.day }, { aiAdvice: advice });
  res.json({ enabled: true, advice });
}));

const chatSchema = z.object({
  message: z.string().trim().min(1, 'is required').max(1500, 'must be at most 1500 characters'),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(12).default([])
});

router.post('/chat', limits.ai, wrap(async (req, res) => {
  const { message, history } = parse(chatSchema, req.body);
  res.json({ reply: await ai.chat(req.user, await analyzeStudent(req.user), history, message) });
}));

router.get('/interventions', wrap(async (req, res) => {
  res.json(await Intervention.find({ studentId: req.user._id }).sort({ createdAt: -1 }).limit(50).populate('proctorId', 'name').lean());
}));

router.put('/interventions/:id', wrap(async (req, res) => {
  const { response } = parse(z.object({ response: optionalText(500) }), req.body);
  const item = await Intervention.findOne({ _id: parseId(req.params.id), studentId: req.user._id });
  if (!item) throw new HttpError(404, 'Message not found');
  if (item.status !== 'pending') throw new HttpError(409, 'You have already acknowledged this message');
  item.set({ status: 'acknowledged', acknowledgedAt: new Date(), studentResponse: response || undefined });
  await item.save();
  await Notification.create({
    userId: item.proctorId, studentId: req.user._id, kind: 'response',
    title: `${req.user.name} acknowledged your message`, body: response || ''
  });
  res.json(item);
}));

module.exports = router;
