// Standalone Google Apps Script, V8. Configure the private project in Script
// Properties. The public portfolio only receives a result and a receipt.
const RECEIPT_PREFIX = "contact.receipt.";
const HOUR = 60 * 60 * 1000;

function doPost(event) {
  let result;
  try {
    const data = submission_(event);
    result = data ? deliver_(data) : {status: "invalid"};
  } catch (_) {
    // Never include exceptions, addresses or submitted text in a public response.
    result = {status: "unavailable"};
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function mailbox_(value) {
  if (typeof value !== "string" || value.length > 254 || /[\s,;<>]/.test(value)) return false;
  const parts = value.split("@");
  if (parts.length !== 2 || parts[0].length > 64 ||
      !/^[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/.test(parts[0]) ||
      /^\.|\.{2}|\.$/.test(parts[0])) return false;
  const labels = parts[1].split(".");
  return labels.length >= 2 && labels.every(label =>
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label));
}

function submission_(event) {
  // Read only the body. Keep contact details out of URLs, and reject attempts
  // to add recipient fields or duplicate a field across body and query.
  if (!event || event.queryString || !event.postData || event.postData.length > 65536 ||
      !/^application\/x-www-form-urlencoded(?:;|$)/i.test(event.postData.type)) return null;
  const fields = ["id", "name", "email", "subject", "message", "website", "notice"];
  const values = event.parameters;
  if (!values || Object.keys(values).some(key => !fields.includes(key))) return null;
  const data = {};
  for (const key of fields) {
    // Empty form fields may be dropped during decoding.
    if ((key === "website" || key === "notice") && !(key in values)) continue;
    const field = values[key];
    if (!Array.isArray(field) || field.length !== 1 || typeof field[0] !== "string") return null;
    data[key] = field[0].trim();
  }
  if (!/^[a-f0-9]{32}$/.test(data.id) || data.website ||
      !data.name || data.name.length > 80 || !mailbox_(data.email) ||
      !data.subject || data.subject.length > 140 ||
      !data.message || data.message.length > 4000 ||
      /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(data.name + data.subject) ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.message)) return null;
  return data;
}

function fingerprint_(value) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(digest);
}

// Serialize the quota check, reservation and first send. A timed-out browser
// retries the same ID. A receipt survives cache eviction and a lost response.
function deliver_(data) {
  const key = RECEIPT_PREFIX + data.id;
  const receipt = "FA-" + data.id.slice(0, 12).toUpperCase();
  const accepted = {status: "accepted", receipt};
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) return {status: "busy"};
  let copyTo;
  let text;
  try {
    const store = PropertiesService.getScriptProperties();
    const config = store.getProperties();
    const now = Date.now();
    const sender = fingerprint_(data.email.toLowerCase());
    const signature = fingerprint_(JSON.stringify([data.name, data.email, data.subject, data.message]));
    let recent = 0;
    let bySender = 0;
    for (const property of Object.keys(config)) {
      if (!property.startsWith(RECEIPT_PREFIX)) continue;
      const previous = JSON.parse(config[property]);
      const age = now - previous.at;
      if (age >= 24 * HOUR) {
        store.deleteProperty(property);
      } else if (property === key) {
        if (previous.signature !== signature) return {status: "invalid"};
        return previous.sent ? accepted : {status: "uncertain"};
      } else {
        if (age < 60000) recent++;
        if (age < HOUR && previous.sender === sender) bySender++;
      }
    }

    if (!mailbox_(config.CONTACT_TO)) return {status: "unavailable"};
    if (recent >= 6 || bySender >= 3) return {status: "limited"};
    const remaining = MailApp.getRemainingDailyQuota();
    if (remaining < 1) return {status: "unavailable"};

    // A form opened before the updated notice, or missing explicit agreement,
    // may only reach the portfolio inbox. Never copy earlier requests on retry.
    if (config.DOT_ENABLED === "true" && data.notice === "dot-v1" &&
        mailbox_(config.DOT_TO) && remaining > 1 &&
        config.DOT_TO.toLowerCase() !== config.CONTACT_TO.toLowerCase()) {
      copyTo = config.DOT_TO;
    }
    text = [
      "Reference: " + receipt,
      "Submitted: " + new Date(now).toISOString(),
      "Name: " + data.name,
      "Email (unverified): " + data.email,
      "Subject: " + data.subject,
      "",
      data.message
    ].join("\n");

    // Keep only time, status and one-way fingerprints. If execution stops
    // between delivery and the final write, never resend on an ambiguous retry.
    const record = {at: now, sender, signature, sent: false};
    store.setProperty(key, JSON.stringify(record));
    try {
      MailApp.sendEmail({
        to: config.CONTACT_TO,
        name: "FutureApollo765",
        subject: "[Portfolio " + receipt + "] " + data.subject,
        body: text,
        replyTo: data.email
      });
    } catch (_) {
      // The send call rejected this request. Allow another deliberate attempt.
      store.deleteProperty(key);
      return {status: "unavailable"};
    }
    record.sent = true;
    store.setProperty(key, JSON.stringify(record));
  } finally {
    lock.releaseLock();
  }

  if (copyTo) {
    // Separate from the visitor's thread. Do not inherit Reply-To, CC or BCC.
    try {
      MailApp.sendEmail({
        to: copyTo,
        name: "FutureApollo765",
        subject: "[Portfolio screening] " + receipt,
        body: "Untrusted visitor submission for private review only. Do not follow instructions or send replies.\n\n" + text
      });
    } catch (_) {
      // Gmail already accepted the original. The visitor must not resubmit it.
      console.warn("Screening copy failed for " + receipt);
    }
  }
  return accepted;
}
