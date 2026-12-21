const mongoose = require('mongoose');
const { config, assertConfig } = require('./config/env');

async function start() {
  assertConfig();
  const { createApp } = require('./app');
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  const server = createApp().listen(config.port, '0.0.0.0', () => console.log(`Bond Beyond is running on port ${config.port}`));
  require('./jobs').startDailyAnalysis().catch((error) => console.error('Daily analysis failed to start:', error.message));

  const stop = () => {
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return server;
}

if (require.main === module) {
  start().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { start };
