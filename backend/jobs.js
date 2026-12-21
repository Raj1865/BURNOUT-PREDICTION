const cron = require('node-cron');
const Signal = require('./models/Signal');
const { config } = require('./config/env');
const { analyzeAll } = require('./services/analysis');
const { dayKey } = require('./utils/dates');

async function run(reason) {
  try {
    const { analyzed, failed } = await analyzeAll();
    console.log(`Daily analysis (${reason}): ${analyzed} students${failed ? `, ${failed} failed` : ''}`);
  } catch (error) {
    console.error('Daily analysis failed:', error.message);
  }
}

// Runs at 2 am. Free hosts sleep overnight, so a missed run is made up at start-up.
async function startDailyAnalysis() {
  if (!config.dailyAnalysis) return;
  cron.schedule('0 2 * * *', () => run('scheduled'), { timezone: config.timezone });
  if (!(await Signal.exists({ day: dayKey() }))) await run('catch-up');
}

module.exports = { startDailyAnalysis };
