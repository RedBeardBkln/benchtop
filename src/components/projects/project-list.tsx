'use client'

import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { Plus, FolderOpen, FileSpreadsheet, Archive } from 'lucide-react'
import type { ProjectSummary } from '@/lib/types'
import { NewProjectDialog } from './new-project-dialog'
import { useImportDrafts } from '@/components/formulations/import/use-import-drafts'
import { Term } from '@/components/term'
import type { StartHereStep } from '@/lib/start-here'
import { StartHere } from './start-here'

// `canCreate` is false for team members without edit access to any client or to all projects.
// `startHere` is the new-account checklist, for owners and admins until it's done.
export function ProjectList({ canCreate = true, startHere }: {
  canCreate?: boolean
  startHere?: { accountId: string; steps: StartHereStep[] } | null
}) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const { data: importDrafts = [] } = useImportDrafts()

  const { data: projects, isLoading } = useQuery<ProjectSummary[]>({
    queryKey: ['projects'],
    queryFn: () => fetch('/api/projects').then(r => r.json()),
  })

  // Archived projects stay out of the list until asked for, then show after the active ones, faded
  const active = projects?.filter(p => p.status !== 'archived') ?? []
  const archived = projects?.filter(p => p.status === 'archived') ?? []
  const shown = showArchived ? [...active, ...archived] : active

  return (
    <>
      <div className="px-4 py-5 sm:px-8 sm:py-8">
        <div className="flex items-center justify-between mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Projects</h1>
            <p className="text-sm text-gray-500 mt-1">Formulation projects</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Link
              href="/formulations/import"
              data-tour="projects-import"
              data-tip="Build a formulation from an Excel or CSV file. You choose its project and review it before it’s created."
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 bg-white text-gray-700 text-sm
                         font-medium rounded-md hover:bg-gray-50 transition-colors"
            >
              <FileSpreadsheet size={15} /> Import formulation
            </Link>
            {canCreate && (
              <button
                onClick={() => setDialogOpen(true)}
                data-tour="projects-new"
                data-tip="Create a folder for a new product idea, to hold its formulations and nutrition targets"
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm
                           font-medium rounded-md hover:bg-blue-700 transition-colors"
              >
                <Plus size={15} /> New project
              </button>
            )}
          </div>
        </div>

        {startHere && (
          <StartHere accountId={startHere.accountId} steps={startHere.steps} onNewProject={() => setDialogOpen(true)} />
        )}

        {importDrafts.length > 0 && (
          <Link
            href="/formulations/import"
            data-tip="Imports saved before they were complete. Open the import page to finish or discard them."
            className="flex items-center gap-2 mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 hover:bg-amber-100"
          >
            <FileSpreadsheet size={15} />
            You have {importDrafts.length} unfinished import{importDrafts.length === 1 ? '' : 's'}. Finish {importDrafts.length === 1 ? 'it' : 'them'} to add the formulation{importDrafts.length === 1 ? '' : 's'} to your account →
          </Link>
        )}

        {isLoading ? (
          <div className="text-sm text-gray-400">Loading…</div>
        ) : !projects?.length ? (
          <div data-tour="projects-list" className="rounded-lg border border-dashed border-gray-200 bg-white p-12 text-center">
            <FolderOpen size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-sm text-gray-400">
              {canCreate ? 'No projects yet.' : 'No projects have been shared with you yet.'}
            </p>
            {canCreate && (
              <button
                onClick={() => setDialogOpen(true)}
                className="mt-3 text-sm text-blue-600 hover:underline"
              >
                Create your first project →
              </button>
            )}
          </div>
        ) : (
          <>
          {archived.length > 0 && (
            <div className="flex justify-end mb-3">
              <button
                type="button"
                onClick={() => setShowArchived(v => !v)}
                aria-pressed={showArchived}
                data-tip={showArchived ? 'Hide archived projects from the list' : 'Show archived projects, faded, below the active ones'}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-gray-200 bg-white rounded-md text-gray-500 hover:bg-gray-50 transition-colors"
              >
                <Archive size={12} />
                {showArchived ? 'Hide archived' : `Archived (${archived.length})`}
              </button>
            </div>
          )}
          {shown.length === 0 ? (
            <div data-tour="projects-list" className="rounded-lg border border-dashed border-gray-200 bg-white p-12 text-center">
              <FolderOpen size={32} className="mx-auto text-gray-300 mb-3" />
              <p className="text-sm text-gray-400">Every project is archived. Click <strong>Archived ({archived.length})</strong> to see them.</p>
            </div>
          ) : (
          <div data-tour="projects-list" className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left font-medium"><Term t="project">Project</Term></th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left font-medium"><Term t="client">Client</Term></th>
                  <th className="px-4 py-3 text-left font-medium">
                    <Term tip="How many formulations the project holds. All versions of one formulation count once; archived ones are included.">Formulations</Term>
                  </th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left font-medium">
                    <Term tip="Active: in progress. Archived: marked finished or on hold. Hidden from this list until you click Archived, but still open to view and edit.">Status</Term>
                  </th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left font-medium">
                    <Term tip="When the project itself last changed (name, client, targets, status). Editing a formulation doesn’t change it.">Updated</Term>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map(p => (
                  <tr
                    key={p.id}
                    onClick={() => router.push(`/projects/${p.id}`)}
                    className={`hover:bg-gray-50 cursor-pointer transition-colors${p.status === 'archived' ? ' opacity-60' : ''}`}
                  >
                    <td className="px-4 py-3 font-medium text-gray-900">{p.name}</td>
                    <td className="hidden sm:table-cell px-4 py-3 text-gray-500">{p.client ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{p.formulationCount}</td>
                    <td className="hidden sm:table-cell px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                        p.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-500'
                      }`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 text-gray-400 tabular-nums">
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
          </>
        )}
      </div>

      <NewProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </>
  )
}
