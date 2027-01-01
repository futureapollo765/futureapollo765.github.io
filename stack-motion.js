// One continuous card position drives wheel, keyboard, drag and the ruler.
// Distances are relative to the actual 4:3 cover, independent of pixel density.
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

// Delay each successive cover, then use the same reversible quintic curve
// on both trips. Velocity and acceleration are zero at both endpoints.
export function cardSpread(progress, distance) {
  const delay = Math.min(.32, Math.abs(distance) * .052);
  const t = clamp((progress - delay) / (1 - delay), 0, 1);
  return t * t * t * (10 + t * (6 * t - 15));
}

// The rear cards recede diagonally. Earlier cards move aside at full
// size on the leading plane. Near the front, turn just a few degrees
// towards the viewer without losing the deck's left-facing angle.
export const spacing = .34;
export function stackPose(offset, vertical) {
  const future = Math.max(0, offset);
  const past = Math.max(0, -offset);
  const spread = 1 - Math.exp(-future * (vertical ? .215 : .15));
  const left = (vertical ? 1.18 : 1.04) * Math.min(past, 1) + spacing * Math.max(0, past - 1);
  const focus = Math.max(0, 1 - Math.abs(offset) / .85);
  const turn = 5 * focus * focus * (3 - 2 * focus);
  if (vertical) {
    return {
      x: .14 * spread - left,
      y: 1.3 * spread,
      z: -.25 * future,
      rx: -14 * spread,
      ry: -31 - 5 * spread + turn,
      rz: -3 + 9 * spread,
    };
  }
  return {
    x: 2.55 * spread - left,
    y: .72 * spread,
    z: -.24 * future,
    rx: 4 - 13 * spread,
    ry: -32 - 23 * spread + turn,
    rz: -6 + 17 * spread,
  };
}

// Analytical critically damped spring. Retarget while moving without queuing
// steps or starting a second animation from the previous destination.
export function settleCard(position, velocity, target, seconds) {
  const rate = 20;
  const displacement = position - target;
  const slope = velocity + rate * displacement;
  const decay = Math.exp(-rate * seconds);
  const remaining = (displacement + slope * seconds) * decay;
  const speed = (velocity - rate * slope * seconds) * decay;
  return Math.abs(remaining) < .0005 && Math.abs(speed) < .01
    ? { position: target, velocity: 0 }
    : { position: target + remaining, velocity: speed };
}

export function dragPosition(raw, last) {
  const edge = clamp(raw, 0, last);
  return edge + .18 * Math.tanh((raw - edge) / .7);
}

export function releaseCard(position, speed, last) {
  const travel = clamp(speed * .16, -5, 5);
  return clamp(Math.round(position + travel), 0, last);
}

// One wheel notch can be as small as 40 CSS pixels. Give a short gesture
// one detent, but let small trackpad corrections cancel before it settles.
export function releaseWheel(start, target) {
  const delta = target - start;
  return Math.abs(delta) >= .32 && Math.abs(delta) <= .5
    ? start + Math.sign(delta)
    : Math.round(target);
}
