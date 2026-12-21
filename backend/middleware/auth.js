const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { config } = require('../config/env');
const { HttpError, wrap } = require('../utils/http');

const COOKIE = 'bb_session';
const WEEK = 7 * 86400000;
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.isProduction, path: '/' };

function startSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion || 0 }, config.jwtSecret,
    { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: WEEK });
}

const endSession = (res) => res.clearCookie(COOKIE, cookieOptions);

// The user is loaded on every request, so deactivating an account, changing its
// role or resetting its password takes effect immediately.
const requireUser = wrap(async (req, res, next) => {
  const token = req.cookies?.[COOKIE];
  if (typeof token !== 'string') throw new HttpError(401, 'Please sign in');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.isActive || (user.tokenVersion || 0) !== payload.v) {
    endSession(res);
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }
  req.user = user;
  next();
});

const requireRole = (...roles) => (req, res, next) =>
  next(roles.includes(req.user.role) ? undefined : new HttpError(403, 'You do not have access to this'));

const requirePermission = (name) => (req, res, next) =>
  next(req.user.hasPermission(name) ? undefined : new HttpError(403, 'Your admin level does not allow this'));

// Browsers cannot add this header to a cross-site form post, so together with the
// SameSite=Strict cookie it blocks request forgery.
const requireAppHeader = (req, res, next) =>
  next(['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('X-Requested-With') === 'BondBeyond'
    ? undefined : new HttpError(403, 'Request blocked'));

module.exports = { startSession, endSession, requireUser, requireRole, requirePermission, requireAppHeader };
