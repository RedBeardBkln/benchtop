'use client'

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { Printer, ArrowLeft } from 'lucide-react'
import type { FormulationDetail, Nutrient, ProjectTarget } from '@/lib/types'
import { buildContributionReport, calcNutrientProfile, dryBasisFactor, formatAmt } from '@/lib/formulation-calc'
import { withUnit } from '@/lib/units'
import { formatNoteDate, noteWasEdited, useFormulationNotes } from '@/components/formulations/formulation-notes'
import { describeStepLoss, toLossStep } from '@/lib/process-loss'
import { flowForLines, stageIndex } from '@/lib/staged-additions'
import { stepMeasurementBoxes, type StepParams } from '@/lib/step-measurements'
import { formatWeightG } from '@/lib/weight'
import {
  PCT_DECIMALS_MIN, PCT_DECIMALS_MAX, AMOUNT_DECIMALS_MIN, AMOUNT_DECIMALS_MAX,
  readPctDecimals, readAmountDecimals, lineDecimals,
} from '@/lib/pct-display'
import { CATEGORY_ORDER, evaluateTargets, fmtBasis, fmtRequirement, type ValidationStatus } from '@/lib/target-validation'
import type { PrintSection, StepPrintStyle } from '@/lib/print-sections'
import { formulationFileName } from '@/lib/download-name'
import { Logo } from '@/components/logo'
import { CompanyLogo } from '@/components/company-logo'
import { effectiveUnit, formatGramsIn, isWeightUnit, type WeightUnit } from '@/lib/weight-units'

const asUnit = (u: string | null): WeightUnit | null => (isWeightUnit(u) ? u : null)

// Literal class names so Tailwind includes them
const COL_SPAN: Record<number, string> = {
  2: 'col-span-2', 3: 'col-span-3', 4: 'col-span-4', 7: 'col-span-7', 12: 'col-span-12',
}

// Plain-text status so it survives printing without background graphics
const STATUS_LABEL: Record<ValidationStatus, string> = {
  pass: 'Pass',
  warn: 'Warn',
  fail: 'Fail',
  'no-data': '—',
}

const SECTION_HEADING = 'text-sm font-semibold text-gray-900 mb-2 pb-1 border-b border-gray-300 print:break-after-avoid'

export function FormulationPrintView({ id, sections, stepStyle = 'fields' }: {
  id: string
  sections: PrintSection[]
  /** 'instructions' prints just the numbered steps (and what's added after them), no losses or boxes */
  stepStyle?: StepPrintStyle
}) {
  const instructionsOnly = stepStyle === 'instructions'
  const showFormulation = sections.includes('formulation')
  const showProcess = sections.includes('process')
  const showNutrients = sections.includes('nutrients')
  const showContributions = sections.includes('contributions')
  const showValidation = sections.includes('validation')
  const showNotes = sections.includes('notes')
  const needsNutrients = showNutrients || showContributions || showValidation

  // Same % and amount precision as chosen in the editor (each line's own setting wins)
  const [pctDecimals, setPctDecimals] = useState(PCT_DECIMALS_MIN)
  const [amountDecimals, setAmountDecimals] = useState<number | null>(null)
  useEffect(() => { setPctDecimals(readPctDecimals()); setAmountDecimals(readAmountDecimals()) }, [])

  const { data, isLoading, error } = useQuery<FormulationDetail>({
    queryKey: ['formulation', id],
    queryFn: () =>
      fetch(`/api/formulations/${id}`).then(r => {
        if (!r.ok) throw new Error('Not found')
        return r.json()
      }),
  })

  const { data: noteLog = [], isLoading: notesLoading, error: notesError } = useFormulationNotes(id, showNotes)

  const { data: allNutrients, isLoading: nutrientsLoading, error: nutrientsError } = useQuery<Nutrient[]>({
    queryKey: ['nutrients-all'],
    queryFn: () =>
      fetch('/api/nutrients').then(r => {
        if (!r.ok) throw new Error('Could not load nutrients')
        return r.json()
      }),
    staleTime: Infinity,
    enabled: needsNutrients,
  })

  // The browser proposes the tab title as the file name when saving this page as a PDF:
  // "<formulation name>_<iteration>_<client name>_<date>"
  useEffect(() => {
    if (!data) return
    document.title = formulationFileName({
      formulationName: data.name,
      iteration: data.version,
      clientName: data.project?.client,
    })
  }, [data])

  if (isLoading) return <div className="px-8 py-8 text-sm text-gray-400">Loading…</div>
  if (error || !data) {
    return (
      <div className="px-8 py-8">
        <p className="text-sm text-red-500">Formulation not found.</p>
      </div>
    )
  }

  const isLocked = data.status === 'locked'
  const sortedLines = [...data.lines].sort((a, b) => a.position - b.position)
  const totalWeightG = sortedLines.reduce((s, l) => s + parseFloat(l.weightG), 0)
  // Amounts print in the units chosen on the formula grid
  const columnUnit = asUnit(data.weightUnit) ?? 'g'
  const servingSizeG = data.servingSizeG ? parseFloat(data.servingSizeG) : undefined
  const notes = data.notes?.trim() ?? ''
  const sortedSteps = [...data.processSteps].sort((a, b) => a.stepNo - b.stepNo)
  const lossSteps = sortedSteps.map(toLossStep)
  const processYield = flowForLines(
    sortedLines.map(l => ({ weightG: parseFloat(l.weightG), addedAfterStepId: l.addedAfterStepId })),
    lossSteps,
  )

  // Same inputs as the editor's calcResult, built from the saved formulation
  const calcLines = sortedLines.map(l => ({
    key: l.id,
    ingredientName: l.ingredientName,
    ingredientId: l.ingredientId,
    weightG: parseFloat(l.weightG),
    addedAfterStepId: l.addedAfterStepId,
    nutrients: l.nutrients.map(n => ({
      nutrientId: n.nutrientId,
      amountPer100g: parseFloat(n.amountPer100g),
    })),
    moisturePct: l.ingredientMoisturePct != null ? parseFloat(l.ingredientMoisturePct) : null,
  }))
  const calcResult = needsNutrients && allNutrients && sortedLines.length > 0
    ? calcNutrientProfile({
        lines: calcLines,
        allNutrients: allNutrients.map(n => ({
          id: n.id,
          name: n.name,
          unit: n.unit,
          category: n.category,
          dailyValueAmount: n.dailyValueAmount != null ? parseFloat(n.dailyValueAmount) : null,
        })),
        servingSizeG,
        steps: lossSteps,
      })
    : null
  const projectTargets = (data.project?.targets ?? []) as ProjectTarget[]
  const validations = calcResult ? evaluateTargets(projectTargets, calcResult.results, servingSizeG, dryBasisFactor(calcResult)) : []
  const showPerServing = !!servingSizeG && servingSizeG > 0
  const contributionReport = showContributions && calcResult
    ? buildContributionReport(calcLines, calcResult, servingSizeG)
    : []

  return (
    <div className="print-page min-h-screen bg-white">
      {/* On-screen only controls */}
      <div className="print:hidden flex items-center justify-between px-6 py-3 border-b border-gray-100 bg-gray-50 sticky top-0">
        <Link
          href={`/formulations/${id}`}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={14} /> Back to formulation
        </Link>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white text-sm
                     rounded-md hover:bg-blue-700 transition-colors"
        >
          <Printer size={13} /> Print
        </button>
      </div>

      <div className="max-w-3xl mx-auto px-8 py-8 print:px-0 print:py-0 print:max-w-none">
        {/* Header */}
        <div className="mb-6 pb-4 border-b-2 border-gray-800 flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h1 className="text-2xl font-semibold text-gray-900">{data.name}</h1>
              <span className="text-base text-gray-500">v{data.version}</span>
              <span className="px-2 py-0.5 text-xs font-medium rounded border border-gray-400 text-gray-700">
                {isLocked ? 'Locked' : 'Draft'}
              </span>
            </div>
            <div className="mt-1 text-sm text-gray-600">
              <span className="capitalize">{data.mode === 'ground_up' ? 'Ground up' : 'Reverse'}</span>
              {data.project?.name && <span> · {data.project.name}</span>}
            </div>
            {data.iterationNote?.trim() && (
              <p className="mt-1 text-sm text-gray-700 whitespace-pre-wrap">{data.iterationNote.trim()}</p>
            )}
          </div>
          <CompanyLogo className="max-h-16 max-w-[200px] shrink-0" />
        </div>

        {/* Metadata row */}
        <div className="flex flex-wrap gap-x-8 gap-y-2 mb-6 text-sm">
          <div>
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide block">Batch weight</span>
            <span className="font-medium text-gray-900">
              {totalWeightG > 0 ? `${formatWeightG(totalWeightG)} g` : '—'}
            </span>
          </div>
          <div>
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide block">Serving size</span>
            <span className="font-medium text-gray-900">
              {servingSizeG ? `${servingSizeG.toFixed(1)} g` : '—'}
            </span>
          </div>
          <div>
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide block">Yield</span>
            <span className="font-medium text-gray-900">
              {totalWeightG > 0 ? `${processYield.yieldPct.toFixed(1)}% · ${processYield.finishedWeightG.toFixed(1)} g` : '—'}
            </span>
          </div>
        </div>

        {showFormulation && (
          <>
          {/* Ingredient table */}
          <table className="w-full text-sm border-collapse mb-6">
            <thead>
              <tr className="border-b-2 border-gray-800 text-xs text-gray-600 uppercase tracking-wide">
                <th className="text-left font-medium py-2 pr-2">Ingredient</th>
                <th className="text-right font-medium py-2 px-2 w-32">Amount</th>
                <th className="text-right font-medium py-2 pl-2 w-20">%</th>
              </tr>
            </thead>
            <tbody>
              {sortedLines.map(line => {
                const weightG = parseFloat(line.weightG)
                const density = line.ingredientDensityGPerMl != null ? parseFloat(line.ingredientDensityGPerMl) : null
                const pct = totalWeightG > 0 ? (weightG / totalWeightG) * 100 : 0
                const stage = stageIndex(line.addedAfterStepId, lossSteps)
                const linePctDecimals = lineDecimals(line.pctDecimals, PCT_DECIMALS_MIN, PCT_DECIMALS_MAX) ?? pctDecimals
                const lineAmountDecimals = lineDecimals(line.amountDecimals, AMOUNT_DECIMALS_MIN, AMOUNT_DECIMALS_MAX) ?? amountDecimals
                return (
                  <tr key={line.id} className="border-b border-gray-200">
                    <td className="py-1.5 pr-2 text-gray-900">
                      {line.ingredientName}
                      {stage >= 0 && (
                        <span className="ml-1.5 text-xs text-gray-500">
                          (added after step {stage + 1}
                          {processYield.massAfterStepG[stage] > 0
                            ? `, ${(weightG / processYield.massAfterStepG[stage] * 100).toFixed(Math.max(linePctDecimals, 2))}% of the batch at that point`
                            : ''})
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-gray-800 whitespace-nowrap">
                      {formatGramsIn(weightG, effectiveUnit(asUnit(line.weightUnit), columnUnit, density), density, lineAmountDecimals)}
                    </td>
                    <td className="py-1.5 pl-2 text-right tabular-nums text-gray-800">{pct.toFixed(linePctDecimals)}%</td>
                  </tr>
                )
              })}
              <tr className="border-t-2 border-gray-800 font-medium text-gray-900">
                <td className="py-2 pr-2">Total ({sortedLines.length} ingredient{sortedLines.length !== 1 ? 's' : ''})</td>
                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{formatGramsIn(totalWeightG, columnUnit)}</td>
                <td className="py-2 pl-2 text-right tabular-nums">
                  {totalWeightG > 0 ? `${(100).toFixed(pctDecimals)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Notes */}
          {notes && (
            <div className="mb-6">
              <h2 className="text-sm font-semibold text-gray-900 mb-2 pb-1 border-b border-gray-300">Notes</h2>
              <p className="text-sm text-gray-800 whitespace-pre-wrap">{notes}</p>
            </div>
          )}
          </>
        )}

        {/* Process steps */}
        {showProcess && sortedSteps.length > 0 && (
          <div className="mb-6">
            <h2 className="text-sm font-semibold text-gray-900 mb-2 pb-1 border-b border-gray-300">Process steps</h2>
            <ol className={instructionsOnly ? 'space-y-1.5' : 'space-y-3'}>
              {sortedSteps.map((step, i) => {
                const p = (step.params ?? {}) as StepParams
                const boxes = stepMeasurementBoxes(p, step.equipmentName)
                const lossLabel = describeStepLoss(step)
                return (
                  <li key={step.id} className="text-sm text-gray-800 print:break-inside-avoid">
                    <div className="flex gap-2">
                      <span className="font-medium text-gray-500 tabular-nums">{i + 1}.</span>
                      <div className="flex-1">
                        <p>{step.instruction}</p>
                        {!instructionsOnly && lossLabel && <p className="mt-0.5 text-xs text-gray-500">{lossLabel}</p>}
                        {(() => {
                          // Kept in the instructions-only printout too: adding an ingredient is part of the method
                          const added = sortedLines.filter(l => stageIndex(l.addedAfterStepId, lossSteps) === i)
                          if (added.length === 0) return null
                          return (
                            <p className="mt-0.5 text-xs text-gray-700">
                              {!instructionsOnly && `${formatGramsIn(processYield.massAfterStepG[i], columnUnit)} leaves this step. `}Then add:{' '}
                              {added.map(l => `${l.ingredientName} ${formatGramsIn(parseFloat(l.weightG), columnUnit)}`).join(', ')}
                            </p>
                          )
                        })()}
                        {/* Printed unless instructions only; empty boxes are for writing in measurements at the bench */}
                        {!instructionsOnly && <div className="mt-1.5 grid grid-cols-12 gap-x-2 gap-y-1.5">
                          {boxes.map(box => (
                            <div key={box.label} className={COL_SPAN[box.span]}>
                              <div className="text-[10px] uppercase tracking-wide text-gray-500">{box.label}</div>
                              <div className={`border border-gray-400 rounded-sm px-1.5 py-1 text-xs text-gray-900 whitespace-pre-wrap ${
                                box.tall ? 'min-h-14' : 'min-h-7'
                              }`}>
                                {box.value}
                              </div>
                            </div>
                          ))}
                        </div>}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        )}

        {/* Full nutrient profile */}
        {showNutrients && (
          <div className="mb-6">
            <h2 className={SECTION_HEADING}>Full nutrient profile</h2>
            {nutrientsLoading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : nutrientsError ? (
              <p className="text-sm text-gray-500">Could not load nutrient data.</p>
            ) : !calcResult || calcResult.results.length === 0 ? (
              <p className="text-sm text-gray-500">No nutrient data available.</p>
            ) : (
              <div className="space-y-4">
                {CATEGORY_ORDER.map(cat => {
                  const rows = calcResult.results.filter(r => r.category === cat)
                  if (rows.length === 0) return null
                  return (
                    <div key={cat}>
                      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1 print:break-after-avoid">{cat}</h3>
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr className="border-b-2 border-gray-800 text-xs text-gray-600 uppercase tracking-wide">
                            <th className="text-left font-medium py-2 pr-2">Nutrient</th>
                            <th className="text-right font-medium py-2 px-2">Per 100 g</th>
                            {showPerServing && (
                              <th className="text-right font-medium py-2 px-2">Per serving</th>
                            )}
                            <th className="text-right font-medium py-2 pl-2 w-16">Unit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map(r => (
                            <tr key={r.nutrientId} className="border-b border-gray-200">
                              <td className="py-1.5 pr-2 text-gray-900">{r.name}</td>
                              <td className="py-1.5 px-2 text-right tabular-nums text-gray-800">
                                {formatAmt(r.perFinished100g, r.unit)}
                              </td>
                              {showPerServing && (
                                <td className="py-1.5 px-2 text-right tabular-nums text-gray-800">
                                  {r.perServing != null ? formatAmt(r.perServing, r.unit) : '—'}
                                </td>
                              )}
                              <td className="py-1.5 pl-2 text-right text-gray-600">{r.unit}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Each nutrient split by the ingredients that supply it */}
        {showContributions && (
          <div className="mb-6">
            <h2 className={SECTION_HEADING}>Nutrient contributions by ingredient</h2>
            {nutrientsLoading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : nutrientsError ? (
              <p className="text-sm text-gray-500">Could not load nutrient data.</p>
            ) : contributionReport.length === 0 ? (
              <p className="text-sm text-gray-500">No nutrient data available.</p>
            ) : (
              <>
                <p className="mb-3 text-xs text-gray-600">
                  How much of each nutrient every ingredient supplies, largest first. Per 100 g and per serving
                  are for the finished product{processYield.concentrationYieldPct < 100 ? ', after moisture loss' : ''};
                  the parts add up to the totals.
                </p>
                <div className="space-y-5">
                  {CATEGORY_ORDER.map(cat => {
                    const items = contributionReport.filter(r => r.nutrient.category === cat)
                    if (items.length === 0) return null
                    return (
                      <div key={cat}>
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 print:break-after-avoid">{cat}</h3>
                        <div className="space-y-4">
                          {items.map(({ nutrient: n, contributions, noneCount }) => (
                            <table key={n.nutrientId} className="w-full text-sm border-collapse print:break-inside-avoid">
                              <thead>
                                <tr className="border-b-2 border-gray-800 text-gray-900">
                                  <th className="text-left font-semibold py-1.5 pr-2">
                                    {n.name} <span className="font-normal text-gray-500">({n.unit})</span>
                                  </th>
                                  <th className="text-right font-medium text-xs text-gray-600 uppercase tracking-wide whitespace-nowrap py-1.5 px-2 w-24">In batch</th>
                                  <th className="text-right font-medium text-xs text-gray-600 uppercase tracking-wide whitespace-nowrap py-1.5 px-2 w-24">Per 100 g</th>
                                  {showPerServing && (
                                    <th className="text-right font-medium text-xs text-gray-600 uppercase tracking-wide whitespace-nowrap py-1.5 px-2 w-24">Per serving</th>
                                  )}
                                  <th className="text-right font-medium text-xs text-gray-600 uppercase tracking-wide whitespace-nowrap py-1.5 pl-2 w-20">Share</th>
                                </tr>
                              </thead>
                              <tbody>
                                {contributions.length === 0 ? (
                                  <tr className="border-b border-gray-200">
                                    <td colSpan={showPerServing ? 5 : 4} className="py-1.5 text-gray-500">
                                      No ingredient contributes this nutrient.
                                    </td>
                                  </tr>
                                ) : contributions.map(c => (
                                  <tr key={c.line.key} className="border-b border-gray-200">
                                    <td className="py-1 pr-2 text-gray-900">{c.line.ingredientName}</td>
                                    <td className="py-1 px-2 text-right tabular-nums text-gray-800">{formatAmt(c.inBatch, n.unit)}</td>
                                    <td className="py-1 px-2 text-right tabular-nums text-gray-800">{formatAmt(c.perFinished100g, n.unit)}</td>
                                    {showPerServing && (
                                      <td className="py-1 px-2 text-right tabular-nums text-gray-800">
                                        {c.perServing != null ? formatAmt(c.perServing, n.unit) : '—'}
                                      </td>
                                    )}
                                    <td className="py-1 pl-2 text-right tabular-nums text-gray-800">{c.sharePct.toFixed(1)}%</td>
                                  </tr>
                                ))}
                                {contributions.length > 0 && (
                                  <tr className="font-medium text-gray-900">
                                    <td className="py-1.5 pr-2">
                                      Total
                                      {noneCount > 0 && (
                                        <span className="ml-2 text-xs font-normal text-gray-500">
                                          ({noneCount} other ingredient{noneCount === 1 ? '' : 's'}: none or no value)
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-2 text-right tabular-nums">
                                      {formatAmt(contributions.reduce((s, c) => s + c.inBatch, 0), n.unit)}
                                    </td>
                                    <td className="py-1.5 px-2 text-right tabular-nums">{formatAmt(n.perFinished100g, n.unit)}</td>
                                    {showPerServing && (
                                      <td className="py-1.5 px-2 text-right tabular-nums">
                                        {n.perServing != null ? formatAmt(n.perServing, n.unit) : '—'}
                                      </td>
                                    )}
                                    <td className="py-1.5 pl-2 text-right tabular-nums">100%</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* Validation vs project targets */}
        {showValidation && (
          <div className="mb-6">
            <h2 className={SECTION_HEADING}>Validation vs project targets</h2>
            {projectTargets.length === 0 ? (
              <p className="text-sm text-gray-500">No targets defined for this project.</p>
            ) : nutrientsLoading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : nutrientsError ? (
              <p className="text-sm text-gray-500">Could not load nutrient data.</p>
            ) : !calcResult ? (
              <p className="text-sm text-gray-500">No ingredients to validate.</p>
            ) : (
              <>
                <p className="mb-2 text-xs text-gray-600">
                  {validations.filter(v => v.status === 'pass').length} pass
                  {' · '}{validations.filter(v => v.status === 'warn').length} warn
                  {' · '}{validations.filter(v => v.status === 'fail').length} fail
                </p>
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b-2 border-gray-800 text-xs text-gray-600 uppercase tracking-wide">
                      <th className="text-left font-medium py-2 pr-2">Nutrient</th>
                      <th className="text-left font-medium py-2 px-2">Requirement</th>
                      <th className="text-right font-medium py-2 px-2">Actual</th>
                      <th className="text-center font-medium py-2 pl-2 w-16">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validations.map(({ t, status, actual }, i) => (
                      <tr key={i} className="border-b border-gray-200">
                        <td className="py-1.5 pr-2 text-gray-900">{t.label || t.nutrient}</td>
                        <td className="py-1.5 px-2 text-gray-700">
                          {fmtRequirement(t)}{' '}
                          <span className="text-gray-500">{fmtBasis(t)}</span>
                        </td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-gray-800">
                          {actual != null
                            ? withUnit(formatAmt(actual, t.unit), t.unit, t.nutrient)
                            : <span className="text-gray-500 text-xs">
                                {t.dryBasis ? 'needs moisture %' : t.basis === 'per_serving' && !servingSizeG ? 'set serving size' : '—'}
                              </span>
                          }
                        </td>
                        <td className={`py-1.5 pl-2 text-center text-gray-900 ${status === 'fail' ? 'font-semibold' : ''}`}>
                          {STATUS_LABEL[status]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {/* Dated notes on this iteration, oldest first so they read as a log */}
        {showNotes && (
          <div className="mb-6">
            <h2 className={SECTION_HEADING}>Notes and findings</h2>
            {notesLoading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : notesError ? (
              <p className="text-sm text-gray-500">Could not load notes.</p>
            ) : noteLog.length === 0 ? (
              <p className="text-sm text-gray-500">No notes on this iteration.</p>
            ) : (
              <div className="space-y-3">
                {[...noteLog].reverse().map(n => (
                  <div key={n.id} className="print:break-inside-avoid">
                    <p className="text-xs text-gray-500">
                      {formatNoteDate(n.createdAt)}
                      {n.authorEmail && <> · {n.authorEmail}</>}
                      {noteWasEdited(n) && <> · edited {formatNoteDate(n.updatedAt)}</>}
                    </p>
                    <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="mt-8 pt-3 border-t border-gray-200 text-xs text-gray-400 flex items-center justify-between gap-4">
          <span>Printed {new Date().toLocaleString()} · Formulation ID: {data.id}</span>
          <Logo variant="wordmark" height={9} className="shrink-0" />
        </div>
      </div>
    </div>
  )
}
