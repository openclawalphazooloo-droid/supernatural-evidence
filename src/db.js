// src/db.js
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

export function initDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL DEFAULT '',
      phone TEXT,
      notify_likes INTEGER NOT NULL DEFAULT 0,
      notify_comments INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS communities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL, -- 'phoenixlights'
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      rules TEXT NOT NULL DEFAULT '',
      content_rating TEXT NOT NULL DEFAULT 'family', -- 'family' | 'mature'
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      media_type TEXT, -- null | 'image' | 'video'
      media_path TEXT, -- null | '/uploads/..'
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(community_id) REFERENCES communities(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    -- Votes are per-user: value is +1 (up) or -1 (down)
    CREATE TABLE IF NOT EXISTS post_votes (
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      value INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (post_id, user_id),
      FOREIGN KEY(post_id) REFERENCES posts(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      parent_comment_id INTEGER,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(post_id) REFERENCES posts(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_community_created ON posts(community_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_votes_post ON post_votes(post_id);
  `);

  // Seed a few communities (safe to run repeatedly)
  const seed = [
    { slug: "phoenixlights", title: "Phoenix Lights", description: "Photos/videos and discussion of the Phoenix Lights.", rules: "Be respectful. Add dates/locations when possible.", content_rating: "family" },
    { slug: "ufo", title: "UFO", description: "Sightings, analysis, and media.", rules: "No harassment. Explain your evidence.", content_rating: "family" },
    { slug: "orbs", title: "Orbs", description: "Orbs, flashes, and camera artifacts.", rules: "Try to include camera info if you can.", content_rating: "family" },
    { slug: "paranormal", title: "Paranormal", description: "Ghosts, poltergeists, and other paranormal evidence.", rules: "No doxxing. Keep it civil.", content_rating: "mature" },
  ];
  const ins = db.prepare("INSERT OR IGNORE INTO communities (slug, title, description, rules, content_rating) VALUES (?, ?, ?, ?, ?)");
  for (const c of seed) ins.run(c.slug, c.title, c.description, c.rules, c.content_rating);

  return db;
}
