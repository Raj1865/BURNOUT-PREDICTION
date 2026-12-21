// Sets a new random password if you are locked out. Usage: npm run reset-password -- you@example.com
const crypto = require('crypto');
const mongoose = require('mongoose');
const { config } = require('../backend/config/env');
const User = require('../backend/models/User');

(async () => {
  const email = String(process.argv[2] || '').toLowerCase();
  if (!email || !config.mongoUri) throw new Error('Usage: npm run reset-password -- you@example.com (MONGODB_URI must be set)');
  await mongoose.connect(config.mongoUri);
  const user = await User.findOne({ email });
  if (!user) throw new Error('No account has that email');
  const password = crypto.randomBytes(12).toString('base64url');
  user.password = password;
  user.isActive = true;
  await user.save();
  console.log(`New password for ${email}: ${password}\nSign in and change it from your account page.`);
})().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
