'use strict';

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { JWT_SECRET, JWT_EXPIRES_IN, BCRYPT_ROUNDS } = require('./config');
const { q, privateUser } = require('./db');

function hashPassword(plain) {
  return bcrypt.hashSync(plain, BCRYPT_ROUNDS);
}

function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function verifyToken(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return Number(payload.sub);
  } catch {
    return null;
  }
}

/** Express middleware — attaches req.user (full row shaped as private user). */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const userId = token && verifyToken(token);
  if (!userId) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sign in to continue.' });
  }
  const row = q.userById.get(userId);
  if (!row) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Account no longer exists.' });
  }
  req.user = privateUser(row);
  next();
}

/* Unambiguous alphabet: no 0/O, 1/I/L to keep IDs easy to read aloud. */
const ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Generate a unique, shareable public ID like "LU-7K3F-9Q2X". */
function generatePublicId() {
  const { db } = require('./db');
  for (let attempt = 0; attempt < 50; attempt++) {
    let body = '';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) body += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
    const id = `LU-${body.slice(0, 4)}-${body.slice(4)}`;
    const exists = db.prepare('SELECT 1 FROM users WHERE public_id = ?').get(id);
    if (!exists) return id;
  }
  throw new Error('Failed to generate a unique public ID');
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  requireAuth,
  generatePublicId,
};
