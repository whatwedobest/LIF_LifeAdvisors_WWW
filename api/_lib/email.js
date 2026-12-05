// Sends an email through Resend (https://resend.com) using its HTTP API. No dependencies.
// Env: RESEND_API_KEY (required), LEAD_ALERT_FROM (sender on a domain verified in Resend).
async function sendEmail({ to, subject, html, text, replyTo }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error("email skipped: RESEND_API_KEY not set", { subject });
    return false;
  }
  const from = process.env.LEAD_ALERT_FROM || "Life Advisors Website <leads@lifead.com>";
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) })
    });
    if (!r.ok) {
      const p = await r.json().catch(() => ({}));
      console.error("email failed", { status: r.status, message: p?.message || null, subject });
      return false;
    }
    console.log("email sent", { subject, recipients: to.length });
    return true;
  } catch (err) {
    console.error("email error", { error: err?.message || "unknown", subject });
    return false;
  }
}

function alertRecipients(envName, fallback) {
  return String(process.env[envName] || fallback).split(",").map((s) => s.trim()).filter(Boolean);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

module.exports = { sendEmail, alertRecipients, escapeHtml };
