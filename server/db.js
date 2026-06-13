'use strict';

const { DatabaseSync } = require('node:sqlite');
const { DB_FILE } = require('./config');

const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id     TEXT    NOT NULL UNIQUE,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  display_name  TEXT    NOT NULL,
  bio           TEXT    NOT NULL DEFAULT '',
  avatar        TEXT,
  avatar_hue    INTEGER NOT NULL DEFAULT 245,
  status        TEXT    NOT NULL DEFAULT 'online',
  custom_status TEXT    NOT NULL DEFAULT '',
  settings      TEXT    NOT NULL DEFAULT '{}',
  onboarded     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at  TEXT
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message      TEXT    NOT NULL DEFAULT '',
  status       TEXT    NOT NULL DEFAULT 'pending', -- pending | accepted | declined | cancelled
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  responded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_freq_recipient ON friend_requests(recipient_id, status);
CREATE INDEX IF NOT EXISTS idx_freq_sender    ON friend_requests(sender_id, status);

CREATE TABLE IF NOT EXISTS friendships (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_a, user_b),
  CHECK(user_a < user_b)
);
CREATE INDEX IF NOT EXISTS idx_friend_a ON friendships(user_a);
CREATE INDEX IF NOT EXISTS idx_friend_b ON friendships(user_b);

CREATE TABLE IF NOT EXISTS conversations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  type            TEXT NOT NULL DEFAULT 'dm',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_message_at TEXT
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id   INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_read_id      INTEGER NOT NULL DEFAULT 0,
  last_delivered_id INTEGER NOT NULL DEFAULT 0,
  archived          INTEGER NOT NULL DEFAULT 0,
  muted             INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_member_user ON conversation_members(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            TEXT    NOT NULL DEFAULT 'text', -- text | image | file | voice | system
  content         TEXT    NOT NULL DEFAULT '',
  attachment      TEXT,                            -- JSON: {url,name,size,mime,duration,width,height}
  reply_to_id     INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  edited_at       TEXT,
  deleted         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_msg_conversation ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT    NOT NULL, -- friend_request | friend_accepted
  data       TEXT    NOT NULL DEFAULT '{}',
  read       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);
`);

/* ------------------------------------------------------------------ */
/* Row shaping helpers                                                  */
/* ------------------------------------------------------------------ */

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    publicId: row.public_id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatar: row.avatar,
    avatarHue: row.avatar_hue,
    status: row.status,
    customStatus: row.custom_status,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

function privateUser(row) {
  if (!row) return null;
  const u = publicUser(row);
  u.email = row.email;
  u.onboarded = !!row.onboarded;
  try {
    u.settings = JSON.parse(row.settings || '{}');
  } catch {
    u.settings = {};
  }
  return u;
}

function shapeMessage(row) {
  if (!row) return null;
  let attachment = null;
  if (row.attachment) {
    try { attachment = JSON.parse(row.attachment); } catch { attachment = null; }
  }
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    type: row.type,
    content: row.deleted ? '' : row.content,
    attachment: row.deleted ? null : attachment,
    replyToId: row.reply_to_id,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deleted: !!row.deleted,
  };
}

/* ------------------------------------------------------------------ */
/* Common queries                                                       */
/* ------------------------------------------------------------------ */

const q = {
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userByUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
  userByPublicId: db.prepare('SELECT * FROM users WHERE public_id = ?'),

  areFriends: db.prepare(
    'SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?'
  ),

  friendIds: db.prepare(`
    SELECT CASE WHEN user_a = $id THEN user_b ELSE user_a END AS friend_id
    FROM friendships WHERE user_a = $id OR user_b = $id
  `),

  conversationMember: db.prepare(
    'SELECT * FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
  ),

  conversationMembers: db.prepare(
    'SELECT * FROM conversation_members WHERE conversation_id = ?'
  ),

  messageById: db.prepare('SELECT * FROM messages WHERE id = ?'),
};

function areFriends(idA, idB) {
  const [a, b] = idA < idB ? [idA, idB] : [idB, idA];
  return !!q.areFriends.get(a, b);
}

function friendIdsOf(userId) {
  return q.friendIds.all({ id: userId }).map((r) => r.friend_id);
}

/** Find the existing DM between two users, or null. */
function findDm(idA, idB) {
  return db.prepare(`
    SELECT c.* FROM conversations c
    JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
    JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
    WHERE c.type = 'dm'
  `).get(idA, idB) || null;
}

function createDm(idA, idB) {
  const result = db.prepare("INSERT INTO conversations (type) VALUES ('dm')").run();
  const convId = Number(result.lastInsertRowid);
  const insertMember = db.prepare(
    'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)'
  );
  insertMember.run(convId, idA);
  insertMember.run(convId, idB);
  return db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
}

module.exports = {
  db,
  q,
  publicUser,
  privateUser,
  shapeMessage,
  areFriends,
  friendIdsOf,
  findDm,
  createDm,
};
