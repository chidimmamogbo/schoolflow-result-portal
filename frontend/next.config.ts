import type { NextConfig } from "next";

// Locally, /api goes to the FastAPI server on this machine (CHANGE 2026-11-12 A).
// On Vercel, vercel.json routes /api to the backend service, so this is
// development only. Set API_DEV_URL to use another address.
// The end-to-end tests run a production build (`next start`), so it sends /api
// to the test API only when E2E_API_URL is set at build time (CHANGE G); it is
// never set on Vercel.
const apiDevUrl = process.env.API_DEV_URL ?? "http://127.0.0.1:8000";

export async function devRewrites(
  nodeEnv: string | undefined,
  e2eApiUrl: string | undefined = undefined,
) {
  const target = nodeEnv === "development" ? apiDevUrl : e2eApiUrl;
  return target
    ? [{ source: "/api/:path*", destination: `${target}/api/:path*` }]
    : [];
}

// The proxy gives up on a request after 30 seconds (Next.js 16.4.5 default).
// A laptop running the browser, Next.js, the API and Docker at once can be 20
// to 40 times slower than usual, so the end-to-end build waits 2 minutes
// (CHANGE H). Undefined keeps the default everywhere else.
export function e2eProxyTimeout(e2eApiUrl: string | undefined) {
  return e2eApiUrl ? 120_000 : undefined;
}

const nextConfig: NextConfig = {
  experimental: {
    proxyTimeout: e2eProxyTimeout(process.env.E2E_API_URL),
  },
  // The end-to-end tests build and run their own copy beside yours (Phase 9),
  // so they build into their own folder; unset, it is the usual .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  rewrites: () => devRewrites(process.env.NODE_ENV, process.env.E2E_API_URL),
};

export default nextConfig;
