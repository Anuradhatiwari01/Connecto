import type { NextConfig } from 'next';

// The root .env is loaded by the package scripts (node --env-file-if-exists), not here: setting
// process.env from inside this file does not reach the request handlers. Fixed when the app is
// built, because Next bakes rewrites into its routing table.
const apiUrl = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

const config: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework.
  poweredByHeader: false,
  // Browser calls go to this site's /api, which Next forwards to the API. Same origin means no
  // CORS rules to get wrong, and the API address stays out of the browser.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }];
  },
};

export default config;
