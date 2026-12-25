// File: next.config.js

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    // Otherwise Next.js looks for lock files and takes the topmost folder with one, for example your home folder.
    root: __dirname,
  },
  experimental: {
    // Saving the cache of `npm run dev` to disk doubles its memory for a moment, from 1.4 to 2.8 GB.
    turbopackFileSystemCacheForDev: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "http",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "source.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "i.imgur.com",
      },
      {
        protocol: "http",
        hostname: "i.imgur.com",
      },
    ],
  },
  headers: async () => {
    // В продакшене разрешаем только свой домен (или список доверенных).
    // По умолчанию берем из NEXT_PUBLIC_APP_URL. Если нет - пускаем временно все, либо локалхост.
    const allowedOrigin = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === 'development' ? '*' : '');

    const cspHeader = `
      default-src 'self';
      script-src 'self' 'unsafe-eval' 'unsafe-inline' https://js.stripe.com https://maps.googleapis.com;
      style-src 'self' 'unsafe-inline';
      img-src 'self' blob: data: https://res.cloudinary.com https://source.unsplash.com https://images.unsplash.com https://i.imgur.com https://maps.googleapis.com https://maps.gstatic.com *.googleapis.com *.gstatic.com;
      font-src 'self' data:;
      object-src 'none';
      base-uri 'self';
      form-action 'self';
      frame-ancestors 'none';
      frame-src 'self' https://js.stripe.com;
      connect-src 'self' https://maps.googleapis.com https://api.stripe.com;
    `.replace(/\s{2,}/g, ' ').trim();

    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader,
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Credentials", value: "true" },
          { key: "Access-Control-Allow-Origin", value: allowedOrigin },
          { key: "Access-Control-Allow-Methods", value: "GET,OPTIONS,PATCH,DELETE,POST,PUT" },
          {
            key: "Access-Control-Allow-Headers",
            value: "X-CSRF-Token, X-Forwarded-Host, X-API-Key, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, X-Response-Time",
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
