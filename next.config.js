const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname),
  // Disable critters optimizeCss to avoid missing module during build
  experimental: {
    optimizeCss: false,
    scrollRestoration: true,
    optimizePackageImports: ['lucide-react', 'react-icons', 'framer-motion'],
  },
  // Inject project root path and app version as environment variables
  env: {
    NEXT_PUBLIC_PROJECT_ROOT: process.cwd(),
    NEXT_PUBLIC_APP_VERSION: require('./package.json').version,
  },
  // Add webpack configuration to handle server-side code properly
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Exclude server-only modules from client bundle
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        os: false,
      };
    }
    return config;
  },
};

module.exports = nextConfig;
