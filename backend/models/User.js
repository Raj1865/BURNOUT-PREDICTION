const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { DEPARTMENTS } = require('../config/constants');

const LEVELS = {
  super: { manageCalendar: true, manageUsers: true, viewAnalytics: true, manageProctors: true, manageAdmins: true, exportReports: true },
  department: { manageCalendar: true, manageUsers: true, viewAnalytics: true, manageProctors: true, manageAdmins: false, exportReports: true },
  limited: { manageCalendar: true, manageUsers: false, viewAnalytics: true, manageProctors: false, manageAdmins: false, exportReports: false }
};

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['student', 'proctor', 'admin'], required: true },
  department: { type: String, enum: DEPARTMENTS },

  // Students
  rollNumber: String,
  semester: { type: Number, min: 1, max: 8 },
  batch: String,
  assignedProctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  // Proctors (staff ID)
  proctorId: String,

  // Admins
  adminLevel: { type: String, enum: Object.keys(LEVELS) },

  isActive: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 0 },
  lastLogin: Date,
  createdAt: { type: Date, default: Date.now }
});

userSchema.index({ role: 1, assignedProctor: 1 });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.tokenVersion += 1; // signs out every existing session
});

userSchema.methods.checkPassword = function checkPassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.permissions = function permissions() {
  return this.role === 'admin' ? LEVELS[this.adminLevel || 'limited'] : {};
};

userSchema.methods.hasPermission = function hasPermission(name) {
  return this.permissions()[name] === true;
};

userSchema.methods.toClient = function toClient() {
  return {
    id: String(this._id), name: this.name, email: this.email, role: this.role, department: this.department,
    rollNumber: this.rollNumber, semester: this.semester, batch: this.batch, proctorId: this.proctorId,
    assignedProctor: this.assignedProctor, adminLevel: this.adminLevel, permissions: this.permissions(),
    isActive: this.isActive, lastLogin: this.lastLogin, createdAt: this.createdAt
  };
};

module.exports = mongoose.model('User', userSchema);
