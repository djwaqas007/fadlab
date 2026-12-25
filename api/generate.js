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
 * Response: 200 { image: "<url or data URL>", text?: "<roast text>" }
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

/* ---------- Replicate (image-to-image) ---------- */
async function generateWithReplicate({ prompt, image }) {
  const model = process.env.REPLICATE_MODEL || "black-forest-labs/flux-kontext-pro";
  const create = await fetch("https://api.replicate.com/v1/models/" + model + "/predictions", {
    method: "POST",
    headers: { Authorization: "Bearer " + REPLICATE_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ input: { prompt, input_image: image, output_format: "jpg", safety_tolerance: 2 } })
  });
  if (!create.ok) throw new Error("Replicate error " + create.status + ": " + (await create.text()).slice(0, 300));
  let pred = await create.json();
  const pollUrl = pred.urls && pred.urls.get;
  const deadline = Date.now() + 110_000; // stay inside serverless limits
  while (pred.status !== "succeeded" && pred.status !== "failed" && pred.status !== "canceled") {
    if (Date.now() > deadline) throw new Error("AI generation timed out. Please try again.");
    await new Promise(r => setTimeout(r, 2500));
    const p = await fetch(pollUrl, { headers: { Authorization: "Bearer " + REPLICATE_TOKEN } });
    pred = await p.json();
  }
  if (pred.status !== "succeeded") throw new Error("AI generation failed: " + (pred.error || pred.status));
  const out = Array.isArray(pred.output) ? pred.output[0] : pred.output;
  if (!out) throw new Error("AI returned no output.");
  return { status: 200, body: { image: out } };
}

/* ---------- OpenAI (image edits + roast text) ---------- */
async function generateWithOpenAI({ tool, prompt, image }) {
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
  form.append("image", new Blob([buf], { type: m[1] }), "photo." + (m[1].includes("png") ? "png" : "jpg"));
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

  const { tool, prompt, image } = body || {};
  if (!prompt || !image) return send(res, 400, { error: "Missing 'prompt' or 'image'." });
  if (typeof image !== "string" || !image.startsWith("data:image/"))
    return send(res, 400, { error: "'image' must be an image data URL." });
  if (image.length > 8_000_000) return send(res, 413, { error: "Image too large (max ~6 MB)." });

  try {
    const result = REPLICATE_TOKEN
      ? (tool === "roast-me"
          ? { status: 501, body: { error: "Roast Me needs a text/vision provider: set OPENAI_API_KEY for this tool, or point REPLICATE_MODEL at a vision-language model." } }
          : await generateWithReplicate({ prompt, image }))
      : await generateWithOpenAI({ tool, prompt, image });
    return send(res, result.status, result.body);
  } catch (err) {
    return send(res, 502, { error: "AI generation failed: " + err.message });
  }
};
