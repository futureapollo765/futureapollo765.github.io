import { t, numberLabel } from "./language.js";
import { endpoint, offerScreening } from "./contact-config.js?v=2";
import { onLayoutResize } from "./scroll-motion.js";

const problems = {
  invalid: "contactInvalid",
  unavailable: "contactUnavailable",
  limited: "contactLimit",
  busy: "contactBusy",
  uncertain: "contactUnknown"
};

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function submit(body, id) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    // Native urlencoding keeps this a simple cross-origin POST. Apps Script
    // redirects ContentService responses. Only a matching receipt is success.
    const response = await fetch(endpoint, {
      method: "POST", body, credentials: "omit", referrerPolicy: "no-referrer",
      redirect: "follow", signal: controller.signal
    });
    if (!response.ok) return {status: "uncertain"};
    const result = await response.json();
    const reference = "FA-" + id.slice(0, 12).toUpperCase();
    if (result.status === "accepted" && result.receipt === reference) return result;
    if (Object.hasOwn(problems, result.status)) return {status: result.status};
  } catch {
    // A timeout or unreadable response may follow a successful delivery.
  } finally {
    clearTimeout(timeout);
  }
  return {status: "uncertain"};
}

export function mountContact(section) {
  const local = ["127.0.0.1", "localhost"].includes(location.hostname) && endpoint === "/__contact";
  if (!local && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) return;

  const form = section.querySelector("form");
  const fields = [...form.querySelectorAll("[required]")];
  const message = form.elements.message;
  const consent = form.elements.consent;
  const counter = form.querySelector(".contact-count");
  const button = form.querySelector(".contact-submit");
  const action = button.querySelector("span");
  const status = form.querySelector(".contact-status");
  const success = section.querySelector(".contact-success");
  let sending = false;
  let lastAttempt;
  let error;

  // A phone's keyboard can reduce the visible area without changing the layout
  // viewport. Align only clipped controls, after Home restores its scroll anchor.
  const header = document.querySelector(".site-header");
  const viewport = window.visualViewport;
  function reveal(node) {
    const rect = node.getBoundingClientRect();
    if (!rect.height) return;
    const offset = viewport?.offsetTop || 0;
    const top = offset + header.offsetHeight + 8;
    const bottom = offset + (viewport?.height || innerHeight) - 8;
    if (rect.top >= top && rect.bottom <= bottom) return;
    const inset = Math.max(0, (bottom - top - rect.height) / 2);
    window.scrollBy({top:rect.top - top - inset, behavior:"instant"});
  }
  function focusField(field) {
    field.focus({preventScroll:true});
    reveal(field.parentElement);
  }
  function resized() {
    const field = document.activeElement;
    if (!fields.includes(field)) return;
    requestAnimationFrame(() => {
      if (field === document.activeElement && section.getBoundingClientRect().top < innerHeight) {
        reveal(field.parentElement);
      }
    });
  }
  onLayoutResize(resized);
  viewport?.addEventListener("resize", () => {
    // Ignore the address bar appearing during an ordinary swipe or pinch zoom.
    if (viewport.scale === 1 && innerHeight - viewport.height > 120) resized();
  });

  function update() {
    counter.textContent = "\u2066" + numberLabel(message.value.length) + "\u2069 / \u2066" + numberLabel(message.maxLength) + "\u2069";
    action.textContent = t(sending ? "contactSending" : error ? "contactRetry" : "contactSend");
    status.textContent = error ? t(error) : "";
  }

  function check(field) {
    const value = field.value.trim();
    let valid = Boolean(value) && value.length <= field.maxLength && field.validity.valid;
    if (field.type === "email") {
      const [user, domain] = value.split("@");
      valid = valid && user.length <= 64 && domain?.includes(".") &&
        !/^\.|\.{2}|\.$/.test(user);
    } else if (field !== message) {
      valid = valid && !/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(value);
    }
    const hint = field.parentElement.querySelector(".contact-error");
    hint.hidden = valid;
    if (valid) {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    } else {
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", hint.id);
    }
    return valid;
  }

  for (const field of fields) field.removeAttribute("aria-describedby");
  const privacy = form.querySelector(".contact-privacy");
  privacy.hidden = !local && !offerScreening;
  consent.closest("label").hidden = !offerScreening;
  consent.disabled = !offerScreening;
  if (local) {
    privacy.querySelector("p").hidden = false;
    const heading = success.querySelector("h3");
    heading.dataset.i18n = "contactPreviewSent";
    heading.textContent = t("contactPreviewSent");
  }
  form.addEventListener("input", event => {
    if (event.target.hasAttribute("aria-invalid")) check(event.target);
    error = null;
    update();
  });
  window.addEventListener("studio-language", update);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || section.dataset.state === "sent") return;
    const invalid = fields.filter(field => !check(field));
    if (invalid.length) {
      focusField(invalid[0]);
      return;
    }

    const body = new URLSearchParams();
    for (const field of fields) body.set(field.name, field.value.trim());
    body.set("website", form.elements.website.value);
    // Keep the attempt only in this open tab's memory. Editing the text starts
    // a new submission. A language change or a retry keeps the original ID.
    const contents = body.toString();
    if (lastAttempt?.contents !== contents) lastAttempt = {contents, id: newId()};
    body.set("id", lastAttempt.id);
    body.set("notice", offerScreening && consent.checked ? "dot-v1" : "gmail-v1");

    sending = true;
    error = null;
    section.dataset.state = "sending";
    for (const field of fields) field.readOnly = true;
    consent.disabled = true;
    button.setAttribute("aria-disabled", "true");
    form.setAttribute("aria-busy", "true");
    update();

    const result = await submit(body, lastAttempt.id);
    sending = false;
    for (const field of fields) field.readOnly = false;
    consent.disabled = !offerScreening;
    button.removeAttribute("aria-disabled");
    form.removeAttribute("aria-busy");
    // Safari doesn't necessarily focus a tapped button. Keep the receipt in
    // view there too, without pulling a visitor back from another section.
    const trigger = (fields.includes(document.activeElement) ? document.activeElement : button).getBoundingClientRect();
    const stillHere = trigger.bottom > header.offsetHeight && trigger.top < innerHeight;
    if (result.status === "accepted") {
      lastAttempt = undefined;
      form.reset();
      section.dataset.state = "sent";
      success.querySelector("bdi").textContent = result.receipt;
      success.hidden = false;
      if (stillHere) {
        success.querySelector("h3").focus({preventScroll:true});
        reveal(success);
      }
    } else {
      section.dataset.state = "error";
      error = problems[result.status];
    }
    update();
    if (stillHere && error) reveal(status);
  });

  success.querySelector("button").addEventListener("click", () => {
    success.hidden = true;
    section.dataset.state = "ready";
    focusField(fields[0]);
  });
  update();
  section.hidden = false;
}
