import type { Metadata } from 'next'
import { FAQ_GROUPS, PRICING } from '@/lib/site-content'

// The production origin. Canonical URLs and structured data always point here, even on preview
// deployments, so search engines never index a preview URL as the real page.
export const SITE_URL = 'https://benchtop.solutions'
export const SITE_NAME = 'Benchtop'

// One sentence used everywhere Benchtop is described to search engines and directories.
// Keep listings on G2, Capterra, Product Hunt etc. word-for-word the same.
export const SITE_DESCRIPTION =
  'Benchtop is food formulation software for food, beverage and supplement developers: recipes, live nutrition, Nutrition Facts panels, ingredient statements and costing in one workspace.'

// Profiles that are Benchtop's own (G2, Capterra, LinkedIn, Product Hunt...). Add each one once it
// exists; search engines use them to tell Benchtop apart from lab benchtops.
export const ORGANIZATION_SAME_AS: string[] = []

// The share image, rendered by app/opengraph-image.tsx. Named explicitly because a page that sets
// its own `openGraph` no longer inherits the file-based image.
const SHARE_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: 'Benchtop: food formulation software, from bench to label',
}

// Metadata for a public page: an absolute title, the description, its canonical URL, and the
// Open Graph and Twitter tags with the share image.
export function pageMetadata({
  title,
  description,
  path,
}: {
  title: string
  description: string
  path: string
}): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      type: 'website',
      locale: 'en_US',
      images: [SHARE_IMAGE],
    },
    twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE] },
  }
}

// Structured data (schema.org JSON-LD)

const ORGANIZATION_ID = `${SITE_URL}/#organization`

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icons/512`,
    description: SITE_DESCRIPTION,
    ...(ORGANIZATION_SAME_AS.length ? { sameAs: ORGANIZATION_SAME_AS } : {}),
  }
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: SITE_URL,
    publisher: { '@id': ORGANIZATION_ID },
  }
}

// No aggregateRating until there are real, published reviews to point to.
export function softwareApplicationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/#software`,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Food formulation software',
    operatingSystem: 'Web browser',
    publisher: { '@id': ORGANIZATION_ID },
    offers: [
      {
        '@type': 'Offer',
        name: 'Monthly, per user',
        price: PRICING.monthly.toFixed(2),
        priceCurrency: 'USD',
        url: `${SITE_URL}/pricing`,
      },
      {
        '@type': 'Offer',
        name: 'Yearly, per user',
        price: PRICING.yearly.toFixed(2),
        priceCurrency: 'USD',
        url: `${SITE_URL}/pricing`,
      },
    ],
  }
}

// The public FAQ by default; a help section passes its own questions (as plain text)
export function faqPageJsonLd(faqs: { q: string; a: string }[] = FAQ_GROUPS.flatMap(g => g.faqs)) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }
}

// Breadcrumbs for nested public pages, e.g. Help › Formulations. Paths are site-relative.
export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  }
}

// A guide or blog post. The author is the organization: articles are signed "Benchtop team".
export function articleJsonLd(article: {
  title: string
  description: string
  path: string
  published: string
  updated: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.description,
    url: `${SITE_URL}${article.path}`,
    mainEntityOfPage: `${SITE_URL}${article.path}`,
    datePublished: article.published,
    dateModified: article.updated,
    author: { '@type': 'Organization', '@id': ORGANIZATION_ID, name: SITE_NAME, url: SITE_URL },
    publisher: { '@type': 'Organization', '@id': ORGANIZATION_ID, name: SITE_NAME, url: SITE_URL },
    image: `${SITE_URL}/opengraph-image`,
    inLanguage: 'en-US',
  }
}
