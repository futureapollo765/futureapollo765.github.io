import test from "node:test";
import assert from "node:assert/strict";
import { mountProjectPull } from "../project-pull.js";

// Drive the actual listeners with a deterministic frame clock. Keep the same
// footer mounted between attempts so stale timers and gesture state surface.
function footer(t) {
  t.mock.timers.enable({ apis:["setTimeout", "Date"] });
  t.mock.method(performance, "now", () => Date.now());
  const tick = ms => {
    for (let left = ms; left > 0; left -= 16) t.mock.timers.tick(Math.min(left, 16));
  };
  const element = () => Object.assign(new EventTarget(), {
    style:{ setProperty() {} }, dataset:{},
    classList:Object.assign(new Set(), {
      contains(name) { return this.has(name); },
      remove(name) { this.delete(name); },
      toggle(name, enabled) { if (enabled) this.add(name); else this.delete(name); }
    }),
  });
  const home = element(), contact = element(), link = element(), arc = element();
  const document = element(), window = element();
  document.documentElement = element();
  document.querySelector = () => null;
  window.scrollTo = ({top}) => { globalThis.scrollY = top; window.dispatchEvent(new Event("scroll")); };
  let enters, opens = 0;
  const browser = {
    window, document, innerHeight:800, scrollY:1000, location:{hash:"#contact"},
    matchMedia:() => ({ matches:false }),
    requestAnimationFrame:cb => setTimeout(() => cb(performance.now()), 16),
    cancelAnimationFrame:id => clearTimeout(id),
    IntersectionObserver:class {
      constructor(cb) { enters = isIntersecting => cb([{isIntersecting}]); }
      observe(node) { assert.equal(node, link.parentElement); }
    }
  };
  Object.assign(globalThis, browser);
  t.after(() => { for (const key of Object.keys(browser)) delete globalThis[key]; });
  home.querySelector = () => link;
  link.parentElement = { getBoundingClientRect:() => ({bottom:1800 - scrollY}) };
  link.querySelector = () => arc;
  link.click = () => opens++;
  mountProjectPull(home, contact);
  enters(true);
  const emit = (node, type, props) =>
    node.dispatchEvent(Object.assign(new Event(type, {cancelable:true}), props));
  return {
    tick, enters, contact, window, document,
    progress:() => Math.round(100 - (arc.style.strokeDashoffset ?? 100)),
    ready:() => link.classList.contains("ready"),
    opens:() => opens,
    wheel:(deltaY, extra) => emit(document, "wheel", {deltaY, deltaX:0, ...extra}),
    touch:(phase, distance = 0, horizontal = 0) => emit(home, "touch" + phase, {
      touches:["end", "cancel"].includes(phase) ? [] :
        [{identifier:1, clientX:100 + horizontal, clientY:500 - distance}]
    })
  };
}

test("a wheel burst fills visibly before it arms, waits for the last sample and opens once", t => {
  const f = footer(t);
  for (let i = 0; i < 8; i++) f.wheel(600);
  for (let i = 0; i < 3; i++) {
    f.tick(64);
    assert.ok(f.progress() > i * 25 && f.progress() < 100);
    assert.equal(f.ready(), false);
  }
  f.tick(80);
  assert.ok(f.ready());
  f.wheel(1);
  f.tick(350);
  assert.equal(f.opens(), 0);
  f.tick(800);
  assert.equal(f.opens(), 1);
});

test("small edge movement keeps a pull, reversal passes through and immediate retries work", t => {
  const f = footer(t);
  for (let attempt = 0; attempt < 4; attempt++) {
    for (let i = 0; i < 5; i++) f.wheel(100);
    f.tick(260);
    f.window.scrollTo({ top:996 });
    assert.ok(f.ready());
    assert.ok(f.wheel(-60), "upward wheel events must remain available for the page");
    f.window.scrollTo({ top:1000 });
    f.wheel(24);
    f.tick(200);
    assert.equal(f.progress(), 5);
    f.window.dispatchEvent(new Event("keydown"));
  }
  f.tick(950);
  assert.equal(f.progress(), 0);
  assert.equal(f.opens(), 0);
});

test("arrival momentum cannot open Projects and a steady new wheel gesture still works", t => {
  const f = footer(t);
  f.window.scrollTo({ top:940 });
  f.wheel(200);
  f.window.scrollTo({ top:1000 });
  for (const delta of [195,180,158,130,105,82,76,53,40,28,21,13,8,8,6,4,3,2,1]) {
    f.wheel(delta);
    f.tick(16);
  }
  assert.equal(f.progress(), 0);
  f.wheel(48);
  f.tick(100);
  assert.equal(f.progress(), 10);
  f.enters(false);
  f.tick(650);
  assert.equal(f.progress(), 0);
  assert.equal(f.opens(), 0);
  assert.equal(f.document.documentElement.classList.contains("near-project-pull"), false);
});

test("native upward and sideways swipes remain free, reversing a captured pull scrolls back", t => {
  const f = footer(t);
  f.touch("start");
  assert.ok(f.touch("move", -40));
  f.touch("start");
  assert.ok(f.touch("move", 4, 45));
  f.touch("start");
  assert.equal(f.touch("move", 200), false);
  f.tick(320);
  assert.ok(f.ready());
  f.touch("move", 50);
  f.touch("move", -115);
  f.touch("end");
  f.tick(640);
  assert.equal(scrollY, 885);
  assert.equal(f.progress(), 0);
  assert.equal(f.opens(), 0);
});

test("touch release, cancel and re-grab never reuse a pending navigation", t => {
  const f = footer(t);
  for (const phase of ["end", "cancel"]) {
    f.touch("start");
    f.touch("move", 200);
    f.tick(48);
    f.touch(phase);
    f.touch("start");
    f.touch("move", 65);
    f.tick(200);
    assert.ok(f.progress() > 0 && f.progress() < 50);
    f.touch("end");
  }
  f.touch("start");
  f.touch("move", 190);
  f.tick(900);
  assert.equal(f.opens(), 0);
  f.touch("end");
  f.tick(900);
  assert.equal(f.opens(), 1);
});

test("focused fields, a pending send and a scroll away cannot activate the map", t => {
  const f = footer(t);
  const burst = () => { for (let i = 0; i < 6; i++) f.wheel(100); };
  f.document.activeElement = { matches:() => true };
  burst();
  f.tick(500);
  f.document.activeElement = null;
  f.contact.dataset.state = "sending";
  burst();
  f.touch("start");
  f.touch("move", 220);
  f.touch("end");
  f.tick(500);
  delete f.contact.dataset.state;
  assert.equal(f.progress(), 0);
  burst();
  f.tick(280);
  assert.ok(f.ready());
  f.window.scrollTo({ top:900 });
  f.tick(650);
  assert.equal(f.opens(), 0);
  assert.equal(f.progress(), 0);
});

test("a single large wheel event cannot skip the intermediate states", t => {
  const f = footer(t);
  for (const percentage of [20, 40, 60, 80, 100]) {
    f.wheel(960);
    f.tick(80);
    assert.equal(f.progress(), percentage);
    assert.equal(f.ready(), percentage === 100);
    assert.equal(f.opens(), 0);
  }
  f.window.dispatchEvent(new Event("blur"));
  f.tick(950);
  assert.equal(f.opens(), 0);
  assert.equal(f.progress(), 0);
});
