'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const { requireAuth } = require('../auth');
const { UPLOAD_DIR, MAX_UPLOAD_BYTES } = require('../config');

const router = express.Router();
router.use(requireAuth);

/*
 * Generic attachment upload for messages (images, files, voice notes).
 * Returns an attachment descriptor the client then sends with the message.
 */

const KIND_DIRS = { image: 'images', file: 'files', voice: 'voice' };

/* Block anything the browser might execute if opened directly. */
const BLOCKED_EXT = new Set([
  '.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.ps1', '.vbs', '.js', '.jar',
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const kind = KIND_DIRS[req.query.kind] || 'files';
    const dir = path.join(UPLOAD_DIR, kind);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '').toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const kind = req.query.kind;
    const ext = (path.extname(file.originalname) || '').toLowerCase();
    if (BLOCKED_EXT.has(ext)) return cb(null, false);
    if (kind === 'image' && !/^image\//.test(file.mimetype)) return cb(null, false);
    if (kind === 'voice' && !/^(audio|video)\//.test(file.mimetype)) return cb(null, false);
    cb(null, true);
  },
});

router.post('/', (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'TOO_LARGE',
        message: `File is too large. Max size is ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`,
      });
    }
    if (err) {
      return res.status(400).json({ error: 'UPLOAD_FAILED', message: 'Upload failed. Try again.' });
    }
    if (!req.file) {
      return res.status(400).json({
        error: 'INVALID_FILE',
        message: 'This file type is not allowed.',
      });
    }
    const kind = KIND_DIRS[req.query.kind] || 'files';
    res.status(201).json({
      attachment: {
        url: `/uploads/${kind}/${req.file.filename}`,
        name: req.file.originalname.slice(0, 120),
        size: req.file.size,
        mime: req.file.mimetype,
      },
    });
  });
});

module.exports = router;
