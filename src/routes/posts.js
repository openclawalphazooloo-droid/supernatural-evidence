// src/routes/posts.js
import express from "express";
import multer from "multer";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { requireUser } from "../auth.js";
import { sendUserNotification } from "../notify.js";

function fileExt(originalName) {
  const ext = path.extname(originalName || "").toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".webm", ".mov"].includes(ext)) return ext;
  return "";
}

export function postsRouter({ uploadsDir }) {
  const r = express.Router();

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const id = crypto.randomBytes(16).toString("hex");
      const ext = fileExt(file.originalname);
      cb(null, `${id}${ext || ""}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 50 * 1024 * 1024, // 50MB
    },
  });

  // GET /api/posts/feed
  r.get("/feed", (req, res) => {
    const db = req.app.locals.db;

    const rows = db.prepare(`
      SELECT
        p.id,
        p.caption,
        p.media_type,
        p.media_path,
        p.created_at,
        u.username,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likeCount,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS commentCount
      FROM posts p
      JOIN users u ON u.id = p.user_id
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT 100
    `).all();

    res.json({ posts: rows });
  });

  // GET /api/posts/:id
  r.get("/:id", (req, res) => {
    const db = req.app.locals.db;
    const id = Number(req.params.id);

    const post = db.prepare(`
      SELECT p.id, p.caption, p.media_type, p.media_path, p.created_at, u.username,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likeCount
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(id);

    if (!post) return res.status(404).json({ error: "Not found" });

    const comments = db.prepare(`
      SELECT c.id, c.text, c.created_at, u.username
      FROM comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ?
      ORDER BY c.created_at ASC, c.id ASC
      LIMIT 200
    `).all(id);

    res.json({ post, comments });
  });

  // POST /api/posts  (multipart: media + caption)
  r.post("/", requireUser, upload.single("media"), (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      caption: z.string().max(500).optional().default(""),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    if (!req.file) return res.status(400).json({ error: "Missing media file" });

    const ext = path.extname(req.file.filename).toLowerCase();
    const mediaType = [".mp4", ".webm", ".mov"].includes(ext) ? "video" : "image";

    const relPath = `/uploads/${req.file.filename}`;

    const stmt = db.prepare(`
      INSERT INTO posts (user_id, caption, media_type, media_path)
      VALUES (?, ?, ?, ?)
    `);

    const info = stmt.run(req.user.userId, parsed.data.caption, mediaType, relPath);

    res.json({ ok: true, id: info.lastInsertRowid });
  });

  // POST /api/posts/:id/like
  r.post("/:id/like", requireUser, (req, res) => {
    const db = req.app.locals.db;
    const postId = Number(req.params.id);

    db.prepare("INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)")
      .run(postId, req.user.userId);

    // Notification (stub): notify post owner if they enabled it.
    const owner = db.prepare(`
      SELECT u.phone, u.notify_likes, u.username AS ownerUsername
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(postId);

    if (owner?.phone && owner.notify_likes) {
      void sendUserNotification({
        kind: "like",
        to: owner.phone,
        message: `Someone liked your post on Supernatural Evidence.`,
      });
    }

    res.json({ ok: true });
  });

  // POST /api/posts/:id/unlike
  r.post("/:id/unlike", requireUser, (req, res) => {
    const db = req.app.locals.db;
    const postId = Number(req.params.id);

    db.prepare("DELETE FROM likes WHERE post_id = ? AND user_id = ?")
      .run(postId, req.user.userId);

    res.json({ ok: true });
  });

  // POST /api/posts/:id/comment { text }
  r.post("/:id/comment", requireUser, (req, res) => {
    const db = req.app.locals.db;
    const postId = Number(req.params.id);

    const schema = z.object({
      text: z.string().trim().min(1).max(240),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const stmt = db.prepare("INSERT INTO comments (post_id, user_id, text) VALUES (?, ?, ?)");
    const info = stmt.run(postId, req.user.userId, parsed.data.text);

    // Notification (stub): notify post owner if they enabled it.
    const owner = db.prepare(`
      SELECT u.phone, u.notify_comments, u.username AS ownerUsername
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(postId);

    if (owner?.phone && owner.notify_comments) {
      void sendUserNotification({
        kind: "comment",
        to: owner.phone,
        message: `New comment on your post on Supernatural Evidence.`,
      });
    }

    res.json({ ok: true, id: info.lastInsertRowid });
  });

  return r;
}
