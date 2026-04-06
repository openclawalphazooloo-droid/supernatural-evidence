// src/routes/communities.js
import express from "express";
import { z } from "zod";
import { requireUser } from "../auth.js";

export function communitiesRouter() {
  const r = express.Router();

  // GET /api/communities
  r.get("/", (req, res) => {
    const db = req.app.locals.db;
    const includeMature = String(req.query.includeMature || "0") === "1";
    const where = includeMature ? "" : "WHERE c.content_rating != 'mature'";
    const rows = db.prepare(`
      SELECT c.id, c.slug, c.title, c.description,
        c.rules,
        c.content_rating,
        (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id) AS postCount
      FROM communities c
      ${where}
      ORDER BY c.slug ASC
    `).all();
    res.json({ communities: rows });
  });

  // GET /api/communities/:slug
  r.get("/:slug", (req, res) => {
    const db = req.app.locals.db;
    const slug = String(req.params.slug || "").trim();
    const c = db.prepare(`
      SELECT c.id, c.slug, c.title, c.description, c.rules, c.content_rating,
        (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id) AS postCount
      FROM communities c
      WHERE c.slug = ?
    `).get(slug);
    if (!c) return res.status(404).json({ error: "Not found" });
    res.json({ community: c });
  });

  // POST /api/communities  { slug, title, description?, rules?, content_rating? }
  // For now: requires login (no advanced moderation yet).
  r.post("/", requireUser, (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      slug: z.string().trim().min(3).max(40).regex(/^[a-z0-9_]+$/, "Use lowercase letters/numbers/_"),
      title: z.string().trim().min(3).max(60),
      description: z.string().max(300).optional().default(""),
      rules: z.string().max(2000).optional().default(""),
      content_rating: z.enum(["family", "mature"]).optional().default("family"),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    try {
      db.prepare(
        "INSERT INTO communities (slug, title, description, rules, content_rating) VALUES (?, ?, ?, ?, ?)"
      ).run(
        parsed.data.slug,
        parsed.data.title,
        parsed.data.description,
        parsed.data.rules,
        parsed.data.content_rating
      );
    } catch {
      return res.status(400).json({ error: "Community slug already exists" });
    }

    res.json({ ok: true });
  });

  return r;
}
