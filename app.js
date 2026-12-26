/* FadLab — standalone public build (no Muse runtime dependencies).
   - AI generation goes through /api/generate (serverless). The API key lives
     ONLY on the server (env var). If it isn't configured, the API returns
     503 { code: "AI_NOT_CONFIGURED" } and the UI shows that state honestly —
     no fake results are ever produced client-side.
   - Payments: PayPal Smart Buttons (client-side capture). Server-side order
     verification with the PayPal app SECRET is still pending — see README.md
     and /api/verify-paypal.js. Benefits are granted on PayPal's own capture
     confirmation in the browser until that step is switched on. */

"use strict";

/* ---------------- Config ---------------- */
const PAYPAL_CLIENT_ID = "BAABKRAqUm0u1DfeU9SXBUWU8MsJOtpyFxCR4xeTilGItT_sE8IEq8kVmygJwbrI8hnaNW7_UV4qNAmsUI"; // public identifier, safe in client code
const PLANS = {
  unlock: { label: "Single HD Unlock", aed: 9,  usd: 2.45 },
  pack:   { label: "20 Credits Pack",  aed: 29, usd: 7.90 },
  pro:    { label: "Pro — 30 days",    aed: 39, usd: 10.62 }
};
const FREE_CREDITS = 3;        // free creations for a new visitor
const FREE_MAX_PX = 720;       // free results are downscaled to this width

/* ---------------- Ads config ----------------
   mode "house":    slots show house ads for the owner's own channels (below).
   mode "adsense":  slots render Google AdSense units. Fill in publisherId
                    ("ca-pub-XXXXXXXXXXXXXXXX") and the per-slot unit IDs,
                    then flip mode to "adsense". The AdSense script is loaded
                    ONLY in adsense mode AND when a publisher ID is set.
                    Empty slot IDs are skipped (that slot collapses), and if
                    no publisher ID is set the slots fall back to house ads —
                    ads can never break the layout. See README.md → "Ads". */
const ADS = {
  mode: "house", // "house" | "adsense"
  adsense: {
    publisherId: "", // e.g. "ca-pub-XXXXXXXXXXXXXXXX" — paste after AdSense approval
    slots: {
      home: "",      // AdSense unit ID for the below-hero slot
      result: "",    // AdSense unit ID for the post-creation result slot
      footer: ""     // AdSense unit ID for the footer slot
    }
  },
  /* House ads — replace each "#" href with the real channel URL
     (see README.md → "Ads" for where these are pasted). */
  house: [
    { emoji: "⚽", name: "BloopGamerX", line: "eFootball matches, goals & comebacks — daily on YouTube.", href: "https://www.youtube.com/@BloopGamerX" },
    { emoji: "🇩🇪", name: "German in Real Life", line: "Learn real German, one everyday situation at a time.", href: "https://www.youtube.com/@GermanInRealLifeDaily" },
    { emoji: "📈", name: "The Trade Gap", line: "60-second trader lessons on Facebook — charts, mistakes, psychology.", href: "https://www.facebook.com/profile.php?id=102247605807964" }
  ]
};

/* Returns the placeholder element for one ad slot. Slots: "home" (below the
   hero / before-after section), "result" (result screen, below the share
   row), "footer" (footer area). Filled by fillAdSlots() after each render. */
function adSlotHTML(slot, extraStyle) {
  return `<div class="ad-slot" data-ad-slot="${slot}"${extraStyle ? ` style="${extraStyle}"` : ""}></div>`;
}

let adsenseScriptLoaded = false;
function loadAdsenseScript() {
  if (adsenseScriptLoaded || !ADS.adsense.publisherId) return;
  adsenseScriptLoaded = true;
  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(ADS.adsense.publisherId);
  document.head.appendChild(s);
}

/* Fill every [data-ad-slot] element currently in the DOM. Safe to call after
   every view render; already-filled slots are left alone. */
function fillAdSlots() {
  const useAdsense = ADS.mode === "adsense" && !!ADS.adsense.publisherId;
  if (useAdsense) loadAdsenseScript();
  document.querySelectorAll("[data-ad-slot]:not([data-ad-filled])").forEach((el, i) => {
    const slot = el.dataset.adSlot;
    el.dataset.adFilled = "1";
    if (useAdsense) {
      const unitId = ADS.adsense.slots[slot];
      if (!unitId) { el.style.display = "none"; return; } // unconfigured slot collapses
      el.innerHTML = `<div class="ad-label">Advertisement</div>
        <ins class="adsbygoogle" style="display:block" data-ad-client="${ADS.adsense.publisherId}" data-ad-slot="${unitId}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* blocked script — slot stays an empty, labelled box */ }
    } else {
      const ad = ADS.house[i % ADS.house.length];
      if (!ad) { el.style.display = "none"; return; }
      el.innerHTML = `<a class="house-ad" href="${ad.href}" target="_blank" rel="noopener">
          <span class="house-ad-emoji">${ad.emoji}</span>
          <span class="house-ad-text"><b>${ad.name}</b><span>${ad.line}</span></span>
          <span class="house-ad-go">Watch →</span>
        </a>`;
    }
  });
}

const TOOLS = [
  { id: "action-figure", emoji: "🦸", name: "AI Action Figure", trend: "Trending #1",
    hook: "You, as a collectible action figure in the box.",
    prompt: "Turn the person in this photo into a premium collectible action figure inside retail toy packaging, studio product lighting, ultra detailed, keep the face recognisable." },
  { id: "anime-hero", emoji: "⚔️", name: "Anime Hero", trend: "Hot",
    hook: "Your anime protagonist era starts now.",
    prompt: "Reimagine the person in this photo as a shonen anime hero, dynamic pose, dramatic energy aura, cinematic anime film still, keep the face recognisable." },
  { id: "cartoon-me", emoji: "🎨", name: "Cartoon Me", trend: null,
    hook: "A big-screen cartoon version of you.",
    prompt: "Turn the person in this photo into a polished 3D animated-film character, expressive, soft studio lighting, keep the face recognisable." },
  { id: "chibi-avatar", emoji: "🧸", name: "Chibi Avatar", trend: null,
    hook: "Impossibly cute. unmistakably you.",
    prompt: "Turn the person in this photo into an adorable chibi avatar sticker, big head, tiny body, pastel background, keep the face recognisable." },
  { id: "movie-poster", emoji: "🎬", name: "Movie Poster", trend: "Featured",
    hook: "Your name above the title. Opening weekend.",
    prompt: "Put the person in this photo on an epic Hollywood movie poster as the lead star, dramatic lighting, blockbuster composition, keep the face recognisable." },
  { id: "roast-me", emoji: "🔥", name: "AI Roast Me", trend: "Viral",
    hook: "A brutally funny roast, written from your photo.",
    prompt: "Write a short, playful, clean roast (3-4 lines) of the person in this photo based only on visible, harmless details (outfit, pose, expression, setting). No insults about protected traits, body, race, religion or appearance fundamentals." }
];

/* ---------------- State (localStorage) ---------------- */
const store = {
  load() {
    try { return JSON.parse(localStorage.getItem("fadlab_state")) || {}; } catch { return {}; }
  },
  save(s) { localStorage.setItem("fadlab_state", JSON.stringify(s)); }
};
let state = Object.assign(
  { freeLeft: FREE_CREDITS, credits: 0, proUntil: 0, unlocked: {} },
  store.load()
);
function persist() { store.save(state); refreshCreditsPill(); }
function isPro() { return state.proUntil && Date.now() < state.proUntil; }
function refreshCreditsPill() {
  const el = document.getElementById("creditsCount");
  const pill = document.getElementById("creditsPill");
  if (!el) return;
  if (isPro()) { el.textContent = "PRO"; pill.lastChild.textContent = " active"; }
  else if (state.credits > 0) { el.textContent = state.credits; pill.lastChild.textContent = " credits"; }
  else { el.textContent = state.freeLeft; pill.lastChild.textContent = " free"; }
}

/* ---------------- Helpers ---------------- */
const $app = document.getElementById("app");
function toast(msg, ms = 3200) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), ms);
}
function toolById(id) { return TOOLS.find(t => t.id === id); }
function fileToDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}
/* Downscale a data URL so uploads stay small and fast. */
function shrinkDataURL(dataUrl, maxPx = 1024) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      if (scale === 1) return res(dataUrl);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}

/* ---------------- Views ---------------- */
function homeView() {
  const cards = TOOLS.map(t => `
    <a class="card" href="#/tool/${t.id}">
      ${t.trend ? `<span class="trend">${t.trend}</span>` : ""}
      <div class="emoji">${t.emoji}</div>
      <h3>${t.name}</h3><p>${t.hook}</p>
      <div class="go">Try it free →</div>
    </a>`).join("");
  $app.innerHTML = `
    <section class="hero">
      <span class="kicker">🔥 The trend lab — new fad every day</span>
      <h1>One photo in.<br><span class="grad">A viral version of you</span> out.</h1>
      <p>Upload a single selfie and FadLab's AI turns you into an action figure, anime hero, movie-poster star and more. Free to try — HD unlocks from AED 9.</p>
      <button class="btn btn-cta btn-big" style="max-width:420px" data-goto-first-tool>✨ Create mine free</button>
      <div class="hero-stats">
        <div class="stat"><b>6</b>viral tools</div>
        <div class="stat"><b>~30 sec</b>per creation</div>
        <div class="stat"><b>Free</b>to try, watermark on free</div>
      </div>
      <div class="ba-wrap">
        <div class="ba" id="baSlider">
          <div class="layer before"><div class="face">📸</div><div>Your normal selfie</div></div>
          <div class="layer after"><div class="face">🦸</div><div>Action-figure you</div></div>
          <span class="tag l">BEFORE</span><span class="tag r">AFTER</span>
          <div class="handle"></div>
          <input type="range" min="0" max="100" value="55" aria-label="Reveal after image">
        </div>
        <p class="ba-caption">Drag the handle — that's the FadLab effect.</p>
      </div>
    </section>
    ${adSlotHTML("home")}
    <h2 class="section-title">Pick your fad</h2>
    <p class="section-sub">Every tool works from the same single photo.</p>
    <div class="grid">${cards}</div>
    <h2 class="section-title">How it works</h2>
    <div class="how">
      <div class="step"><b>1. Upload one photo</b><p>A clear selfie works best. Your photo is sent to the AI engine to create your result — nothing is posted anywhere.</p></div>
      <div class="step"><b>2. Get your creation free</b><p>Free results carry a small FadLab watermark and are web-resolution. Share them anywhere.</p></div>
      <div class="step"><b>3. Unlock HD from AED 9</b><p>Pay with PayPal to remove the watermark and download full HD. Credits pack: AED 29 for 20. Pro: AED 39 for 30 days.</p></div>
    </div>
    ${adSlotHTML("footer")}
    <footer>FadLab · fadlab.vip<br>Free creations include a FadLab watermark. AI results are artistic interpretations, generated on demand.</footer>`;
  const ba = document.getElementById("baSlider");
  ba.querySelector("input").addEventListener("input", e => ba.style.setProperty("--pos", e.target.value + "%"));
  bindStartButtons();
  fillAdSlots();
}

function toolView(tool) {
  const isRoast = tool.id === "roast-me";
  $app.innerHTML = `
    <section class="tool-head">
      <a class="back" href="#/">← All tools</a>
      <h1><span class="emoji">${tool.emoji}</span>${tool.name}</h1>
      <p>${tool.hook} Upload one clear photo to start.</p>
    </section>
    <div class="dropzone" id="dropzone">
      <div class="dz-emoji">📤</div>
      <h3>Drop your photo here, or tap to choose</h3>
      <p>JPG or PNG · A clear, front-facing photo works best</p>
      <input type="file" id="fileInput" accept="image/*" hidden>
    </div>
    <div class="preview-wrap" id="previewWrap">
      <div class="preview-grid">
        <div class="frame"><h4>Your photo</h4><div class="imgbox"><img id="srcImg" alt="Your uploaded photo"></div></div>
        <div class="frame"><h4>Your FadLab creation</h4>
          <div class="imgbox" id="resultBox"><div class="placeholder" id="resultPlaceholder">Hit “Create” and watch this space…</div></div>
          <div class="progress" id="progress"><i></i></div>
          <p class="status-line" id="statusLine"></p>
          <div id="roastText" style="display:none;margin-top:10px;font-size:17px;line-height:1.6"></div>
        </div>
      </div>
      <div class="actions">
        <button class="btn btn-cta" id="createBtn">✨ Create ${isRoast ? "my roast" : "it"} — free</button>
        <button class="btn btn-ghost" id="unlockBtn" style="display:none">🔓 Unlock HD (no watermark)</button>
        <button class="btn btn-ghost" id="downloadBtn" style="display:none">⬇ Download</button>
      </div>
      <div class="share-row" id="shareRow" style="display:none">
        <button id="shareNative">📤 Share</button>
        <a id="shareX" target="_blank" rel="noopener">Post to X</a>
        <a id="shareWa" target="_blank" rel="noopener">WhatsApp</a>
      </div>
      <div id="resultAd" style="display:none">${adSlotHTML("result")}</div>
    </div>`;
  bindTool(tool);
  fillAdSlots();
  window.scrollTo({ top: 0 });
}

function bindStartButtons() {
  document.querySelectorAll("[data-goto-first-tool]").forEach(b =>
    b.addEventListener("click", () => { location.hash = "#/tool/action-figure"; }));
}

/* ---------------- Tool logic ---------------- */
function bindTool(tool) {
  const dz = document.getElementById("dropzone");
  const input = document.getElementById("fileInput");
  const wrap = document.getElementById("previewWrap");
  const srcImg = document.getElementById("srcImg");
  const status = document.getElementById("statusLine");
  const progress = document.getElementById("progress");
  const createBtn = document.getElementById("createBtn");
  const unlockBtn = document.getElementById("unlockBtn");
  const downloadBtn = document.getElementById("downloadBtn");
  const shareRow = document.getElementById("shareRow");
  let sourceDataUrl = null;      // shrunk upload
  let resultImageUrl = null;     // clean AI result (URL or data URL)
  let creationId = null;         // id for this creation's unlock state

  dz.addEventListener("click", () => input.click());
  ["dragover", "dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => {
    e.preventDefault();
    dz.classList.toggle("drag", ev === "dragover");
    if (ev === "drop" && e.dataTransfer.files[0]) setPhoto(e.dataTransfer.files[0]);
  }));
  input.addEventListener("change", () => input.files[0] && setPhoto(input.files[0]));

  async function setPhoto(file) {
    if (!file.type.startsWith("image/")) { toast("Please choose an image file."); return; }
    sourceDataUrl = await shrinkDataURL(await fileToDataURL(file), 1024);
    srcImg.src = sourceDataUrl;
    wrap.style.display = "block";
    status.textContent = "Photo ready — hit Create.";
    status.className = "status-line";
  }

  function canAfford() { return isPro() || state.credits > 0 || state.freeLeft > 0; }
  function spend() {
    if (isPro()) return "pro";
    if (state.credits > 0) { state.credits--; persist(); return "credit"; }
    if (state.freeLeft > 0) { state.freeLeft--; persist(); return "free"; }
    return null;
  }
  function refund(kind) {
    if (kind === "credit") state.credits++;
    if (kind === "free") state.freeLeft++;
    persist();
  }

  createBtn.addEventListener("click", async () => {
    if (!sourceDataUrl) { toast("Add a photo first 📸"); return; }
    if (!canAfford()) { openPricing(); toast("You're out of free creations — grab credits to keep going."); return; }
    const kind = spend();
    creationId = "c_" + Date.now().toString(36);
    createBtn.disabled = true; createBtn.textContent = "⏳ Creating…";
    progress.style.display = "block";
    status.textContent = "AI is working on your photo — usually under a minute.";
    status.className = "status-line";
    try {
      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: tool.id, prompt: tool.prompt, image: sourceDataUrl })
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 503 && data.code === "AI_NOT_CONFIGURED") {
        refund(kind);
        status.innerHTML = "⚠ <b>AI engine not configured yet.</b> The site owner still needs to connect the AI service (server API key). Your credit was refunded — please check back soon.";
        status.className = "status-line error";
        return;
      }
      if (!r.ok) throw new Error(data.error || ("Request failed (" + r.status + ")"));
      if (tool.id === "roast-me") {
        const rt = document.getElementById("roastText");
        rt.textContent = data.text || "";
        rt.style.display = data.text ? "block" : "none";
        if (data.image) await showResult(data.image);
        else { status.textContent = "🔥 Your roast is ready."; status.className = "status-line ok"; }
      } else {
        if (!data.image) throw new Error("The AI returned no image. Please try again.");
        await showResult(data.image);
      }
      shareRow.style.display = "flex";
      const resultAd = document.getElementById("resultAd");
      if (resultAd) resultAd.style.display = "block";
      wireShare(tool);
    } catch (err) {
      refund(kind);
      status.textContent = "Something went wrong: " + err.message + " Your credit was refunded.";
      status.className = "status-line error";
    } finally {
      progress.style.display = "none";
      createBtn.disabled = false; createBtn.textContent = "✨ Create again";
    }
  });

  async function showResult(url) {
    resultImageUrl = url;
    await renderResult();
    status.textContent = state.unlocked[creationId] || isPro()
      ? "✅ HD unlocked — download is watermark-free."
      : "✅ Done! Free version has the FadLab watermark — unlock for clean HD.";
    status.className = "status-line ok";
    unlockBtn.style.display = state.unlocked[creationId] || isPro() ? "none" : "inline-flex";
    downloadBtn.style.display = "inline-flex";
  }

  /* Draw result to canvas; watermark + downscale unless unlocked/Pro. */
  async function renderResult() {
    const box = document.getElementById("resultBox");
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = resultImageUrl; });
    const unlocked = isPro() || state.unlocked[creationId];
    const scale = unlocked ? 1 : Math.min(1, FREE_MAX_PX / img.width);
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (!unlocked) {
      ctx.save();
      ctx.rotate(-0.32);
      ctx.font = "900 " + Math.round(c.width / 9) + "px system-ui, sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.20)";
      ctx.textAlign = "center";
      for (let y = -c.height * 0.2; y < c.height * 1.4; y += c.height / 3.2)
        for (let x = -c.width * 0.2; x < c.width * 1.4; x += c.width / 1.15)
          ctx.fillText("FadLab", x, y);
      ctx.restore();
      const bw = c.width * 0.30, bh = bw * 0.26;
      const g = ctx.createLinearGradient(0, 0, bw, 0);
      g.addColorStop(0, "#ff2ea6"); g.addColorStop(0.55, "#8b5cff"); g.addColorStop(1, "#00e0ff");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(c.width - bw - 12, c.height - bh - 12, bw, bh, 10); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "900 " + Math.round(bh * 0.52) + "px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("FadLab", c.width - bw / 2 - 12, c.height - bh / 2 - 11);
    }
    box.innerHTML = ""; box.appendChild(c);
    renderResult._canvas = c;
  }

  unlockBtn.addEventListener("click", () => {
    if (!creationId) return;
    if (isPro()) { state.unlocked[creationId] = true; persist(); renderResult(); unlockBtn.style.display = "none"; toast("Pro active — HD unlocked 🎉"); return; }
    if (state.credits > 0) { state.credits--; state.unlocked[creationId] = true; persist(); renderResult(); unlockBtn.style.display = "none"; toast("HD unlocked — watermark removed 🎉"); return; }
    openPricing("unlock");
  });

  downloadBtn.addEventListener("click", () => {
    const c = renderResult._canvas;
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "fadlab-" + tool.id + ".png";
    a.click();
  });

  function wireShare(t) {
    const text = encodeURIComponent("I just made this with FadLab 😂🔥 Try it free:");
    const url = encodeURIComponent(location.origin + "/");
    document.getElementById("shareX").href = "https://twitter.com/intent/tweet?text=" + text + "&url=" + url;
    document.getElementById("shareWa").href = "https://wa.me/?text=" + text + "%20" + url;
    document.getElementById("shareNative").onclick = async () => {
      const c = renderResult._canvas;
      try {
        if (navigator.canShare && c) {
          const blob = await new Promise(r => c.toBlob(r, "image/png"));
          const file = new File([blob], "fadlab.png", { type: "image/png" });
          if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: "Made with FadLab" }); return; }
        }
        await navigator.share({ text: "Made with FadLab", url: location.origin + "/" });
      } catch { /* user cancelled */ }
    };
  }
}

/* ---------------- Pricing + PayPal ---------------- */
let selectedPlan = null;
let paypalCurrency = "AED";
const modal = document.getElementById("pricingModal");

function openPricing(plan) {
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  if (plan) selectPlan(plan);
}
function closePricing() { modal.hidden = true; document.body.style.overflow = ""; }
document.getElementById("pricingClose").addEventListener("click", closePricing);
document.getElementById("buyBtnTop").addEventListener("click", () => openPricing());
modal.addEventListener("click", e => { if (e.target === modal) closePricing(); });
document.querySelectorAll(".plan").forEach(p => p.addEventListener("click", () => selectPlan(p.dataset.plan)));

function selectPlan(plan) {
  selectedPlan = plan;
  document.querySelectorAll(".plan").forEach(p => p.classList.toggle("selected", p.dataset.plan === plan));
  renderPayPalButtons();
}

function loadPayPalSdk(currency) {
  return new Promise((resolve, reject) => {
    if (window.paypal) { resolve(); return; }
    const s = document.createElement("script");
    s.src = "https://www.paypal.com/sdk/js?client-id=" + PAYPAL_CLIENT_ID + "&currency=" + currency + "&intent=capture";
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function renderPayPalButtons() {
  const holder = document.getElementById("paypalButtons");
  const hint = document.getElementById("paypalHint");
  const statusEl = document.getElementById("paypalStatus");
  holder.innerHTML = ""; statusEl.textContent = "";
  hint.textContent = "Loading PayPal…";
  try {
    await loadPayPalSdk(paypalCurrency);
  } catch {
    if (paypalCurrency === "AED") { // USD fallback if the AED SDK load fails
      paypalCurrency = "USD";
      hint.textContent = "PayPal AED unavailable — switching to USD pricing.";
      return renderPayPalButtons();
    }
    hint.textContent = "PayPal couldn't load. Check your connection and try again.";
    return;
  }
  const plan = PLANS[selectedPlan];
  const amount = paypalCurrency === "AED" ? plan.aed : plan.usd;
  hint.textContent = plan.label + " — " + paypalCurrency + " " + amount.toFixed(2) + " via PayPal:";
  window.paypal.Buttons({
    style: { layout: "vertical", color: "gold", shape: "pill", label: "paypal" },
    createOrder: (data, actions) => actions.order.create({
      purchase_units: [{
        description: "FadLab — " + plan.label,
        amount: { currency_code: paypalCurrency, value: amount.toFixed(2) }
      }]
    }),
    onApprove: async (data, actions) => {
      const details = await actions.order.capture();
      /* NOTE: capture is confirmed by PayPal in the browser here. Before
         scaling paid traffic, switch on server-side verification in
         /api/verify-paypal.js (needs the PayPal app SECRET as a server env
         var) and only grant benefits after it returns { verified: true }.
         See README.md → "PayPal secret verification (pending)". */
      applyPaidPlan(selectedPlan, details && details.id);
      statusEl.textContent = "✅ Payment complete — " + plan.label + " applied. Thank you!";
      statusEl.className = "paypal-status ok";
      setTimeout(closePricing, 1200);
    },
    onError: err => {
      statusEl.textContent = "PayPal hit a problem: " + (err && err.message ? err.message : "please try again.");
      statusEl.className = "paypal-status error";
    }
  }).render("#paypalButtons");
}

function applyPaidPlan(plan, orderId) {
  if (plan === "pack") state.credits += 20;
  else if (plan === "pro") state.proUntil = Date.now() + 30 * 24 * 60 * 60 * 1000;
  else if (plan === "unlock") state.credits += 1; // single unlock = 1 credit, spent on the current creation from the tool page
  persist();
  toast("🎉 " + PLANS[plan].label + " active!" + (orderId ? "" : ""));
}

/* ---------------- Router ---------------- */
function route() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/tool\/([\w-]+)/);
  if (m && toolById(m[1])) toolView(toolById(m[1]));
  else homeView();
  refreshCreditsPill();
}
window.addEventListener("hashchange", route);
route();
bindStartButtons();
