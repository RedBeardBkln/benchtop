'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react'
import { readErrorMessage } from '@/lib/utils'
import { DOCUMENT_FORMAT_LABEL, DOCUMENT_FORMATS, type DocumentFormat, type DocumentView } from '@/lib/sous-chef-documents'

// A document Sous Chef made, shown in the chat under the reply that made it. It downloads in the format
// the person asked for, and in the other two as well. The file is drawn on the server at each download.

/** The file name from a Content-Disposition header (the UTF-8 one when given) */
function fileNameOf(header: string | null, fallback: string): string {
  if (!header) return fallback
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (utf8) {
    try { return decodeURIComponent(utf8[1]) } catch { /* fall through to the plain name */ }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1] ?? fallback
}

function saveBlob(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

export function DocumentCard({ document: doc }: { document: DocumentView }) {
  const [busy, setBusy] = useState<DocumentFormat | null>(null)
  const others = DOCUMENT_FORMATS.filter(f => f !== doc.format)
  const Icon = doc.format === 'xlsx' ? FileSpreadsheet : FileText

  async function download(format: DocumentFormat) {
    setBusy(format)
    try {
      const r = await fetch(`/api/sous-chef/documents/${doc.id}?format=${format}`)
      if (!r.ok) throw new Error(await readErrorMessage(r, 'Could not download the document'))
      saveBlob(await r.blob(), fileNameOf(r.headers.get('Content-Disposition'), `${doc.title}.${format}`))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white text-sm p-3 space-y-3">
      <div className="flex items-start gap-3">
        <div className="shrink-0 w-9 h-9 rounded-md bg-amber-50 text-amber-700 flex items-center justify-center">
          <Icon size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-gray-900 break-words">{doc.title}</p>
          <p className="text-xs text-gray-500 mt-0.5">{DOCUMENT_FORMAT_LABEL[doc.format]} · {doc.summary}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-100 pt-3">
        <button
          onClick={() => download(doc.format)} disabled={busy != null}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {busy === doc.format ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          Download {DOCUMENT_FORMAT_LABEL[doc.format]}
        </button>
        <span className="text-xs text-gray-500">Also as</span>
        {others.map(f => (
          <button
            key={f} onClick={() => download(f)} disabled={busy != null}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {busy === f ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
            {DOCUMENT_FORMAT_LABEL[f]}
          </button>
        ))}
      </div>
    </div>
  )
}
