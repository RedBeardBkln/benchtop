# SEO punch list

Started 2026-12-01. Goal: rank for food formulation and labeling searches on Google, and get cited by AI search (ChatGPT, Perplexity, Google AI Overviews, Claude).

Ground rule: the Trust page promises "no third-party analytics", so no Google Analytics or tracking scripts. Search Console and Bing Webmaster Tools are verified by DNS and add nothing to the site.

## This week (quick wins)

- [x] **1. Verify Google Search Console and Bing Webmaster Tools by DNS, then submit the sitemap.** Needs DNS access (user). Sitemap: https://benchtop.solutions/sitemap.xml. In Bing, use "Import from Google Search Console" once Google is verified.
- [x] **2. `metadataBase`, canonical tags, Open Graph and Twitter tags, and a share image.** (`src/lib/seo.ts`, `src/app/opengraph-image.tsx`)
- [x] **3. Keyword-led page titles and descriptions** for home, features, pricing, FAQ, trust, request invite and legal pages. The homepage intro now says "food formulation software". The H1 ("Formulas that finally add up.") is kept as is.
- [x] **4. Structured data:** `Organization` + `WebSite` + `SoftwareApplication` on the home page, `SoftwareApplication` on pricing, `FAQPage` on the FAQ. No ratings until real reviews exist.
- [ ] **5. Claim review-site listings** (copy ready in `docs/listing-copy.md`): G2, Capterra (also covers GetApp and Software Advice), SourceForge, Product Hunt (plan a launch day), AlternativeTo, SaaSHub. Use one consistent one-sentence description everywhere. When the profiles exist, add their URLs to `ORGANIZATION_SAME_AS` in `src/lib/seo.ts`.

## This quarter (strategic)

- [x] **6. Make the help center public** (`/help`), index it and add it to the sitemap. Check that no page shows account data to signed-out visitors.
- [x] **7. Blog** at `/blog` and guides at `/guides`: Markdown files in `content/articles` (rendered by `lib/chat-markdown`, no MDX), `Article` structured data, "Benchtop team" byline (user's choice, 2026-12-09), RSS at `/blog/rss.xml`, sitemap entries with real `lastModified` dates. Newsletter signup waits for item 13.
- [ ] **8. Four main guides**, one per cluster, each linking to its supporting posts. The four main guides are written (2026-12-09); the supporting posts below are still to do:
  - Nutrition labeling: FDA Nutrition Facts guide; rounding rules; %DV for protein (PDCAAS); added sugars; RACC; ingredient statement order
  - Formulation math: percentages vs. weights; batch scaling; yields and process losses; unit conversions (IU to mcg, DFE)
  - Costing: cost per batch, serving and package; pricing a product
  - Business of formulating: pricing consulting work; client handoff; spec sheets; co-packers
- [x] **9. Comparison pages:** Benchtop vs ReciPal, vs ESHA Genesis R&D, vs spreadsheets, at `/compare`. Competitor facts in `src/lib/compare.ts`, checked against their own sites on 2026-12-09; re-check by 2027-06 (pricing especially).
- [ ] **10. Free tools** built on the existing calculation code: ~~IU↔mcg converter~~, ~~%DV/PDCAAS calculator~~, ~~batch scaler~~ and a Nutrition Facts rounding calculator are live at `/tools`. Still to do: RACC lookup (needs the 21 CFR 101.12 tables entered and checked; there is no RACC data in the app yet).
- [ ] **11. Landing pages** for high-intent searches: formulation software for consultants, recipe costing for food manufacturers, Supplement Facts panel software.
- [ ] **12. Product screenshots** on the home and features pages, with descriptive alt text.
- [ ] **13. Monthly "Bench Notes" newsletter** through Resend: one regulatory update, one formulation tip, one product update. Opt-in only; doubles as the beta waitlist.
- [ ] **14. Links from other sites:** IFT community, r/foodscience, food incubators and shared kitchens, university food science departments (student or teaching plan), co-packer resource pages, reporter requests (Qwoted, Featured), food startup podcasts and guest posts.
- [ ] **15. Optional:** `/llms.txt` summarizing the product and linking the main guides.
- [ ] **16. Before content starts ranking (about 4–9 months):** decide when to open sign-ups, since invite-only limits what search traffic can turn into.

## Keyword targets (estimates; no SEO tool connected yet)

High opportunity: formulation software for consultants; ReciPal / ESHA Genesis alternative; %DV for protein (PDCAAS); FDA nutrition facts rounding rules; RACC table; vitamin D IU to mcg; cooking yield and moisture loss in nutrition calculations.

Medium: how to calculate nutrition facts for a recipe; ingredient statement order; added sugars calculation; recipe costing for food manufacturers; batch scaling; Supplement Facts panel software; how to formulate a protein bar or beverage; how much to charge for food product development; food product development software.

Later, once the domain has authority: nutrition facts label generator.
