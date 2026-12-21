const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['high-risk', 'intervention', 'response'], required: true },
  // The student an alert is about.
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  title: { type: String, required: true },
  body: String,
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 90 * 86400 }
});

notificationSchema.index({ userId: 1, createdAt: -1 });
module.exports = mongoose.model('Notification', notificationSchema);
