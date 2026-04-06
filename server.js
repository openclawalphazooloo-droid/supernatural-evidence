// Supernatural Evidence — server
// Simple Instagram/Facebook/YouTube-style prototype backend.
// Tech: Express + SQLite (better-sqlite3) + Multer uploads.

import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";

import { initDb } from "./src/db.js";
import { authRouter } from "./src/routes/auth.js";
import { postsRouter } from "./src/routes/posts.js";
import { communitiesRouter } from "./src/routes/communities.js";
import { redditPostsRouter } from "./src/routes/redditPosts.js";
import rateLimit from "express-rate-limit";

const app = express();
const PORT = process.env.PORT || 5177;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Basic rate limiting (important once public)
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
}));

// Ensure uploads dir exists
const uploadsDir = path.resolve("./uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

// DB
const db = initDb(path.resolve("./data/app.db"));
app.locals.db = db;

// API
app.use("/api/auth", authRouter());
app.use("/api/posts", postsRouter({ uploadsDir })); // legacy IG-style endpoints

// Reddit-style endpoints
app.use("/api/communities", communitiesRouter());
// Use /api/se/* instead of /api/r/* (matches your request: se/ not r/)
app.use("/api/se/posts", redditPostsRouter({ uploadsDir }));

// Serve uploads (media)
app.use("/uploads", express.static(uploadsDir, {
  maxAge: "1h",
  setHeaders(res) {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  }
}));

// Serve frontend
app.use(express.static(path.resolve("./web")));
// Express v5 uses path-to-regexp v8 which no longer accepts "*".
// Use a regex catch-all for SPA routing instead.
// NOTE: Use app.use for catch-all in Express v5 to avoid route pattern parsing.
app.use((req, res) => {
  res.sendFile(path.resolve("./web/index.html"));
});

app.listen(PORT, () => {
  console.log(`Supernatural Evidence running: http://localhost:${PORT}`);
});
