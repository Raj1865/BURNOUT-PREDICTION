const mongoose = require('mongoose');
const { INTERVENTION_TYPES } = require('../config/constants');

const interventionSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  proctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: INTERVENTION_TYPES, required: true },
  message: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['pending', 'acknowledged', 'resolved'], default: 'pending' },
  studentResponse: { type: String, maxlength: 500 },
  acknowledgedAt: Date,
  createdAt: { type: Date, default: Date.now }
});

interventionSchema.index({ studentId: 1, createdAt: -1 });
module.exports = mongoose.model('Intervention', interventionSchema);
