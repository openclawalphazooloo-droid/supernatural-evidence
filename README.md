# Supernatural Evidence

A simple Instagram/Facebook/YouTube-style web app for posting **photos and videos** of supernatural things (e.g., Phoenix Lights, strange flashes, unusual events).

## Features (prototype)

- Username-only login (demo)
- Upload image/video posts
- Feed with likes + comments
- Post detail page
- Profile page
- SQLite database

## Run

```bash
cd supernatural-evidence
npm run dev
```

Open: http://localhost:5177

## Notes / Safety

This is a prototype. The login token is not secure and there is no moderation.
For a real deployment, you would add:
- real auth (passwords/OAuth)
- content moderation + reporting
- rate limits
- virus scanning
- private/unlisted posts
