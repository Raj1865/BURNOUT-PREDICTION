const mongoose = require('mongoose');

// One analysis per student per day.
const signalSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  day: { type: String, required: true },
  date: { type: Date, default: Date.now },
  burnoutScore: { type: Number, default: 0 },
  burnoutRisk: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
  reasonCodes: [String],
  factors: [{ _id: false, key: String, label: String, points: Number }],
  aiAdvice: { type: mongoose.Schema.Types.Mixed }
});

signalSchema.index({ studentId: 1, day: -1 }, { unique: true });
module.exports = mongoose.model('Signal', signalSchema);
