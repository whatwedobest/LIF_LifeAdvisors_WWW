// Checks that the website's monday key can still add leads to "Inbound Leads 2026".
// Run by Vercel Cron (see vercel.json). If the key can no longer write to the board,
// it logs LEAD_PIPELINE_UNHEALTHY and emails PIPELINE_ALERT_TO.
const { sendEmail, alertRecipients, escapeHtml } = require("./_lib/email");

const BOARD_ID = 18436583382;
const MONDAY_API = "https://api.monday.com/v2";
const API_VERSION = "2024-10";
const PIPELINE_ALERT_TO_DEFAULT = "marketing@lifead.com,stacey@lifead.com";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function checkMonday(token) {
  const query = `query ($ids: [ID!]) {
    me { id name }
    boards(ids: $ids) { id permissions owners { id } subscribers { id } }
  }`;
  const r = await fetch(MONDAY_API, {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json", "API-Version": API_VERSION },
    body: JSON.stringify({ query, variables: { ids: [String(BOARD_ID)] } })
  });
  const p = await r.json().catch(() => ({}));
  if (!r.ok || p?.errors?.length) {
    return { healthy: false, reason: `monday API error ${r.status}: ${p?.errors?.[0]?.message || "unknown"}` };
  }
  const me = p?.data?.me;
  const board = p?.data?.boards?.[0];
  if (!me) return { healthy: false, reason: "The monday key is invalid or its user was removed." };
  if (!board) return { healthy: false, reason: `The key's user (${me.name}) cannot see the board.` };
  const isOwner = (board.owners || []).some((o) => String(o.id) === String(me.id));
  const isSubscriber = (board.subscribers || []).some((s) => String(s.id) === String(me.id));
  const canCreate = isOwner || board.permissions === "everyone" || (board.permissions === "collaborators" && isSubscriber);
  if (!canCreate) {
    return {
      healthy: false,
      reason: `Board permission is "${board.permissions}" and the key's user (${me.name}) is not a board owner, so new leads will be rejected. Make ${me.name} a board owner, or change the key.`
    };
  }
  return { healthy: true, reason: `OK: ${me.name} can add items (permission "${board.permissions}", owner: ${isOwner}).` };
}

module.exports = async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  const fromCron = secret
    ? req.headers.authorization === `Bearer ${secret}`
    : String(req.headers["user-agent"] || "").startsWith("vercel-cron/");

  const token = process.env.MONDAY_API_TOKEN;
  let result;
  try {
    result = token ? await checkMonday(token) : { healthy: false, reason: "MONDAY_API_TOKEN is not set." };
  } catch (err) {
    result = { healthy: false, reason: `Check failed: ${err?.message || "unknown"}` };
  }

  if (!result.healthy) {
    console.error("LEAD_PIPELINE_UNHEALTHY", result.reason);
    if (fromCron) {
      await sendEmail({
        to: alertRecipients("PIPELINE_ALERT_TO", PIPELINE_ALERT_TO_DEFAULT),
        subject: "ACTION NEEDED: lifead.com leads cannot reach monday",
        html: `<p><strong>The website cannot add new leads to the monday board "Inbound Leads 2026".</strong></p><p>${escapeHtml(result.reason)}</p><p>Until this is fixed, each lead is emailed to ${escapeHtml(process.env.LEAD_ALERT_TO || "stacey@lifead.com")} instead.</p>`,
        text: `The website cannot add new leads to the monday board "Inbound Leads 2026".\n\n${result.reason}`
      });
    }
  } else {
    console.log("lead pipeline healthy", result.reason);
  }
  return json(res, result.healthy ? 200 : 500, { healthy: result.healthy });
};
