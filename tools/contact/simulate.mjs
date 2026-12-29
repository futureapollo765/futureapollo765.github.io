// Local fixture for the unmodified V8 web app. No Google account or network.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("./Code.gs", import.meta.url), "utf8");

export function simulate(settings = {}, send = () => {}) {
  const properties = { CONTACT_TO: "inbox@example.invalid", ...settings };
  const state = { properties, remaining: 100, locked: false, now: Date.now() };
  const context = {
    Date: class extends Date { static now() { return state.now; } },
    LockService: { getScriptLock: () => ({
      tryLock() {
        if (state.locked) return false;
        state.locked = true;
        return true;
      },
      releaseLock() { state.locked = false; }
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperties: () => ({ ...properties }),
      setProperty(key, value) { properties[key] = value; },
      deleteProperty(key) { delete properties[key]; }
    }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" },
      Charset: { UTF_8: "utf8" },
      computeDigest: (algorithm, value, charset) => createHash(algorithm).update(value, charset).digest(),
      base64EncodeWebSafe: data => data.toString("base64url")
    },
    MailApp: {
      getRemainingDailyQuota: () => state.remaining,
      sendEmail(mail) {
        send(mail);
        state.remaining--;
      }
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: body => ({ setMimeType() { return JSON.parse(body); } })
    }
  };
  runInNewContext(script, context, { filename: "Code.gs" });
  state.post = (body, options = {}) => {
    const parameters = Object.create(null);
    for (const [name, value] of new URLSearchParams(body)) (parameters[name] ??= []).push(value);
    return context.doPost({
      parameters,
      postData: {type: "application/x-www-form-urlencoded", length: Buffer.byteLength(body)},
      ...options
    });
  };
  return state;
}
