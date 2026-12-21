const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { config } = require('../config/env');
const { HttpError, wrap } = require('../utils/http');
const { z, parse, email, password, profile } = require('../utils/validate');
const { startSession, endSession, requireUser } = require('../middleware/auth');
const limits = require('../middleware/limits');

const loginSchema = z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().min(1, 'is required').max(200) });
const ownerSchema = z.object({ name: profile.name, email, password });
const studentSchema = ownerSchema.extend({
  rollNumber: profile.rollNumber, department: profile.department, semester: profile.semester, batch: profile.batch
});

// Compared against when the email is unknown, so timing does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

const sameSecret = (a, b) => {
  const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
};

router.get('/setup', wrap(async (req, res) => {
  res.json({ needsOwner: (await User.estimatedDocumentCount()) === 0, registrationOpen: Boolean(config.inviteCode) });
}));

// Accounts need the invite code. The first one becomes the owner; later ones are
// always students. Proctors and admins are created by an admin.
router.post('/register', limits.register, wrap(async (req, res) => {
  if (!config.inviteCode) throw new HttpError(403, 'Sign-up is closed. Ask your administrator for an account.');
  if (!sameSecret(req.body?.inviteCode ?? '', config.inviteCode)) throw new HttpError(403, 'That invite code is not correct');

  const isFirst = (await User.estimatedDocumentCount()) === 0;
  const data = parse(isFirst ? ownerSchema : studentSchema, req.body);
  if (await User.exists({ email: data.email })) throw new HttpError(409, 'An account with this email already exists');
  const user = await User.create({ ...data, ...(isFirst ? { role: 'admin', adminLevel: 'super' } : { role: 'student' }) });
  startSession(res, user);
  res.status(201).json({ user: user.toClient() });
}));

router.post('/login', limits.loginByAddress, limits.login, wrap(async (req, res) => {
  const { email: address, password: attempt } = parse(loginSchema, req.body);
  const user = await User.findOne({ email: address }).select('+password');
  const matches = await bcrypt.compare(attempt, user?.password || DUMMY_HASH);
  if (!user || !matches || !user.isActive) throw new HttpError(401, 'Email or password is incorrect');
  user.lastLogin = new Date();
  await user.save();
  startSession(res, user);
  res.json({ user: user.toClient() });
}));

router.post('/logout', (req, res) => {
  endSession(res);
  res.json({ ok: true });
});

router.get('/me', requireUser, wrap(async (req, res) => {
  const user = req.user.toClient();
  if (user.assignedProctor) {
    const proctor = await User.findById(user.assignedProctor).select('name email');
    user.proctor = proctor ? { name: proctor.name, email: proctor.email } : null;
  }
  res.json({ user });
}));

router.put('/profile', requireUser, wrap(async (req, res) => {
  const fields = req.user.role === 'student'
    ? { name: profile.name, semester: profile.semester, batch: profile.batch } : { name: profile.name };
  req.user.set(parse(z.object(fields), req.body));
  await req.user.save();
  res.json({ user: req.user.toClient() });
}));

router.put('/password', requireUser, limits.login, wrap(async (req, res) => {
  const data = parse(z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }), req.body);
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.checkPassword(data.currentPassword))) throw new HttpError(400, 'Your current password is incorrect');
  user.password = data.newPassword;
  await user.save();
  startSession(res, user); // other devices are signed out, this one stays
  res.json({ ok: true });
}));

module.exports = router;
