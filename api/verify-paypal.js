/**
 * FadLab — PayPal server-side order verification (PENDING — not yet active).
 *
 * WHY THIS EXISTS
 * Today the frontend grants credits/unlocks on PayPal's in-browser capture
 * confirmation (Smart Buttons onApprove). That is acceptable for a soft
 * launch, but a technical user can call the client-side grant path without
 * really paying. The fix is server-side verification with the PayPal app
 * SECRET — which only the account owner holds, and which must NEVER be
 * committed to this repo or pasted into chat.
 *
 * TO SWITCH IT ON (owner does this in the hosting dashboard, not in code):
 *   1. developer.paypal.com → Apps & Credentials → Live → app "FadLab"
 *      → copy the Secret.
 *   2. In Vercel: Project → Settings → Environment Variables, add:
 *        PAYPAL_CLIENT_ID   = (the same public Client ID used in app.js)
 *        PAYPAL_SECRET      = (the secret from step 1)
 *      Redeploy.
 *   3. In app.js, after actions.order.capture(), POST { orderId } to
 *      /api/verify-paypal and only call applyPaidPlan() when the response
 *      is { verified: true }. (The hook point is marked with a NOTE
 *      comment in app.js → renderPayPalButtons → onApprove.)
 *
 * Until PAYPAL_SECRET is set, this endpoint returns 501
 * { verified: false, code: "VERIFY_NOT_CONFIGURED" } so nothing can
 * accidentally depend on it.
 */

const CLIENT_ID = process.env.PAYPAL_CLIENT_ID || "";
const SECRET = process.env.PAYPAL_SECRET || "";
const PAYPAL_API = "https://api-m.paypal.com"; // Live. Sandbox: https://api-m.sandbox.paypal.com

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

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { verified: false, error: "Method not allowed. Use POST." });

  if (!CLIENT_ID || !SECRET) {
    return send(res, 501, {
      verified: false,
      code: "VERIFY_NOT_CONFIGURED",
      error: "PayPal server-side verification is not configured yet: PAYPAL_CLIENT_ID / PAYPAL_SECRET env vars are not set on the server. See README.md."
    });
  }

  let body;
  try { body = await readBody(req); } catch { return send(res, 400, { verified: false, error: "Invalid JSON body." }); }
  const orderId = body && body.orderId;
  if (!orderId) return send(res, 400, { verified: false, error: "Missing 'orderId'." });

  try {
    // 1) OAuth token (client credentials — this is why the SECRET stays server-side)
    const basic = Buffer.from(CLIENT_ID + ":" + SECRET).toString("base64");
    const tokRes = await fetch(PAYPAL_API + "/v1/oauth2/token", {
      method: "POST",
      headers: { Authorization: "Basic " + basic, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials"
    });
    if (!tokRes.ok) throw new Error("PayPal OAuth failed (" + tokRes.status + ")");
    const { access_token } = await tokRes.json();

    // 2) Fetch the order and require a COMPLETED capture to our own account
    const ordRes = await fetch(PAYPAL_API + "/v2/checkout/orders/" + encodeURIComponent(orderId), {
      headers: { Authorization: "Bearer " + access_token }
    });
    if (!ordRes.ok) throw new Error("PayPal order lookup failed (" + ordRes.status + ")");
    const order = await ordRes.json();

    const unit = (order.purchase_units || [])[0] || {};
    const capture = ((unit.payments || {}).captures || [])[0] || {};
    const verified =
      order.status === "COMPLETED" &&
      capture.status === "COMPLETED" &&
      !!(capture.id);

    // The caller MUST additionally compare capture.amount.value /
    // currency_code against the plan price it sold (see README) before
    // granting benefits — amounts are returned here for that check.
    return send(res, 200, {
      verified,
      orderStatus: order.status || null,
      captureId: capture.id || null,
      amount: capture.amount || null,
      payerEmail: (order.payer && order.payer.email_address) || null
    });
  } catch (err) {
    return send(res, 502, { verified: false, error: "Verification failed: " + err.message });
  }
};
