// When the app is live, paste its App Store link between the quotes.
// Every "Coming soon" label on the page then becomes a download button.
const APP_STORE_URL = "";
// A clip of your face and the game together, e.g. "media/eyes.mp4".
// The "Watch it played by eye" section stays hidden until this is set.
const PLAYER_VIDEO = "";

if (APP_STORE_URL) {
  document.querySelectorAll("[data-store]").forEach((label) => {
    const link = document.createElement("a");
    link.className = "store";
    link.href = APP_STORE_URL;
    link.textContent = "Get it on the App Store";
    label.replaceWith(link);
  });
}

if (PLAYER_VIDEO) {
  document.getElementById("player-video").src = PLAYER_VIDEO;
  document.getElementById("watch").hidden = false;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Sections rise in as they are reached ----------
if (!calm && "IntersectionObserver" in window) {
  const parts = document.querySelectorAll(
    ".showcase h2, .lineup, .controls h2, .move > *, .ships h2, .fleet li, .parts > *, .privacy > *, .missions-words > *, .shots > *, .questions h2, details, .close > *"
  );
  const seen = new IntersectionObserver((entries) => {
    let order = 0;
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.style.setProperty("--d", order++ * 70 + "ms");
      entry.target.classList.add("in");
      seen.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -6% 0px" });
  parts.forEach((part) => {
    // .tilt and friends animate inside their own box, so rising never clashes with them
    if (part.classList.contains("tilt")) return;
    part.classList.add("rise");
    seen.observe(part);
  });
  document.documentElement.classList.add("js");
}

// ---------- Gameplay footage plays only while it can be seen ----------
const footage = document.querySelector("video[data-loop]");
if (calm) {
  footage.controls = true;
} else if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) footage.play().catch(() => {}); else footage.pause();
  }, { threshold: .25 }).observe(footage);
}

// ---------- The eye: a small playable version of the game ----------
(() => {
  const eye = document.getElementById("eye");
  const canvas = document.getElementById("game");
  const c = canvas.getContext("2d");
  const scoreLabel = document.getElementById("score");
  const pauseButton = document.getElementById("pause");
  const CYAN = "#00f0ff", RED = "#ff1f2d", INK = "#f4f8fb";

  if (matchMedia("(pointer: coarse)").matches) {
    document.getElementById("hint").textContent =
      "Try it: tap inside the eye to fly there and blink. The real game uses your eyes.";
  }

  let W = 0, H = 0, unit = 1;
  let shipY = .5, targetY = .5;      // 0 = top of the eye, 1 = bottom
  let lid = 1, blinking = 0;         // lid: 1 open, 0 shut
  let hits = 0, playing = false, paused = calm, visible = true, last = 0;
  let spawnIn = 0, autoBlink = 1.4, travelled = 0;
  let glitches = [], shots = [], sparks = [];

  // Same numbers every visit, so the sky and city never jump
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 90 }, () => ({ x: rand(), y: rand(), r: rand() * 1.5 + .5, s: rand() * .03 + .008 }));
  const towers = Array.from({ length: 16 }, (_, i) => ({
    x: i / 16 + rand() * .02, w: .035 + rand() * .03, h: .1 + rand() * .24,
    lights: Array.from({ length: 14 }, () => [rand(), rand(), rand() > .75]),
  }));

  const shipX = () => W * .24;
  // The opening is an almond, so keep the ship where it can be seen
  const laneTop = () => H * .27, laneSpan = () => H * .46;
  const toY = (lane) => laneTop() + lane * laneSpan();

  function size() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    W = eye.clientWidth; H = eye.clientHeight;
    canvas.width = W * ratio; canvas.height = H * ratio;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    unit = Math.max(.6, Math.min(1.5, H / 420));
    draw();
  }

  function blink() {
    if (blinking > 0) return;
    blinking = .26;
    shots.push({ x: shipX() + 44 * unit, y: toY(shipY) });
  }

  function step(dt) {
    travelled += dt;
    stars.forEach((s) => { s.x -= s.s * dt * 2; if (s.x < 0) s.x += 1; });

    if (!playing) {            // nobody has touched it yet: it plays itself
      const next = glitches.filter((g) => g.x > shipX() + 60).sort((a, b) => a.x - b.x)[0];
      if (next) targetY = next.lane;
      autoBlink -= dt;
      if (autoBlink <= 0 && next && Math.abs(shipY - next.lane) < .06 && next.x < W * .85) { blink(); autoBlink = 2.4; }
    }
    shipY += (targetY - shipY) * Math.min(1, dt * 9);

    if (blinking > 0) blinking = Math.max(0, blinking - dt);
    const t = blinking / .26;                      // 1 -> 0 over one blink
    lid = blinking > 0 ? Math.abs(t * 2 - 1) : 1;

    spawnIn -= dt;
    if (spawnIn <= 0) {
      glitches.push({ x: W + 40, lane: .08 + Math.random() * .84, spin: Math.random() * 6 });
      spawnIn = 1.5 + Math.random() * .8;
    }
    const speed = Math.max(120, W * .17);
    glitches.forEach((g) => { g.x -= speed * dt; g.spin += dt * 1.1; });
    shots.forEach((s) => { s.x += Math.max(900, W * 1.3) * dt; });
    shots.forEach((s) => glitches.forEach((g) => {
      if (g.dead || s.dead) return;
      if (Math.abs(s.x - g.x) < 40 * unit && Math.abs(s.y - toY(g.lane)) < 36 * unit) {
        g.dead = s.dead = true;
        if (playing) { hits++; scoreLabel.textContent = hits + (hits === 1 ? " hit" : " hits"); }
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * 6.3, v = 60 + Math.random() * 240;
          sparks.push({ x: g.x, y: toY(g.lane), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .6 });
        }
      }
    }));
    sparks.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    glitches = glitches.filter((g) => !g.dead && g.x > -50);
    shots = shots.filter((s) => !s.dead && s.x < W + 80);
    sparks = sparks.filter((p) => p.life > 0);
  }

  function almond(open) {
    const pad = 6, mid = H / 2, reach = (H - pad * 2) * open;
    c.beginPath();
    c.moveTo(pad, mid);
    c.bezierCurveTo(W * .26, mid - reach * .66, W * .74, mid - reach * .66, W - pad, mid);
    c.bezierCurveTo(W * .74, mid + reach * .66, W * .26, mid + reach * .66, pad, mid);
    c.closePath();
  }

  function draw() {
    c.clearRect(0, 0, W, H);
    c.save();
    almond(Math.max(lid, .012));
    c.fillStyle = "#000"; c.fill();
    c.clip();

    c.fillStyle = INK;
    stars.forEach((s) => { c.globalAlpha = .25 + s.r * .25; c.fillRect(s.x * W, s.y * H, s.r * 1.6, s.r * 1.6); });
    c.globalAlpha = 1;

    const ground = H * .8;
    towers.forEach((t) => {
      const span = 1.12, x = (((t.x - travelled * .012) % span) + span) % span * W - W * .06;
      const w = t.w * W, h = t.h * H;
      c.fillStyle = "#0a1020"; c.fillRect(x, ground - h, w, h);
      t.lights.forEach(([lx, ly, warm]) => {
        c.fillStyle = warm ? "#8a7434" : "#0d6d92";
        c.fillRect(x + 4 + lx * (w - 12), ground - h + 8 + ly * (h - 16), 4, 5);
      });
    });
    c.fillStyle = "#03040a"; c.fillRect(0, ground, W, H - ground);
    c.strokeStyle = "#0b6f86"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, ground); c.lineTo(W, ground); c.stroke();
    c.strokeStyle = "#123a52"; c.lineWidth = 1;
    c.beginPath();
    for (let i = -14; i <= 14; i++) { c.moveTo(W / 2 + i * W * .045, ground); c.lineTo(W / 2 + i * W * .16, H); }
    for (let i = 1; i < 6; i++) { const y = ground + (H - ground) * (i / 6) ** 1.7; c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();

    glitches.forEach((g) => {
      const r = 30 * unit;
      c.save(); c.translate(g.x, toY(g.lane)); c.rotate(Math.PI / 4 + Math.sin(g.spin) * .2);
      c.fillStyle = "#3a0208"; c.fillRect(-r, -r, r * 2, r * 2);
      c.strokeStyle = RED; c.lineWidth = 7 * unit; c.strokeRect(-r, -r, r * 2, r * 2);
      c.lineWidth = 3 * unit; c.strokeRect(-r * .42, -r * .42, r * .84, r * .84);
      c.restore();
    });

    c.fillStyle = CYAN;
    shots.forEach((s) => c.fillRect(s.x - 70 * unit, s.y - 3 * unit, 100 * unit, 6 * unit));
    c.fillStyle = RED;
    sparks.forEach((p) => { c.globalAlpha = Math.max(0, p.life / .6); c.fillRect(p.x - 3, p.y - 3, 7 * unit, 7 * unit); });
    c.globalAlpha = 1;

    const y = toY(shipY);
    c.save(); c.translate(shipX(), y); c.rotate(Math.max(-.35, Math.min(.35, (targetY - shipY) * 1.3))); c.scale(unit, unit);
    c.fillStyle = "#0b5f78"; c.fillRect(-190 - Math.sin(travelled * 20) * 12, -2, 160, 4);
    c.beginPath(); c.moveTo(46, 0); c.lineTo(-38, -27); c.lineTo(-30, -9); c.lineTo(-44, 0); c.lineTo(-30, 9); c.lineTo(-38, 27); c.closePath();
    c.fillStyle = "#06566b"; c.fill();
    c.strokeStyle = CYAN; c.lineWidth = 4; c.lineJoin = "round"; c.stroke();
    c.fillStyle = INK; c.fillRect(-40, -2.5, 84, 5);
    c.restore();
    c.restore();

    almond(Math.max(lid, .012));
    c.strokeStyle = CYAN; c.lineWidth = Math.max(5, 8 * unit); c.lineJoin = "round"; c.stroke();
  }

  function frame(now) {
    const dt = Math.min(.04, (now - last) / 1000 || 0);
    last = now;
    if (!paused && visible) { step(dt); draw(); }
    requestAnimationFrame(frame);
  }

  function setPaused(value) {
    paused = value;
    pauseButton.textContent = paused ? "Play demo" : "Pause demo";
  }
  function takeOver() {
    playing = true;
    if (paused) setPaused(false);
  }
  function aim(event) {
    const y = event.clientY - eye.getBoundingClientRect().top;
    targetY = Math.max(0, Math.min(1, (y - laneTop()) / laneSpan()));
  }

  eye.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" && !paused) { playing = true; aim(e); } });
  eye.addEventListener("click", (e) => {
    takeOver(); aim(e);
    if (matchMedia("(pointer: coarse)").matches) shipY = targetY;   // a tap is both the look and the blink
    blink();
  });
  eye.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault(); takeOver();
      targetY = Math.max(0, Math.min(1, targetY + (e.key === "ArrowUp" ? -.12 : .12)));
    } else if (e.key === " ") {
      e.preventDefault(); takeOver(); blink();
    }
  });
  pauseButton.addEventListener("click", () => setPaused(!paused));

  new ResizeObserver(size).observe(eye);
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(eye);
  size();
  glitches = [{ x: W * .62, lane: .3, spin: 0 }, { x: W * .84, lane: .7, spin: 2 }];
  draw();
  setPaused(paused);
  requestAnimationFrame(frame);
})();
