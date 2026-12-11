(function preventWidows() {
  const blocks = document.querySelectorAll("h1, h2, h3, h4, p, .lead, .subnote, .accordion-body, .footer-disclosure, .diagnostic, .checklist li, .question-list p, .card p, .step p, .flow-item p, .article-copy p, .plain-answer p");
  blocks.forEach((el) => {
    if (el.closest("nav, form, script, style, .btn, .logo, .breadcrumb, .nav-links, .legal, .contact-hours, .footer-social, #mca-daily-draw")) return;
    if (el.querySelector("p, ul, ol, table, form, .accordion, h1, h2, h3")) return;
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest("script, style")) continue;
      nodes.push(node);
    }
    if (!nodes.length) return;
    const original = nodes.map((item) => item.nodeValue).join("");
    const words = original.trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return;
    const next = original.replace(/(\S+)[ \t]+(\S+)([ \t]*)$/, "$1\u00A0$2$3");
    if (next === original) return;
    let offset = 0;
    nodes.forEach((item) => {
      const len = item.nodeValue.length;
      item.nodeValue = next.slice(offset, offset + len);
      offset += len;
    });
  });
})();

const heroVideo = document.querySelector(".hero-video");
if (heroVideo) {
  const preferStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = Boolean(
    connection &&
      (connection.saveData || /^(slow-2g|2g)$/i.test(connection.effectiveType || ""))
  );
  const narrowViewport = window.matchMedia("(max-width: 980px)").matches;
  const touchUi = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const useMobileSource = narrowViewport || touchUi || saveData;
  const mobileSrc = "videos/hero-mobile.mp4";
  const desktopSrc = "videos/hero.mp4";

  // Safari is unreliable with <source media>, so pick the file in JS.
  // The sibling .hero-still image stays visible if video never becomes ready.
  heroVideo.querySelectorAll("source").forEach((source) => source.remove());
  if (preferStill || saveData) {
    heroVideo.pause();
    heroVideo.removeAttribute("autoplay");
    heroVideo.removeAttribute("src");
    heroVideo.load();
    heroVideo.classList.remove("is-ready");
  } else {
    heroVideo.src = useMobileSource ? mobileSrc : desktopSrc;
    heroVideo.preload = "auto";
    const revealHeroVideo = () => heroVideo.classList.add("is-ready");
    if (heroVideo.readyState >= 2) revealHeroVideo();
    heroVideo.addEventListener("canplay", revealHeroVideo, { once: true });
    heroVideo.addEventListener("playing", revealHeroVideo, { once: true });
    heroVideo.addEventListener(
      "error",
      () => {
        heroVideo.classList.remove("is-ready");
      },
      { once: true }
    );
    const playAttempt = heroVideo.play();
    if (playAttempt && typeof playAttempt.catch === "function") {
      playAttempt.catch(() => {
        /* Autoplay can fail; .hero-still remains visible. */
      });
    }
  }
}

const hamburger = document.querySelector(".hamburger");
const navLinks = document.querySelector(".nav-links");
const navCta = document.querySelector(".nav-cta");

if (hamburger) {
  hamburger.addEventListener("click", () => {
    navLinks?.classList.toggle("open");
    navCta?.classList.toggle("open");
    const open = navLinks?.classList.contains("open");
    hamburger.setAttribute("aria-expanded", String(open));
  });
}

const currentPage = location.pathname.split("/").pop() || "index.html";
const teamPages = ["about.html", "timothy-shaw.html", "stacey-marshall.html", "luis-herrera.html"];
document.querySelectorAll(".nav-links a").forEach((a) => {
  const href = (a.getAttribute("href") || "").split("/").pop();
  if (href === currentPage) {
    a.classList.add("active");
    a.setAttribute("aria-current", "page");
  }
});
if (teamPages.includes(currentPage) || currentPage === "why-life-advisors.html") {
  document.querySelectorAll(".nav-dropdown > a").forEach((a) => {
    if ((a.getAttribute("href") || "").includes("why-life-advisors.html")) {
      a.classList.add("active");
    }
  });
}

document.querySelectorAll(".accordion-trigger").forEach((btn) => {
  btn.addEventListener("click", () => {
    const item = btn.closest(".accordion-item");
    const open = item.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
  });
});

document.querySelectorAll("[data-event], [data-cta]").forEach((el) => {
  el.addEventListener("click", () => {
    window.dataLayer = window.dataLayer || [];
    if (el.dataset.cta) {
      window.dataLayer.push({ event: "cta_click", cta: el.dataset.cta });
    }
    if (!el.dataset.event) return;
    window.dataLayer.push({
      event: el.dataset.event,
      location: el.dataset.ctaLocation || "",
      cta: el.dataset.cta || "",
      label: el.textContent.trim()
    });
  });
});

function phoneDigits(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 10);
}

function formatPhone(value) {
  const digits = phoneDigits(value);
  if (digits.length < 4) return digits;
  if (digits.length < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function isValidPhone(value) {
  const digits = phoneDigits(value);
  return digits.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits);
}

function fieldsValid(scope) {
  const fields = scope.querySelectorAll("input, select, textarea");
  for (const field of fields) {
    if (field.disabled || field.hasAttribute("data-skip-validate")) continue;
    if (!field.checkValidity()) {
      field.reportValidity();
      field.focus();
      return false;
    }
  }
  return true;
}

function setSmsStatus(form, message, kind) {
  const status = form.querySelector("[data-sms-status]");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-ok", kind === "ok");
  status.classList.toggle("is-error", kind === "error");
}

const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "fbclid"
];

function readStoredUtms() {
  try {
    return JSON.parse(sessionStorage.getItem("la_utm") || "{}");
  } catch {
    return {};
  }
}

function persistUtms() {
  const params = new URLSearchParams(location.search);
  // Any utm_* / gclid / fbclid in the URL is a new visit: replace the whole set.
  const urlHasAttribution = UTM_KEYS.some((key) => params.has(key));
  let stored;
  if (urlHasAttribution) {
    stored = {};
    UTM_KEYS.forEach((key) => {
      const value = params.get(key);
      if (value) stored[key] = value.slice(0, 200);
    });
  } else {
    stored = readStoredUtms();
  }
  try {
    sessionStorage.setItem("la_utm", JSON.stringify(stored));
  } catch {
    /* private mode / quota */
  }
  return stored;
}

function fillUtmFields(form) {
  const stored = persistUtms();
  UTM_KEYS.forEach((key) => {
    const input = form.querySelector(`[name="${key}"]`);
    if (!input) return;
    input.value = (stored[key] || "").slice(0, 200);
  });
  const fallbackCampaign = form.dataset.defaultCampaign;
  const campaignInput = form.querySelector('[name="utm_campaign"]');
  if (fallbackCampaign && campaignInput && !campaignInput.value) {
    campaignInput.value = fallbackCampaign.slice(0, 200);
  }
}

persistUtms();

function readCookie(name) {
  const encoded = encodeURIComponent(name) + "=";
  const parts = String(document.cookie || "").split(";");
  for (const part of parts) {
    const value = part.trim();
    if (value.startsWith(encoded)) {
      return decodeURIComponent(value.slice(encoded.length));
    }
  }
  return "";
}

function metaEventId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.random() * 16 | 0;
    const value = char === "x" ? rand : (rand & 0x3 | 0x8);
    return value.toString(16);
  });
}

function metaClickIds() {
  const stored = readStoredUtms();
  const fbclid = String(stored.fbclid || "").slice(0, 200);
  const fbp = readCookie("_fbp").slice(0, 200);
  let fbc = readCookie("_fbc").slice(0, 200);
  if (!fbc && fbclid) {
    fbc = `fb.1.${Date.now()}.${fbclid}`.slice(0, 200);
  }
  return { fbp, fbc, fbclid };
}

document.querySelectorAll(".contact-form[data-multistep]").forEach((form) => {
  const steps = [...form.querySelectorAll("[data-form-step]")];
  const progress = [...form.querySelectorAll(".form-progress-step")];
  const phone = form.querySelector("#phone");
  const smsConsent = form.querySelector("#consent-sms");
  const codeWrap = form.querySelector("[data-sms-code-wrap]");
  const codeInput = form.querySelector("#sms-code");
  const sendBtn = form.querySelector("[data-sms-send]");
  const checkBtn = form.querySelector("[data-sms-check]");
  const skipBtn = form.querySelector("[data-sms-skip]");
  let current = 0;
  // Launch: SMS UI is hidden; treat every submission as skipped until verification returns.
  let smsState = "skipped";
  form.dataset.smsVerified = "skipped";

  const showStep = (index) => {
    current = index;
    steps.forEach((step, i) => {
      step.hidden = i !== index;
    });
    progress.forEach((item, i) => {
      item.classList.toggle("is-active", i === index);
      item.classList.toggle("is-complete", i < index);
    });
    const firstField = steps[index]?.querySelector("input:not([type=hidden]):not([hidden]), select, textarea");
    firstField?.focus();
  };

  phone?.addEventListener("input", () => {
    const start = phone.selectionStart;
    const before = phone.value;
    phone.value = formatPhone(phone.value);
    if (smsState === "verified") {
      smsState = "idle";
      form.dataset.smsVerified = "";
      if (sendBtn) sendBtn.textContent = "Send code";
      setSmsStatus(form, "", "");
    }
    if (typeof start === "number" && document.activeElement === phone) {
      const delta = phone.value.length - before.length;
      phone.setSelectionRange(start + delta, start + delta);
    }
  });

  sendBtn?.addEventListener("click", () => {
    if (!isValidPhone(phone?.value)) {
      phone?.setCustomValidity("Enter a 10-digit U.S. phone number.");
      phone?.reportValidity();
      phone?.setCustomValidity("");
      return;
    }
    if (smsConsent && !smsConsent.checked) {
      smsConsent.setCustomValidity("Please opt in to SMS to receive a verification code.");
      smsConsent.reportValidity();
      smsConsent.setCustomValidity("");
      return;
    }
    codeWrap.hidden = false;
    codeInput?.focus();
    smsState = "sent";
    sendBtn.textContent = "Resend code";
    sendBtn.disabled = true;
    setTimeout(() => { sendBtn.disabled = false; }, 30000);
    setSmsStatus(form, "If a code arrives, enter it below. If it does not, you can continue and a Life Advisor will confirm this number by phone.", "ok");
  });

  checkBtn?.addEventListener("click", () => {
    const code = (codeInput?.value || "").replace(/\D/g, "");
    if (code.length !== 6) {
      codeInput?.setCustomValidity("Enter the 6-digit code from your text.");
      codeInput?.reportValidity();
      codeInput?.setCustomValidity("");
      return;
    }
    smsState = "verified";
    form.dataset.smsVerified = "true";
    if (phone) phone.readOnly = true;
    if (sendBtn) {
      sendBtn.textContent = "Code sent";
      sendBtn.disabled = true;
    }
    setSmsStatus(form, "Code received. We’ll confirm this number.", "ok");
  });

  skipBtn?.addEventListener("click", () => {
    if (current === 0 && !fieldsValid(steps[0])) return;
    if (current === 0 && !isValidPhone(phone?.value)) {
      phone?.setCustomValidity("Enter a 10-digit U.S. phone number.");
      phone?.reportValidity();
      phone?.setCustomValidity("");
      return;
    }
    smsState = "skipped";
    form.dataset.smsVerified = "skipped";
    setSmsStatus(form, "We’ll confirm this number by phone.", "ok");
    if (current === 0) showStep(1);
  });

  form.querySelector("[data-form-next]")?.addEventListener("click", () => {
    if (!fieldsValid(steps[0])) return;
    if (!isValidPhone(phone?.value)) {
      phone?.setCustomValidity("Enter a 10-digit U.S. phone number.");
      phone?.reportValidity();
      phone?.setCustomValidity("");
      return;
    }
    showStep(1);
  });

  form.querySelector("[data-form-back]")?.addEventListener("click", () => {
    if (phone) phone.readOnly = false;
    showStep(0);
  });

  fillUtmFields(form);

  const submitError = form.querySelector("[data-form-error]");
  const setSubmitError = (message) => {
    if (!submitError) return;
    submitError.hidden = !message;
    submitError.textContent = message || "";
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (current === 0) {
      form.querySelector("[data-form-next]")?.click();
      return;
    }
    if (!fieldsValid(steps[1])) return;
    if (!form.querySelector("#consent-contact")?.checked) {
      setSubmitError("Please agree to be contacted to send this request.");
      return;
    }

    fillUtmFields(form);
    const eventID = metaEventId();
    const clickIds = metaClickIds();
    const btn = form.querySelector("[type=submit]");
    const original = btn?.textContent;
    if (btn) {
      btn.textContent = "Sending…";
      btn.disabled = true;
    }
    setSubmitError("");

    const data = new FormData(form);
    const payload = {
      first: data.get("first"),
      last: data.get("last"),
      phone: data.get("phone"),
      email: data.get("email"),
      business: data.get("business"),
      mcaCount: data.get("mca-count"),
      state: data.get("state"),
      industry: data.get("industry"),
      revenue: data.get("revenue"),
      balance: data.get("balance"),
      current: data.get("current"),
      contactTime: data.get("contact-time"),
      message: data.get("message"),
      smsConsent: false,
      smsStatus: "skipped",
      contactConsent: data.get("consent-contact") === "on" || form.querySelector("#consent-contact")?.checked,
      formLocation: form.dataset.formLocation || "",
      utm_source: data.get("utm_source"),
      utm_medium: data.get("utm_medium"),
      utm_campaign: data.get("utm_campaign"),
      utm_content: data.get("utm_content"),
      utm_term: data.get("utm_term"),
      gclid: data.get("gclid"),
      fbclid: data.get("fbclid") || clickIds.fbclid,
      fbp: clickIds.fbp,
      fbc: clickIds.fbc,
      eventID,
      page_url: location.href.split("#")[0],
      user_agent: navigator.userAgent || "",
      lf_hp_note: data.get("lf_hp_note"),
      form_ms: Math.round(typeof performance !== "undefined" && performance.now ? performance.now() : 0)
    };

    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        throw new Error(result.error || "Send failed");
      }
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: "consultation_form_submit",
        location: form.dataset.formLocation || "",
        sms: smsState
      });
      if (typeof window.fbq === "function") {
        window.fbq("track", "Lead", {}, { eventID });
      }
      if (typeof window.gtag === "function") {
        window.gtag("event", "generate_lead", {
          form_location: form.dataset.formLocation || "",
          lead_source: payload.utm_source || "",
          campaign: payload.utm_campaign || "",
          ad_name: payload.utm_content || ""
        });
      }
      window.location.href = "thank-you.html";
    } catch (err) {
      const fallback = "We could not send your request. Please call (888) 511-6259.";
      const message = err?.message && /511-6259/.test(err.message) ? err.message : fallback;
      setSubmitError(message);
      if (btn) {
        btn.textContent = original || "Request a Confidential Consultation";
        btn.disabled = false;
      }
    }
  });
});

document.querySelectorAll(".upload-form").forEach((form) => {
  const list = form.querySelector("[data-file-list]");
  const status = form.querySelector("[data-upload-status]");
  const inputs = [...form.querySelectorAll('input[type="file"]')];

  const renderFiles = () => {
    if (!list) return;
    const names = inputs.flatMap((input) => [...input.files].map((file) => file.name));
    list.innerHTML = names.length
      ? names.map((name) => `<li>${name}</li>`).join("")
      : "";
  };

  inputs.forEach((input) => input.addEventListener("change", renderFiles));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const names = inputs.flatMap((input) => [...input.files].map((file) => file.name));
    if (status) {
      status.hidden = false;
      status.textContent = names.length
        ? "Those files stay on this device. A Life Advisor will send a secure link to receive MCA agreements and bank statements. Keep the files you selected ready to send, and do not email them unless instructed."
        : "A Life Advisor will send a secure link to receive MCA agreements and bank statements. Use the checklist above to gather what you’ll need.";
    }
    const btn = form.querySelector("[type=submit]");
    if (btn) {
      btn.textContent = "Ready for secure upload";
      btn.disabled = true;
    }
  });
});

// Email buttons: mailto: links do nothing on computers with no default email app
// (common for Gmail/Outlook-in-browser users). Copy the address on click and show it,
// so visitors can always reach us; the mailto: still opens the email app when one exists.
(function emailLinkFallback() {
  const links = document.querySelectorAll('a[href^="mailto:"]');
  if (!links.length) return;
  let toast;
  let hideTimer;
  function showToast(address, copied) {
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "email-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = "";
    const line = document.createElement("strong");
    line.textContent = address;
    const note = document.createElement("span");
    note.textContent = copied
      ? "Copied. If your email app didn't open, paste this into a new message."
      : "If your email app didn't open, send your message to this address.";
    toast.append(line, note);
    toast.classList.add("is-visible");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => toast.classList.remove("is-visible"), 6000);
  }
  links.forEach((link) => {
    link.addEventListener("click", () => {
      const address = decodeURIComponent((link.getAttribute("href") || "").replace(/^mailto:/i, "").split("?")[0]);
      if (!address) return;
      const done = (ok) => showToast(address, ok);
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(address).then(() => done(true), () => done(false));
      } else {
        done(false);
      }
    });
  });
})();

// Phone-call taps: count every tap on a tel: link as a GA4 "click_to_call"
// event and a Meta "Contact" event, so calls can be compared with form leads.
(function () {
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="tel:"]') : null;
    if (!a) return;
    var where =
      a.closest(".lp-sticky") ? "sticky_bar" :
      a.closest("header") ? "header" :
      a.closest("footer") ? "footer" : "body";
    var page = (location.pathname.replace(/^\//, "").replace(/\.html$/, "") || "home");
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", "click_to_call", { link_location: where, page_name: page, transport_type: "beacon" });
      }
      if (typeof window.fbq === "function") {
        window.fbq("track", "Contact", { content_name: page + "_" + where });
      }
    } catch (err) { /* never block the call */ }
  }, true);
})();
