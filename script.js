(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Header border on scroll ------------------------------------------ */
  const top = document.querySelector(".top");
  const onScroll = () => top.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Hero router -------------------------------------------------------- */
  const svg = document.getElementById("routerSvg");
  const layer = document.getElementById("packets");
  const countEl = document.getElementById("msgCount");
  const pauseBtn = document.getElementById("pauseBtn");
  const core = svg.querySelector(".node.core");
  const P = id => document.getElementById(id);
  const sources = ["p-wa", "p-tg", "p-tw"].map(P);
  const bus = P("p-bus");
  const sinks = [P("p-ag"), P("p-ai")];
  const PER_SECOND = 186000 / 86400; // ChatCC daily average

  let running = !reduceMotion;
  let elapsed = 0;          // seconds of "live" time counted
  let last = performance.now();
  let spawnAcc = 0;
  const packets = [];
  const NS = "http://www.w3.org/2000/svg";

  function spawn() {
    const route = [sources[Math.floor(Math.random() * 3)], bus, sinks[Math.random() < 0.62 ? 0 : 1]];
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", "5");
    dot.setAttribute("class", "pkt-flight");
    layer.appendChild(dot);
    packets.push({ dot, route, leg: 0, dist: 0, speed: 150 + Math.random() * 60 });
  }

  function pulseCore() {
    core.classList.add("pulse");
    clearTimeout(pulseCore.t);
    pulseCore.t = setTimeout(() => core.classList.remove("pulse"), 140);
  }

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (running) {
      elapsed += dt;
      countEl.textContent = Math.floor(elapsed * PER_SECOND).toLocaleString("en-US");
      spawnAcc += dt;
      if (spawnAcc > 0.34) { spawnAcc = 0; spawn(); }

      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        const path = p.route[p.leg];
        const len = path.getTotalLength();
        p.dist += p.speed * dt;
        if (p.dist >= len) {
          p.leg += 1;
          p.dist = 0;
          if (p.leg === 2) pulseCore();
          if (p.leg === 2) p.dot.setAttribute("class", "pkt-done");
          if (p.leg >= p.route.length) { p.dot.remove(); packets.splice(i, 1); continue; }
        }
        const pt = p.route[p.leg].getPointAtLength(p.dist);
        p.dot.setAttribute("cx", pt.x.toFixed(1));
        p.dot.setAttribute("cy", pt.y.toFixed(1));
      }
    }
    requestAnimationFrame(frame);
  }

  function setRunning(state) {
    running = state;
    pauseBtn.textContent = running ? "Pause" : "Play";
    pauseBtn.setAttribute("aria-pressed", String(!running));
  }
  pauseBtn.addEventListener("click", () => setRunning(!running));
  document.addEventListener("visibilitychange", () => { last = performance.now(); });
  setRunning(running);
  if (reduceMotion) countEl.textContent = "0";
  requestAnimationFrame(frame);

  /* Race condition demo ----------------------------------------------- */
  const toggle = document.getElementById("lockToggle");
  const replay = document.getElementById("replayBtn");
  const cbA = document.getElementById("cbA");
  const cbB = document.getElementById("cbB");
  const statusEl = document.getElementById("recordStatus");
  const versionEl = document.getElementById("recordVersion");
  const record = statusEl.parentElement;
  const log = document.getElementById("raceLog");
  const wait = ms => new Promise(r => setTimeout(r, reduceMotion ? Math.min(ms, 120) : ms));

  function line(text, cls) {
    const span = document.createElement("span");
    if (cls) span.className = cls;
    span.textContent = text + "\n";
    log.appendChild(span);
  }
  function setRecord(status, version, state) {
    statusEl.textContent = status;
    statusEl.dataset.state = state || status;
    versionEl.textContent = "version " + version;
    record.classList.remove("flash"); void record.offsetWidth; record.classList.add("flash");
  }
  function travel(chip, ms) {
    const track = chip.parentElement;
    const d = track.clientWidth - chip.offsetWidth - 10;
    chip.classList.add("moving");
    chip.style.transition = reduceMotion ? "none" : `transform ${ms}ms cubic-bezier(.5,0,.3,1)`;
    chip.style.transform = `translateX(${d}px)`;
  }
  function resetChips() {
    for (const c of [cbA, cbB]) {
      c.style.transition = "none";
      c.style.transform = "translateX(0)";
      c.className = "cb";
    }
  }

  async function run() {
    const locking = toggle.checked;
    replay.disabled = true; toggle.disabled = true;
    resetChips();
    log.textContent = "";
    setRecord("sent", 1, "sent");
    line(`[twilio] SM-4821 sent. Callbacks fired: delivered(v2), read(v3)`, "l-flight");
    await wait(350);

    // read (v3) is faster over the network and lands first
    travel(cbB, 700); travel(cbA, 1300);
    line(`[thread-B] read(v3) received`);
    await wait(750);

    if (locking) {
      line(`[redis] SM-4821 state=sent v1 → read v3 accepted`, "l-ok");
      line(`[mysql] UPDATE … SET status='read', version=3 WHERE version=1  ✓`, "l-ok");
    } else {
      line(`[mysql] UPDATE … SET status='read'`, "l-ok");
    }
    cbB.classList.add("ok");
    setRecord("read", 3, "read");
    await wait(250);
    line(`[thread-A] delivered(v2) received`);
    await wait(380);

    if (locking) {
      line(`[redis] current v3 > incoming v2 → stale callback rejected, no DB write`, "l-ok");
      cbA.classList.add("rejected");
      await wait(200);
      line(`Result: status stays "read". One write, no lock contention.`, "l-ok");
    } else {
      line(`[mysql] UPDATE … SET status='delivered'   (no version check)`, "l-bad");
      cbA.classList.add("stale");
      setRecord("delivered", 3, "wrong");
      await wait(200);
      line(`Result: status went backwards. The agent sees "delivered" for a read message.`, "l-bad");
    }
    replay.disabled = false; toggle.disabled = false;
  }

  replay.addEventListener("click", run);
  toggle.addEventListener("change", run);

  /* Timeline expanders ------------------------------------------------- */
  document.querySelectorAll(".more").forEach(btn => {
    btn.addEventListener("click", () => {
      const panel = document.getElementById(btn.getAttribute("aria-controls"));
      const open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      btn.lastChild.textContent = open ? "Show details" : "Hide details";
      panel.hidden = open;
    });
  });

  /* Stack tabs --------------------------------------------------------- */
  const tabs = [...document.querySelectorAll('.stack [role="tab"]')];
  function select(tab) {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", e => {
      let j = null;
      if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
      if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") j = 0;
      if (e.key === "End") j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); tabs[j].focus(); select(tabs[j]); }
    });
  });

  /* Copy email --------------------------------------------------------- */
  const copyBtn = document.getElementById("copyEmail");
  const toast = document.getElementById("toast");
  copyBtn.addEventListener("click", async () => {
    const email = copyBtn.dataset.email;
    try {
      await navigator.clipboard.writeText(email);
      toast.textContent = "Email address copied.";
    } catch {
      toast.textContent = "Couldn't copy automatically. The address is " + email + ".";
    }
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (toast.textContent = ""), 3500);
  });
})();
