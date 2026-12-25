/** @type {import('next').NextConfig} */
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";
const connectSources = ["'self'"];
try {
  const apiOrigin = new URL(apiBase).origin;
  if (apiOrigin !== "'self'" && !connectSources.includes(apiOrigin)) {
    connectSources.push(apiOrigin);
  }
} catch {
  // Invalid NEXT_PUBLIC_API_BASE falls back to 'self' only.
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
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Add Strict-Transport-Security at the HTTPS reverse proxy, not here:
  // local development and the isolated HTTP LAN pilot must remain usable.
};

export default nextConfig;
