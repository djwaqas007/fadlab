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
  unlock: { label: "Single HD Unlock", usd: 2.99 },
  pack:   { label: "20 Credits Pack",  usd: 7.99 },
  pro:    { label: "Pro — 30 days",    usd: 9.99 }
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
  { id: "pro-headshot", cat: "pro", hot: true, emoji: "💼", name: "AI Pro Headshot", trend: "Most searched",
    hook: "A studio headshot for LinkedIn & your CV, from one selfie.",
    prompt: "Transform the person in this photo into a professional corporate studio headshot: neutral grey studio background, soft professional studio lighting, smart business attire (dark blazer and shirt), confident natural expression, LinkedIn and CV ready, photorealistic, keep the face recognisable and true to the person." },
  { id: "action-figure", cat: "photo", hot: true, emoji: "🦸", name: "AI Action Figure", trend: "Trending #1",
    hook: "You, as a collectible action figure in the box.",
    prompt: "Turn the person in this photo into a premium collectible action figure inside retail toy packaging, studio product lighting, ultra detailed, keep the face recognisable." },
  { id: "hug-younger-self", cat: "photo", hot: true, emoji: "🤗", name: "Hug My Younger Self", trend: "Viral", twoPhotos: true,
    secondLabel: "Your childhood photo", secondHook: "Add a photo of you as a child.",
    hook: "You today, hugging you as a kid. Bring tissues.",
    prompt: "Create a warm, nostalgic polaroid-style photograph of the adult in the first input image warmly hugging the child in the second input image — the same person as a young child. Soft warm light, gentle smiles, tender family moment, both faces clearly recognisable as the same person at two different ages, photorealistic." },
  { id: "future-baby", cat: "photo", hot: true, emoji: "👶", name: "AI Baby Generator", trend: "Hot", twoPhotos: true,
    secondLabel: "Partner's photo", secondHook: "Add the other parent's photo.",
    hook: "What would your baby look like? Find out.",
    prompt: "Create a photorealistic portrait of the baby the two people in the two input photos might have together: a cute newborn baby naturally blending both parents' features and skin tones, soft studio light, cream blanket, gentle expression, photorealistic." },
  { id: "yearbook-90s", cat: "photo", emoji: "🎓", name: "90s Yearbook", trend: null,
    hook: "Your 1990s school yearbook portrait, laser backdrop and all.",
    prompt: "Turn the person in this photo into a 1990s school yearbook portrait: mottled blue-grey laser-style studio backdrop, period 1990s hairstyle and outfit (denim or plaid), soft studio lighting, slightly faded film print look, classic yearbook framing, keep the face recognisable." },
  { id: "pixar-me", cat: "photo", hot: true, emoji: "🌟", name: "Pixar Me", trend: null,
    hook: "You, as a big-screen 3D animation star.",
    prompt: "Turn the person in this photo into a Pixar-style 3D animated character portrait: big expressive eyes, smooth stylised 3D rendering, warm cinematic lighting, playful colourful background, keep the face recognisable as the same person." },
  { id: "old-money", cat: "photo", emoji: "💎", name: "Old Money Portrait", trend: null,
    hook: "Quiet luxury. Timeless, elegant, expensive-looking you.",
    prompt: "Turn the person in this photo into an elegant 'old money' aesthetic portrait: classic tailored neutral-toned outfit, refined countryside manor or wood-panelled library setting, soft natural light, understated luxury, timeless and tasteful, keep the face recognisable." },
  { id: "magazine-cover", cat: "photo", emoji: "📰", name: "Magazine Cover Star", trend: null,
    hook: "Cover star energy — glamour shot, your name in lights.",
    prompt: "Put the person in this photo on the cover of a glossy lifestyle magazine as the star: glamorous studio lighting, stylish outfit, bold cover composition with clean empty space at the top of the frame, absolutely no text, letters or logos in the image, keep the face recognisable." },
  { id: "mini-me", cat: "photo", emoji: "🤏", name: "Mini-Me", trend: null,
    hook: "A tiny chibi you, sitting on your own shoulder.",
    prompt: "Create a fun photorealistic photo of the person in this photo with a tiny chibi version of themselves sitting on their own shoulder: the mini version has a big head, tiny body, and the same face and outfit, the person smiling at their mini-me, bright natural light, keep both faces recognisable." },
  { id: "thumbnail-maker", cat: "pro", hot: true, emoji: "🖼️", name: "AI Thumbnail Maker", trend: "New", needsTitle: true,
    hook: "A click-magnet YouTube thumbnail with YOUR title on it.",
    /* NOTE: the model is told to produce NO text — image models garble
       lettering. The exact title the user typed is composited onto the
       result in renderResult() (canvas), so it is always spelled right. */
    prompt: "Turn the photo into a bold YouTube thumbnail scene: the person as a dramatic cut-out style subject on one side with an exaggerated expressive reaction, vibrant saturated colours, dramatic high-contrast background, strong rim lighting, clean empty space on the other side for big title text, absolutely no text, letters, words or logos in the image, keep the face recognisable.",
    styleOptions: [
      { id: "shocked", label: "😱 Shocked / Excited", prompt: "Style: shocked and excited reaction — wide eyes, open mouth, hands near the face, explosive colourful background with light rays." },
      { id: "gaming", label: "🎮 Gaming", prompt: "Style: gaming — neon-lit gaming room background, RGB glow, electric blue and purple palette, high energy." },
      { id: "money", label: "💰 Business / Money", prompt: "Style: business and money — confident expression, city skyline with rising chart shapes in the background, gold and green accents, luxury feel." },
      { id: "vlog", label: "📹 Vlog", prompt: "Style: vlog — bright lifestyle background, travel and daily-life energy, warm sunlight, cheerful inviting mood." }
    ] },
  { id: "hug-video", cat: "video", hot: true, emoji: "🎬", name: "AI Hug Video", trend: "New", type: "video",
    uploadNote: "Tip: use one photo that already includes both people — the video animates that photo.",
    hook: "Your photo comes alive: a warm, real hug in motion.",
    prompt: "The people in the photo turn toward each other and share a warm, natural hug, smiling with gentle realistic motion, soft camera movement, photorealistic video." },
  { id: "baby-dance", cat: "video", hot: true, emoji: "💃", name: "AI Baby Dance Video", trend: "New", type: "video",
    hook: "Your baby photo, dancing. Maximum cute, maximum shares.",
    prompt: "The baby in the photo dances happily to an upbeat rhythm: bouncing gently, waving arms and giggling, cute and joyful, soft camera movement, photorealistic video." },
  { id: "ai-voice", cat: "audio", hot: true, emoji: "🎙️", name: "AI Voice (Text to Audio)", trend: "New", type: "tts",
    hook: "Type it — hear it spoken in a natural AI voice. MP3 download included.",
    freeChars: 500, maxChars: 5000,
    voices: [
      { id: "Wise_Woman", label: "Wise Woman · female" },
      { id: "Deep_Voice_Man", label: "Deep Voice Man · male" },
      { id: "Calm_Woman", label: "Calm Woman · female" },
      { id: "Casual_Guy", label: "Casual Guy · male" }
    ] },
  { id: "anime-hero", cat: "photo", emoji: "⚔️", name: "Anime Hero", trend: "Hot",
    hook: "Your anime protagonist era starts now.",
    prompt: "Reimagine the person in this photo as a shonen anime hero, dynamic pose, dramatic energy aura, cinematic anime film still, keep the face recognisable." },
  { id: "cartoon-me", cat: "photo", emoji: "🎨", name: "Cartoon Me", trend: null,
    hook: "A big-screen cartoon version of you.",
    prompt: "Turn the person in this photo into a polished 3D animated-film character, expressive, soft studio lighting, keep the face recognisable." },
  { id: "chibi-avatar", cat: "photo", emoji: "🧸", name: "Chibi Avatar", trend: null,
    hook: "Impossibly cute. unmistakably you.",
    prompt: "Turn the person in this photo into an adorable chibi avatar sticker, big head, tiny body, pastel background, keep the face recognisable." },
  { id: "movie-poster", cat: "photo", emoji: "🎬", name: "Movie Poster", trend: "Featured",
    hook: "Your name above the title. Opening weekend.",
    prompt: "Put the person in this photo on an epic Hollywood movie poster as the lead star, dramatic lighting, blockbuster composition, keep the face recognisable." },
  { id: "roast-me", cat: "photo", emoji: "🔥", name: "AI Roast Me", trend: "Viral",
    hook: "A brutally funny roast, written from your photo.",
    prompt: "Write a short, playful, clean roast (3-4 lines) of the person in this photo based only on visible, harmless details (outfit, pose, expression, setting). No insults about protected traits, body, race, religion or appearance fundamentals." },
  { id: "hairstyle-changer", cat: "photo", hot: true, emoji: "💇", name: "AI Hairstyle Changer", trend: "New",
    hook: "Try the haircut before you commit to the scissors.",
    prompt: "Change only the hairstyle of the person in this photo. Keep the face, skin, expression, clothes and background exactly the same, photorealistic, salon-quality result.",
    styleOptions: [
      { id: "buzz", label: "✂️ Buzz Cut", prompt: "New hairstyle: a clean short buzz cut." },
      { id: "long-waves", label: "🌊 Long & Wavy", prompt: "New hairstyle: long, flowing wavy hair with natural volume." },
      { id: "sleek-bob", label: "💁 Sleek Bob", prompt: "New hairstyle: a sleek chin-length bob cut." },
      { id: "curly", label: "🌀 Curly Volume", prompt: "New hairstyle: big, voluminous natural curls." },
      { id: "fade", label: "🔥 Skin Fade", prompt: "New hairstyle: a sharp modern skin fade with a textured top." },
      { id: "bald", label: "🧑‍🦲 Clean Bald", prompt: "New hairstyle: a completely clean-shaven bald head." }
    ] },
  { id: "outfit-changer", cat: "photo", emoji: "👔", name: "AI Outfit Changer", trend: "New",
    hook: "New outfit, same you — no shopping trip required.",
    prompt: "Change only the outfit of the person in this photo. Keep the face, hairstyle, pose and background exactly the same, photorealistic, natural fit, realistic fabric texture and folds.",
    styleOptions: [
      { id: "suit", label: "🤵 Sharp Suit", prompt: "New outfit: an elegant tailored dark suit with a crisp shirt." },
      { id: "streetwear", label: "🧢 Streetwear", prompt: "New outfit: trendy streetwear — oversized hoodie, cargo trousers and sneakers." },
      { id: "traditional", label: "🕌 Traditional", prompt: "New outfit: elegant traditional attire with fine embroidery detail." },
      { id: "sporty", label: "🏃 Sporty", prompt: "New outfit: modern athletic sportswear, fitted and energetic." },
      { id: "glam", label: "✨ Red Carpet Glam", prompt: "New outfit: glamorous red-carpet evening wear with a luxurious finish." }
    ] },
  { id: "photo-restore", cat: "photo", emoji: "🖼️", name: "Restore Old Photo", trend: null,
    hook: "Bring faded, damaged family photos back to life — in colour.",
    prompt: "Restore this old photograph: repair scratches, tears, stains and fading, sharpen the details, remove noise and grain, and colourise it naturally with realistic colours. Keep the people, clothes and scene exactly the same, photorealistic." },
  { id: "bg-changer", cat: "photo", emoji: "🌅", name: "AI Background Changer", trend: null,
    hook: "Same you, whole new world behind you.",
    prompt: "Replace the background of this photo. Keep the person exactly the same — same face, hair, clothes and pose — with natural lighting and realistic shadows that match the new scene, photorealistic.",
    styleOptions: [
      { id: "beach", label: "🏖️ Tropical Beach", prompt: "New background: a sunny tropical beach with palm trees and turquoise sea." },
      { id: "city-night", label: "🌃 City Night", prompt: "New background: a neon-lit city street at night with bokeh lights." },
      { id: "studio", label: "🎙️ Pro Studio", prompt: "New background: a clean professional photo studio with a soft gradient backdrop." },
      { id: "mountains", label: "🏔️ Mountains", prompt: "New background: majestic mountain peaks at golden hour." },
      { id: "cafe", label: "☕ Cosy Café", prompt: "New background: a warm, cosy café interior with soft window light." }
    ] },
  { id: "superhero-portrait", cat: "photo", emoji: "⚡", name: "Superhero Portrait", trend: null,
    hook: "Cape. City. Hero lighting. Your superhero debut.",
    prompt: "Turn the person in this photo into a superhero movie character: heroic pose, flowing cape and a detailed armoured costume in deep blue and silver, city skyline at dusk behind them, cinematic hero lighting, photorealistic, keep the face recognisable. Absolutely no text, letters or logos in the image." },
  { id: "wedding-portrait", cat: "photo", hot: true, emoji: "💍", name: "Wedding Couple Portrait", trend: "New", twoPhotos: true,
    secondLabel: "Partner's photo", secondHook: "Add your partner's photo.",
    hook: "The wedding portrait you never got — in one click.",
    prompt: "Create a photorealistic, elegant wedding portrait of the two people in the two input photos as a married couple: classic wedding attire (white gown and dark suit), a romantic garden venue with soft golden light, gentle smiles, both faces clearly recognisable, timeless and tasteful." },
  { id: "passport-photo", cat: "pro", hot: true, emoji: "🪪", name: "Passport & ID Photo", trend: "Useful",
    hook: "A clean, ID-ready photo: plain background, even light.",
    prompt: "Turn this photo into a clean passport / ID photo: plain light-grey background, even frontal lighting with no harsh shadows, head and shoulders centred and straight, neutral expression, natural colours, sharp focus. Keep the face exactly recognisable and natural-looking, photorealistic." },
  { id: "pet-portrait", cat: "photo", emoji: "🐾", name: "Pet Portrait", trend: null,
    hook: "Your pet, painted like royalty.",
    prompt: "Turn the pet in this photo into a majestic royal oil-painting style portrait: the pet wearing an elegant renaissance royal outfit, regal pose, rich dark background, classic painted texture, keep the pet's face, fur colour and markings recognisable." },
  { id: "new-year-portrait", cat: "photo", hot: true, emoji: "🎆", name: "New Year 2027 Portrait", trend: "Seasonal",
    hook: "Ring in 2027 with a golden celebration portrait.",
    prompt: "Turn the person in this photo into a glamorous New Year 2027 celebration portrait: elegant party outfit, golden confetti and soft fireworks bokeh in the background, warm festive lighting, joyful confident expression, photorealistic, keep the face recognisable." },
  { id: "tattoo-tryon", cat: "photo", emoji: "🖋️", name: "Tattoo Try-On", trend: null,
    hook: "See the ink on your skin before it is forever.",
    prompt: "Add a realistic tattoo to the person in this photo, inked naturally on the skin and following the body's contours and lighting. Keep everything else in the photo exactly the same, photorealistic.",
    styleOptions: [
      { id: "minimal-line", label: "〰️ Minimal Line (forearm)", prompt: "Tattoo: a small, fine minimal line-art tattoo on the inner forearm." },
      { id: "tribal-sleeve", label: "🔱 Tribal Sleeve", prompt: "Tattoo: a bold black tribal full-sleeve tattoo covering one arm." },
      { id: "dragon", label: "🐉 Dragon (upper arm)", prompt: "Tattoo: a detailed Japanese dragon tattoo wrapping the upper arm." },
      { id: "floral", label: "🌸 Floral (shoulder)", prompt: "Tattoo: a delicate floral tattoo with fine shading across the shoulder." }
    ] }
];

/* Landing-page slug per tool — each tool has a static SEO page at
   /<slug> (generated by generate-tool-pages.js); homepage cards link
   there, and each landing page's CTA opens the tool below. */
const TOOL_PAGES = {
  "pro-headshot": "ai-pro-headshot",
  "action-figure": "ai-action-figure",
  "hug-younger-self": "hug-my-younger-self",
  "future-baby": "ai-baby-generator",
  "yearbook-90s": "90s-yearbook-ai",
  "pixar-me": "pixar-me",
  "old-money": "old-money-portrait",
  "magazine-cover": "ai-magazine-cover",
  "mini-me": "mini-me",
  "thumbnail-maker": "ai-thumbnail-maker",
  "hug-video": "ai-hug-video",
  "baby-dance": "ai-baby-dance-video",
  "ai-voice": "ai-voice-generator",
  "anime-hero": "anime-hero",
  "cartoon-me": "cartoon-me",
  "chibi-avatar": "chibi-avatar-maker",
  "movie-poster": "ai-movie-poster",
  "roast-me": "ai-roast-me",
  "hairstyle-changer": "ai-hairstyle-changer",
  "outfit-changer": "ai-outfit-changer",
  "photo-restore": "restore-old-photo",
  "bg-changer": "ai-background-changer",
  "superhero-portrait": "ai-superhero-portrait",
  "wedding-portrait": "ai-wedding-portrait",
  "passport-photo": "passport-photo-maker",
  "pet-portrait": "ai-pet-portrait",
  "new-year-portrait": "new-year-portrait-ai",
  "tattoo-tryon": "tattoo-try-on"
};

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
/* Category filter tabs above the tool grid. "trending" is a curated view
   (tools flagged hot: true), not a stored category — every tool has exactly
   one primary cat: "photo" | "video" | "audio" | "pro". */
const CATS = [
  { id: "trending", label: "🔥 Trending" },
  { id: "photo", label: "📸 Photo" },
  { id: "video", label: "🎬 Video" },
  { id: "audio", label: "🎙️ Audio" },
  { id: "pro", label: "💼 Pro" }
];
function toolInCat(t, cat) { return cat === "trending" ? !!t.hot : t.cat === cat; }

function homeView() {
  const tabs = CATS.map((c, i) => `
      <button class="tab${i === 0 ? " active" : ""}" data-tab="${c.id}" role="tab" aria-selected="${i === 0}">${c.label}</button>`).join("");
  const cards = TOOLS.map(t => `
    <a class="card" href="/${TOOL_PAGES[t.id]}" data-tool="${t.id}" data-cat="${t.cat}"${t.hot ? ' data-hot="1"' : ""}>
      ${t.trend ? `<span class="trend">${t.trend}</span>` : ""}
      <div class="emoji">${t.emoji}</div>
      <h3>${t.name}</h3><p>${t.hook}</p>
      <div class="go">Try it free →</div>
    </a>`).join("");
  $app.innerHTML = `
    <section class="hero">
      <span class="kicker">🔥 The trend lab — new fad every day</span>
      <h1>One photo in.<br><span class="grad">A viral version of you</span> out.</h1>
      <p>Upload a single selfie and FadLab's AI turns you into an action figure, anime hero, movie-poster star and more. Free to try — HD unlocks from $2.99.</p>
      <button class="btn btn-cta btn-big" style="max-width:420px" data-goto-first-tool>✨ Create mine free</button>
      <div class="hero-stats">
        <div class="stat"><b>${TOOLS.length}</b>viral tools</div>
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
    <p class="section-sub">Most tools work from a single photo — a couple ask for two (they say so on the tool page).</p>
    <div class="tabs" role="tablist" aria-label="Filter tools by category">${tabs}
    </div>
    <div class="grid">${cards}</div>
    <h2 class="section-title">How it works</h2>
    <div class="how">
      <div class="step"><b>1. Upload one photo</b><p>A clear selfie works best. Your photo is sent to the AI engine to create your result — nothing is posted anywhere.</p></div>
      <div class="step"><b>2. Get your creation free</b><p>Free results carry a small FadLab watermark and are web-resolution. Share them anywhere.</p></div>
      <div class="step"><b>3. Unlock HD from $2.99</b><p>Pay with PayPal to remove the watermark and download full HD. Credits pack: $7.99 for 20. Pro: $9.99 for 30 days.</p></div>
    </div>
    <h2 class="section-title">Every FadLab tool</h2>
    <nav class="tool-links">${TOOLS.map(t => `<a href="/${TOOL_PAGES[t.id]}">${t.emoji} ${t.name}</a>`).join("")}</nav>
    ${adSlotHTML("footer")}
    <footer>FadLab · fadlab.vip<br>Free creations include a FadLab watermark. AI results are artistic interpretations, generated on demand.<br><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/refund-policy">Refunds</a></footer>`;
  const ba = document.getElementById("baSlider");
  ba.querySelector("input").addEventListener("input", e => ba.style.setProperty("--pos", e.target.value + "%"));
  /* Category tabs: instant client-side filter, no reload. Default view is
     Trending (hot-flagged tools only). Card links/behaviour are untouched —
     filtering only toggles each card's display. */
  const applyCat = cat => {
    document.querySelectorAll(".tab").forEach(b => {
      const on = b.dataset.tab === cat;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".grid .card").forEach(card => {
      const t = toolById(card.dataset.tool);
      card.style.display = t && toolInCat(t, cat) ? "" : "none";
    });
  };
  document.querySelectorAll(".tab").forEach(b =>
    b.addEventListener("click", () => applyCat(b.dataset.tab)));
  applyCat("trending");
  bindStartButtons();
  fillAdSlots();
}

function toolView(tool) {
  const isRoast = tool.id === "roast-me";
  $app.innerHTML = `
    <section class="tool-head">
      <a class="back" href="#/">← All tools</a>
      <h1><span class="emoji">${tool.emoji}</span>${tool.name}</h1>
      <p>${tool.hook} Upload ${tool.twoPhotos ? "two clear photos" : "one clear photo"} to start.${tool.uploadNote ? " " + tool.uploadNote : ""}</p>
    </section>
    <div class="dropzone" id="dropzone">
      <div class="dz-emoji">📤</div>
      <h3>Drop your photo here, or tap to choose</h3>
      <p>JPG or PNG · A clear, front-facing photo works best</p>
      <input type="file" id="fileInput" accept="image/*" hidden>
    </div>
    ${tool.twoPhotos ? `
    <div class="dropzone" id="dropzone2">
      <div class="dz-emoji">📤</div>
      <h3>${tool.secondLabel || "Second photo"}</h3>
      <p>${tool.secondHook || "Add the second photo."} JPG or PNG · Clear and front-facing works best</p>
      <input type="file" id="fileInput2" accept="image/*" hidden>
    </div>` : ""}
    ${(tool.needsTitle || tool.styleOptions) ? `
    <div class="tool-inputs">
      ${tool.needsTitle ? `
      <label class="fld"><span>Your thumbnail title — drawn on the image exactly as typed</span>
        <input type="text" id="thumbTitle" maxlength="40" placeholder="e.g. I TRIED IT FOR 30 DAYS!" autocomplete="off">
      </label>` : ""}
      ${tool.styleOptions ? `
      <label class="fld"><span>Style</span>
        <select id="styleSelect">${tool.styleOptions.map(o => `<option value="${o.id}">${o.label}</option>`).join("")}</select>
      </label>` : ""}
    </div>` : ""}
    <div class="preview-wrap" id="previewWrap">
      <div class="preview-grid">
        <div class="frame"><h4>Your photo</h4><div class="imgbox"><img id="srcImg" alt="Your uploaded photo"></div></div>
        ${tool.twoPhotos ? `<div class="frame"><h4>${tool.secondLabel || "Second photo"}</h4><div class="imgbox"><img id="srcImg2" alt="Your second uploaded photo"></div></div>` : ""}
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
  const isVideo = tool.type === "video";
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
  let sourceDataUrl2 = null;     // second shrunk upload (two-photo tools only)
  let resultImageUrl = null;     // clean AI result (URL or data URL)
  let creationId = null;         // id for this creation's unlock state
  let thumbTitle = "";           // thumbnail-maker: exact user title, composited client-side
  let effectivePrompt = tool.prompt; // thumbnail-maker appends the chosen style preset
  let resultVideoUrl = null;     // video tools: direct MP4 URL from the API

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
    status.textContent = tool.twoPhotos && !sourceDataUrl2
      ? "First photo ready — add the second photo below it, then hit Create."
      : "Photo ready — hit Create.";
    status.className = "status-line";
  }

  /* Second upload — only rendered for two-photo tools (hug-younger-self,
     future-baby). Both photos are sent to the API; see api/generate.js for
     how the two images are passed to the model. */
  const dz2 = document.getElementById("dropzone2");
  if (dz2) {
    const input2 = document.getElementById("fileInput2");
    const srcImg2 = document.getElementById("srcImg2");
    dz2.addEventListener("click", () => input2.click());
    ["dragover", "dragleave", "drop"].forEach(ev => dz2.addEventListener(ev, e => {
      e.preventDefault();
      dz2.classList.toggle("drag", ev === "dragover");
      if (ev === "drop" && e.dataTransfer.files[0]) setPhoto2(e.dataTransfer.files[0]);
    }));
    input2.addEventListener("change", () => input2.files[0] && setPhoto2(input2.files[0]));
    async function setPhoto2(file) {
      if (!file.type.startsWith("image/")) { toast("Please choose an image file."); return; }
      sourceDataUrl2 = await shrinkDataURL(await fileToDataURL(file), 1024);
      srcImg2.src = sourceDataUrl2;
      wrap.style.display = "block";
      status.textContent = sourceDataUrl ? "Both photos ready — hit Create." : "Second photo ready — add your photo too, then hit Create.";
      status.className = "status-line";
    }
  }

  /* Video tools: POST to the same endpoint with type:"video". The free
     tier is generated at 480p and HD at 720p (server-side — see
     api/generate.js), so the free file is never the full-quality one;
     there is no client-side video watermarking. Throws on failure so the
     caller's catch refunds the creation credit. */
  async function runVideoGeneration(quality) {
    status.textContent = "AI is animating your photo — video takes a few minutes. Keep this page open.";
    status.className = "status-line";
    const r = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tool: tool.id, type: "video", prompt: tool.prompt, image: sourceDataUrl, quality })
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 503 && data.code === "AI_NOT_CONFIGURED") {
      const e = new Error("AI_NOT_CONFIGURED"); e.code = "AI_NOT_CONFIGURED"; throw e;
    }
    if (!r.ok) throw new Error(data.error || ("Request failed (" + r.status + ")"));
    if (!data.video) throw new Error("The AI returned no video. Please try again.");
    resultVideoUrl = data.video;
    const box = document.getElementById("resultBox");
    box.innerHTML = "";
    const v = document.createElement("video");
    v.controls = true; v.playsInline = true; v.src = resultVideoUrl;
    box.appendChild(v);
    const hd = quality === "hd";
    status.textContent = hd
      ? "✅ HD video ready — download your 720p clip."
      : "✅ Done! Free video is 480p — unlock to re-render it in 720p HD.";
    status.className = "status-line ok";
    unlockBtn.style.display = hd ? "none" : "inline-flex";
    downloadBtn.style.display = "inline-flex";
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
    if (tool.twoPhotos && !sourceDataUrl2) { toast("This tool needs both photos 📸📸"); return; }
    if (tool.needsTitle) {
      const t = document.getElementById("thumbTitle").value.trim();
      if (!t) { toast("Type your thumbnail title first ✍️"); return; }
      thumbTitle = t;
    }
    if (tool.styleOptions) {
      const sel = document.getElementById("styleSelect");
      const opt = tool.styleOptions.find(o => o.id === (sel && sel.value)) || tool.styleOptions[0];
      effectivePrompt = tool.prompt + " " + opt.prompt;
    }
    if (!canAfford()) { openPricing(); toast("You're out of free creations — grab credits to keep going."); return; }
    const kind = spend();
    creationId = "c_" + Date.now().toString(36);
    createBtn.disabled = true; createBtn.textContent = "⏳ Creating…";
    progress.style.display = "block";
    status.textContent = "AI is working on your photo — usually under a minute.";
    status.className = "status-line";
    try {
      if (isVideo) {
        await runVideoGeneration(isPro() ? "hd" : "free");
      } else {
      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: tool.id, prompt: effectivePrompt, image: sourceDataUrl, image2: sourceDataUrl2 || undefined })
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
      }
      shareRow.style.display = "flex";
      const resultAd = document.getElementById("resultAd");
      if (resultAd) resultAd.style.display = "block";
      wireShare(tool);
    } catch (err) {
      refund(kind);
      if (err.code === "AI_NOT_CONFIGURED") {
        status.innerHTML = "⚠ <b>AI engine not configured yet.</b> The site owner still needs to connect the AI service (server API key). Your credit was refunded — please check back soon.";
        status.className = "status-line error";
      } else {
        status.textContent = "Something went wrong: " + err.message + " Your credit was refunded.";
        status.className = "status-line error";
      }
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
    const isThumb = tool.id === "thumbnail-maker";
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    if (isThumb) {
      /* YouTube thumbnails are 16:9 — cover-crop the AI scene to 1280x720
         (HD) or 720x405 (free, same downscale rule as other tools). */
      const outW = unlocked ? 1280 : FREE_MAX_PX;
      c.width = outW; c.height = Math.round(outW * 9 / 16);
      const s = Math.max(c.width / img.width, c.height / img.height);
      const sw = c.width / s, sh = c.height / s;
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
    } else {
      const scale = unlocked ? 1 : Math.min(1, FREE_MAX_PX / img.width);
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      ctx.drawImage(img, 0, 0, c.width, c.height);
    }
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
    if (isThumb && thumbTitle) drawThumbTitle(ctx, c, thumbTitle);
    box.innerHTML = ""; box.appendChild(c);
    renderResult._canvas = c;
  }

  /* Thumbnail Maker: draw the user's EXACT title text on the canvas —
     heavy weight, thick dark stroke, drop shadow, slight tilt, wrapped to
     up to 3 lines and auto-shrunk to fit. The AI never renders the words,
     so the title can never be misspelled by the model. */
  function drawThumbTitle(ctx, c, rawTitle) {
    const words = rawTitle.toUpperCase().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const maxW = c.width * 0.92, margin = c.width * 0.045;
    let fontPx = Math.round(c.width / 7.5);
    let lines = [];
    const wrap = px => {
      ctx.font = "900 " + px + "px 'Arial Black', system-ui, sans-serif";
      const out = []; let line = "";
      for (const w of words) {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; }
        else line = test;
      }
      if (line) out.push(line);
      return out;
    };
    lines = wrap(fontPx);
    while (lines.length > 3 && fontPx > 20) { fontPx = Math.round(fontPx * 0.88); lines = wrap(fontPx); }
    if (lines.length > 3) { lines = lines.slice(0, 3); }
    const lineH = fontPx * 1.08;
    ctx.save();
    ctx.translate(margin, c.height - margin);
    ctx.rotate(-0.03);
    ctx.font = "900 " + fontPx + "px 'Arial Black', system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = fontPx / 6;
    ctx.shadowOffsetY = fontPx / 12;
    lines.forEach((ln, i) => {
      const y = -lineH * (lines.length - 1 - i);
      ctx.strokeStyle = "#111"; ctx.lineWidth = fontPx / 5;
      ctx.strokeText(ln, 0, y);
      ctx.fillStyle = i === lines.length - 1 ? "#ffd60a" : "#ffffff";
      ctx.fillText(ln, 0, y);
    });
    ctx.restore();
  }

  unlockBtn.addEventListener("click", async () => {
    if (!creationId) return;
    if (isVideo) {
      /* Video unlock = re-render at 720p (the free file is 480p and can
         never be "unlocked" in place). Costs 1 credit, or free with Pro —
         the same create + unlock two-step as the image tools. */
      if (!isPro() && state.credits <= 0) { openPricing("unlock"); return; }
      if (!isPro()) state.credits--;
      state.unlocked[creationId] = true; persist();
      unlockBtn.style.display = "none";
      progress.style.display = "block";
      try { await runVideoGeneration("hd"); toast("HD unlocked — 720p video 🎉"); }
      catch (err) {
        if (!isPro()) { state.credits++; persist(); }
        status.textContent = "HD render failed: " + err.message + " Your unlock credit was refunded.";
        status.className = "status-line error";
        unlockBtn.style.display = "inline-flex";
      } finally { progress.style.display = "none"; }
      return;
    }
    if (isPro()) { state.unlocked[creationId] = true; persist(); renderResult(); unlockBtn.style.display = "none"; toast("Pro active — HD unlocked 🎉"); return; }
    if (state.credits > 0) { state.credits--; state.unlocked[creationId] = true; persist(); renderResult(); unlockBtn.style.display = "none"; toast("HD unlocked — watermark removed 🎉"); return; }
    openPricing("unlock");
  });

  downloadBtn.addEventListener("click", () => {
    if (isVideo && resultVideoUrl) {
      const a = document.createElement("a");
      a.href = resultVideoUrl;
      a.download = "fadlab-" + tool.id + ".mp4";
      a.target = "_blank"; a.rel = "noopener";
      a.click();
      return;
    }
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
const paypalCurrency = "USD"; // USD is the only charge currency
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

/* Server-side PayPal verification (see /api/verify-paypal.js).
   After the browser capture, the order is verified on the server before
   benefits are granted. Returns one of:
     { ok: true,  fallback: true }  — endpoint answered 501
        VERIFY_NOT_CONFIGURED (PAYPAL_SECRET not set on the host yet):
        soft-launch fallback, grant on the browser capture as before.
     { ok: true,  fallback: false } — verified:true AND the captured
        amount matches the plan's USD price in PLANS.
     { ok: false, reason } — verified:false, amount/currency mismatch,
        or a network / non-501 error: do NOT grant. */
function paypalAmountMatches(amount, planKey) {
  const plan = PLANS[planKey];
  if (!plan || !amount) return false;
  const got = parseFloat(amount.value);
  return amount.currency_code === paypalCurrency &&
    Number.isFinite(got) &&
    Math.abs(got - plan.usd) < 0.005;
}

async function verifyPayPalOrder(orderId, planKey) {
  let res;
  try {
    res = await fetch("/api/verify-paypal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId })
    });
  } catch (err) {
    return { ok: false, reason: "network error (" + (err && err.message ? err.message : "request failed") + ")" };
  }
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON response */ }
  if (res.status === 501 && body && body.code === "VERIFY_NOT_CONFIGURED") {
    return { ok: true, fallback: true };
  }
  if (res.status === 200 && body && body.verified === true) {
    if (paypalAmountMatches(body.amount, planKey)) return { ok: true, fallback: false };
    return { ok: false, reason: "amount/currency mismatch" };
  }
  if (res.status === 200 && body) return { ok: false, reason: "order not verified" };
  return { ok: false, reason: "verification endpoint returned HTTP " + res.status };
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
    hint.textContent = "PayPal couldn't load. Check your connection and try again.";
    return;
  }
  const planKey = selectedPlan;
  const plan = PLANS[planKey];
  const amount = plan.usd;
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
      const orderId = (details && details.id) || (data && data.orderID) || null;
      /* Server-side verification: benefits are granted only after
         /api/verify-paypal confirms the order (verified:true + amount
         match). Soft-launch fallback: while the host has no
         PAYPAL_SECRET configured the endpoint answers 501
         VERIFY_NOT_CONFIGURED and we grant on the browser capture,
         exactly as before. Any other failure does NOT grant. */
      statusEl.textContent = "Verifying payment…";
      statusEl.className = "paypal-status";
      const verdict = await verifyPayPalOrder(orderId, planKey);
      if (verdict.fallback) {
        console.warn("[FadLab] PayPal server-side verification is not configured on the host (VERIFY_NOT_CONFIGURED) — granting on the browser capture confirmation (soft-launch fallback). Set PAYPAL_CLIENT_ID / PAYPAL_SECRET in the host env to enforce server-side verification.");
      }
      if (!verdict.ok) {
        statusEl.textContent = "⚠️ Payment verification failed (" + verdict.reason + "), so " + plan.label + " was NOT activated. If PayPal charged you, please contact support with your order ID: " + (orderId || "unknown") + " and we'll sort it out.";
        statusEl.className = "paypal-status error";
        return;
      }
      applyPaidPlan(planKey, orderId);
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

/* ---------------- AI Voice (text-to-audio) view ----------------
   The one tool with no photo: a textarea instead of the uploader.
   Free tier: up to tool.freeChars characters per creation. Longer text
   (up to tool.maxChars) is the paid tier — it spends a credit / needs Pro,
   exactly how HD unlocks gate image quality. No forced spoken watermark. */
function ttsView(tool) {
  $app.innerHTML = `
    <section class="tool-head">
      <a class="back" href="#/">← All tools</a>
      <h1><span class="emoji">${tool.emoji}</span>${tool.name}</h1>
      <p>${tool.hook} Free up to ${tool.freeChars} characters — credits/Pro unlock up to ${tool.maxChars.toLocaleString()}.</p>
    </section>
    <div class="tool-inputs">
      <label class="fld"><span>Your text</span>
        <textarea id="ttsText" maxlength="${tool.maxChars}" placeholder="Type or paste the text you want spoken…"></textarea>
      </label>
      <div class="char-count"><span id="ttsCount">0</span> / ${tool.maxChars.toLocaleString()} characters</div>
      <label class="fld"><span>Voice</span>
        <select id="ttsVoice">${tool.voices.map(v => `<option value="${v.id}">${v.label}</option>`).join("")}</select>
      </label>
      <label class="fld"><span>Speed</span>
        <select id="ttsSpeed">
          <option value="0.85">Slow · 0.85×</option>
          <option value="1" selected>Normal · 1×</option>
          <option value="1.15">Fast · 1.15×</option>
        </select>
      </label>
    </div>
    <div class="preview-wrap" style="display:block">
      <div class="frame" id="ttsResultFrame" style="display:none"><h4>Your audio</h4>
        <audio id="ttsAudio" controls></audio>
      </div>
      <div class="progress" id="progress"><i></i></div>
      <p class="status-line" id="statusLine"></p>
      <div class="actions">
        <button class="btn btn-cta" id="createBtn">🎙️ Create my voice — free</button>
        <a class="btn btn-ghost" id="ttsDownload" style="display:none" download="fadlab-voice.mp3">⬇ Download MP3</a>
      </div>
      <div id="resultAd" style="display:none">${adSlotHTML("result")}</div>
    </div>`;
  bindTts(tool);
  fillAdSlots();
  window.scrollTo({ top: 0 });
}

function bindTts(tool) {
  const textEl = document.getElementById("ttsText");
  const countEl = document.getElementById("ttsCount");
  const status = document.getElementById("statusLine");
  const progress = document.getElementById("progress");
  const createBtn = document.getElementById("createBtn");
  const audio = document.getElementById("ttsAudio");
  const dl = document.getElementById("ttsDownload");
  textEl.addEventListener("input", () => { countEl.textContent = textEl.value.length; });

  // Same credit rules as the image tools (duplicated small helpers —
  // bindTool keeps its own copies for the photo flow).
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
    const text = textEl.value.trim();
    if (!text) { toast("Type some text first ✍️"); return; }
    const paidTier = isPro() || state.credits > 0;
    if (text.length > tool.freeChars && !paidTier) {
      openPricing();
      toast("Free voice is up to " + tool.freeChars + " characters — credits/Pro unlock up to " + tool.maxChars.toLocaleString() + ".");
      return;
    }
    if (!canAfford()) { openPricing(); toast("You're out of free creations — grab credits to keep going."); return; }
    const kind = spend();
    createBtn.disabled = true; createBtn.textContent = "⏳ Creating…";
    progress.style.display = "block";
    status.textContent = "AI is recording your voice — usually under a minute.";
    status.className = "status-line";
    try {
      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: tool.id, text,
          voice: document.getElementById("ttsVoice").value,
          speed: parseFloat(document.getElementById("ttsSpeed").value) || 1
        })
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 503 && data.code === "AI_NOT_CONFIGURED") {
        refund(kind);
        status.innerHTML = "⚠ <b>AI engine not configured yet.</b> The site owner still needs to connect the AI service (server API key). Your credit was refunded — please check back soon.";
        status.className = "status-line error";
        return;
      }
      if (!r.ok) throw new Error(data.error || ("Request failed (" + r.status + ")"));
      if (!data.audio) throw new Error("The AI returned no audio. Please try again.");
      audio.src = data.audio;
      dl.href = data.audio;
      document.getElementById("ttsResultFrame").style.display = "block";
      dl.style.display = "inline-flex";
      status.textContent = "✅ Done! Press play, or download the MP3.";
      status.className = "status-line ok";
      const resultAd = document.getElementById("resultAd");
      if (resultAd) resultAd.style.display = "block";
    } catch (err) {
      refund(kind);
      status.textContent = "Something went wrong: " + err.message + " Your credit was refunded.";
      status.className = "status-line error";
    } finally {
      progress.style.display = "none";
      createBtn.disabled = false; createBtn.textContent = "🎙️ Create again";
    }
  });
}

/* ---------------- Router ---------------- */
function route() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/tool\/([\w-]+)/);
  if (m && toolById(m[1])) {
    const t = toolById(m[1]);
    if (t.type === "tts") ttsView(t); else toolView(t);
  }
  else homeView();
  refreshCreditsPill();
}
window.addEventListener("hashchange", route);
route();
bindStartButtons();
