const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { config } = require('../config/env');

const limiter = (minutes, limit, message, options = {}) => rateLimit({
  windowMs: minutes * 60000,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: message }),
  ...options
});

const perUser = (req) => (req.user ? String(req.user._id) : ipKeyGenerator(req.ip));

module.exports = {
  api: limiter(1, config.isTest ? 5000 : 200, 'Too many requests. Please slow down.'),
  // Counts failed attempts only, per address and email.
  login: limiter(15, 8, 'Too many failed attempts. Try again in 15 minutes.', {
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').toLowerCase().slice(0, 254)}`
  }),
  loginByAddress: limiter(15, config.isTest ? 500 : 40, 'Too many failed attempts. Try again in 15 minutes.', { skipSuccessfulRequests: true }),
  register: limiter(60, config.isTest ? 500 : 10, 'Too many sign-up attempts. Try again later.', { skipSuccessfulRequests: true }),
  ai: limiter(10, 20, 'You have reached the assistant limit. Try again in a few minutes.', { keyGenerator: perUser }),
  upload: limiter(10, 20, 'Too many uploads. Try again in a few minutes.', { keyGenerator: perUser })
};
