// One-question-per-screen lead form (lp-construction.html), modeled on relief.lifead.com.
// Contact details come first. When the visitor finishes step 4 (business name + consent),
// the lead is saved to monday right away as a partial lead, so a visitor who quits during
// the qualifying questions can still be called. The final submit updates that same item.
// Relies on helpers defined in main.js (formatPhone, isValidPhone, fillUtmFields,
// metaEventId, metaClickIds), which must load first.
(function () {
  const form = document.querySelector(".contact-form[data-quiz]");
  if (!form) return;

  const steps = [...form.querySelectorAll("[data-quiz-step]")];
  const total = steps.length;
  const backBtn = form.querySelector("[data-quiz-back]");
  const nextBtn = form.querySelector("[data-quiz-next]");
  const submitBtn = form.querySelector("[data-quiz-submit]");
  const count = form.querySelector("[data-quiz-count]");
  const pct = form.querySelector("[data-quiz-pct]");
  const bar = form.querySelector("[data-quiz-bar]");
  const errorBox = form.querySelector("[data-form-error]");
  const phone = form.querySelector("#phone");
  const location_ = form.dataset.formLocation || "";
  let current = 0;
  let partial = null; // { itemId, token } once the partial lead is saved
  let partialPromise = null;
  let started = false;

  const track = (name, params) => {
    if (typeof window.gtag === "function") window.gtag("event", name, { form_location: location_, ...params });
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: name, location: location_, ...params });
  };

  const setError = (message) => {
    if (!errorBox) return;
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  };

  const show = (index, { focus = true } = {}) => {
    current = index;
    steps.forEach((step, i) => { step.hidden = i !== index; });
    const n = index + 1;
    const percent = Math.round((n / total) * 100);
    if (count) count.textContent = `Step ${n} of ${total}`;
    if (pct) pct.textContent = `${percent}% Complete`;
    if (bar) bar.style.width = `${percent}%`;
    if (backBtn) backBtn.disabled = index === 0;
    const last = index === total - 1;
    const auto = steps[index].hasAttribute("data-quiz-auto");
    if (nextBtn) nextBtn.hidden = last || auto;
    if (submitBtn) submitBtn.hidden = !last;
    setError("");
    if (focus) {
      const field = steps[index].querySelector("input:not([type=hidden]):not([type=checkbox]), select");
      field?.focus({ preventScroll: true });
    }
    track("form_step_view", { step: n, step_total: total });
  };

  const stepValid = (index) => {
    const step = steps[index];
    const fields = step.querySelectorAll("input, select");
    for (const field of fields) {
      if (field.type === "radio") {
        const group = step.querySelectorAll(`input[name="${field.name}"]`);
        if (![...group].some((r) => r.checked)) {
          setError("Please choose an answer to continue.");
          return false;
        }
        continue;
      }
      if (!field.checkValidity()) {
        if (field.id === "consent-contact") {
          setError("Please agree to be contacted to continue.");
        }
        field.reportValidity();
        field.focus();
        return false;
      }
    }
    if (step.contains(phone) && !isValidPhone(phone.value)) {
      phone.setCustomValidity("Enter a 10-digit U.S. phone number.");
      phone.reportValidity();
      phone.setCustomValidity("");
      return false;
    }
    return true;
  };

  const basePayload = () => {
    fillUtmFields(form);
    const data = new FormData(form);
    const clickIds = metaClickIds();
    return {
      first: data.get("first"),
      last: data.get("last"),
      phone: data.get("phone"),
      email: data.get("email"),
      business: data.get("business"),
      industry: data.get("industry"),
      contactConsent: Boolean(form.querySelector("#consent-contact")?.checked),
      formLocation: location_,
      utm_source: data.get("utm_source"),
      utm_medium: data.get("utm_medium"),
      utm_campaign: data.get("utm_campaign"),
      utm_content: data.get("utm_content"),
      utm_term: data.get("utm_term"),
      gclid: data.get("gclid"),
      fbclid: data.get("fbclid") || clickIds.fbclid,
      fbp: clickIds.fbp,
      fbc: clickIds.fbc,
      page_url: location.href.split("#")[0],
      user_agent: navigator.userAgent || "",
      lf_hp_note: data.get("lf_hp_note"),
      form_ms: Math.round(typeof performance !== "undefined" && performance.now ? performance.now() : 0)
    };
  };

  // Save the contact details as soon as the visitor has given them and agreed to be contacted.
  const savePartial = () => {
    if (partial || partialPromise) return partialPromise;
    const payload = { ...basePayload(), stage: "partial" };
    partialPromise = fetch("/api/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      keepalive: true
    })
      .then((res) => res.json().catch(() => ({})))
      .then((result) => {
        if (result && result.ok && result.itemId && result.token) {
          partial = { itemId: result.itemId, token: result.token };
          track("form_partial_saved", {});
        }
        return partial;
      })
      .catch(() => null);
    return partialPromise;
  };

  phone?.addEventListener("input", () => {
    const start = phone.selectionStart;
    const before = phone.value;
    phone.value = formatPhone(phone.value);
    if (typeof start === "number" && document.activeElement === phone) {
      const delta = phone.value.length - before.length;
      phone.setSelectionRange(start + delta, start + delta);
    }
  });

  form.addEventListener("focusin", () => {
    if (started) return;
    started = true;
    track("form_start", {});
  });

  const goNext = () => {
    if (!stepValid(current)) return;
    if (steps[current].hasAttribute("data-quiz-save")) savePartial();
    if (current < total - 1) show(current + 1);
  };

  nextBtn?.addEventListener("click", goNext);
  backBtn?.addEventListener("click", () => { if (current > 0) show(current - 1); });

  // Tap answers advance on their own, like relief.lifead.com.
  steps.forEach((step, index) => {
    if (!step.hasAttribute("data-quiz-auto")) return;
    step.addEventListener("change", (e) => {
      if (e.target.type !== "radio") return;
      setError("");
      setTimeout(() => { if (current === index) goNext(); }, 220);
    });
  });

  // Enter key moves forward instead of submitting early.
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.tagName === "TEXTAREA") return;
    if (current < total - 1) {
      e.preventDefault();
      goNext();
    }
  });

  fillUtmFields(form);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (current < total - 1) { goNext(); return; }
    if (!stepValid(current)) return;

    const original = submitBtn?.textContent;
    if (submitBtn) {
      submitBtn.textContent = "Sending…";
      submitBtn.disabled = true;
    }
    setError("");

    // If the partial save is still in flight, wait briefly so the final submit updates that item.
    if (partialPromise && !partial) {
      await Promise.race([partialPromise, new Promise((r) => setTimeout(r, 2500))]);
    }

    const data = new FormData(form);
    const eventID = metaEventId();
    const payload = {
      ...basePayload(),
      stage: "final",
      mcaCount: data.get("mca-count"),
      balance: data.get("balance"),
      revenue: data.get("revenue"),
      current: data.get("current"),
      state: data.get("state"),
      smsConsent: false,
      smsStatus: "skipped",
      eventID,
      ...(partial ? { leadItemId: partial.itemId, leadToken: partial.token } : {})
    };

    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) throw new Error(result.error || "Send failed");

      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: "consultation_form_submit", location: location_, sms: "skipped" });
      if (typeof window.fbq === "function") {
        window.fbq("track", "Lead", {}, { eventID });
      }
      if (typeof window.gtag === "function") {
        window.gtag("event", "generate_lead", {
          form_location: location_,
          lead_source: payload.utm_source || "",
          campaign: payload.utm_campaign || "",
          ad_name: payload.utm_content || ""
        });
      }
      window.location.href = "thank-you.html";
    } catch (err) {
      const fallback = "We could not send your request. Please call (888) 511-6259.";
      setError(err?.message && /511-6259/.test(err.message) ? err.message : fallback);
      if (submitBtn) {
        submitBtn.textContent = original || "Get My Free MCA Review";
        submitBtn.disabled = false;
      }
    }
  });

  show(0, { focus: false });
})();
