import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@node-rs/argon2', 'sharp'],
  images: {
    unoptimized: true,
  },
  webpack: (config, { dev }) => {
    if (dev) {
      const usePolling = process.env.WATCHPACK_POLLING === 'true';
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          '**/node_modules/**',
          '**/.next/**',
          '**/.git/**',
          '**/.local/**',
          '**/storage/**',
        ],
        ...(usePolling ? { poll: 1000, aggregateTimeout: 300 } : {}),
      };
    }
    return config;
  },
};

export default nextConfig;
