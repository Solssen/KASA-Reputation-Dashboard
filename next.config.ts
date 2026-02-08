import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/properties",
        destination: "/hotels",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
