// src/routes/auth.js
import express from "express";
import { z } from "zod";
import bcrypt from "bcrypt";
import { makeToken, requireUser } from "../auth.js";

export function authRouter() {
  const r = express.Router();

  const usernameSchema = z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/, "Use letters/numbers/_ only");
  const emailSchema = z.string().trim().email().max(254);

  // POST /api/auth/signup { username, email?, password }
  r.post("/signup", (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      username: usernameSchema,
      email: emailSchema.optional(),
      password: z.string().min(8).max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const { username, email, password } = parsed.data;
    const passwordHash = bcrypt.hashSync(password, 12);

    try {
      db.prepare("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)")
        .run(username, email ?? null, passwordHash);
    } catch (e) {
      return res.status(400).json({ error: "Username or email already in use" });
    }

    const user = db.prepare("SELECT id, username, email, phone, notify_likes, notify_comments FROM users WHERE username = ?")
      .get(username);

    const token = makeToken(user);
    res.json({ token, user });
  });

  // POST /api/auth/login { usernameOrEmail, password }
  r.post("/login", (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      usernameOrEmail: z.string().trim().min(3).max(254),
      password: z.string().min(1).max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const { usernameOrEmail, password } = parsed.data;

    const user = db.prepare(
      "SELECT id, username, email, password_hash, phone, notify_likes, notify_comments FROM users WHERE username = ? OR email = ?"
    ).get(usernameOrEmail, usernameOrEmail);

    if (!user || !user.password_hash) return res.status(401).json({ error: "Invalid login" });

    const ok = bcrypt.compareSync(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: "Invalid login" });

    const token = makeToken(user);
    // Do not send password_hash
    const safeUser = {
      id: user.id,
      username: user.username,
      email: user.email,
      phone: user.phone,
      notify_likes: user.notify_likes,
      notify_comments: user.notify_comments,
    };

    res.json({ token, user: safeUser });
  });

  // PATCH /api/auth/me  { phone?, notifyLikes?, notifyComments? }
  r.patch("/me", requireUser, (req, res) => {
    const db = req.app.locals.db;

    const schema = z.object({
      phone: z.string().trim().min(7).max(32).optional(),
      notifyLikes: z.boolean().optional(),
      notifyComments: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const me = db.prepare("SELECT id FROM users WHERE id = ?").get(req.user.userId);
    if (!me) return res.status(404).json({ error: "User not found" });

    const phone = parsed.data.phone;
    const notify_likes = parsed.data.notifyLikes;
    const notify_comments = parsed.data.notifyComments;

    // Build a tiny dynamic update
    const sets = [];
    const vals = [];
    if (phone !== undefined) { sets.push("phone = ?"); vals.push(phone || null); }
    if (notify_likes !== undefined) { sets.push("notify_likes = ?"); vals.push(notify_likes ? 1 : 0); }
    if (notify_comments !== undefined) { sets.push("notify_comments = ?"); vals.push(notify_comments ? 1 : 0); }

    if (!sets.length) return res.json({ ok: true });

    vals.push(req.user.userId);
    db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...vals);

    const user = db.prepare("SELECT id, username, email, phone, notify_likes, notify_comments FROM users WHERE id = ?")
      .get(req.user.userId);

    res.json({ ok: true, user });
  });

  r.post("/logout", (req, res) => res.json({ ok: true }));

  return r;
}
