const mongoose = require('mongoose');
const { EXAM_TYPES } = require('../config/constants');

const gradeSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subject: { type: String, required: true, maxlength: 100 },
  examType: { type: String, enum: EXAM_TYPES, required: true },
  marks: { type: Number, required: true, min: 0 },
  maxMarks: { type: Number, required: true, min: 0 },
  percentage: { type: Number, required: true },
  date: { type: Date, required: true },
  semester: Number,
  createdAt: { type: Date, default: Date.now }
});

gradeSchema.index({ studentId: 1, date: -1 });
module.exports = mongoose.model('Grade', gradeSchema);
