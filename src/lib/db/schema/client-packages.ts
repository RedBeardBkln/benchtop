import { pgTable, uuid, text, timestamp, index, jsonb, bigint, check, integer } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { accounts } from './accounts'
import { clients } from './clients'

// Client data packages: a zip of everything the account holds for one client (projects, formulations
// with their process steps and nutrition, the ingredients and suppliers they use, documents), handed over
// through a private link, e.g. when off-boarding a client. See lib/client-packages-server.ts.
//
// The link's token is stored as a SHA-256 hash for lookup, plus an encrypted copy (lib/ai/key-crypto) so
// admins can copy the link again later. The zip sits in a private storage bucket only the server reads.
export const clientPackages = pgTable('client_packages', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull(), // Supabase auth UID
  tokenHash: text('token_hash').notNull().unique(),
  tokenCiphertext: text('token_ciphertext').notNull(),
  // 'building' until the zip is complete (the browser adds the Nutrition Facts panels), then 'ready'
  status: text('status').notNull(),
  // The client's name when packaged, shown on the download page
  clientName: text('client_name').notNull(),
  // A note from the firm, shown on the download page
  message: text('message'),
  // Every address the link was emailed to (lower case). Opening the package needs a code emailed to one of them.
  recipients: text('recipients').array().notNull().default(sql`'{}'::text[]`),
  // Formats chosen per part and whether costs are included (lib/export/model.ts PackageOptions)
  options: jsonb('options').$type<Record<string, unknown>>().notNull().default({}),
  // What's in it: counts, and the projects and formulations, for the download page
  contents: jsonb('contents').$type<Record<string, unknown>>().notNull().default({}),
  storagePath: text('storage_path').notNull(),
  fileName: text('file_name').notNull(),
  bytes: bigint('bytes', { mode: 'number' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  // Set once the stored zip has been removed (revoked, expired or replaced)
  fileRemovedAt: timestamp('file_removed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  readyAt: timestamp('ready_at', { withTimezone: true }),
}, (t) => [
  index('client_packages_account_idx').on(t.accountId),
  index('client_packages_client_idx').on(t.clientId),
  check('client_packages_status_chk', sql`${t.status} in ('building', 'ready')`),
])

// Every time the download page is opened, an access code is sent, tried or accepted, the zip is
// downloaded, or the link is emailed
export const clientPackageEvents = pgTable('client_package_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  packageId: uuid('package_id').notNull().references(() => clientPackages.id, { onDelete: 'cascade' }),
  // 'viewed' | 'code_sent' | 'code_failed' | 'unlocked' | 'downloaded' | 'emailed'
  kind: text('kind').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  ip: text('ip'),
  userAgent: text('user_agent'),
  // 'emailed': the addresses it went to; 'code_sent': the address the code went to
  detail: text('detail'),
}, (t) => [
  index('client_package_events_package_idx').on(t.packageId, t.at),
  check('client_package_events_kind_chk', sql`${t.kind} in ('viewed', 'code_sent', 'code_failed', 'unlocked', 'downloaded', 'emailed')`),
])

// One-time access codes for opening a package (lib/client-packages-server.ts). Only a hash is kept;
// a code works once, for 15 minutes, and stops after 5 wrong tries.
export const clientPackageCodes = pgTable('client_package_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  packageId: uuid('package_id').notNull().references(() => clientPackages.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('client_package_codes_package_idx').on(t.packageId, t.createdAt),
])
