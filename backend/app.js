const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const { config } = require('./config/env');
const { HttpError } = require('./utils/http');
const { requireUser, requireRole, requireAppHeader } = require('./middleware/auth');
const limits = require('./middleware/limits');

const FRONTEND = path.join(__dirname, '../frontend');
const PAGES = ['login', 'student', 'tasks', 'calendar', 'grades', 'proctor', 'admin', 'account'];

function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Render puts one proxy in front of the app
  app.set('query parser', 'simple'); // no nested objects from the URL
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"], connectSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'self'"],
        frameAncestors: ["'none'"], upgradeInsecureRequests: config.isProduction ? [] : null
      }
    },
    referrerPolicy: { policy: 'no-referrer' }
  }));
  // Private deployment: keep it out of search engines.
  app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
  app.use(compression());

  app.get('/health', (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable' });
  });

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(limits.api, requireAppHeader, express.json({ limit: '300kb' }), cookieParser());
  api.use('/auth', require('./routes/auth'));
  api.use(requireUser);
  api.use('/notifications', require('./routes/notifications'));
  api.use('/calendar', require('./routes/calendar'));
  api.use('/tasks', requireRole('student'), require('./routes/tasks'));
  api.use('/grades', requireRole('student'), require('./routes/grades'));
  api.use('/me', requireRole('student'), require('./routes/student'));
  api.use('/proctor', requireRole('proctor'), require('./routes/proctor'));
  api.use('/admin', requireRole('admin'), require('./routes/admin'));
  api.use((req, res, next) => next(new HttpError(404, 'Not found')));
  app.use('/api', api);

  const fonts = path.dirname(require.resolve('@fontsource-variable/public-sans/package.json'));
  app.use('/fonts', express.static(path.join(fonts, 'files'), { maxAge: '30d', immutable: true }));
  // Links from the old version keep working.
  app.get('/pages/:page.html', (req, res, next) => (PAGES.includes(req.params.page) ? res.redirect(`/${req.params.page}`) : next()));
  app.use(express.static(FRONTEND, { index: false }));
  app.get('/', (req, res) => res.redirect('/login'));
  app.get('/:page', (req, res, next) => (PAGES.includes(req.params.page)
    ? res.sendFile(path.join(FRONTEND, 'pages', `${req.params.page}.html`)) : next()));
  app.use((req, res) => res.status(404).sendFile(path.join(FRONTEND, 'pages', '404.html')));

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    let { status, message } = error;
    if (error.name === 'MulterError') {
      status = 400;
      message = error.code === 'LIMIT_FILE_SIZE' ? 'That file is too large' : 'The upload was not valid';
    } else if (error.type === 'entity.too.large') message = 'That request is too large';
    else if (error.type?.startsWith('entity.')) message = 'The request was not valid JSON';
    else if (error.code === 11000) { status = 409; message = 'That already exists'; }
    if (!status || status >= 600) status = 500;
    if (status === 500) {
      console.error(`${req.method} ${req.path}:`, error);
      message = 'Something went wrong on our side. Please try again.';
    }
    res.status(status).json({ error: message, ...(error instanceof HttpError ? error.extra : {}) });
  });
  return app;
}

module.exports = { createApp };
