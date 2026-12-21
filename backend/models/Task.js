const mongoose = require('mongoose');
const { TASK_TYPES } = require('../config/constants');

const taskSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: 200 },
  type: { type: String, enum: TASK_TYPES, required: true },
  subject: { type: String, required: true, maxlength: 100 },
  deadline: { type: Date, required: true },
  estimatedEffort: { type: Number, required: true, min: 0 },
  completed: { type: Boolean, default: false },
  completedAt: Date,
  createdAt: { type: Date, default: Date.now }
});

taskSchema.index({ studentId: 1, deadline: 1 });
module.exports = mongoose.model('Task', taskSchema);
