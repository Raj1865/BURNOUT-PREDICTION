const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

const env = process.env;
const isProduction = env.NODE_ENV === 'production';

const config = {
  isProduction,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGODB_URI || env.MONGO_URI || '',
  jwtSecret: env.JWT_SECRET || '',
  inviteCode: env.INVITE_CODE || '',
  groqApiKey: env.GROQ_API_KEY || '',
  groqModel: env.GROQ_MODEL || 'openai/gpt-oss-120b',
  timezone: env.APP_TIMEZONE || 'Asia/Kolkata',
  institution: env.INSTITUTION_NAME || 'your university',
  dailyAnalysis: env.ENABLE_DAILY_ANALYSIS !== 'false'
};

// Refuse to start with settings that would leave the app broken or insecure.
function assertConfig() {
  const problems = [];
  if (!config.mongoUri) problems.push('MONGODB_URI is not set');
  if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (config.inviteCode && config.inviteCode.length < 8) problems.push('INVITE_CODE must be at least 8 characters');
  try {
    new Intl.DateTimeFormat('en', { timeZone: config.timezone });
  } catch {
    problems.push(`APP_TIMEZONE "${config.timezone}" is not a valid time zone`);
  }
  if (problems.length) throw new Error(`Invalid configuration:\n - ${problems.join('\n - ')}\nSee .env.example.`);
}

module.exports = { config, assertConfig };
