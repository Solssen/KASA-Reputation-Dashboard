import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/hotels",
        destination: "/properties",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
