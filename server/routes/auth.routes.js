'use strict';

const express = require('express');
const { db, q, privateUser } = require('../db');
const {
  hashPassword, verifyPassword, signToken, generatePublicId,
} = require('../auth');
const {
  MIN_PASSWORD_LENGTH, MIN_USERNAME_LENGTH, MAX_USERNAME_LENGTH,
} = require('../config');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-zA-Z0-9_.]+$/;

/* Tiny in-memory rate limiter for auth endpoints (per IP). */
const attempts = new Map();
function rateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = attempts.get(key) || { count: 0, windowStart: now };
  if (now - entry.windowStart > 60_000) {
    entry.count = 0;
    entry.windowStart = now;
  }
  entry.count++;
  attempts.set(key, entry);
  if (entry.count > 20) {
    return res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Too many attempts. Try again in a minute.',
    });
  }
  next();
}

function validateRegistration({ email, username, password, displayName }) {
  const errors = {};
  if (!email || !EMAIL_RE.test(String(email).trim())) {
    errors.email = 'Enter a valid email address.';
  }
  const uname = String(username || '').trim();
  if (uname.length < MIN_USERNAME_LENGTH || uname.length > MAX_USERNAME_LENGTH) {
    errors.username = `Username must be ${MIN_USERNAME_LENGTH}–${MAX_USERNAME_LENGTH} characters.`;
  } else if (!USERNAME_RE.test(uname)) {
    errors.username = 'Only letters, numbers, dots and underscores.';
  }
  if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (displayName !== undefined && String(displayName).trim().length > 40) {
    errors.displayName = 'Display name must be 40 characters or fewer.';
  }
  return errors;
}

router.post('/register', rateLimit, (req, res) => {
  const { email, username, password, displayName } = req.body || {};
  const errors = validateRegistration({ email, username, password, displayName });
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: 'VALIDATION', fields: errors });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanUsername = String(username).trim();

  if (q.userByEmail.get(cleanEmail)) {
    return res.status(409).json({
      error: 'VALIDATION',
      fields: { email: 'An account with this email already exists.' },
    });
  }
  if (q.userByUsername.get(cleanUsername)) {
    return res.status(409).json({
      error: 'VALIDATION',
      fields: { username: 'This username is taken.' },
    });
  }

  const publicId = generatePublicId();
  const avatarHue = Math.floor(Math.random() * 360);
  const result = db.prepare(`
    INSERT INTO users (public_id, username, email, password_hash, display_name, avatar_hue)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    publicId,
    cleanUsername,
    cleanEmail,
    hashPassword(String(password)),
    String(displayName || cleanUsername).trim() || cleanUsername,
    avatarHue
  );

  const row = q.userById.get(Number(result.lastInsertRowid));
  res.status(201).json({ token: signToken(row.id), user: privateUser(row) });
});

router.post('/login', rateLimit, (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({
      error: 'VALIDATION',
      message: 'Email/username and password are required.',
    });
  }
  const clean = String(identifier).trim();
  const row = clean.includes('@')
    ? q.userByEmail.get(clean.toLowerCase())
    : q.userByUsername.get(clean);

  if (!row || !verifyPassword(String(password), row.password_hash)) {
    return res.status(401).json({
      error: 'INVALID_CREDENTIALS',
      message: 'Incorrect email/username or password.',
    });
  }
  res.json({ token: signToken(row.id), user: privateUser(row) });
});

module.exports = router;
