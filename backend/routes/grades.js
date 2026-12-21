const router = require('express').Router();
const Grade = require('../models/Grade');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, parseId, grade: gradeSchema } = require('../utils/validate');
const { analyzeStudent } = require('../services/analysis');
const { readGrades } = require('../services/gradeSheet');
const { spreadsheet } = require('../middleware/upload');
const limits = require('../middleware/limits');

const build = (user) => (g) => ({
  ...g, semester: g.semester ?? user.semester, studentId: user._id, percentage: (g.marks / g.maxMarks) * 100
});

router.get('/', wrap(async (req, res) => {
  res.json(await Grade.find({ studentId: req.user._id }).sort({ date: -1, createdAt: -1 }).select('-studentId -__v').lean());
}));

router.post('/', wrap(async (req, res) => {
  const grade = await Grade.create(build(req.user)(parse(gradeSchema, req.body)));
  await analyzeStudent(req.user);
  res.status(201).json({ grade });
}));

// Reads the file and returns the rows for review. Nothing is saved yet.
router.post('/upload', limits.upload, spreadsheet, wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a file to upload');
  res.json(readGrades(req.file.buffer, req.user.semester));
}));

router.post('/bulk', wrap(async (req, res) => {
  const { grades } = parse(z.object({ grades: z.array(gradeSchema).min(1, 'must have at least one row').max(500) }), req.body);
  const saved = await Grade.insertMany(grades.map(build(req.user)));
  await analyzeStudent(req.user);
  res.status(201).json({ count: saved.length });
}));

router.delete('/:id', wrap(async (req, res) => {
  const grade = await Grade.findOneAndDelete({ _id: parseId(req.params.id), studentId: req.user._id });
  if (!grade) throw new HttpError(404, 'Grade not found');
  await analyzeStudent(req.user);
  res.json({ ok: true });
}));

module.exports = router;
