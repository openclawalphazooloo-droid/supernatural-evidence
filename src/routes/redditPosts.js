// src/routes/redditPosts.js
import express from "express";
import multer from "multer";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { requireUser } from "../auth.js";

function fileExt(originalName) {
  const ext = path.extname(originalName || "").toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".webm", ".mov"].includes(ext)) return ext;
  return "";
}

export function redditPostsRouter({ uploadsDir }) {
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
    limits: { fileSize: 50 * 1024 * 1024 },
  });

  // GET /api/se/posts?community=slug&sort=new|top|hot&topWindow=day|week|all
  r.get("/", (req, res) => {
    const db = req.app.locals.db;
    const community = String(req.query.community || "").trim();
    const sort = String(req.query.sort || "new");
    const topWindow = String(req.query.topWindow || "all");

    const params = [];
    const where = [];
    if (community) {
      where.push("c.slug = ?");
      params.push(community);
    }

    // Score and commentCount are computed in SELECT.
    // "hot" here is a simple approximation: score / (hoursSince+2)^1.3
    // (Good enough for prototype.)
    const orderBy = (() => {
      if (sort === "top") return "score DESC, p.created_at DESC, p.id DESC";
      if (sort === "hot") return "hotScore DESC, p.created_at DESC, p.id DESC";
      return "p.created_at DESC, p.id DESC";
    })();

    if (sort === "top") {
      if (topWindow === "day") where.push("p.created_at >= datetime('now','-1 day')");
      else if (topWindow === "week") where.push("p.created_at >= datetime('now','-7 day')");
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const rows = db.prepare(`
      SELECT
        p.id,
        p.title,
        p.body,
        p.media_type,
        p.media_path,
        p.created_at,
        u.username,
        c.slug AS community,
        c.content_rating,
        COALESCE((SELECT SUM(v.value) FROM post_votes v WHERE v.post_id = p.id), 0) AS score,
        (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id) AS commentCount,
        (
          COALESCE((SELECT SUM(v.value) FROM post_votes v WHERE v.post_id = p.id), 0)
          / ( (julianday('now') - julianday(p.created_at)) * 24.0 + 2.0 )
        ) AS hotScore
      FROM posts p
      JOIN users u ON u.id = p.user_id
      JOIN communities c ON c.id = p.community_id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT 100
    `).all(...params);

    res.json({ posts: rows });
  });

  // GET /api/r/posts/:id
  r.get("/:id", (req, res) => {
    const db = req.app.locals.db;
    const id = Number(req.params.id);

    const post = db.prepare(`
      SELECT
        p.id, p.title, p.body, p.media_type, p.media_path, p.created_at,
        u.username,
        c.slug AS community,
        COALESCE((SELECT SUM(v.value) FROM post_votes v WHERE v.post_id = p.id), 0) AS score
      FROM posts p
      JOIN users u ON u.id = p.user_id
      JOIN communities c ON c.id = p.community_id
      WHERE p.id = ?
    `).get(id);

    if (!post) return res.status(404).json({ error: "Not found" });

    const comments = db.prepare(`
      SELECT cm.id, cm.text, cm.created_at, cm.parent_comment_id, u.username
      FROM comments cm
      JOIN users u ON u.id = cm.user_id
      WHERE cm.post_id = ?
      ORDER BY cm.created_at ASC, cm.id ASC
      LIMIT 500
    `).all(id);

    res.json({ post, comments });
  });

  // POST /api/r/posts (multipart: community, title, body, optional media)
  r.post("/", requireUser, upload.single("media"), (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      community: z.string().trim().min(1).max(40),
      title: z.string().trim().min(3).max(140),
      body: z.string().max(10000).optional().default(""),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const c = db.prepare("SELECT id FROM communities WHERE slug = ?").get(parsed.data.community);
    if (!c) return res.status(400).json({ error: "Unknown community" });

    let media_type = null;
    let media_path = null;

    if (req.file) {
      const ext = path.extname(req.file.filename).toLowerCase();
      media_type = [".mp4", ".webm", ".mov"].includes(ext) ? "video" : "image";
      media_path = `/uploads/${req.file.filename}`;
    }

    const info = db.prepare(`
      INSERT INTO posts (community_id, user_id, title, body, media_type, media_path)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(c.id, req.user.userId, parsed.data.title, parsed.data.body, media_type, media_path);

    res.json({ ok: true, id: info.lastInsertRowid });
  });

  // POST /api/r/posts/:id/vote { value: 1|-1|0 }
  r.post("/:id/vote", requireUser, (req, res) => {
    const db = req.app.locals.db;
    const postId = Number(req.params.id);

    const schema = z.object({ value: z.number().int().refine(v => [1, -1, 0].includes(v)) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    if (parsed.data.value === 0) {
      db.prepare("DELETE FROM post_votes WHERE post_id = ? AND user_id = ?")
        .run(postId, req.user.userId);
    } else {
      db.prepare(`
        INSERT INTO post_votes (post_id, user_id, value)
        VALUES (?, ?, ?)
        ON CONFLICT(post_id, user_id) DO UPDATE SET value=excluded.value
      `).run(postId, req.user.userId, parsed.data.value);
    }

    res.json({ ok: true });
  });

  // POST /api/r/posts/:id/comment { text, parentCommentId? }
  r.post("/:id/comment", requireUser, (req, res) => {
    const db = req.app.locals.db;
    const postId = Number(req.params.id);

    const schema = z.object({
      text: z.string().trim().min(1).max(240),
      parentCommentId: z.number().int().nullable().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const info = db.prepare(
      "INSERT INTO comments (post_id, user_id, parent_comment_id, text) VALUES (?, ?, ?, ?)"
    ).run(postId, req.user.userId, parsed.data.parentCommentId ?? null, parsed.data.text);

    res.json({ ok: true, id: info.lastInsertRowid });
  });

  return r;
}
