'use strict';

const express = require('express');
const { db, q, publicUser, areFriends, findDm, createDm } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

function shapeFriend(req, row) {
  const realtime = req.app.get('realtime');
  const user = publicUser(row);
  user.status = realtime.effectiveStatus(row.id, row.status);
  return user;
}

/* ---------------------------- Friends list ---------------------------- */

router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT u.*, f.created_at AS friends_since
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_a = $id THEN f.user_b ELSE f.user_a END
    WHERE f.user_a = $id OR f.user_b = $id
    ORDER BY u.display_name COLLATE NOCASE
  `).all({ id: req.user.id });

  res.json({
    friends: rows.map((row) => ({
      ...shapeFriend(req, row),
      friendsSince: row.friends_since,
    })),
  });
});

router.delete('/:userId', (req, res) => {
  const otherId = Number(req.params.userId);
  if (!Number.isInteger(otherId)) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Invalid user.' });
  }
  const [a, b] = req.user.id < otherId ? [req.user.id, otherId] : [otherId, req.user.id];
  const result = db.prepare('DELETE FROM friendships WHERE user_a = ? AND user_b = ?').run(a, b);
  if (!result.changes) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'You are not friends with this user.' });
  }
  req.app.get('realtime').emitToUser(otherId, 'friend:removed', { userId: req.user.id });
  res.json({ ok: true });
});

/* --------------------------- Friend requests --------------------------- */

router.get('/requests', (req, res) => {
  // Alias fr.id / fr.created_at so they don't collide with u.id / u.created_at.
  const incoming = db.prepare(`
    SELECT u.*, fr.id AS request_id, fr.message AS request_message, fr.created_at AS request_created_at
    FROM friend_requests fr JOIN users u ON u.id = fr.sender_id
    WHERE fr.recipient_id = ? AND fr.status = 'pending'
    ORDER BY fr.created_at DESC
  `).all(req.user.id);

  const outgoing = db.prepare(`
    SELECT u.*, fr.id AS request_id, fr.message AS request_message, fr.created_at AS request_created_at
    FROM friend_requests fr JOIN users u ON u.id = fr.recipient_id
    WHERE fr.sender_id = ? AND fr.status = 'pending'
    ORDER BY fr.created_at DESC
  `).all(req.user.id);

  const shape = (row) => ({
    id: row.request_id,
    message: row.request_message,
    createdAt: row.request_created_at,
    user: shapeFriend(req, row),
  });

  res.json({ incoming: incoming.map(shape), outgoing: outgoing.map(shape) });
});

router.post('/requests', (req, res) => {
  const { publicId, message } = req.body || {};
  const raw = String(publicId || '').trim().toUpperCase();
  if (!raw) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Enter a LinkUp ID.' });
  }
  const normalized = raw.startsWith('LU-') ? raw : `LU-${raw.replace(/^LU-?/, '')}`;
  const target = q.userByPublicId.get(normalized);

  if (!target) {
    return res.status(404).json({
      error: 'NOT_FOUND',
      message: 'No user found with that ID. Double-check and try again.',
    });
  }
  if (target.id === req.user.id) {
    return res.status(400).json({
      error: 'SELF_REQUEST',
      message: "That's your own ID — share it with friends instead!",
    });
  }
  if (areFriends(req.user.id, target.id)) {
    return res.status(409).json({
      error: 'ALREADY_FRIENDS',
      message: `You're already friends with ${target.display_name}.`,
    });
  }

  const existingOut = db.prepare(`
    SELECT id FROM friend_requests
    WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'
  `).get(req.user.id, target.id);
  if (existingOut) {
    return res.status(409).json({
      error: 'ALREADY_REQUESTED',
      message: `You already sent a request to ${target.display_name}.`,
    });
  }

  /* If they already requested us, accept instantly — friendship is mutual intent. */
  const existingIn = db.prepare(`
    SELECT id FROM friend_requests
    WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'
  `).get(target.id, req.user.id);
  if (existingIn) {
    return acceptRequest(req, res, existingIn.id);
  }

  const msg = String(message || '').trim().slice(0, 200);
  const result = db.prepare(`
    INSERT INTO friend_requests (sender_id, recipient_id, message) VALUES (?, ?, ?)
  `).run(req.user.id, target.id, msg);

  const realtime = req.app.get('realtime');
  realtime.notify(target.id, 'friend_request', {
    requestId: Number(result.lastInsertRowid),
    from: publicUser(q.userById.get(req.user.id)),
    message: msg,
  });

  res.status(201).json({
    ok: true,
    request: {
      id: Number(result.lastInsertRowid),
      user: shapeFriend(req, target),
      message: msg,
      createdAt: new Date().toISOString(),
    },
  });
});

function acceptRequest(req, res, requestId) {
  const fr = db.prepare(`
    SELECT * FROM friend_requests WHERE id = ? AND status = 'pending'
  `).get(requestId);
  if (!fr || fr.recipient_id !== req.user.id) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Request no longer exists.' });
  }

  const [a, b] = fr.sender_id < fr.recipient_id
    ? [fr.sender_id, fr.recipient_id]
    : [fr.recipient_id, fr.sender_id];

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE friend_requests SET status = 'accepted',
        responded_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?
    `).run(fr.id);
    db.prepare('INSERT OR IGNORE INTO friendships (user_a, user_b) VALUES (?, ?)').run(a, b);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  /* Open the DM right away so the new friend shows up in chats. */
  let conversation = findDm(fr.sender_id, fr.recipient_id);
  if (!conversation) conversation = createDm(fr.sender_id, fr.recipient_id);

  const realtime = req.app.get('realtime');
  const accepter = publicUser(q.userById.get(req.user.id));
  realtime.notify(fr.sender_id, 'friend_accepted', { by: accepter, conversationId: conversation.id });
  realtime.emitToUser(fr.sender_id, 'friend:accepted', {
    user: { ...accepter, status: realtime.effectiveStatus(accepter.id, accepter.status) },
    conversationId: conversation.id,
  });

  const senderRow = q.userById.get(fr.sender_id);
  res.json({
    ok: true,
    friend: shapeFriend(req, senderRow),
    conversationId: conversation.id,
  });
}

router.post('/requests/:id/accept', (req, res) => {
  acceptRequest(req, res, Number(req.params.id));
});

router.post('/requests/:id/decline', (req, res) => {
  const fr = db.prepare(`
    SELECT * FROM friend_requests WHERE id = ? AND status = 'pending'
  `).get(Number(req.params.id));
  if (!fr || fr.recipient_id !== req.user.id) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Request no longer exists.' });
  }
  db.prepare(`
    UPDATE friend_requests SET status = 'declined',
      responded_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?
  `).run(fr.id);
  res.json({ ok: true });
});

router.delete('/requests/:id', (req, res) => {
  const fr = db.prepare(`
    SELECT * FROM friend_requests WHERE id = ? AND status = 'pending'
  `).get(Number(req.params.id));
  if (!fr || fr.sender_id !== req.user.id) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Request no longer exists.' });
  }
  db.prepare(`
    UPDATE friend_requests SET status = 'cancelled',
      responded_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?
  `).run(fr.id);
  res.json({ ok: true });
});

module.exports = router;
