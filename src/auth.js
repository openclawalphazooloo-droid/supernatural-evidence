// src/auth.js
// Real-ish auth for prototype:
// - passwords hashed with bcrypt
// - login returns a signed JWT
//
// NOTE: For production you'd add refresh tokens, rotation, CSRF strategy, etc.

import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

export function makeToken(user) {
  // Keep token small: only userId + username
  return jwt.sign({ userId: user.id, username: user.username }, JWT_SECRET, { expiresIn: "7d" });
}

export function parseToken(token) {
  if (!token || typeof token !== "string") return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload?.userId) return null;
    return { userId: Number(payload.userId), username: payload.username };
  } catch {
    return null;
  }
}

export function requireUser(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const parsed = parseToken(token);
  if (!parsed) return res.status(401).json({ error: "Not logged in" });
  req.user = parsed;
  next();
}
