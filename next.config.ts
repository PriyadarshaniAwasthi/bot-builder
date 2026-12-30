import type { NextConfig } from 'next';

export default {
  turbopack: { root: __dirname },
  // Loaded as is, so it can find the Claude sign-in saved on this computer
  serverExternalPackages: ['@anthropic-ai/sdk'],
} satisfies NextConfig;
