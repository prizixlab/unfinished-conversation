/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(self)',
  },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  },
];

const noindexHeaders = [
  ...securityHeaders,
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Cache-Control', value: 'private, no-store' },
];

const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb'
    }
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/private/:path*', headers: noindexHeaders },
      { source: '/recover/:path*', headers: noindexHeaders },
      { source: '/access/:path*', headers: noindexHeaders },
      { source: '/purchase/:path*', headers: noindexHeaders },
      { source: '/r/:path*', headers: noindexHeaders },
      { source: '/api/access/:path*', headers: noindexHeaders },
      { source: '/api/private/:path*', headers: noindexHeaders },
      { source: '/api/pdf/:path*', headers: noindexHeaders },
    ];
  },
};

module.exports = nextConfig;
