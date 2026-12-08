import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { isUuid, notFoundResponse } from '@/lib/tenancy'
import { buildDocBranding } from '@/lib/export/branding-server'
import { makeClock } from '@/lib/export/build'
import { localDateStamp } from '@/lib/download-name'
import { loadDocumentClient, loadOwnDocument, renderDocument } from '@/lib/sous-chef-documents-server'
import {
  CONTENT_TYPE, contentDisposition, DOCUMENT_FORMATS, documentFileName, type DocumentFormat, type StoredDocument,
} from '@/lib/sous-chef-documents'

export const runtime = 'nodejs'
export const maxDuration = 120

type Ctx = { params: Promise<{ id: string }> }

// GET ?format=pdf|docx|xlsx: a document Sous Chef made, drawn in that format (default: the one asked for)
export async function GET(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const id = (await params).id
  if (!isUuid(id)) return notFoundResponse()
  const row = await loadOwnDocument({ account: ctx.account, access: ctx.access, user: ctx.user }, id)
  if (!row) return notFoundResponse()

  const asked = req.nextUrl.searchParams.get('format')
  if (asked && !DOCUMENT_FORMATS.includes(asked as DocumentFormat)) {
    return NextResponse.json({ error: 'Format must be pdf, docx or xlsx' }, { status: 400 })
  }
  const format = (asked ?? row.format) as DocumentFormat
  const doc = row.spec as StoredDocument

  try {
    // Every document carries the letterhead: the client's logo top left, the team's logo and details top right
    const branding = await buildDocBranding({
      accountId: ctx.account.id, accountName: ctx.account.name, teamLogoPath: ctx.account.logoPath,
      profile: ctx.profile, email: ctx.user.email,
      client: await loadDocumentClient(ctx.account.id, doc.clientId),
    })
    const file = await renderDocument(doc, format, branding)
    // The day it was made, in the person's own time zone
    const wall = makeClock(ctx.profile?.timezone ?? undefined).wall(row.createdAt)
    const date = wall ? wall.toISOString().slice(0, 10) : localDateStamp(row.createdAt)
    return new Response(new Uint8Array(file), {
      headers: {
        'Content-Type': CONTENT_TYPE[format],
        'Content-Disposition': contentDisposition(documentFileName(row.title, format, date)),
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (err) {
    console.error('[sous-chef] document render', err)
    return NextResponse.json({ error: 'The document could not be made. Try another format, or ask Sous Chef to make it again.' }, { status: 500 })
  }
}
