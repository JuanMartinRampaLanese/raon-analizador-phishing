import type { NextConfig } from "next";

const seguridad = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  webpack(config, { isServer }) {
    if (!isServer) {
      // iconv-lite, dependencia del lector MSG, usa Buffer para texto ANSI.
      config.resolve.fallback = {
        ...config.resolve.fallback,
        buffer: "buffer/",
      };
    }
    return config;
  },
  async headers() {
    return [{ source: "/:path*", headers: seguridad }];
  },
};
export default nextConfig;
