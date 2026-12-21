const router = require('express').Router();
const Notification = require('../models/Notification');
const { wrap } = require('../utils/http');

router.get('/', wrap(async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(20).lean(),
    Notification.countDocuments({ userId: req.user._id, read: false })
  ]);
  res.json({ items, unread });
}));

router.post('/read', wrap(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
}));

module.exports = router;
