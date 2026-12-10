import type { Metadata } from 'next'
import { LegalLayout } from '@/components/legal/legal-layout'
import {
  LEGAL_CONTACT_EMAIL, LEGAL_ENTITY_NAME, PRIVACY_EFFECTIVE_DATE, PRIVACY_VERSION,
} from '@/lib/legal'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Privacy Policy | Benchtop',
  description: 'How Benchtop collects, uses and protects personal information and formulation data.',
  path: '/legal/privacy',
})

export default function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" version={PRIVACY_VERSION} effectiveDate={PRIVACY_EFFECTIVE_DATE}>
      <section>
        <h2>Our commitment: we never sell or share your data or your clients&apos; data</h2>
        <p>
          <strong>
            We will not, under any circumstance, sell your data or your clients&apos; data, and we will not share it with
            any third party unless we are required or mandated by law.
          </strong>{' '}
          &quot;Your clients&apos; data&quot; means everything you store in Benchtop about the people and companies you
          work for, including their names, contacts, accounting and shipping details, and the projects, formulations and
          documents you create for them. The only parties that handle this data are the service providers listed in
          section 5, which process it solely on our behalf to run the features you use and may not use it for any
          purpose of their own. If we are legally compelled to disclose data, we will disclose only what is required and,
          where the law allows, tell you first.
        </p>
      </section>

      <section>
        <h2>1. Who is responsible</h2>
        <p>
          {LEGAL_ENTITY_NAME} (&quot;we&quot;) operates Benchtop and is responsible for the personal data described here.
          Contact: {LEGAL_CONTACT_EMAIL}.
        </p>
      </section>

      <section>
        <h2>2. What we collect</h2>
        <ul>
          <li><strong>Account and profile:</strong> your email address, password (stored only as a salted hash by our authentication provider), full name, company, job title, phone number and time zone (the last four are optional), and the versions and times at which you accepted the Terms and this Policy. If you sign in with Google, Google tells our authentication provider your Google account&apos;s email address, name and profile picture; we do not receive your Google password.</li>
          <li><strong>Google Calendar, if you connect it:</strong> you may connect your own Google Calendar in Settings &rarr; Calendar, with read-only access to its events. We store an encrypted access token and the connected Google account&apos;s email address. Each time you open the time log, we read that day&apos;s events (titles, times, locations, video-call links and the email addresses of the people invited) to show you your meetings, and use the invitees&apos; email domains to suggest which client a meeting is for. Event details are not stored, except for what you choose to save in a time entry (for example a meeting&apos;s title and times). Only you see your calendar; your teammates do not.</li>
          <li><strong>Workspace content you create:</strong> clients and their contacts, accounting and shipping details, projects, formulations, ingredient and nutrient data, inventory and stock levels, suppliers, equipment, process steps, batch records, and any documents, photos or labels you upload.</li>
          <li><strong>Billing:</strong> handled by Stripe. We store a Stripe customer ID and your subscription status, plan and renewal date. Your card number never reaches Benchtop.</li>
          <li><strong>Technical data:</strong> session cookies needed to keep you signed in, and server logs. We do not use advertising cookies or third-party analytics.</li>
          <li><strong>Data export records:</strong> each time someone downloads a copy of an account&apos;s data (Settings &rarr; Privacy &amp; Terms &rarr; Download my data), we record who did it, when, which parts of the data and which file formats they chose, how large the download was, and whether it completed. The record does not contain the exported data itself.</li>
          <li><strong>Sign-up spam checks:</strong> when you sign up, the form runs a Cloudflare Turnstile check to tell people from automated scripts. Cloudflare sees your IP address and browser details for that check; we receive only whether it passed.</li>
          <li><strong>Earlier invitation requests:</strong> if you requested an invitation on our website before sign-up opened, the name and email you give us and anything else you choose to add (company, role, type of business, team size, how you heard about us and what you would use Benchtop for), plus a one-way hash of your IP address and your browser type, used only to prevent spam. We do not store the IP address itself.</li>
        </ul>
      </section>

      <section>
        <h2>3. How we use it</h2>
        <p>
          To provide and secure the service, authenticate you, process your subscription, let you export or delete your
          data, and communicate with you about your account. We keep data export records so that downloads of an
          account&apos;s data can be reviewed if a question arises about whether, when or by whom data was taken out of the
          account; Benchtop staff look at them only to investigate such a concern or to support you. Information from your Google Calendar is used only to show you your own meetings in the time log and help you log time for them. Benchtop&apos;s use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements: it is not used for advertising, not sold, not used to train AI models, and not read by people except with your permission, for security, or as the law requires. Earlier invitation requests are used only to answer the
          request. We never sell personal data or workspace data, including
          your clients&apos; data (see &quot;Our commitment&quot; above). TODO: confirm with the
          operator and the AI provider&apos;s terms what is stated here about use of content for model training.
        </p>
      </section>

      <section>
        <h2>4. Tenant isolation</h2>
        <p>
          Every account is a separate workspace. Access to workspace data is restricted to the members of that account,
          and data is never shared between accounts, including inventory, suppliers, ingredients and uploaded documents.
        </p>
      </section>

      <section>
        <h2>5. Service providers (processors)</h2>
        <p>
          These providers process data only on our instructions and only to deliver the service. They are not permitted
          to sell it or use it for their own purposes.
        </p>
        <ul>
          <li><strong>Supabase</strong> &ndash; database hosting, authentication and file storage for uploaded documents, and for data export files during the short time it takes to download them.</li>
          <li><strong>Stripe</strong> &ndash; payment processing and subscription management.</li>
          <li><strong>Anthropic (our AI provider)</strong> &ndash; when an account has not added its own AI key, the images and documents submitted for label, photo and spec sheet reading are sent to Anthropic to read them, under our agreement with Anthropic. They are used to produce the result, not to train models.</li>
          <li><strong>Your own AI provider, if you add a key</strong> &ndash; once an owner or admin adds the account&apos;s own Anthropic or OpenAI API key in Settings &rarr; AI, every AI feature (such as Sous Chef, label and photo parsing, document parsing and formulation research) runs on it. The key is stored encrypted. The content you submit to those features (for example an image or PDF, ingredient and nutrition text, or a question and the workspace data it needs) is sent to that provider under your account with them and their terms. We record how much AI each account uses (the feature, model and amount, not the content) to understand how the features are used and to help with support questions.</li>
          <li><strong>USDA FoodData Central</strong> &ndash; nutrient lookups. Search terms and food IDs you request are sent to the USDA service.</li>
          <li><strong>Brave Search</strong> &ndash; web lookups. Search queries you submit are sent to Brave.</li>
          <li><strong>Vercel</strong> &ndash; hosting for the app and our website.</li>
          <li><strong>Resend</strong> &ndash; delivery of account emails, such as sign-up confirmations and password resets.</li>
          <li><strong>Cloudflare</strong> &ndash; the Turnstile spam check on the sign-up form.</li>
          <li><strong>Google</strong> &ndash; sign-in with Google, if you use it, and reading your calendar events, if you connect Google Calendar. Google processes this under its own privacy policy.</li>
        </ul>
      </section>

      <section>
        <h2>6. Your rights and controls</h2>
        <ul>
          <li><strong>Access and portability:</strong> the account owner can download a copy of the account&apos;s data from Settings &rarr; Privacy &amp; Terms &rarr; Download my data: either one zip file of spreadsheets, documents and images (Excel, Word, PDF, JPEG or PNG, chosen for each part, with your uploaded documents in their original format), or one JSON file for importing into other software. Each download is recorded (see section 2).</li>
          <li><strong>Correction:</strong> edit your profile and account details in Settings.</li>
          <li><strong>Calendar access:</strong> disconnect Google Calendar at any time in Settings &rarr; Calendar, which deletes the stored token and revokes Benchtop&apos;s access with Google. You can also remove Benchtop from your Google Account&apos;s third-party connections.</li>
          <li><strong>Deletion:</strong> Settings &rarr; Privacy &amp; Terms &rarr; Delete account permanently removes your account&apos;s data, uploaded documents and your login, and cancels your subscription.</li>
          <li>You may also contact us at {LEGAL_CONTACT_EMAIL} to exercise these rights.</li>
        </ul>
      </section>

      <section>
        <h2>7. Retention</h2>
        <p>
          We keep your data while your account exists. We keep earlier invitation requests until we have answered them,
          and delete one sooner if you ask us to at {LEGAL_CONTACT_EMAIL}. A data export file is kept only until it has been downloaded,
          and for no more than about an hour; data export records are kept while the account exists. When you delete your
          account, its workspace data, documents, export records, calendar connections, profile and login are deleted. A calendar connection is also deleted when you disconnect it or are removed from a team. Records that payment processors or the law require them to keep (for example
          invoices held by Stripe) are retained by those parties under their own policies. Backups may retain deleted data
          for a limited period before they are overwritten.
        </p>
      </section>

      <section>
        <h2>8. Security</h2>
        <p>
          We use access controls, encrypted connections and per-account data separation. No system is perfectly secure,
          so please use a strong, unique password.
        </p>
      </section>

      <section>
        <h2>9. International transfers</h2>
        <p>
          Our service providers may process data in countries other than your own. Where required we rely on appropriate
          safeguards. TODO: confirm hosting regions and transfer mechanisms.
        </p>
      </section>

      <section>
        <h2>10. Changes</h2>
        <p>
          We may update this Policy. The version and effective date above identify the current text, and we will notify
          you of material changes.
        </p>
      </section>
    </LegalLayout>
  )
}
