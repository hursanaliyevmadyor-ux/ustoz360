/**
 * Xavfsizlik sarlavhalari (past xavfli to'plam). CSP va X-Frame-Options ataylab yo'q: Telegram Mini App va jonli dars (LiveKit)
 * haqiqiy qurilmada sinalmaguncha qo'shilmaydi (noto'g'ri CSP ularni buzishi mumkin).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
