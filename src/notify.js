// src/notify.js
// Notification hooks.
//
// For now: this is a stub that logs to the server console.
// Next: connect to a real SMS provider (Twilio) or WhatsApp via OpenClaw.

export async function sendUserNotification({ kind, to, message }) {
  // kind: 'like' | 'comment'
  // to: phone number (E.164 format recommended)
  if (!to) return;
  console.log(`[notify:${kind}] to=${to} msg=${message}`);
}
