import type { MetadataRoute } from 'next'
import { getAppOrigin } from '@/lib/app-url'

const ORIGIN = getAppOrigin('https://benchtop.solutions')

// Search engines may index the public site; the app itself sits behind sign-in anyway
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/', '/features', '/pricing', '/faq', '/trust', '/request-invite', '/legal/', '/help', '/guides', '/blog', '/tools', '/compare'], disallow: ['/api/', '/invite/', '/package/'] },
    sitemap: `${ORIGIN}/sitemap.xml`,
  }
}
