const router = require('express').Router();
const Task = require('../models/Task');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, parseId, task: taskSchema } = require('../utils/validate');
const { analyzeStudent } = require('../services/analysis');
const { checkNewTask } = require('../services/guard');

router.get('/', wrap(async (req, res) => {
  res.json(await Task.find({ studentId: req.user._id }).sort({ deadline: 1 }).select('-studentId -__v').lean());
}));

router.post('/', wrap(async (req, res) => {
  const data = parse(taskSchema, req.body);
  const { result: before } = await analyzeStudent(req.user);
  const check = checkNewTask(before.score, data);
  if (!check.allowed) {
    throw new HttpError(403, check.reason, {
      blocked: true, reason: check.reason, recommendations: check.recommendations, score: before.score, risk: before.risk
    });
  }
  const task = await Task.create({ ...data, studentId: req.user._id });
  const { result } = await analyzeStudent(req.user);
  res.status(201).json({
    task, score: result.score, risk: result.risk,
    ...(check.warning && { warning: check.reason, recommendations: check.recommendations })
  });
}));

router.put('/:id', wrap(async (req, res) => {
  const data = parse(taskSchema.partial().extend({ completed: z.boolean().optional() }), req.body);
  const task = await Task.findOne({ _id: parseId(req.params.id), studentId: req.user._id });
  if (!task) throw new HttpError(404, 'Task not found');
  // Turning a small task into a big one goes through the same check as adding one.
  const next = { type: data.type ?? task.type, estimatedEffort: data.estimatedEffort ?? task.estimatedEffort };
  if (next.type !== task.type || next.estimatedEffort > task.estimatedEffort) {
    const { result } = await analyzeStudent(req.user);
    const check = checkNewTask(result.score, next);
    if (!check.allowed) {
      throw new HttpError(403, check.reason, {
        blocked: true, reason: check.reason, recommendations: check.recommendations, score: result.score, risk: result.risk
      });
    }
  }
  if (data.completed !== undefined && data.completed !== task.completed) task.completedAt = data.completed ? new Date() : undefined;
  task.set(data);
  await task.save();
  const { result } = await analyzeStudent(req.user);
  res.json({ task, score: result.score, risk: result.risk });
}));

router.delete('/:id', wrap(async (req, res) => {
  const task = await Task.findOneAndDelete({ _id: parseId(req.params.id), studentId: req.user._id });
  if (!task) throw new HttpError(404, 'Task not found');
  await analyzeStudent(req.user);
  res.json({ ok: true });
}));

module.exports = router;
