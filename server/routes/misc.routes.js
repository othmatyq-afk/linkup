'use strict';

const express = require('express');
const { db, publicUser, shapeMessage } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

/* ------------------------------- Search ------------------------------- */
/* Searches the user's friends, conversations and message history.        */

router.get('/search', (req, res) => {
  const qstr = String(req.query.q || '').trim();
  if (qstr.length < 2) return res.json({ friends: [], messages: [] });
  const like = `%${qstr.replace(/[%_\\]/g, (ch) => '\\' + ch)}%`;
  const realtime = req.app.get('realtime');

  const friendRows = db.prepare(`
    SELECT u.* FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_a = $id THEN f.user_b ELSE f.user_a END
    WHERE (f.user_a = $id OR f.user_b = $id)
      AND (u.display_name LIKE $like ESCAPE '\\' OR u.username LIKE $like ESCAPE '\\')
    LIMIT 8
  `).all({ id: req.user.id, like });

  const messageRows = db.prepare(`
    SELECT m.*, u.display_name AS sender_name
    FROM messages m
    JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $id
    JOIN users u ON u.id = m.sender_id
    WHERE m.deleted = 0 AND m.type = 'text' AND m.content LIKE $like ESCAPE '\\'
    ORDER BY m.id DESC LIMIT 20
  `).all({ id: req.user.id, like });

  res.json({
    friends: friendRows.map((row) => {
      const u = publicUser(row);
      u.status = realtime.effectiveStatus(row.id, row.status);
      return u;
    }),
    messages: messageRows.map((row) => ({
      ...shapeMessage(row),
      senderName: row.sender_name,
    })),
  });
});

/* ---------------------------- Notifications ---------------------------- */

router.get('/notifications', (req, res) => {
  const rows = db.prepare(`
    SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50
  `).all(req.user.id);
  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      type: r.type,
      data: JSON.parse(r.data || '{}'),
      read: !!r.read,
      createdAt: r.created_at,
    })),
  });
});

router.post('/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

router.delete('/notifications', (req, res) => {
  db.prepare('DELETE FROM notifications WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

module.exports = router;
