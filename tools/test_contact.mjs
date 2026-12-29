import test from "node:test";
import assert from "node:assert/strict";
import { simulate } from "./contact/simulate.mjs";

const visitor = {
  id: "ab12".repeat(8), name: "Visitor", email: "visitor+tag@example.com",
  subject: "FutureOS — ترجمة", message: "Could I help?\n第二行", website: "", notice: "gmail-v1"
};
const body = change => new URLSearchParams({ ...visitor, ...change }).toString();
const dot = { DOT_TO: "screening@example.invalid", DOT_ENABLED: "true" };
const id = n => n.toString(16).padStart(32, "0");

test("only Gmail receives the original, with a private reply address and no browser echo", () => {
  const out = [];
  const app = simulate({ ...dot, DOT_ENABLED: "false" }, mail => out.push(mail));
  const response = app.post(body({notice: "dot-v1"}));
  assert.deepEqual(response, {status: "accepted", receipt: "FA-AB12AB12AB12"});
  assert.equal(out.length, 1);
  assert.equal(out[0].to, app.properties.CONTACT_TO);
  assert.equal(out[0].replyTo, visitor.email);
  assert.match(out[0].subject, /FutureOS/);
  for (const value of [visitor.name, visitor.email, visitor.message, visitor.subject, response.receipt]) {
    assert.ok(out[0].body.includes(value));
    assert.ok(!JSON.stringify(app.properties).includes(value));
  }
});

test("rejects invalid data, duplicate fields and attempts to choose recipients before sending", () => {
  const app = simulate();
  for (const change of [
    {name:"   "}, {id:"bad"}, {message:""}, {email:"a@b.c,other@b.c"}, {email:"a@b.c\r\nBcc: user"},
    {email:"<test@example.com>"}, {email:"name@foo..com"}, {name:"q\nr"}, {subject:"B\ncc:"},
    {subject:"w".repeat(141)}, {message:"x".repeat(4001)}, {website:"bot"}, {to:"receiver@example.com"},
    {cc:"receiver@example.com"}, {replyTo:"test@example.com"}, {subject:"a\u202eb"}
  ]) assert.equal(app.post(body(change)).status, "invalid");
  assert.equal(app.post(body() + "&name=Again").status, "invalid");
  assert.equal(app.post(body(), {queryString:"extra=1"}).status, "invalid");
  assert.equal(app.post(body(), {postData:{type:"text/plain"}}).status, "invalid");
  assert.equal(app.post(body(), {postData:{type:"application/x-www-form-urlencoded",length:65537}}).status, "invalid");
  assert.equal(app.remaining, 100);
});

test("a lost response or double tap never re-sends, even if screening was enabled later", () => {
  const app = simulate();
  const first = app.post(body());
  Object.assign(app.properties, dot);
  assert.deepEqual(app.post(body({notice:"dot-v1"})), first);
  assert.equal(app.post(body({message:"Changed content"})).status, "invalid");
  assert.equal(app.remaining, 99);
  app.now += 24 * 3600000;
  assert.equal(app.post(body({id:id(1)})).status, "accepted");
  assert.equal(Object.keys(app.properties).filter(key => key.startsWith("contact.receipt.")).length, 1);
});

test("a stale notice or no consent always sends to Gmail alone", () => {
  const app = simulate(dot);
  for (const [n,notice] of ["gmail-v1","unknown",""].entries()) {
    const data = new URLSearchParams(body({id:id(n),notice}));
    if (!notice) {data.delete("notice"); data.delete("website");}
    assert.equal(app.post(data.toString()).status, "accepted");
  }
  assert.equal(app.remaining, 97);
});

test("consented screening is separate, has the same reference and no reply header", () => {
  const out = [];
  const app = simulate(dot, mail => out.push(mail));
  const response = app.post(body({notice:"dot-v1"}));
  assert.deepEqual(out.map(mail => mail.to), [app.properties.CONTACT_TO, dot.DOT_TO]);
  const copy = out[1];
  assert.ok(copy.body.includes(out[0].body));
  assert.ok(copy.subject.includes(response.receipt));
  for (const key of ["cc","bcc","replyTo"]) assert.equal(copy[key], undefined);
  assert.deepEqual(app.post(body({notice:"dot-v1"})),response);
  assert.equal(out.length, 2);
});

test("failed screening, bad settings and low quota do not lose the original", () => {
  let attempts = 0;
  const app = simulate(dot, mail => {
    attempts++;
    if (mail.to === dot.DOT_TO) throw new Error("simulated outage");
  });
  const request = body({notice:"dot-v1"});
  assert.equal(app.post(request).status,"accepted");
  assert.equal(app.post(request).status,"accepted");
  assert.equal(attempts,2);
  app.remaining = 1;
  assert.equal(app.post(body({notice:"dot-v1",id:id(1)})).status,"accepted");
  assert.equal(attempts,3);
  assert.equal(app.post(body({id:id(2)})).status,"unavailable");
  const badDot = simulate({...dot, DOT_TO:"bad"});
  assert.equal(badDot.post(request).status,"accepted");
  assert.equal(badDot.remaining,99);
});

test("concurrent, failed or unconfigured mail never claims success", () => {
  let fail = true;
  const app = simulate({}, () => {if (fail) throw new Error("private errors stay private");});
  app.locked = true;
  assert.deepEqual(app.post(body()),{status:"busy"});
  app.locked = false;
  assert.deepEqual(app.post(body()),{status:"unavailable"});
  assert.equal(app.locked,false);
  fail = false;
  assert.equal(app.post(body()).status,"accepted");
  const unconfigured = simulate({CONTACT_TO:""});
  assert.equal(unconfigured.post(body()).status,"unavailable");
  assert.equal(unconfigured.remaining,100);
});

test("sender and global limits reset on their own clocks", () => {
  const app = simulate();
  for (let n=0; n<3; n++) assert.equal(app.post(body({id:id(n)})).status,"accepted");
  assert.equal(app.post(body({id:id(4),email:visitor.email.toUpperCase()})).status,"limited");
  for (let n=5; n<8; n++) assert.equal(app.post(body({id:id(n),email:"another@example.com"})).status,"accepted");
  const extra = body({id:id(9),email:"new@example.com"});
  assert.equal(app.post(extra).status,"limited");
  app.now += 60000;
  assert.equal(app.post(extra).status,"accepted");
  assert.equal(app.post(body({id:id(4)})).status,"limited");
  app.now += 3600000;
  assert.equal(app.post(body({id:id(4)})).status,"accepted");
});
