/**
 * Local development server ONLY (not used in production hosting).
 * Serves the static site and mounts the Vercel-style functions in /api
 * so `npm run dev` behaves like the deployed site.
 * Run:  npm run dev   →  http://localhost:3000
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const name = url.pathname.replace("/api/", "").replace(/\/$/, "");
    const file = path.join(ROOT, "api", name + ".js");
    if (!fs.existsSync(file)) { res.writeHead(404, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: "No such API route." })); }
    delete require.cache[require.resolve(file)];
    const handler = require(file);
    // Minimal Vercel-style res shim: our handlers use statusCode/setHeader/end — all native.
    try { await handler(req, res); }
    catch (e) { if (!res.headersSent) { res.writeHead(500, { "Content-Type": "application/json" }); } res.end(JSON.stringify({ error: "Server error: " + e.message })); }
    return;
  }
  let p = url.pathname === "/" ? "/index.html" : url.pathname;
  let file = path.join(ROOT, p);
  /* Mirror Vercel cleanUrls: /ai-pro-headshot serves ai-pro-headshot.html. */
  if (!fs.existsSync(file) && !path.extname(p)) file = path.join(ROOT, p + ".html");
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, () => console.log("FadLab dev server → http://localhost:" + PORT));
