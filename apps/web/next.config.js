//@ts-check
const path = require('node:path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Workspace libraries ship TypeScript source; Next compiles them.
  transpilePackages: ['@adp/diagram-model', '@adp/diagram-engine', '@adp/diagram-import'],
  reactStrictMode: true,
  // Docker image: a self-contained server (node server.js) with only the files it needs.
  // Traced from the workspace root so pnpm's symlinked packages are included.
  ...(process.env.NEXT_STANDALONE === '1' && {
    output: 'standalone',
    outputFileTracingRoot: path.join(__dirname, '../..'),
  }),
};

module.exports = nextConfig;
