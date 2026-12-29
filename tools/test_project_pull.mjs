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
    wheel:(deltaY, extra) => emit(document, "wheel", {deltaY, deltaX:0, deltaMode:0, ...extra}),
    touch:(phase, distance = 0, horizontal = 0) => emit(home, "touch" + phase, {
      touches:["end", "cancel"].includes(phase) ? [] :
        [{identifier:1, clientX:100 + horizontal, clientY:500 - distance}]
    })
  };
}

test("a burst of discrete line-wheel ticks fills visibly, waits for release and opens once", t => {
  const f = footer(t);
  for (let i = 0; i < 8; i++) f.wheel(6, {deltaMode:1});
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
    for (let i = 0; i < 5; i++) { f.wheel(100); f.tick(60); }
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

test("one touch can reverse into the page and refill the ring on every return to the edge", t => {
  const f = footer(t);
  f.touch("start");
  for (const reverse of [0, -8, -115, -75]) {
    f.touch("move", 190);
    f.tick(250);
    assert.ok(f.ready());
    f.touch("move", reverse);
    f.tick(160);
    assert.equal(f.progress(), 0);
    assert.equal(scrollY, 1000 + reverse);
    f.touch("move", reverse / 2);
    f.tick(80);
    assert.equal(f.progress(), 0);
    f.touch("move", 88);
    f.tick(130);
    assert.equal(scrollY, 1000);
    assert.equal(f.progress(), 50);
    assert.equal(f.opens(), 0);
  }
  f.touch("move", 190);
  f.tick(750);
  assert.ok(f.ready());
  assert.equal(f.opens(), 0);
  f.touch("end");
  f.tick(600);
  assert.equal(f.opens(), 1);
});

test("release away from the edge or after a partial refill never opens Projects", t => {
  const f = footer(t);
  for (const last of [-70, 0, 85]) {
    f.window.scrollTo({top:1000});
    f.touch("start");
    f.touch("move", 210);
    f.tick(280);
    f.touch("move", -100);
    f.touch("move", last);
    f.touch("end");
    f.tick(780);
    assert.equal(f.opens(), 0);
    assert.equal(f.progress(), 0);
    assert.equal(scrollY, 1000 + Math.min(0, last));
  }
});

test("a long reversal keeps the same finger in control past the footer observer", t => {
  const f = footer(t);
  f.touch("start");
  f.touch("move", 110);
  f.touch("move", -760);
  f.enters(false);
  f.tick(160);
  assert.equal(scrollY, 240);
  assert.equal(f.progress(), 0);
  f.touch("move", -20);
  assert.equal(scrollY, 980);
  f.enters(true);
  f.touch("move", 88);
  f.tick(160);
  assert.equal(f.progress(), 50);
  f.touch("cancel");
  f.tick(750);
  assert.equal(f.opens(), 0);
  assert.equal(f.progress(), 0);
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
  const burst = () => { for (let i = 0; i < 6; i++) { f.wheel(100); f.tick(60); } };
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

test("batched pixel input and a short swipe with momentum stay partial", t => {
  const f = footer(t);
  for (let i = 0; i < 20; i++) f.wheel(180);
  f.tick(300);
  assert.ok(f.progress() > 0 && f.progress() <= 20);
  f.tick(650);
  assert.equal(f.progress(), 0);
  for (const delta of [2, 7, 15, 40, 86, 133, 170]) {
    f.wheel(delta);
    f.tick(8);
  }
  for (let i = 0; i < 75; i++) {
    f.wheel(Math.round(190 * .93 ** i));
    f.tick(8);
  }
  assert.ok(f.progress() > 0 && f.progress() < 45, "momentum should not finish a swipe");
  assert.equal(f.ready(), false);
  f.tick(950);
  assert.equal(f.progress(), 0);
  assert.equal(f.opens(), 0);
});

test("uneven momentum packets cannot arm a short flick, but another swipe can finish it", t => {
  const f = footer(t);
  for (const delta of [1, 4, 14, 38, 70, 110, 150]) {
    f.wheel(delta);
    f.tick(8);
  }
  // Alternating large and small samples hide an overall drop in speed.
  for (let i = 0; i < 80; i++) {
    f.wheel(Math.round(185 * Math.exp(-i * 8 / 170) * (i % 2 ? 1.13 : .87)));
    f.tick(8);
  }
  assert.ok(f.progress() > 0 && f.progress() < 65);
  assert.equal(f.ready(), false);
  for (let i = 0; i < 60; i++) { f.wheel(16); f.tick(8); }
  assert.ok(f.ready());
  f.tick(210);
  assert.equal(f.opens(), 0);
  f.tick(280);
  assert.equal(f.opens(), 1);
});

test("a low-frequency trackpad tail can outlast the fill time without completing a flick", t => {
  const f = footer(t);
  for (const delta of [1, 4, 9, 14, 25, 40, 76]) {
    f.wheel(delta);
    f.tick(17);
  }
  for (let i = 0; i < 50; i++) {
    f.wheel(Math.round(185 * Math.exp(-i * 8 / 170) * (i % 2 ? .87 : 1.13)));
    f.tick(17);
  }
  assert.ok(f.progress() > 0 && f.progress() < 90);
  f.tick(950);
  assert.equal(f.progress(), 0);
  assert.equal(f.opens(), 0);
});

test("continuous swipes respect elapsed time across input rates, then wait for release", t => {
  const f = footer(t);
  for (const interval of [4, 8, 16, 32]) {
    for (let i = 0; i < 256; i += interval) {
      f.wheel(3 * interval);
      f.tick(interval);
    }
    const mid = f.progress();
    assert.ok(mid >= 35 && mid <= 72, `${interval}ms input reached ${mid}%`);
    assert.equal(f.ready(), false);
    assert.ok(f.wheel(-1));
    f.tick(700);
    assert.equal(f.opens(), 0);
  }
  for (let i = 0; i < 90; i++) { f.wheel(14); f.tick(8); }
  assert.ok(f.ready());
  f.tick(320);
  assert.equal(f.opens(), 0);
  f.tick(120);
  assert.equal(f.opens(), 1);
});
