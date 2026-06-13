'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const { db, q, privateUser, publicUser } = require('../db');
const { requireAuth, verifyPassword, hashPassword } = require('../auth');
const { UPLOAD_DIR, MAX_AVATAR_BYTES, MAX_BIO_LENGTH, MIN_PASSWORD_LENGTH } = require('../config');

const router = express.Router();
router.use(requireAuth);

router.get('/me', (req, res) => {
  res.json({ user: req.user });
});

const STATUSES = new Set(['online', 'away', 'dnd', 'invisible']);

router.patch('/me', (req, res) => {
  const { displayName, bio, status, customStatus, onboarded, avatarHue } = req.body || {};
  const fields = {};

  if (displayName !== undefined) {
    const v = String(displayName).trim();
    if (!v || v.length > 40) {
      return res.status(400).json({
        error: 'VALIDATION',
        fields: { displayName: 'Display name must be 1–40 characters.' },
      });
    }
    fields.display_name = v;
  }
  if (bio !== undefined) {
    const v = String(bio).trim();
    if (v.length > MAX_BIO_LENGTH) {
      return res.status(400).json({
        error: 'VALIDATION',
        fields: { bio: `Bio must be ${MAX_BIO_LENGTH} characters or fewer.` },
      });
    }
    fields.bio = v;
  }
  if (status !== undefined) {
    if (!STATUSES.has(status)) {
      return res.status(400).json({ error: 'VALIDATION', message: 'Invalid status.' });
    }
    fields.status = status;
  }
  if (customStatus !== undefined) {
    const v = String(customStatus).trim();
    if (v.length > 60) {
      return res.status(400).json({
        error: 'VALIDATION',
        fields: { customStatus: 'Status must be 60 characters or fewer.' },
      });
    }
    fields.custom_status = v;
  }
  if (onboarded !== undefined) fields.onboarded = onboarded ? 1 : 0;
  if (avatarHue !== undefined) {
    const v = Number(avatarHue);
    if (!Number.isFinite(v) || v < 0 || v > 360) {
      return res.status(400).json({ error: 'VALIDATION', message: 'Invalid avatar hue.' });
    }
    fields.avatar_hue = Math.round(v);
  }

  if (!Object.keys(fields).length) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Nothing to update.' });
  }

  const sets = Object.keys(fields).map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE users SET ${sets} WHERE id = ?`).run(...Object.values(fields), req.user.id);

  const updated = privateUser(q.userById.get(req.user.id));
  req.app.get('realtime').broadcastProfileUpdate(updated);
  res.json({ user: updated });
});

router.patch('/me/settings', (req, res) => {
  const incoming = req.body || {};
  if (typeof incoming !== 'object' || Array.isArray(incoming)) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Invalid settings payload.' });
  }
  const merged = { ...req.user.settings, ...incoming };
  db.prepare('UPDATE users SET settings = ? WHERE id = ?')
    .run(JSON.stringify(merged), req.user.id);
  res.json({ settings: merged });
});

router.patch('/me/password', (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const row = q.userById.get(req.user.id);
  if (!currentPassword || !verifyPassword(String(currentPassword), row.password_hash)) {
    return res.status(400).json({
      error: 'VALIDATION',
      fields: { currentPassword: 'Current password is incorrect.' },
    });
  }
  if (!newPassword || String(newPassword).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: 'VALIDATION',
      fields: { newPassword: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` },
    });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(String(newPassword)), req.user.id);
  res.json({ ok: true });
});

router.delete('/me', (req, res) => {
  const { password } = req.body || {};
  const row = q.userById.get(req.user.id);
  if (!password || !verifyPassword(String(password), row.password_hash)) {
    return res.status(400).json({
      error: 'VALIDATION',
      fields: { password: 'Password is incorrect.' },
    });
  }
  const realtime = req.app.get('realtime');
  const friendIds = require('../db').friendIdsOf(req.user.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  realtime.handleAccountDeleted(req.user.id, friendIds);
  res.json({ ok: true });
});

/* Avatar upload — images only, stored under data/uploads/avatars. */
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOAD_DIR, 'avatars');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.png').toLowerCase().slice(0, 8);
    cb(null, `${req.user.id}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});
const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: MAX_AVATAR_BYTES },
  fileFilter: (req, file, cb) => {
    cb(null, /^image\/(png|jpe?g|gif|webp|avif)$/.test(file.mimetype));
  },
});

router.post('/me/avatar', avatarUpload.single('avatar'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: 'VALIDATION',
      message: 'Choose a PNG, JPG, GIF or WebP image up to 5 MB.',
    });
  }
  const old = q.userById.get(req.user.id).avatar;
  const url = `/uploads/avatars/${req.file.filename}`;
  db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(url, req.user.id);
  if (old) {
    const oldPath = path.join(UPLOAD_DIR, old.replace(/^\/uploads\//, ''));
    fs.promises.unlink(oldPath).catch(() => {});
  }
  const updated = privateUser(q.userById.get(req.user.id));
  req.app.get('realtime').broadcastProfileUpdate(updated);
  res.json({ user: updated });
});

router.delete('/me/avatar', (req, res) => {
  const old = q.userById.get(req.user.id).avatar;
  db.prepare('UPDATE users SET avatar = NULL WHERE id = ?').run(req.user.id);
  if (old) {
    const oldPath = path.join(UPLOAD_DIR, old.replace(/^\/uploads\//, ''));
    fs.promises.unlink(oldPath).catch(() => {});
  }
  const updated = privateUser(q.userById.get(req.user.id));
  req.app.get('realtime').broadcastProfileUpdate(updated);
  res.json({ user: updated });
});

/* Look up a user by their shareable public ID (for adding friends). */
router.get('/lookup', (req, res) => {
  const raw = String(req.query.publicId || '').trim().toUpperCase();
  if (!raw) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Enter a LinkUp ID.' });
  }
  const normalized = raw.startsWith('LU-') ? raw : `LU-${raw.replace(/^LU-?/, '')}`;
  const row = q.userByPublicId.get(normalized);
  if (!row) {
    return res.status(404).json({
      error: 'NOT_FOUND',
      message: 'No user found with that ID. Double-check and try again.',
    });
  }
  const user = publicUser(row);
  if (user.status === 'invisible') user.status = 'offline';
  const presence = req.app.get('realtime').effectiveStatus(row.id, row.status);
  user.status = presence;
  res.json({ user, isSelf: row.id === req.user.id });
});

module.exports = router;
