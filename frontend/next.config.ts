import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run build:site` writes plain files to out/, which scripts/serve.mjs hands over.
  output: process.env.SITE_EXPORT ? "export" : undefined,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
