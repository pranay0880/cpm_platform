/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    // Ticket attachments: up to 4 MB per file (src/lib/attachments/rules.ts), plus room for multipart overhead.
    // Vercel itself refuses request bodies over 4.5 MB.
    serverActions: { bodySizeLimit: '5mb' },
    proxyClientMaxBodySize: '5mb',
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
