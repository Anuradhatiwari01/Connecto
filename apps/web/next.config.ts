import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework.
  poweredByHeader: false,
};

export default config;
