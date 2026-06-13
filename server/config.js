'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

// Serve the built React client (client/dist) when it exists; otherwise fall
// back to the legacy vanilla app in public/. In development you run the Vite
// dev server (port 5173) which proxies the API here, so this is only used for
// production builds and direct hits to the backend port.
const CLIENT_DIST = path.join(ROOT, 'client', 'dist');
const PUBLIC_DIR = fs.existsSync(path.join(CLIENT_DIST, 'index.html'))
  ? CLIENT_DIST
  : path.join(ROOT, 'public');

for (const dir of [DATA_DIR, UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// Persist a JWT secret across restarts so sessions survive a server reboot.
// In production this would come from a secret manager / env var.
const SECRET_FILE = path.join(DATA_DIR, '.jwt-secret');
let jwtSecret = process.env.LINKUP_JWT_SECRET;
if (!jwtSecret) {
  if (fs.existsSync(SECRET_FILE)) {
    jwtSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    jwtSecret = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(SECRET_FILE, jwtSecret, { mode: 0o600 });
  }
}

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  ROOT,
  DATA_DIR,
  UPLOAD_DIR,
  PUBLIC_DIR,
  DB_FILE: path.join(DATA_DIR, 'linkup.db'),
  JWT_SECRET: jwtSecret,
  JWT_EXPIRES_IN: '7d',
  BCRYPT_ROUNDS: 10,
  MAX_UPLOAD_BYTES: 15 * 1024 * 1024, // 15 MB
  MAX_AVATAR_BYTES: 5 * 1024 * 1024, // 5 MB
  MESSAGE_PAGE_SIZE: 50,
  MAX_MESSAGE_LENGTH: 4000,
  MAX_BIO_LENGTH: 240,
  MAX_USERNAME_LENGTH: 24,
  MIN_USERNAME_LENGTH: 3,
  MIN_PASSWORD_LENGTH: 8,
};
