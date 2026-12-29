/** @type {import('next').NextConfig} */
// Mirrors lib/api.ts: an explicit API base, or port 8000 on each host the
// console may be opened from (start-lan.bat supplies the LAN address).
const lanHost = process.env.NEXT_PUBLIC_LAN_HOST;
// The hosted demo has no API: its made-up data stays in the browser.
const apiBases = process.env.NEXT_PUBLIC_STATIC_DEMO === "1"
  ? []
  : process.env.NEXT_PUBLIC_API_BASE
  ? [process.env.NEXT_PUBLIC_API_BASE]
  : ["localhost", "127.0.0.1", ...(lanHost ? [lanHost] : [])].map((host) => `http://${host}:8000`);
const connectSources = ["'self'"];
for (const base of apiBases) {
  try {
    connectSources.push(new URL(base).origin);
  } catch {
    // An invalid address is left out, so the browser blocks it.
  }
}
if (process.env.NODE_ENV !== "production") {
  connectSources.push("ws://localhost:*", "ws://127.0.0.1:*");
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value:
      `default-src 'self'; connect-src ${connectSources.join(" ")}; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'`,
  },
];

const nextConfig = {
  devIndicators: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Add Strict-Transport-Security at the HTTPS reverse proxy, not here:
  // local development and the isolated HTTP LAN pilot must remain usable.
};

export default nextConfig;
