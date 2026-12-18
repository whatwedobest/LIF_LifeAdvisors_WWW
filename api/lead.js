const crypto = require("crypto");
const { sendEmail, alertRecipients, escapeHtml } = require("./_lib/email");

const BOARD_ID = 18436583382;
const GROUP_ID = "topics";
const SOURCE = "lifead.com 2026 website";
const MONDAY_API = "https://api.monday.com/v2";
const API_VERSION = "2024-10";
const META_GRAPH = "https://graph.facebook.com/v21.0";
const VISITOR_ERROR = "We could not send your request. Please call (888) 511-6259.";
// Hidden spam-trap fields. "company_url" is the old name (kept for cached pages);
// phone/in-app-browser autofill can fill it, so a filled trap alone never drops a lead.
const HONEYPOT_FIELDS = ["company_url", "lf_hp_note"];
// A filled trap AND a submit this fast (ms after page load) is treated as a bot.
const BOT_MAX_FORM_MS = 3000;
const LEAD_ALERT_TO_DEFAULT = "stacey@lifead.com";

const COL = {
  status: "color_mm8cw48j",
  first: "text_mm8cpdqn",
  last: "text_mm8c17gx",
  phone: "phone_mm8cbgqt",
  email: "email_mm8cqg3t",
  business: "text_mm8cz7a4",
  mcaCount: "dropdown_mm8cwknp",
  state: "dropdown_mm8c4d2n",
  industry: "dropdown_mm8cs0tz",
  revenue: "dropdown_mm8c6r8h",
  balance: "dropdown_mm8cmqw1",
  current: "dropdown_mm8csz99",
  contactTime: "dropdown_mm8cae7",
  message: "long_text_mm8cfbsw",
  smsConsent: "boolean_mm8cr0ra",
  smsStatus: "dropdown_mm8ctvf6",
  contactConsent: "boolean_mm8c521",
  formLocation: "dropdown_mm8ccber",
  source: "text_mm8cwwf6",
  submittedAt: "date_mm8c8dxx",
  utmSource: "text_mm8c1cf9",
  utmMedium: "text_mm8ceyz1",
  utmCampaign: "text_mm8cg7b4",
  utmContent: "text_mm8cvm6d",
  utmTerm: "text_mm8cw9m3",
  channel: "dropdown_mm8dqkwg",
  fbclid: "text_mm9c4z4e",
  gclid: "text_mm9cwn84",
  pageUrl: "text_mm9cp8bf"
};

const MCA_COUNT = ["1", "2", "3", "4 or more", "Unsure"];
const STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID",
  "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO",
  "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA",
  "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"
];
const INDUSTRY = [
  "Restaurant / Food Service",
  "Trucking / Transportation",
  "General Contractor / Construction",
  "Healthcare",
  "Retail",
  "Professional Services",
  "Other"
];
const MONEY = [
  "Under $25,000",
  "$25,000–$75,000",
  "$75,000–$150,000",
  "$150,000–$300,000",
  "$300,000+",
  "Unsure"
];
const CURRENT = ["Yes", "No", "Some are current", "Unsure"];
const CONTACT_TIME = ["Morning", "Afternoon", "Evening", "Anytime"];
const SMS_STATUS = ["verified", "skipped", "idle"];
const FORM_LOCATION = ["contact", "lp_before_another_mca", "lp_mca_lifeline", "lp_construction"];

function trim(value, max) {
  return String(value || "").trim().slice(0, max);
}

function landingPageUrl(value) {
  const raw = trim(value, 2000);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return parsed.origin + parsed.pathname;
  } catch {
    return raw;
  }
}

function oneOf(value, allowed) {
  return allowed.includes(value) ? value : null;
}

function moneyOption(value) {
  const normalized = String(value || "").trim().replace(/-/g, "\u2013");
  return oneOf(normalized, MONEY);
}

function resolveChannel(body) {
  const source = trim(body.utm_source, 200).toLowerCase();
  const medium = trim(body.utm_medium, 200).toLowerCase();
  const gclid = trim(body.gclid, 200);
  const fbclid = trim(body.fbclid, 200);

  if (["facebook", "fb", "instagram", "ig", "meta"].includes(source) || fbclid) {
    return "Meta \u2013 landing page";
  }
  if (["google", "adwords"].includes(source) || gclid) {
    return "Google Ads";
  }
  if (["linkedin", "li"].includes(source)) {
    return "LinkedIn";
  }
  if (["vibe", "ctv"].includes(source)) {
    return "Vibe CTV";
  }
  if (source === "mcarocket" || medium === "referral" || medium === "partner") {
    return "Referral / partner";
  }
  return "Website \u2013 organic/direct";
}

function phoneE164(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(ten)) return null;
  return `+1${ten}`;
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function fail(res, status, logMessage, visitorMessage) {
  console.error(logMessage);
  return json(res, status, { ok: false, error: visitorMessage });
}

function sha256(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

// Signs a monday item id so only the browser that created a partial lead can complete it.
function leadToken(itemId) {
  const secret = process.env.LEAD_SIGNING_SECRET || process.env.MONDAY_API_TOKEN || "";
  if (!secret || !itemId) return "";
  return crypto.createHmac("sha256", secret).update(`lead:${itemId}`).digest("hex").slice(0, 40);
}

function validLeadToken(itemId, token) {
  const expected = leadToken(itemId);
  const given = String(token || "");
  if (!expected || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

function hashName(value) {
  return sha256(String(value || "").toLowerCase().replace(/[^a-z]/g, ""));
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim().replace(/^::ffff:/, "");
  }
  const real = req.headers["x-real-ip"];
  if (typeof real === "string" && real.trim()) {
    return real.trim().replace(/^::ffff:/, "");
  }
  return String(req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
}

function hashedUserData({ email, phone, first, last, state }) {
  const userData = {
    em: sha256(email),
    ph: sha256(String(phone || "").replace(/\D/g, "")),
    fn: hashName(first),
    ln: hashName(last),
    st: sha256(String(state || "").toLowerCase()),
    country: sha256("us")
  };
  const out = {};
  Object.entries(userData).forEach(([key, value]) => {
    if (value) out[key] = [value];
  });
  return out;
}

async function sendCapiLead(req, body, { email, phone, first, last, state }) {
  const pixelId = process.env.META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixelId || !token) {
    console.error("capi skipped: META_PIXEL_ID or META_CAPI_TOKEN not set");
    return;
  }

  const eventId = trim(body.eventID, 100);
  const pageUrl = trim(body.page_url, 2000);
  const userAgent = trim(body.user_agent, 512) || trim(req.headers["user-agent"], 512);
  const fbp = trim(body.fbp, 200);
  const fbc = trim(body.fbc, 200);
  const ip = clientIp(req);

  const userData = hashedUserData({ email, phone, first, last, state });
  if (ip) userData.client_ip_address = ip;
  if (userAgent) userData.client_user_agent = userAgent;
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;

  const event = {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    action_source: "website",
    user_data: userData
  };
  if (eventId) event.event_id = eventId;
  if (pageUrl) event.event_source_url = pageUrl;

  try {
    const capiRes = await fetch(`${META_GRAPH}/${encodeURIComponent(pixelId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [event],
        access_token: token
      })
    });
    const payload = await capiRes.json().catch(() => ({}));
    if (!capiRes.ok || payload.error) {
      console.error("capi Lead failed", {
        status: capiRes.status,
        code: payload?.error?.code || null
      });
    } else {
      console.log("capi Lead sent", { status: capiRes.status, events_received: payload.events_received });
    }
  } catch (err) {
    console.error("capi Lead error", err?.message || "unknown");
  }
}

function mondayErrorLog(payload, mondayRes, formLocation, channel) {
  const firstError = payload?.errors?.[0] || {};
  return {
    status: mondayRes.status,
    formLocation,
    channel,
    error: firstError.message || "no item id",
    errorCode: firstError.extensions?.code || firstError.code || null
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { ok: false, error: VISITOR_ERROR });
  }

  const token = process.env.MONDAY_API_TOKEN;
  if (!token) {
    return fail(res, 503, "MONDAY_API_TOKEN is not set", VISITOR_ERROR);
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object") {
    return fail(res, 400, "lead: missing or invalid JSON body", VISITOR_ERROR);
  }

  const honeypotFilled = HONEYPOT_FIELDS.some((name) => trim(body[name], 200));
  const formMs = Number(body.form_ms);
  const tooFast = Number.isFinite(formMs) && formMs >= 0 && formMs < BOT_MAX_FORM_MS;
  if (honeypotFilled && tooFast) {
    console.warn("lead: dropped as bot", {
      formLocation: trim(body.formLocation, 40),
      formMs,
      userAgent: trim(req.headers["user-agent"], 160)
    });
    return json(res, 200, { ok: true });
  }

  const first = trim(body.first, 80);
  const last = trim(body.last, 80);
  const business = trim(body.business, 120);
  const email = trim(body.email, 254).toLowerCase();
  const phone = phoneE164(body.phone);
  const mcaCount = oneOf(trim(body.mcaCount || body["mca-count"], 40), MCA_COUNT);
  const state = oneOf(trim(body.state, 2).toUpperCase(), STATES);
  const industry = oneOf(trim(body.industry, 80), INDUSTRY);
  const revenue = moneyOption(body.revenue);
  const balance = moneyOption(body.balance);
  const current = oneOf(trim(body.current, 40), CURRENT);
  const contactTime = oneOf(trim(body.contactTime || body["contact-time"], 40), CONTACT_TIME);
  const formLocation = oneOf(trim(body.formLocation, 40), FORM_LOCATION);
  // Launch: always record SMS as skipped while verification UI is hidden on forms.
  const smsStatus = "skipped";
  const message = trim(body.message, 4000);
  const smsConsent = false;
  const contactConsent = Boolean(body.contactConsent);
  const channel = resolveChannel(body);

  const stage = body.stage === "partial" ? "partial" : "final";

  if (!contactConsent) {
    return fail(res, 400, "lead: contact consent missing", "Please agree to be contacted, or call (888) 511-6259.");
  }
  if (!phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail(res, 400, "lead: invalid phone or email", "Please check your phone and email, or call (888) 511-6259.");
  }
  if (stage === "partial") {
    if (!first || !last || !business || !formLocation) {
      return fail(res, 400, "lead: partial missing contact field", "Please complete every required field, or call (888) 511-6259.");
    }
  } else if (!first || !last || !business || !mcaCount || !state || !industry || !balance || !current || !formLocation ||
    (!revenue && formLocation !== "lp_construction")) {
    // lp_construction's 9-step form does not ask for revenue; every other form still requires it.
    return fail(res, 400, "lead: missing required field", "Please complete every required field, or call (888) 511-6259.");
  }

  const now = new Date();
  const columnValues = {
    [COL.status]: { label: "New Submission" },
    [COL.first]: first,
    [COL.last]: last,
    [COL.phone]: { phone, countryShortName: "US" },
    [COL.email]: { email, text: email },
    [COL.business]: business,
    ...(mcaCount ? { [COL.mcaCount]: { labels: [mcaCount] } } : {}),
    ...(state ? { [COL.state]: { labels: [state] } } : {}),
    ...(industry ? { [COL.industry]: { labels: [industry] } } : {}),
    ...(revenue ? { [COL.revenue]: { labels: [revenue] } } : {}),
    ...(balance ? { [COL.balance]: { labels: [balance] } } : {}),
    ...(current ? { [COL.current]: { labels: [current] } } : {}),
    ...(contactTime ? { [COL.contactTime]: { labels: [contactTime] } } : {}),
    [COL.smsStatus]: { labels: [smsStatus] },
    [COL.contactConsent]: { checked: "true" },
    [COL.formLocation]: { labels: [formLocation] },
    [COL.source]: formLocation === "lp_construction" ? `${SOURCE} | ${formLocation}` : SOURCE,
    [COL.submittedAt]: {
      date: now.toISOString().slice(0, 10),
      time: now.toISOString().slice(11, 19)
    }
  };

  const reviewNote = honeypotFilled
    ? "[Spam check: a hidden spam-trap field was filled, often by phone autofill. Verify before working.]"
    : "";
  const partialNote = stage === "partial"
    ? "[PARTIAL LEAD: gave contact details and agreed to be contacted, but has not finished the qualifying questions yet. Call them. This note is removed automatically if they finish the form.]"
    : "";
  const fullMessage = [reviewNote, partialNote, message].filter(Boolean).join("\n\n");
  if (fullMessage) columnValues[COL.message] = { text: fullMessage };
  if (honeypotFilled) {
    console.warn("lead: spam trap filled, saving with review note", { formLocation, channel, formMs: Number.isFinite(formMs) ? formMs : null });
  }
  if (smsConsent) columnValues[COL.smsConsent] = { checked: "true" };

  const utm = {
    [COL.utmSource]: trim(body.utm_source, 200),
    [COL.utmMedium]: trim(body.utm_medium, 200),
    [COL.utmCampaign]: trim(body.utm_campaign, 200),
    [COL.utmContent]: trim(body.utm_content, 200),
    [COL.utmTerm]: trim(body.utm_term, 200)
  };
  Object.entries(utm).forEach(([id, value]) => {
    if (value) columnValues[id] = value;
  });

  columnValues[COL.channel] = { labels: [channel] };

  const clickColumns = [
    [COL.fbclid, trim(body.fbclid, 200)],
    [COL.gclid, trim(body.gclid, 200)],
    [COL.pageUrl, landingPageUrl(body.page_url)]
  ];
  clickColumns.forEach(([id, value]) => {
    if (id && value) columnValues[id] = value;
  });

  const itemName = `${business} — ${first} ${last}`.slice(0, 200);
  const query = `
    mutation ($boardId: ID!, $groupId: String, $name: String!, $cv: JSON!) {
      create_item(
        board_id: $boardId,
        group_id: $groupId,
        item_name: $name,
        column_values: $cv,
        create_labels_if_missing: true
      ) { id }
    }
  `;

  const lead = {
    receivedAt: now.toISOString(),
    first, last, business, email, phone, state, industry, mcaCount, revenue, balance, current,
    contactTime, message, formLocation, channel,
    utm_source: trim(body.utm_source, 200),
    utm_medium: trim(body.utm_medium, 200),
    utm_campaign: trim(body.utm_campaign, 200),
    utm_content: trim(body.utm_content, 200),
    utm_term: trim(body.utm_term, 200),
    page: landingPageUrl(body.page_url),
    spamTrapFilled: honeypotFilled
  };

  if (stage === "partial") {
    // Partial leads go to monday right away; the Meta Lead event waits for the completed form.
    const savedPartial = await createMondayItem(token, itemName, query, columnValues, formLocation, channel);
    if (savedPartial.ok) {
      return json(res, 200, { ok: true, itemId: savedPartial.itemId, token: leadToken(savedPartial.itemId) });
    }
    console.error("LEAD_BACKUP", JSON.stringify({ reason: savedPartial.reason, partial: true, lead }));
    await emailBackupLead({ ...lead, partial: true }, savedPartial.reason);
    return json(res, 200, { ok: true, backup: true });
  }

  // Final submit that follows a saved partial lead: update that same monday item.
  const priorItemId = String(body.leadItemId || "").replace(/\D/g, "").slice(0, 20);
  if (priorItemId && validLeadToken(priorItemId, body.leadToken)) {
    if (!fullMessage) columnValues[COL.message] = { text: "" };
    const updated = await updateMondayItem(token, priorItemId, columnValues, formLocation, channel);
    if (updated.ok) {
      if (!honeypotFilled) await sendCapiLead(req, body, { email, phone, first, last, state });
      return json(res, 200, { ok: true });
    }
    console.warn("lead: partial update failed, creating a new item instead", { priorItemId, reason: updated.reason });
  } else if (priorItemId) {
    console.warn("lead: ignoring leadItemId with an invalid token", { formLocation });
  }

  const saved = await createMondayItem(token, itemName, query, columnValues, formLocation, channel);
  if (saved.ok) {
    if (!honeypotFilled) await sendCapiLead(req, body, { email, phone, first, last, state });
    return json(res, 200, { ok: true });
  }

  // monday did not take the lead: keep a full copy in the logs and email it, so it is never lost.
  console.error("LEAD_BACKUP", JSON.stringify({ reason: saved.reason, lead }));
  const emailed = await emailBackupLead(lead, saved.reason);
  if (emailed) {
    if (!honeypotFilled) await sendCapiLead(req, body, { email, phone, first, last, state });
    return json(res, 200, { ok: true, backup: true });
  }
  return json(res, 502, { ok: false, error: VISITOR_ERROR });
};

async function createMondayItem(token, itemName, query, columnValues, formLocation, channel) {
  let lastReason = "unknown";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const mondayRes = await fetch(MONDAY_API, {
        method: "POST",
        headers: {
          Authorization: token,
          "Content-Type": "application/json",
          "API-Version": API_VERSION
        },
        body: JSON.stringify({
          query,
          variables: {
            boardId: String(BOARD_ID),
            groupId: GROUP_ID,
            name: itemName,
            cv: JSON.stringify(columnValues)
          }
        })
      });
      const payload = await mondayRes.json().catch(() => ({}));
      const itemId = payload?.data?.create_item?.id;
      if (mondayRes.ok && !payload?.errors?.length && itemId) {
        return { ok: true, itemId };
      }
      const info = mondayErrorLog(payload, mondayRes, formLocation, channel);
      console.error("monday create_item failed", { ...info, attempt });
      lastReason = `${info.errorCode || mondayRes.status}: ${info.error}`;
      // Only retry what can succeed on a second try (rate limits, monday outages).
      const retryable = mondayRes.status === 429 || mondayRes.status >= 500 ||
        ["COMPLEXITY_BUDGET_EXHAUSTED", "RATE_LIMIT_EXCEEDED", "INTERNAL_SERVER_ERROR"].includes(info.errorCode);
      if (!retryable) break;
    } catch (err) {
      lastReason = `network: ${err?.message || "unknown"}`;
      console.error("monday create_item error", { formLocation, channel, attempt, error: err?.message || "unknown" });
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  return { ok: false, reason: lastReason };
}

async function updateMondayItem(token, itemId, columnValues, formLocation, channel) {
  const mutation = `
    mutation ($boardId: ID!, $itemId: ID!, $cv: JSON!) {
      change_multiple_column_values(
        board_id: $boardId,
        item_id: $itemId,
        column_values: $cv,
        create_labels_if_missing: true
      ) { id }
    }
  `;
  try {
    const mondayRes = await fetch(MONDAY_API, {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json", "API-Version": API_VERSION },
      body: JSON.stringify({
        query: mutation,
        variables: { boardId: String(BOARD_ID), itemId: String(itemId), cv: JSON.stringify(columnValues) }
      })
    });
    const payload = await mondayRes.json().catch(() => ({}));
    if (mondayRes.ok && !payload?.errors?.length && payload?.data?.change_multiple_column_values?.id) {
      return { ok: true };
    }
    const info = mondayErrorLog(payload, mondayRes, formLocation, channel);
    console.error("monday change_multiple_column_values failed", info);
    return { ok: false, reason: `${info.errorCode || mondayRes.status}: ${info.error}` };
  } catch (err) {
    return { ok: false, reason: `network: ${err?.message || "unknown"}` };
  }
}

// Email a lead that monday rejected (to LEAD_ALERT_TO, default stacey@lifead.com).
async function emailBackupLead(lead, reason) {
  const to = alertRecipients("LEAD_ALERT_TO", LEAD_ALERT_TO_DEFAULT);
  const rows = [
    ["Name", `${lead.first} ${lead.last}`],
    ["Business", lead.business],
    ["Phone", lead.phone],
    ["Email", lead.email],
    ["State", lead.state],
    ["Industry", lead.industry],
    ["Active MCAs", lead.mcaCount],
    ["Monthly revenue", lead.revenue],
    ["Total MCA balance", lead.balance],
    ["Payments current?", lead.current],
    ["Best time to call", lead.contactTime],
    ["Message", lead.message],
    ["Form", lead.formLocation],
    ["Channel", lead.channel],
    ["UTM", [lead.utm_source, lead.utm_medium, lead.utm_campaign, lead.utm_content, lead.utm_term].filter(Boolean).join(" / ")],
    ["Page", lead.page],
    ["Received", lead.receivedAt],
    ["Spam trap filled", lead.spamTrapFilled ? "Yes (verify)" : "No"],
    ["Why monday failed", reason]
  ];
  const html = `<p><strong>This website lead could NOT be saved to the monday board "Inbound Leads 2026".</strong> Please add it by hand and tell Manny so the cause can be fixed.</p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="border:1px solid #ddd"><strong>${escapeHtml(k)}</strong></td><td style="border:1px solid #ddd">${escapeHtml(v)}</td></tr>`).join("")}</table>`;
  const text = rows.map(([k, v]) => `${k}: ${v ?? ""}`).join("\n");
  return sendEmail({
    to,
    subject: `${lead.partial ? "PARTIAL " : ""}Website lead NOT in monday: ${lead.business} (${lead.first} ${lead.last})`,
    html,
    text,
    replyTo: lead.email || undefined
  });
}
