// Which build of Benchtop is running. The browser's copy is fixed when the page is built
// (next.config.ts inlines NEXT_PUBLIC_BUILD_ID); the server's comes from the live deployment.
// Both are empty outside Vercel, which turns the update check off.

/** The build this page was loaded from. */
export const CLIENT_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? ''

/** The build serving requests now. */
export const SERVER_BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA ?? ''

/** True when the live build differs from the one this page was loaded from. */
export function isNewBuild(loaded: string, live: unknown): boolean {
  return !!loaded && typeof live === 'string' && !!live && live !== loaded
}
