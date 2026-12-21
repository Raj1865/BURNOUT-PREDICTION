const { z } = require('zod');
const { HttpError } = require('./http');
const { startOfDay } = require('./dates');
const C = require('../config/constants');

const text = (max, min = 1) => z.string().trim().min(min, min === 1 ? 'is required' : `must be at least ${min} characters`)
  .max(max, `must be at most ${max} characters`);
const optionalText = (max) => z.string().trim().max(max).optional();
const id = z.string().regex(/^[a-f\d]{24}$/i, 'is not a valid id');

const date = z.string().max(40).transform((value, ctx) => {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? startOfDay(value) : new Date(value);
  const year = parsed.getFullYear();
  if (Number.isNaN(parsed.getTime()) || year < 2000 || year > 2100) {
    ctx.addIssue({ code: 'custom', message: 'is not a valid date' });
    return z.NEVER;
  }
  return parsed;
});

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('is not a valid email address'));
// bcrypt ignores everything after 72 bytes, so longer passwords are refused.
const password = z.string().min(10, 'must be at least 10 characters')
  .refine((v) => Buffer.byteLength(v) <= 72, 'must be at most 72 characters');

const profile = {
  name: text(80, 2),
  department: z.enum(C.DEPARTMENTS),
  semester: z.coerce.number().int().min(1).max(8),
  batch: z.string().trim().regex(/^20\d{2}$/, 'must be a year such as 2026'),
  rollNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{3,20}$/, 'must be 3-20 letters or digits'),
  proctorId: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{3,20}$/, 'must be 3-20 letters or digits')
};

const task = z.object({
  title: text(200),
  type: z.enum(C.TASK_TYPES),
  subject: text(100),
  deadline: date,
  estimatedEffort: z.coerce.number().min(0.5, 'must be at least 0.5 hours').max(100, 'must be at most 100 hours')
});

const eventFields = z.object({
  title: text(200),
  description: optionalText(500),
  startDate: date,
  endDate: date.optional(),
  type: z.enum(C.EVENT_TYPES).default('event'),
  priority: z.enum(C.PRIORITIES).default('medium'),
  venue: optionalText(100)
});
const event = eventFields
  .refine((e) => !e.endDate || e.endDate >= e.startDate, { path: ['endDate'], message: 'must be on or after the start date' })
  .refine((e) => !e.endDate || e.endDate - e.startDate <= 200 * 86400000, { path: ['endDate'], message: 'is too far from the start date' });

const grade = z.object({
  subject: text(100),
  examType: z.enum(C.EXAM_TYPES),
  marks: z.coerce.number().min(0),
  maxMarks: z.coerce.number().positive().max(1000),
  date,
  semester: z.coerce.number().int().min(1).max(8).optional()
}).refine((g) => g.marks <= g.maxMarks, { path: ['marks'], message: 'cannot be more than the maximum marks' });

const LABELS = { estimatedEffort: 'Effort', maxMarks: 'Maximum marks', examType: 'Exam type', startDate: 'Start date',
  endDate: 'End date', rollNumber: 'Roll number', proctorId: 'Proctor ID', inviteCode: 'Invite code',
  currentPassword: 'Current password', newPassword: 'New password' };

function parse(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const names = issue.path.filter((p) => typeof p === 'string');
  const field = names[names.length - 1];
  const row = issue.path.find((p) => typeof p === 'number');
  const label = field ? (LABELS[field] || field[0].toUpperCase() + field.slice(1)) : 'Request';
  const missing = issue.code === 'invalid_type' && issue.input === undefined && field && input?.[field] === undefined && row === undefined;
  const message = missing ? 'is required' : issue.message.replace(/^Invalid.*/, 'is not valid');
  throw new HttpError(400, `${row !== undefined ? `Item ${row + 1}: ` : ''}${label} ${message}`);
}

const parseId = (value) => {
  if (!id.safeParse(value).success) throw new HttpError(404, 'Not found');
  return value;
};

module.exports = { z, parse, parseId, id, date, text, optionalText, email, password, profile, task, event, grade };
