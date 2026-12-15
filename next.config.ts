import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Keep heavy server-only packages from being bundled by Next.js
  serverExternalPackages: ['@react-pdf/renderer', 'exceljs'],

  // The build the browser loaded, compared with /api/version to offer a reload after a deploy
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? '' },

  // Turbopack-specific options.
  // The previous webpack `asyncWebAssembly` experiment is no longer needed:
  // glpk.js loads its own .wasm at runtime, and no .wasm files are imported
  // directly in app code. Turbopack handles wasm natively when needed.
  turbopack: {},

  // Sign-up is open now: the old invitation request page goes to the sign-up page
  async redirects() {
    return [{ source: '/request-invite', destination: '/signup', permanent: true }]
  },
}

export default nextConfig
