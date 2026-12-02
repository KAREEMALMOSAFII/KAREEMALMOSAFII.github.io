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

(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;

  /* Theme -------------------------------------------------------------- */
  const themeBtn = document.getElementById("themeBtn");
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  function applyTheme(t) {
    root.dataset.theme = t;
    themeBtn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
    metaTheme.setAttribute("content", t === "dark" ? "#0B1320" : "#F2F4F7");
  }
  function toggleTheme() {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem("theme", next); } catch (e) {}
  }
  applyTheme(root.dataset.theme || "light");
  themeBtn.addEventListener("click", toggleTheme);

  /* Scroll progress ---------------------------------------------------- */
  const bar = document.getElementById("progressBar");
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(window.scrollY / max, 1) : 0})`;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  /* Message journey ---------------------------------------------------- */
  const steps = [
    { t: "A customer replies", x: "A customer replies on WhatsApp, Telegram or SMS. The provider calls ChatCC's webhook with the message and its metadata.", k: "WhatsApp · Telegram · Twilio Messaging API · webhooks" },
    { t: "Published to Kafka", x: "The webhook publishes an event and returns straight away. Work happens off the request thread, so a burst of traffic queues up instead of timing out.", k: "Kafka · RabbitMQ · Spring Boot" },
    { t: "Routed to a conversation", x: "Consumers pick events up in parallel and route each message to the right conversation and agent.", k: "Event-driven consumers · multithreading" },
    { t: "State is checked and saved", x: "Redis holds each message's live state for fast checks. MySQL keeps the record, with a version number so stale updates can't overwrite newer ones.", k: "Redis · MySQL · optimistic locking" },
    { t: "On the agent's screen", x: "A WebSocket push puts the message on the agent's screen the moment it's saved. No refresh, no polling.", k: "WebSockets · real-time agent UI" },
    { t: "The AI replies", x: "When the AI responder handles a conversation, its reply goes back out through Twilio, and the next status callbacks start the cycle again.", k: "AI responder · Twilio · Node.js serverless functions" },
  ];
  const jBtns = [...document.querySelectorAll(".j-steps button")];
  const jList = document.querySelector(".j-steps");
  const jNum = document.getElementById("jNum");
  const jTitle = document.getElementById("jTitle");
  const jText = document.getElementById("jText");
  const jTech = document.getElementById("jTech");
  const jPrev = document.getElementById("jPrev");
  const jNext = document.getElementById("jNext");
  let cur = 0;
  function show(i) {
    cur = Math.max(0, Math.min(steps.length - 1, i));
    const s = steps[cur];
    jNum.textContent = cur + 1;
    jTitle.textContent = s.t;
    jText.textContent = s.x;
    jTech.textContent = s.k;
    jList.style.setProperty("--j", cur);
    jBtns.forEach((b, n) => {
      b.classList.toggle("done", n < cur);
      if (n === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      b.setAttribute("aria-label", `Step ${n + 1}: ${steps[n].t}`);
    });
    jPrev.disabled = cur === 0;
    jNext.textContent = cur === steps.length - 1 ? "Start again" : "Next step";
  }
  jBtns.forEach(b => b.addEventListener("click", () => show(+b.dataset.step)));
  jPrev.addEventListener("click", () => show(cur - 1));
  jNext.addEventListener("click", () => show(cur === steps.length - 1 ? 0 : cur + 1));
  show(0);

  /* Before / after ----------------------------------------------------- */
  const ba = document.getElementById("ba");
  const baRange = document.getElementById("baRange");
  const setPos = v => ba.style.setProperty("--pos", v + "%");
  baRange.addEventListener("input", () => setPos(baRange.value));
  if (!reduceMotion) {
    // one hint sweep the first time the slider scrolls into view
    const io = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      let t0 = null;
      const sweep = now => {
        if (t0 === null) t0 = now;
        const p = Math.min((now - t0) / 1400, 1);
        const v = 50 + Math.sin(p * Math.PI * 2) * 22;
        setPos(v); baRange.value = v;
        if (p < 1) requestAnimationFrame(sweep);
      };
      requestAnimationFrame(sweep);
    }, { threshold: 0.6 });
    io.observe(ba);
  }

  /* Project filters ---------------------------------------------------- */
  const fBtns = [...document.querySelectorAll(".filters button")];
  const items = [...document.querySelectorAll(".projects li")];
  fBtns.forEach(b => b.addEventListener("click", () => {
    fBtns.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    const f = b.dataset.filter;
    items.forEach(li => { li.hidden = f !== "all" && !li.dataset.tags.split(" ").includes(f); });
  }));

  /* Jump palette ------------------------------------------------------- */
  const dlg = document.getElementById("palette");
  const input = document.getElementById("palInput");
  const list = document.getElementById("palList");
  const goto = id => () => document.getElementById(id).scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  const actions = [
    { label: "ChatCC", hint: "Section", run: goto("chatcc") },
    { label: "Race condition demo", hint: "Section", run: goto("chatcc") },
    { label: "Message journey", hint: "Section", run: goto("journey") },
    { label: "Experience", hint: "Section", run: goto("experience") },
    { label: "How my team ships", hint: "Section", run: goto("workflow") },
    { label: "Ventures: SouraPost and Erteqa", hint: "Section", run: goto("ventures") },
    { label: "Public projects", hint: "Section", run: goto("projects") },
    { label: "Stack", hint: "Section", run: goto("stack") },
    { label: "Recognition and education", hint: "Section", run: goto("recognition") },
    { label: "Contact", hint: "Section", run: goto("contact") },
    { label: "Switch theme", hint: "Action", run: toggleTheme },
    { label: "Copy email address", hint: "Action", run: () => document.getElementById("copyEmail").click() },
    { label: "Open GitHub", hint: "Link", run: () => window.open("https://github.com/KAREEMALMOSAFII", "_blank", "noopener") },
    { label: "Open LinkedIn", hint: "Link", run: () => window.open("https://www.linkedin.com/in/kareem-almosafi-72b1b3310", "_blank", "noopener") },
  ];
  let shown = [], sel = 0;
  function render() {
    const q = input.value.trim().toLowerCase();
    shown = actions.filter(a => a.label.toLowerCase().includes(q));
    sel = Math.min(sel, Math.max(shown.length - 1, 0));
    list.innerHTML = "";
    if (!shown.length) {
      const li = document.createElement("li");
      li.className = "pal-empty";
      li.textContent = "Nothing matches. Try “projects” or “theme”.";
      list.appendChild(li);
      input.removeAttribute("aria-activedescendant");
      return;
    }
    shown.forEach((a, i) => {
      const li = document.createElement("li");
      li.id = "pal-" + i;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === sel));
      li.innerHTML = `<span></span><small></small>`;
      li.firstChild.textContent = a.label;
      li.lastChild.textContent = a.hint;
      li.addEventListener("mousemove", () => { if (sel !== i) { sel = i; render(); } });
      li.addEventListener("click", () => choose(i));
      list.appendChild(li);
    });
    input.setAttribute("aria-activedescendant", "pal-" + sel);
    const active = list.children[sel];
    if (active) active.scrollIntoView({ block: "nearest" });
  }
  function open() { input.value = ""; sel = 0; render(); dlg.showModal(); input.focus(); }
  function choose(i) { const a = shown[i]; dlg.close(); if (a) setTimeout(a.run, 30); }
  document.getElementById("jumpBtn").addEventListener("click", open);
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); dlg.open ? dlg.close() : open(); }
  });
  input.addEventListener("input", () => { sel = 0; render(); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(shown.length, 1); render(); }
    if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + shown.length) % Math.max(shown.length, 1); render(); }
    if (e.key === "Enter") { e.preventDefault(); choose(sel); }
  });
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
})();

(() => {
  const k = document.querySelector("#jumpBtn .kbd");
  if (k && !/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) k.textContent = "Ctrl K";
})();
