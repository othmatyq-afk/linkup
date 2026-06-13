'use strict';

const http = require('http');
const path = require('path');
const express = require('express');
const { PORT, PUBLIC_DIR, UPLOAD_DIR } = require('./config');
const { createRealtime } = require('./realtime');

const app = express();
const server = http.createServer(app);
const realtime = createRealtime(server);
app.set('realtime', realtime);

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use(express.json({ limit: '1mb' }));

/* API routes */
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/users', require('./routes/users.routes'));
app.use('/api/friends', require('./routes/friends.routes'));
app.use('/api/conversations', require('./routes/conversations.routes'));
app.use('/api/uploads', require('./routes/uploads.routes'));
app.use('/api', require('./routes/misc.routes'));

/* Uploaded media — force download for non-media types via nosniff above. */
app.use('/uploads', express.static(UPLOAD_DIR, {
  fallthrough: false,
  maxAge: '30d',
  setHeaders(res, filePath) {
    if (/[\\/]files[\\/]/.test(filePath)) {
      res.setHeader('Content-Disposition', 'attachment');
    }
  },
}));

/* SPA static + fallback */
app.use(express.static(PUBLIC_DIR, { maxAge: '1h', index: 'index.html' }));
app.get(/^\/(?!api|uploads|socket\.io).*/, (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

/* Centralized error handler — never leak stack traces to clients. */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'SERVER_ERROR', message: 'Something went wrong. Try again.' });
});

server.listen(PORT, () => {
  console.log(`\n  LinkUp is running  →  http://localhost:${PORT}\n`);
});
