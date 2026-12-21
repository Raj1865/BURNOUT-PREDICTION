const mongoose = require('mongoose');
const { EVENT_TYPES, PRIORITIES } = require('../config/constants');

const eventSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, maxlength: 500 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  eventType: { type: String, enum: EVENT_TYPES, default: 'event' },
  priority: { type: String, enum: PRIORITIES, default: 'medium' },
  venue: { type: String, maxlength: 100 },
  // Institutional events are created by admins and visible to everyone.
  isInstitutional: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now }
});

eventSchema.index({ isInstitutional: 1, startDate: 1 });
eventSchema.index({ createdBy: 1, startDate: 1 });

eventSchema.methods.toClient = function toClient() {
  return {
    _id: this._id, title: this.title, description: this.description, startDate: this.startDate, endDate: this.endDate,
    type: this.eventType, priority: this.priority, venue: this.venue, isPersonal: !this.isInstitutional
  };
};

module.exports = mongoose.model('CalendarEvent', eventSchema);
