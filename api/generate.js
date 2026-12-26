/**
 * FadLab — server-side AI generation endpoint (Vercel serverless function).
 *
 * The API key lives ONLY here, on the server, read from an environment
 * variable. It is never shipped to the browser.
 *
 * Configure ONE provider in your hosting env vars:
 *   REPLICATE_API_TOKEN   (preferred — image-to-image models)
 *     optional: REPLICATE_MODEL — a Replicate official model slug whose
 *               inputs accept { input_image, prompt }. Defaults to
 *               "black-forest-labs/flux-kontext-pro". No version hash is
 *               needed: the official-model endpoint is used.
 *   — or —
 *   OPENAI_API_KEY        (uses OpenAI image edits, model "gpt-image-1")
 *     optional: OPENAI_IMAGE_MODEL to override the model name.
 *
 * If NEITHER key is set, this endpoint returns:
 *   HTTP 503  { code: "AI_NOT_CONFIGURED", error: "AI engine not configured yet…" }
 * and the frontend shows that state honestly. It never fabricates a result.
 *
 * Request:  POST { tool, prompt, image }   image = data URL (image/jpeg|png)
 *           Two-photo tools also send image2 (data URL) — routed to a
 *           multi-image model (REPLICATE_MULTI_MODEL, default
 *           google/nano-banana, input image_input: [image, image2]).
 *           Video tools send { tool, type: "video", prompt, image, quality }
 *           ("free" → 480p, "hd" → 720p; REPLICATE_VIDEO_MODEL).
 *           AI Voice sends { tool: "ai-voice", text, voice, speed }
 *           (REPLICATE_TTS_MODEL, default minimax/speech-02-turbo).
 * Response: 200 { image: "<url or data URL>", text?: "<roast text>",
 *                 video?: "<mp4 url>", audio?: "<mp3 url or data URL>" }
 */

const REPLICATE_TOKEN = process.env.REPLICATE_API_TOKEN || "";
const OPENAI_KEY = process.env.OPENAI_API_KEY || "";

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  if (req.body) return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/* ---------- Replicate (shared prediction helper) ---------- */
/* Creates a prediction on an official model and polls until it finishes.
   timeoutMs defaults to ~110s (image models); video passes a longer budget
   and vercel.json gives this function a matching maxDuration. */
async function replicateRun(model, input, timeoutMs = 110_000) {
  const create = await fetch("https://api.replicate.com/v1/models/" + model + "/predictions", {
    method: "POST",
    headers: { Authorization: "Bearer " + REPLICATE_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ input })
  });
  if (!create.ok) throw new Error("Replicate error " + create.status + ": " + (await create.text()).slice(0, 300));
  let pred = await create.json();
  const pollUrl = pred.urls && pred.urls.get;
  const deadline = Date.now() + timeoutMs;
  while (pred.status !== "succeeded" && pred.status !== "failed" && pred.status !== "canceled") {
    if (Date.now() > deadline) throw new Error("AI generation timed out. Please try again.");
    await new Promise(r => setTimeout(r, 2500));
    const p = await fetch(pollUrl, { headers: { Authorization: "Bearer " + REPLICATE_TOKEN } });
    pred = await p.json();
  }
  if (pred.status !== "succeeded") throw new Error("AI generation failed: " + (pred.error || pred.status));
  const out = Array.isArray(pred.output) ? pred.output[0] : pred.output;
  if (!out) throw new Error("AI returned no output.");
  return out;
}

/* ---------- Replicate (image-to-image) ---------- */
async function generateWithReplicate({ prompt, image, image2 }) {
  /* Two-photo tools (hug-younger-self, future-baby): the default model
     (flux-kontext-pro) accepts ONE input image only, so a second photo is
     routed to a multi-image model — google/nano-banana, whose input schema
     takes image_input as an array of images. Both photos genuinely reach
     the model; nothing is composited or faked. Override with
     REPLICATE_MULTI_MODEL (any official model with an image_input array). */
  if (image2) {
    const multiModel = process.env.REPLICATE_MULTI_MODEL || "google/nano-banana";
    const out = await replicateRun(multiModel, { prompt, image_input: [image, image2], output_format: "jpg" });
    return { status: 200, body: { image: out } };
  }
  const model = process.env.REPLICATE_MODEL || "black-forest-labs/flux-kontext-pro";
  const out = await replicateRun(model, { prompt, input_image: image, output_format: "jpg", safety_tolerance: 2 });
  return { status: 200, body: { image: out } };
}

/* ---------- OpenAI (image edits + roast text) ---------- */
async function generateWithOpenAI({ tool, prompt, image, image2 }) {
  if (tool === "roast-me") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + OPENAI_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_TEXT_MODEL || "gpt-4o-mini",
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: image } }
          ]
        }],
        max_tokens: 220
      })
    });
    if (!r.ok) throw new Error("OpenAI error " + r.status + ": " + (await r.text()).slice(0, 300));
    const data = await r.json();
    const text = data.choices && data.choices[0] && data.choices[0].message.content;
    if (!text) throw new Error("AI returned no roast text.");
    return { status: 200, body: { text } };
  }
  // Image edit: data URL -> Blob -> multipart form
  const m = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/.exec(image || "");
  if (!m) throw new Error("Uploaded image format not recognised.");
  const buf = Buffer.from(m[2], "base64");
  const form = new FormData();
  form.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-1");
  form.append("prompt", prompt);
  if (image2) {
    // Two-photo tools: gpt-image-1 edits accepts multiple images as image[].
    const m2 = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/.exec(image2);
    if (!m2) throw new Error("Second uploaded image format not recognised.");
    form.append("image[]", new Blob([buf], { type: m[1] }), "photo1." + (m[1].includes("png") ? "png" : "jpg"));
    form.append("image[]", new Blob([Buffer.from(m2[2], "base64")], { type: m2[1] }), "photo2." + (m2[1].includes("png") ? "png" : "jpg"));
  } else {
    form.append("image", new Blob([buf], { type: m[1] }), "photo." + (m[1].includes("png") ? "png" : "jpg"));
  }
  form.append("size", "1024x1024");
  const r = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: "Bearer " + OPENAI_KEY },
    body: form
  });
  if (!r.ok) throw new Error("OpenAI error " + r.status + ": " + (await r.text()).slice(0, 300));
  const data = await r.json();
  const item = data.data && data.data[0];
  if (!item) throw new Error("AI returned no image.");
  const imageOut = item.url || ("data:image/png;base64," + item.b64_json);
  return { status: 200, body: { image: imageOut } };
}

/* ---------- Image-to-video (AI Hug Video / AI Baby Dance Video) ----------
   Model: wan-video/wan-2.5-i2v (Replicate official model). Inputs per its
   schema: image, prompt, resolution ("480p" | "720p" | "1080p"), duration
   (5 | 10 seconds). Free tier renders 480p; the HD unlock renders 720p —
   the free file is never the full-quality one (video is not watermarked
   client-side). Replicate list pricing (checked Dec 2026): $0.05/second at
   480p and $0.10/second at 720p, so a 5-second clip costs ~$0.25 (free
   tier) / ~$0.50 (HD). Generation can take minutes — hence the long poll
   budget here and maxDuration 300 for this function in vercel.json. */
async function generateVideo({ prompt, image, quality }) {
  const model = process.env.REPLICATE_VIDEO_MODEL || "wan-video/wan-2.5-i2v";
  const resolution = quality === "hd" ? "720p" : "480p";
  const out = await replicateRun(model, { image, prompt, resolution, duration: 5 }, 270_000);
  return { status: 200, body: { video: out } };
}

/* ---------- Text-to-speech (AI Voice tool) ----------
   Default model: minimax/speech-02-turbo (Replicate official model).
   Inputs per its schema: text (max 5,000 chars), voice_id (system voices),
   speed (0.5–2). Output: an MP3 URL. Override with REPLICATE_TTS_MODEL.
   Fallback: OpenAI /v1/audio/speech (tts-1) with a voice-name mapping,
   returning the MP3 as a data URL. */
const TTS_VOICE_MAP_OPENAI = { Wise_Woman: "nova", Deep_Voice_Man: "onyx", Calm_Woman: "shimmer", Casual_Guy: "echo" };
async function generateTTS({ text, voice, speed }) {
  if (REPLICATE_TOKEN) {
    const model = process.env.REPLICATE_TTS_MODEL || "minimax/speech-02-turbo";
    const out = await replicateRun(model, {
      text,
      voice_id: voice || "Wise_Woman",
      speed: typeof speed === "number" ? speed : 1
    });
    return { status: 200, body: { audio: out } };
  }
  const r = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: "Bearer " + OPENAI_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_TTS_MODEL || "tts-1",
      input: text,
      voice: TTS_VOICE_MAP_OPENAI[voice] || "nova",
      speed: typeof speed === "number" ? speed : 1,
      response_format: "mp3"
    })
  });
  if (!r.ok) throw new Error("OpenAI TTS error " + r.status + ": " + (await r.text()).slice(0, 300));
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: 200, body: { audio: "data:audio/mpeg;base64," + buf.toString("base64") } };
}

/* ---------- Handler ---------- */
module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed. Use POST." });

  if (!REPLICATE_TOKEN && !OPENAI_KEY) {
    return send(res, 503, {
      code: "AI_NOT_CONFIGURED",
      error: "AI engine not configured yet: no AI API key is set on the server (REPLICATE_API_TOKEN or OPENAI_API_KEY). See README.md."
    });
  }

  let body;
  try { body = await readBody(req); }
  catch { return send(res, 400, { error: "Invalid JSON body." }); }

  const { tool, prompt, image, image2 } = body || {};

  /* AI Voice (text-to-audio) takes text instead of a photo. */
  if (tool === "ai-voice") {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) return send(res, 400, { error: "Missing 'text'." });
    if (text.length > 5000) return send(res, 413, { error: "Text too long (max 5,000 characters)." });
    /* The frontend sends friendly voice keys ("deep-man", "wise-woman",
       "calm-woman", "casual-guy"); MiniMax needs its exact system voice
       IDs — an unknown ID fails the whole prediction with ModelError
       E006 "input was invalid" (verified live 2026-12-26). Map here;
       anything unrecognised falls back to the default voice. */
    const TTS_VOICE_IDS = {
      "wise-woman": "Wise_Woman",
      "deep-man": "Deep_Voice_Man",
      "calm-woman": "Calm_Woman",
      "casual-guy": "Casual_Guy"
    };
    const voiceId = TTS_VOICE_IDS[body.voice] || body.voice || "Wise_Woman";
    try {
      const result = await generateTTS({ text, voice: voiceId, speed: body.speed });
      return send(res, result.status, result.body);
    } catch (err) {
      return send(res, 502, { error: "AI voice generation failed: " + err.message });
    }
  }

  if (!prompt || !image) return send(res, 400, { error: "Missing 'prompt' or 'image'." });
  if (typeof image !== "string" || !image.startsWith("data:image/"))
    return send(res, 400, { error: "'image' must be an image data URL." });
  if (image.length > 8_000_000) return send(res, 413, { error: "Image too large (max ~6 MB)." });
  if (image2 !== undefined) {
    if (typeof image2 !== "string" || !image2.startsWith("data:image/"))
      return send(res, 400, { error: "'image2' must be an image data URL." });
    if (image2.length > 8_000_000) return send(res, 413, { error: "Second image too large (max ~6 MB)." });
  }

  try {
    /* Video tools: image-to-video via Replicate only. */
    if (body.type === "video") {
      if (!REPLICATE_TOKEN) {
        return send(res, 501, { error: "Video tools need the Replicate provider: set REPLICATE_API_TOKEN on the server." });
      }
      const v = await generateVideo({ prompt, image, quality: body.quality });
      return send(res, v.status, v.body);
    }
    const result = REPLICATE_TOKEN
      ? (tool === "roast-me"
          ? { status: 501, body: { error: "Roast Me needs a text/vision provider: set OPENAI_API_KEY for this tool, or point REPLICATE_MODEL at a vision-language model." } }
          : await generateWithReplicate({ prompt, image, image2 }))
      : await generateWithOpenAI({ tool, prompt, image, image2 });
    return send(res, result.status, result.body);
  } catch (err) {
    return send(res, 502, { error: "AI generation failed: " + err.message });
  }
};
