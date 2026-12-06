/**
 * ECHELON'27 — transactional email (Resend)
 *
 * Optional: without RESEND_API_KEY the app still stores every registration and
 * records why email was skipped, so nothing is lost.
 */

'use strict';

const cfg = require('./config');

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function mailBody(record) {
  const people = [record.leader, ...record.members]
    .map(
      (m, i) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#7e8ea3">${i === 0 ? 'Leader' : 'Member ' + (i + 1)}</td><td style="padding:6px 0;color:#e7eef7">${escapeHtml(m.name)}</td></tr>`
    )
    .join('');

  return `<!doctype html><html><body style="margin:0;background:#050608;font-family:Segoe UI,Helvetica,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#050608;padding:32px 16px">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;background:#0a1a2f;border:1px solid #0f4c75">
        <tr><td style="padding:28px 28px 8px">
          <p style="margin:0;font-size:11px;letter-spacing:3px;color:#4dd8ff">ECHELON'27</p>
          <h1 style="margin:10px 0 0;font-size:24px;color:#ffffff;letter-spacing:1px">Registration received</h1>
          <p style="margin:10px 0 0;color:#a9b8ca;font-size:14px;line-height:1.6">
            Team <strong style="color:#ffffff">${escapeHtml(record.teamName)}</strong> is registered for the
            national level 36-hour hardware hackathon.
          </p>
        </td></tr>
        <tr><td style="padding:18px 28px">
          <p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;color:#7e8ea3">TEAM CODE</p>
          <p style="margin:0;font-size:22px;letter-spacing:4px;color:#c9a24a">${escapeHtml(record.teamCode)}</p>
          <p style="margin:6px 0 0;font-size:11px;color:#7e8ea3">Registration ID: ${escapeHtml(record.id)}</p>
        </td></tr>
        <tr><td style="padding:0 28px 8px">
          <table width="100%" style="font-size:14px">${people}</table>
        </td></tr>
        <tr><td style="padding:8px 28px 0">
          <p style="margin:0;font-size:13px;color:#a9b8ca;line-height:1.7">
            <strong style="color:#ffffff">Dates:</strong> 15&ndash;17 March 2027<br>
            <strong style="color:#ffffff">Venue:</strong> Dr. Ambedkar Institute of Technology, Bengaluru<br>
            <strong style="color:#ffffff">Domain:</strong> ${escapeHtml(record.track)}
          </p>
        </td></tr>
        <tr><td style="padding:16px 28px 28px">
          <p style="margin:0;font-size:13px;color:#7e8ea3;line-height:1.7">
            A hundred teams are shortlisted for the offline hackathon, and every team is
            notified by email. Keep this code &mdash; it identifies your team.
          </p>
        </td></tr>
        <tr><td style="padding:14px 28px;background:#050608;border-top:1px solid #0f4c75">
          <p style="margin:0;font-size:11px;letter-spacing:2px;color:#4dd8ff">ECHELON'27 &middot; BUILD WHAT RUNS</p>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
}

function isConfigured() {
  return Boolean(cfg.RESEND_API_KEY);
}

async function send(to, subject, html) {
  if (!isConfigured()) return { sent: false, reason: 'RESEND_API_KEY is not set' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: cfg.MAIL_FROM, to: [to], subject, html }),
      signal: AbortSignal.timeout(12000),
    });
    const text = await res.text();
    if (!res.ok) return { sent: false, reason: `resend ${res.status}: ${text.slice(0, 200)}` };
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

/** Send the confirmation to every member. Never throws. */
async function sendConfirmation(record) {
  const subject = `ECHELON'27 — team ${record.teamName} registered (${record.teamCode})`;
  const html = mailBody(record);
  const recipients = [record.leader, ...record.members].map((m) => m.email);
  const results = await Promise.all(recipients.map((to) => send(to, subject, html)));
  return {
    sent: results.filter((r) => r.sent).length,
    failed: results.filter((r) => !r.sent).map((r, i) => ({ to: recipients[i], reason: r.reason })),
    recipients,
  };
}

module.exports = { sendConfirmation, isConfigured, mailBody };
