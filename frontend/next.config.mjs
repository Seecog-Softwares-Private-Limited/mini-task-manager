import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Repo-root config (same file as Nest). Override so this wins over stray .env* in frontend/.
// The root .env hardcodes NODE_ENV=development for the Nest backend's own use;
// protect Next's own NODE_ENV (set to "production" for `next build`/`next start`,
// "development" for `next dev`) from being clobbered by that override — Next.js
// 15's build-time static generation crashes on the internal /404 page otherwise.
const nextNodeEnv = process.env.NODE_ENV;
dotenv.config({
  path: path.join(__dirname, '..', '.env'),
  override: true,
});
process.env.NODE_ENV = nextNodeEnv;

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // Repo has a root-level package-lock.json (Nest backend) alongside this one;
  // pin the tracing root so Next doesn't guess the monorepo root incorrectly.
  outputFileTracingRoot: __dirname,
  eslint: {
    // No lint config existed before the Next 15 upgrade, so `next build` never
    // linted; keep that behavior and run `npm run lint` separately instead of
    // gating the build on pre-existing lint debt unrelated to this upgrade.
    ignoreDuringBuilds: true,
  },
  env: {
    // Empty = browser calls same-origin `/api/v1`, handled by `app/api/v1/[...path]/route.ts`
    // (server-side proxy to Nest — more reliable than next.config rewrites for POST/login).
    NEXT_PUBLIC_API_URL: '',
  },
  // API proxy: see frontend/src/app/api/v1/[...path]/route.ts
};

export default nextConfig;
