import test from "node:test";
import assert from "node:assert/strict";
import { projects, findProject, latestProject } from "../project-data.js";
import { cardSpread, stackPose, settleCard, dragPosition, releaseCard, releaseWheel } from "../stack-motion.js";

test("the map presents each series once and every edition points to its own upload", () => {
  for (const latest of projects.filter(project => project.group)) {
    assert.equal(latestProject(latest), latest);
    const ids = latest.group.versions.map(version => version.id);
    assert.equal(ids[0], latest.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      const item = findProject(id);
      assert.equal(latestProject(item), latest);
      assert.equal(projects.includes(item), item === latest);
      assert.equal(item.thumbnail.split("?")[0], "./assets/projects/" + id + ".png");
      assert.equal(item.url, "https://scratch.mit.edu/projects/" + id + "/");
      assert.equal(item.embed, "https://turbowarp.org/" + id + "/embed?hqpen");
    }
  }
});

test("the fan eases at both ends and each cover returns along its opening path", () => {
  assert.ok(cardSpread(.25, 0) < .12);
  assert.ok(cardSpread(.75, 0) > .88);
  assert.ok(cardSpread(.4, 2) < cardSpread(.4, 1));
  for (const distance of [0, 1, 2, 4, 10]) {
    const samples = Array.from({length: 121}, (_, i) => cardSpread(i / 120, distance));
    assert.equal(samples[0], 0);
    assert.equal(samples.at(-1), 1);
    for (let i = 1; i < samples.length; i++) {
      assert.ok(samples[i] >= samples[i - 1]);
      assert.equal(samples[i], cardSpread(i / 120, -distance));
    }
  }
});

test("a focused cover keeps its left tilt and the previous covers slide clear at full scale", () => {
  for (const portrait of [false, true]) {
    const front = stackPose(0, portrait);
    const previous = stackPose(-1, portrait);
    const next = stackPose(1, portrait);
    assert.ok(previous.x < -1 && next.x > 0 && next.y > 0);
    assert.ok(next.z < 0);
    assert.equal(previous.ry + 5, front.ry);
    for (let d = -6; d <= 6; d += .125) {
      const pose = stackPose(d, portrait);
      assert.ok(pose.ry < 0 && pose.ry > -90);
      if (d < 0) assert.equal(pose.z, front.z);
      assert.ok(stackPose(d + .01, portrait).x > pose.x);
    }
  }
});

test("retargeting a moving cover settles consistently at different refresh rates", () => {
  for (const hz of [30, 60, 90, 120]) {
    let state = {position: 0, velocity: 0};
    const step = target => { state = settleCard(state.position, state.velocity, target, 1 / hz); };
    for (let i = 0; i < hz / 10; i++) step(12);
    assert.ok(state.position > 2 && state.position < 12);
    for (let i = 0; i < hz; i++) step(2);
    assert.deepEqual(state, {position: 2, velocity: 0});
  }
});

test("dragging past an end resists and releasing always chooses a valid card", () => {
  for (const last of [0, 1, 21, 69]) {
    assert.ok(dragPosition(-2, last) >= -.18);
    assert.ok(dragPosition(last + 2, last) <= last + .18);
    assert.equal(releaseCard(-.18, -100, last), 0);
    assert.equal(releaseCard(last + .18, 100, last), last);
    assert.equal(dragPosition(last / 2, last), last / 2);
  }
  assert.equal(releaseCard(1.35, 0, 21), 1);
  assert.equal(releaseCard(1.35, 5, 21), 2);
});

test("short wheel steps advance once, while small corrections and reversals stay put", () => {
  assert.equal(releaseWheel(4, 4 + 40 / 110), 5);
  assert.equal(releaseWheel(4, 4 - 40 / 110), 3);
  assert.equal(releaseWheel(4, 4 + 12 / 110), 4);
  assert.equal(releaseWheel(4, 4), 4);
  assert.equal(releaseWheel(4, 7.25), 7);
});
