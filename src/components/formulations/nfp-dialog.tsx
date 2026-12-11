'use client'

import { useState, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X, Download, Printer, ChevronDown, ChevronUp, Save, Trash2, Eye, Scale, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { format as formatDate } from 'date-fns'
import { NfpPanel } from './nfp-panel'
import type { NutrientResult } from '@/lib/formulation-calc'
import {
  buildNfpModel, defaultHouseholdMeasure, sugarCarbIssues, NFP_LAYOUT_INFO, NFP_LAYOUTS, STANDARD_NFP_NAMES,
  type ExtraNutrientInput, type NfpLayout, type NfpModel, type NfpOptions,
} from '@/lib/nfp-model'
import { declareDvPct, isDvTiered, ruleReferences } from '@/lib/fda-rounding'
import { nfpFileName, savedNameFileName } from '@/lib/download-name'
import {
  allergenStatement, buildStatementItems, formatIngredientCase, INGREDIENT_CASE_LABELS, INGREDIENT_CASES, renderStatement,
  type IngredientCase, type LabelInfo, type StatementItem, type StatementLine,
} from '@/lib/label-statements'
import { IngredientStatementEditor } from './ingredient-statement-editor'
import { Term } from '@/components/term'

type Format = 'png' | 'jpg' | 'pdf'

// FDA 2020 Daily Values for the extended nutrient set. The standard NFP block
// pulls DVs straight from the `nutrients.dailyValueAmount` column (via the
// NutrientResult passed to the panel/canvas), but the extras picker needs to
// look up DVs by name from the same results array, so this map is the single
// source of truth for the extra section. If a row exists in `results` with a
// non-null `dailyValueAmount`, that value wins; otherwise this fallback is
// used. Update both the DB seed AND this map if the FDA changes a DV.
const EXTENDED_DV: Record<string, number> = {
  'Vitamin A': 900,
  'Vitamin C': 90,
  'Vitamin E': 15,
  'Vitamin K': 120,
  'Thiamin (B1)': 1.2,
  'Riboflavin (B2)': 1.3,
  'Niacin (B3)': 16,
  'Vitamin B6': 1.7,
  'Folate': 400,
  'Vitamin B12': 2.4,
  'Biotin': 30,
  'Pantothenic Acid (B5)': 5,
  'Phosphorus': 1250,
  'Iodine': 150,
  'Magnesium': 420,
  'Zinc': 11,
  'Selenium': 55,
  'Copper': 0.9,
  'Manganese': 2.3,
  'Chromium': 35,
  'Molybdenum': 45,
  'Chloride': 2300,
  'Choline': 550,
}

const CATEGORY_LABEL: Record<string, string> = {
  vitamins: 'Vitamins',
  minerals: 'Minerals',
  macros: 'Other macros',
  other: 'Phyto & other',
}
const CATEGORY_ORDER = ['vitamins', 'minerals', 'macros', 'other']

function fmtPreview(value: number, unit: string): string {
  if (unit === 'g') return `${value.toFixed(1)}g`
  if (value < 0.1) return `${value.toFixed(2)}${unit}`
  if (value < 10) return `${value.toFixed(1)}${unit}`
  return `${Math.round(value)}${unit}`
}

/**
 * Resolve the DV for an extras-picker nutrient, preferring the DB-sourced
 * dailyValueAmount on the result row and falling back to the hardcoded
 * EXTENDED_DV map for nutrients that don't have one set in the DB.
 */
function resolveDv(result: NutrientResult, fallback: number | undefined): number | null {
  if (result.dailyValueAmount != null && result.dailyValueAmount > 0) return result.dailyValueAmount
  if (fallback != null && fallback > 0) return fallback
  return null
}

type SavedPanel = {
  id: string
  name: string
  rulesVersion: string
  servingSizeG: string | null
  options: NfpOptions
  model: NfpModel
  createdAt: string
}

/** The printed values of a panel, to tell whether a saved panel's numbers still match current data */
function valuesKey(m: NfpModel): string {
  return JSON.stringify([m.servingSizeText, m.servingsText, m.calories, m.rows.map(r => [r.key, r.amount, r.dvPct])])
}

type Props = {
  formulationId: string
  projectName: string | null
  formName: string
  version: number
  clientName: string | null
  servingSizeG: number | undefined
  /** Weight after process losses — what actually ends up packed */
  finishedWeightG: number
  results: NutrientResult[]
  /** With each ingredient's nutrients (per 100 g), to point out data that can't be right */
  lines: Array<StatementLine & { nutrients?: Array<{ nutrientId: string; amountPer100g: number }> }>
  onClose: () => void
}

export function NfpDialog({
  formulationId,
  projectName,
  formName,
  version,
  clientName,
  servingSizeG,
  finishedWeightG,
  results,
  lines,
  onClose,
}: Props) {
  const queryClient = useQueryClient()
  const panelsKey = ['nfp-panels', formulationId]
  const [viewing, setViewing] = useState<SavedPanel | null>(null)
  // A saved panel loaded into the builder to be corrected and saved over
  const [editing, setEditing] = useState<SavedPanel | null>(null)
  // "NFP_<project>_<formulation>_<version>_<client>_<date>", filled in so a save is one click
  const defaultName = nfpFileName({ projectName, formulationName: formName, iteration: version, clientName }).slice(0, 120)
  const [saveName, setSaveName] = useState(defaultName)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [format, setFormat] = useState<Format>('png')
  const [layout, setLayout] = useState<NfpLayout>('standard')
  const [includeAllergen, setIncludeAllergen] = useState(false)
  const [includeIngredients, setIncludeIngredients] = useState(false)
  // null until the user edits (or a saved panel is restored), so the defaults can fill in once label info loads
  const [allergenEdit, setAllergenText] = useState<string | null>(null)
  const [itemsEdit, setItemsEdit] = useState<StatementItem[] | null>(null)
  // Set when the ingredient statement is typed by hand instead of arranged as a list
  const [customIngredientText, setCustomIngredientText] = useState<string | null>(null)
  const [ingredientCase, setIngredientCase] = useState<IngredientCase>('as-entered')
  // null until the user types one (or a saved panel is restored), so the default applies
  const [householdEdit, setHouseholdEdit] = useState<string | null>(null)
  // Servings in one package, as typed; null = the whole batch is one container
  const [servingsEdit, setServingsEdit] = useState<string | null>(null)
  const [proteinDv, setProteinDv] = useState(false)
  const [pdcaasText, setPdcaasText] = useState('')

  const ingredientIds = [...new Set(lines.map(l => l.ingredientId))].sort()
  const { data: labelInfo } = useQuery<Map<string, LabelInfo>>({
    queryKey: ['ingredient-label-info', ingredientIds],
    enabled: ingredientIds.length > 0,
    queryFn: async () => {
      const r = await fetch(`/api/ingredients/label-info?ids=${ingredientIds.join(',')}`)
      if (!r.ok) throw new Error('Could not load ingredient label info')
      const body: { ingredients: Array<LabelInfo & { id: string }> } = await r.json()
      return new Map(body.ingredients.map(i => [i.id, i]))
    },
  })
  const info = useMemo(() => labelInfo ?? new Map<string, LabelInfo>(), [labelInfo])
  const allergenText = allergenEdit ?? allergenStatement(lines, info)
  const statementItems = useMemo(() => itemsEdit ?? buildStatementItems(lines, info), [itemsEdit, lines, info])
  // As arranged or typed; the printed statement has the chosen capitalization applied
  const rawIngredientText = customIngredientText ?? renderStatement(statementItems)
  const ingredientText = formatIngredientCase(rawIngredientText, ingredientCase)
  const [hideZeros, setHideZeros] = useState(false)
  const [showExtras, setShowExtras] = useState(false)
  const [extrasOpen, setExtrasOpen] = useState(false)
  const [selectedExtras, setSelectedExtras] = useState<Set<string>>(new Set())
  const [downloading, setDownloading] = useState(false)

  const usePerServing = !!servingSizeG

  // Per-serving values are on the finished (after-loss) basis, so the batch's servings count is too
  const batchServings =
    servingSizeG && servingSizeG > 0 && finishedWeightG > 0
      ? finishedWeightG / servingSizeG
      : undefined
  // The package may hold fewer servings than the batch makes (a batch of 40 bars sold in 2-packs)
  const typedServings = servingsEdit != null && servingsEdit.trim() !== '' ? Number(servingsEdit) : null
  const servingsValid = typedServings == null || (Number.isFinite(typedServings) && typedServings > 0 && typedServings <= 100000)
  const servingsPerContainer = typedServings != null && servingsValid ? typedServings : batchServings
  const householdMeasure = householdEdit ?? defaultHouseholdMeasure(servingsPerContainer)
  const pdcaasValue = pdcaasText.trim() === '' ? null : Number(pdcaasText)
  const pdcaasValid = pdcaasValue != null && Number.isFinite(pdcaasValue) && pdcaasValue >= 0 && pdcaasValue <= 1
  const proteinPdcaas = proteinDv && pdcaasValid ? pdcaasValue! : undefined
  const sugarIssues = useMemo(() => sugarCarbIssues(lines, results), [lines, results])

  // Nutrients available for the extras picker: non-standard, have a value
  const availableExtras = useMemo(() => {
    return results
      .filter(r => !STANDARD_NFP_NAMES.has(r.name))
      .filter(r => {
        const v = usePerServing ? (r.perServing ?? 0) : r.perFinished100g
        return v > 0
      })
      .sort((a, b) => {
        const oi = (x: NutrientResult) => CATEGORY_ORDER.indexOf(x.category === '' ? 'other' : x.category)
        return oi(a) - oi(b) || a.name.localeCompare(b.name)
      })
  }, [results, usePerServing])

  // Group by category for the picker UI
  const extrasByCategory = useMemo(() => {
    const groups: Record<string, NutrientResult[]> = {}
    for (const r of availableExtras) {
      const cat = r.category || 'other'
      if (!groups[cat]) groups[cat] = []
      groups[cat].push(r)
    }
    return groups
  }, [availableExtras])

  // Selected extras, with their %DV basis, handed to the model builder
  const extraInputs = useMemo((): ExtraNutrientInput[] => {
    return availableExtras
      .filter(r => selectedExtras.has(r.name))
      .map(r => ({
        name: r.name,
        value: usePerServing ? (r.perServing ?? 0) : r.perFinished100g,
        unit: r.unit,
        category: r.category,
        dailyValue: resolveDv(r, EXTENDED_DV[r.name]),
      }))
  }, [availableExtras, selectedExtras, usePerServing])

  const liveModel = useMemo(
    () => buildNfpModel({
      servingSizeG,
      servingsPerContainer,
      householdMeasure,
      proteinPdcaas,
      results,
      hideZeros,
      layout,
      extras: showExtras ? extraInputs : undefined,
      allergenStatement: includeAllergen ? allergenText : undefined,
      ingredientStatement: includeIngredients ? ingredientText : undefined,
    }),
    [servingSizeG, servingsPerContainer, householdMeasure, proteinPdcaas, results, hideZeros, layout, showExtras, extraInputs,
      includeAllergen, allergenText, includeIngredients, ingredientText],
  )
  const activeModel = viewing ? viewing.model : liveModel

  const currentOptions = (): NfpOptions => ({
    hideZeros, showExtras, selectedExtras: [...selectedExtras],
    includeAllergen, allergenText, includeIngredients, ingredientText: rawIngredientText,
    ingredientItems: statementItems, ingredientCustomText: customIngredientText !== null,
    ingredientCase: ingredientCase === 'as-entered' ? undefined : ingredientCase, layout,
    householdMeasure: householdEdit ?? undefined,
    servingsPerContainer: typedServings != null && servingsValid ? typedServings : undefined,
    proteinDv,
    pdcaas: pdcaasValid ? pdcaasValue! : undefined,
  })

  function restoreOptions(o: NfpOptions) {
    setHideZeros(o.hideZeros)
    setLayout(o.layout)
    setHouseholdEdit(o.householdMeasure ?? null)
    setServingsEdit(o.servingsPerContainer != null ? String(o.servingsPerContainer) : null)
    setProteinDv(o.proteinDv)
    setPdcaasText(o.pdcaas != null ? String(o.pdcaas) : '')
    setShowExtras(o.showExtras)
    setExtrasOpen(false)
    setSelectedExtras(new Set(o.selectedExtras))
    setIncludeAllergen(o.includeAllergen)
    setAllergenText(o.allergenText)
    setIncludeIngredients(o.includeIngredients)
    // Panels saved before the arranged list only have the text, so they reopen as hand-typed text
    setItemsEdit(o.ingredientItems ?? null)
    setCustomIngredientText(!o.ingredientItems || o.ingredientCustomText ? o.ingredientText : null)
    setIngredientCase(o.ingredientCase ?? 'as-entered')
  }

  const { data: saved, isError: savedError } = useQuery<{ panels: SavedPanel[] }>({
    queryKey: panelsKey,
    queryFn: async () => {
      const r = await fetch(`/api/formulations/${formulationId}/nfp-panels`)
      if (!r.ok) throw new Error('Could not load saved panels')
      return r.json()
    },
  })
  const savedPanels = saved?.panels ?? []

  const saveMutation = useMutation({
    mutationFn: async () => {
      const name = saveName.trim() || defaultName
      const r = await fetch(`/api/formulations/${formulationId}/nfp-panels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, servingSizeG: servingSizeG ?? null, options: currentOptions(), model: liveModel }),
      })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(body.error ?? 'Could not save panel')
      return body.panel as SavedPanel
    },
    onSuccess: () => {
      setSaveName(defaultName)
      setEditing(null)
      queryClient.invalidateQueries({ queryKey: panelsKey })
      toast.success(`Panel saved to v${version}`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Saves the builder's panel over the one being edited
  const updateMutation = useMutation({
    mutationFn: async (panel: SavedPanel) => {
      const name = saveName.trim() || panel.name
      const r = await fetch(`/api/formulations/${formulationId}/nfp-panels/${panel.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, servingSizeG: servingSizeG ?? null, options: currentOptions(), model: liveModel }),
      })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(body.error ?? 'Could not save changes')
      return body.panel as SavedPanel
    },
    onSuccess: panel => {
      setEditing(null)
      setSaveName(defaultName)
      queryClient.invalidateQueries({ queryKey: panelsKey })
      toast.success(`Saved changes to “${panel.name}”`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  /** Load a saved panel's settings into the builder to correct it, then save over it */
  function startEditing(p: SavedPanel) {
    restoreOptions(p.options)
    setViewing(null)
    setEditing(p)
    setSaveName(p.name)
  }

  function stopEditing() {
    setEditing(null)
    setSaveName(defaultName)
  }

  // The formulation, ingredient data or serving size changed since the panel being edited was saved
  const editValuesChanged = !!editing && valuesKey(editing.model) !== valuesKey(liveModel)

  const deleteMutation = useMutation({
    mutationFn: async (panelId: string) => {
      const r = await fetch(`/api/formulations/${formulationId}/nfp-panels/${panelId}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Could not delete panel')
      return panelId
    },
    onSuccess: panelId => {
      if (viewing?.id === panelId) setViewing(null)
      if (editing?.id === panelId) stopEditing()
      queryClient.invalidateQueries({ queryKey: panelsKey })
      toast.success('Saved panel deleted')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  function toggleExtra(name: string) {
    setSelectedExtras(prev => {
      const next = new Set(prev)
      next.has(name) ? next.delete(name) : next.add(name)
      return next
    })
  }

  function toggleAllInCategory(cat: string, select: boolean) {
    const names = (extrasByCategory[cat] ?? []).map(r => r.name)
    setSelectedExtras(prev => {
      const next = new Set(prev)
      names.forEach(n => select ? next.add(n) : next.delete(n))
      return next
    })
  }

  // A saved panel downloads under its own name; the live panel as "NFP_<project>_<formulation>_<version>_<client>_<date>"
  const activeFileName = viewing ? savedNameFileName(viewing.name) : defaultName

  async function handleDownload(model: NfpModel = activeModel, fileName: string = activeFileName) {
    setDownloading(true)
    try {
      const { drawNfpToCanvas } = await import('./nfp-canvas')
      const canvas = drawNfpToCanvas({ model })

      const { nfpCanvasToBlob } = await import('./nfp-export')
      const href = URL.createObjectURL(await nfpCanvasToBlob(canvas, format))
      const a = document.createElement('a')
      a.href = href
      a.download = `${fileName}.${format}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(href), 60_000)

      toast.success('NFP panel downloaded')
    } catch (err) {
      console.error(err)
      toast.error('Download failed — please try again')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-8 px-4 print:static print:bg-white print:p-0 print:overflow-visible">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl print:shadow-none print:rounded-none print:max-w-none">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 print:hidden">
          <div>
            <h2 className="text-base font-semibold text-gray-900"><Term t="nfp">Nutrition Facts Panel</Term></h2>
            <p className="text-xs text-gray-400 mt-0.5">
              FDA 2020 {NFP_LAYOUT_INFO[(viewing?.model.layout ?? layout)].label.toLowerCase()} format · <Term tip="Every amount and %DV is rounded to the FDA’s declared increments (21 CFR 101.9), e.g. calories to the nearest 5 or 10.">rounded per 21 CFR 101.9</Term>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            data-tip="Closes the panel builder. Saved panels stay saved; unsaved settings are lost."
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 sm:gap-8 p-4 sm:p-6">
          {/* Left: options — scrollable independently so the preview is never inside an overflow container */}
          <div className="flex-1 space-y-5 min-w-0 overflow-y-auto max-h-[80vh] pr-1 print:hidden">

            {/* Servings per container: the whole batch unless the package holds fewer */}
            {servingSizeG ? (
              <div>
                <label htmlFor="nfp-servings" className="block text-xs font-medium text-gray-600 mb-2">
                  <Term tip="How many servings are in the package this label goes on. The batch may make many more; a label for a single bar or a 2-pack shows 1 or 2 (21 CFR 101.9(b)(8)). Per-serving amounts don’t change.">Servings per container</Term>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="nfp-servings"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={servingsEdit ?? ''}
                    onChange={e => setServingsEdit(e.target.value)}
                    placeholder={batchServings != null ? `${Number(batchServings.toPrecision(4))} (whole batch)` : 'e.g. 1'}
                    aria-invalid={!servingsValid}
                    data-tip="Servings in one package. Leave blank to treat the whole batch as one container."
                    className={`w-40 px-3 py-1.5 text-sm border rounded-md bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      servingsValid ? 'border-gray-200' : 'border-red-300'
                    }`}
                  />
                  {[1, 2].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setServingsEdit(String(n))}
                      data-tip={`Labels a package that holds ${n === 1 ? 'a single serving' : `${n} servings`}.`}
                      className={`px-2.5 py-1 text-xs border rounded-md transition-colors ${
                        typedServings === n ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  {servingsEdit != null && servingsEdit.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => setServingsEdit(null)}
                      data-tip="Goes back to the whole batch as one container."
                      className="text-xs text-gray-500 hover:text-gray-700 hover:underline"
                    >
                      Use whole batch
                    </button>
                  )}
                </div>
                <p className={`text-xs mt-1 ${servingsValid ? 'text-gray-400' : 'text-red-500'}`}>
                  {!servingsValid
                    ? 'Enter a number of servings greater than 0.'
                    : `Prints as “${liveModel.servingsText}”.${
                        servingsPerContainer != null
                          ? ` Package: ${Number(servingsPerContainer.toPrecision(4))} × ${Number(servingSizeG.toPrecision(4))} g = ${Number((servingsPerContainer * servingSizeG).toPrecision(5)).toLocaleString()} g.`
                          : ''
                      }${batchServings != null && typedServings != null && servingsValid
                        ? ` The batch makes about ${Number(batchServings.toPrecision(4))}.`
                        : ''}`}
                </p>
              </div>
            ) : null}

            {/* Household measure, printed before the gram weight */}
            {servingSizeG ? (
              <div>
                <label htmlFor="nfp-household" className="block text-xs font-medium text-gray-600 mb-2">
                  <Term tip="FDA requires the serving size in a common household measure, followed by the metric amount in parentheses, e.g. “1 container (150g)” or “2/3 cup (55g)” (21 CFR 101.9(b)(5), (b)(7)).">Household measure</Term>
                </label>
                <input
                  id="nfp-household"
                  value={householdMeasure}
                  onChange={e => setHouseholdEdit(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. 1 container, 2/3 cup, 1 bar"
                  data-tip="Printed before the gram weight on the Serving size line."
                  className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-gray-400 mt-1">
                  {householdMeasure.trim()
                    ? `Prints as “Serving size ${liveModel.servingSizeText}”.`
                    : 'FDA requires a household measure before the gram weight. Type one, such as “1 cup” or “1 bar”.'}
                </p>
              </div>
            ) : null}

            {/* FDA layout */}
            <div>
              <label htmlFor="nfp-layout" className="block text-xs font-medium text-gray-600 mb-2">
                <Term tip="The FDA panel format: standard (vertical), tabular (side-by-side columns) or linear (one paragraph, for small packages).">Layout</Term>
              </label>
              <select
                id="nfp-layout"
                data-tip="Changes the panel’s FDA format. The values stay the same; only the arrangement changes."
                value={layout}
                onChange={e => setLayout(e.target.value as NfpLayout)}
                className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {NFP_LAYOUTS.map(l => (
                  <option key={l} value={l}>{NFP_LAYOUT_INFO[l].label}</option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-1">
                {NFP_LAYOUT_INFO[layout].description} ({NFP_LAYOUT_INFO[layout].citation})
              </p>
            </div>

            {/* Format selector */}
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-2">
                Download format
              </label>
              <div className="flex gap-2">
                {(['png', 'jpg', 'pdf'] as Format[]).map(f => (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    data-tip={f === 'pdf'
                      ? 'Download as a PDF page sized to the panel.'
                      : `Download as a ${f.toUpperCase()} image.`}
                    className={`px-4 py-1.5 text-xs rounded-md border font-semibold uppercase tracking-wide transition-colors ${
                      format === f
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Protein %DV, from PDCAAS-corrected protein */}
            <div className="space-y-2">
              <label
                className="flex items-center gap-2 cursor-pointer"
                data-tip="Adds a %Daily Value to the Protein line. FDA requires it only when you make a protein claim or the food is for children under 4; otherwise it’s optional."
              >
                <input
                  type="checkbox"
                  checked={proteinDv}
                  onChange={e => setProteinDv(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span className="text-sm font-medium text-gray-700">Show %DV for protein</span>
              </label>
              {proteinDv && (
                <div className="pl-6">
                  <div className="flex items-center gap-2">
                    <label htmlFor="nfp-pdcaas" className="text-xs font-medium text-gray-600 shrink-0">
                      <Term tip="Protein Digestibility Corrected Amino Acid Score, from 0 to 1, for the product’s protein as a whole. FDA works out protein %DV from grams × PDCAAS (21 CFR 101.9(c)(7)(ii)). Casein and whey are 1.0; soy isolate is about 0.9 to 1.0; wheat gluten is about 0.25.">PDCAAS</Term>
                    </label>
                    <input
                      id="nfp-pdcaas"
                      type="number" min="0" max="1" step="0.01" inputMode="decimal"
                      value={pdcaasText}
                      onChange={e => setPdcaasText(e.target.value)}
                      placeholder="e.g. 1.0"
                      className="w-24 px-2 py-1 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <p className={`text-xs mt-1 ${pdcaasText.trim() && !pdcaasValid ? 'text-red-600' : 'text-gray-400'}`}>
                    {pdcaasText.trim() && !pdcaasValid
                      ? 'Enter a number from 0 to 1.'
                      : !pdcaasValid
                        ? 'Enter the PDCAAS of the product’s protein to show the %DV. The grams stay as they are; only the %DV is corrected.'
                        : 'The %DV is protein × PDCAAS ÷ 50 g. Hover it in the preview to see the working.'}
                  </p>
                </div>
              )}
            </div>

            {/* Hide zero-value nutrients */}
            <label
              className="flex items-center gap-2 cursor-pointer"
              data-tip="Leaves off nutrient lines whose FDA-rounded amount is 0."
            >
              <input
                type="checkbox"
                checked={hideZeros}
                onChange={e => setHideZeros(e.target.checked)}
                className="rounded border-gray-300"
              />
              <span className="text-sm font-medium text-gray-700">
                Hide nutrients that round to zero
              </span>
            </label>

            {/* Additional micro / phyto nutrients */}
            <div className="space-y-2">
              <label
                className="flex items-center gap-2 cursor-pointer"
                data-tip="Adds the vitamins, minerals and other nutrients you pick below to the panel. Unticking clears your picks."
              >
                <input
                  type="checkbox"
                  checked={showExtras}
                  onChange={e => {
                    setShowExtras(e.target.checked)
                    if (e.target.checked) setExtrasOpen(true)
                    else { setSelectedExtras(new Set()); setExtrasOpen(false) }
                  }}
                  className="rounded border-gray-300"
                />
                <span className="text-sm font-medium text-gray-700">
                  Include additional nutrients
                </span>
                {showExtras && selectedExtras.size > 0 && (
                  <span className="text-xs text-blue-600 font-medium">
                    {selectedExtras.size} selected
                  </span>
                )}
              </label>

              {showExtras && (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  {/* Collapsible header */}
                  <button
                    onClick={() => setExtrasOpen(v => !v)}
                    data-tip="Shows or hides the extra nutrients this formulation has data for."
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 transition-colors"
                  >
                    <span>
                      {availableExtras.length === 0
                        ? 'No additional nutrients with data'
                        : `${availableExtras.length} nutrients available`}
                    </span>
                    {extrasOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>

                  {extrasOpen && availableExtras.length > 0 && (
                    <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                      {CATEGORY_ORDER.filter(cat => extrasByCategory[cat]?.length).map(cat => {
                        const items = extrasByCategory[cat]
                        const allChecked = items.every(r => selectedExtras.has(r.name))
                        const someChecked = items.some(r => selectedExtras.has(r.name))
                        return (
                          <div key={cat}>
                            {/* Category header with select-all */}
                            <div className="flex items-center justify-between px-3 py-1.5 bg-gray-50/80">
                              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                                {CATEGORY_LABEL[cat] ?? cat}
                              </span>
                              <button
                                onClick={() => toggleAllInCategory(cat, !allChecked)}
                                data-tip={allChecked ? 'Removes every nutrient in this group from the panel.' : 'Adds every nutrient in this group to the panel.'}
                                className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
                              >
                                {allChecked ? 'Deselect all' : someChecked ? 'Select all' : 'Select all'}
                              </button>
                            </div>
                            {/* Individual nutrient rows */}
                            {items.map(r => {
                              const v = usePerServing ? (r.perServing ?? 0) : r.perFinished100g
                              const dv = resolveDv(r, EXTENDED_DV[r.name])
                              const dvStr = dv != null ? ` · ${declareDvPct(v, dv, isDvTiered(r.name, r.category)).declared}% DV` : ''
                              return (
                                <label
                                  key={r.name}
                                  className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-gray-50 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={selectedExtras.has(r.name)}
                                    onChange={() => toggleExtra(r.name)}
                                    className="rounded border-gray-300 shrink-0"
                                  />
                                  <span className="text-xs text-gray-700 flex-1">{r.name}</span>
                                  <span className="text-xs text-gray-400 tabular-nums shrink-0">
                                    {fmtPreview(v, r.unit)}{dvStr}
                                  </span>
                                </label>
                              )
                            })}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Allergen statement */}
            <div>
              <label
                className="flex items-center gap-2 cursor-pointer mb-2"
                data-tip="Prints a “Contains:” line with the panel, built from each ingredient’s allergens. You can edit the text."
              >
                <input
                  type="checkbox"
                  checked={includeAllergen}
                  onChange={e => setIncludeAllergen(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span className="text-sm font-medium text-gray-700">
                  Include allergen statement
                </span>
              </label>
              {includeAllergen && (
                <textarea
                  value={allergenText}
                  onChange={e => setAllergenText(e.target.value)}
                  placeholder="e.g. Milk, Wheat, Soy. May contain traces of Tree Nuts and Peanuts."
                  rows={2}
                  aria-label="Allergen statement"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                />
              )}
              {includeAllergen && (
                <p className="text-xs text-gray-400 mt-1">Printed after &ldquo;Contains:&rdquo; on the panel.</p>
              )}
            </div>

            {/* Ingredient statement */}
            <div>
              <label
                className="flex items-center gap-2 cursor-pointer mb-2"
                data-tip="Prints the “INGREDIENTS:” line with the panel, heaviest first. You can rearrange or retype it."
              >
                <input
                  type="checkbox"
                  checked={includeIngredients}
                  onChange={e => setIncludeIngredients(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span className="text-sm font-medium text-gray-700">
                  Include ingredient statement
                </span>
              </label>
              {includeIngredients && (
                <label className="flex items-center gap-2 mb-2 text-xs text-gray-600">
                  <span data-tip="How the printed statement is capitalized. Acronyms and codes such as FD&C, DATEM or D3 keep their capitals, except in lowercase.">
                    Capitalization
                  </span>
                  <select
                    value={ingredientCase}
                    onChange={e => setIngredientCase(e.target.value as IngredientCase)}
                    aria-label="Ingredient statement capitalization"
                    className="px-2 py-1 text-xs border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {INGREDIENT_CASES.map(c => <option key={c} value={c}>{INGREDIENT_CASE_LABELS[c]}</option>)}
                  </select>
                </label>
              )}
              {includeIngredients && (customIngredientText !== null ? (
                <>
                  <textarea
                    value={customIngredientText}
                    onChange={e => setCustomIngredientText(e.target.value)}
                    rows={4}
                    aria-label="Ingredient statement"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                  {ingredientCase !== 'as-entered' && (
                    <div className="mt-1 px-3 py-2 text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-md">
                      <span className="font-semibold">Prints as:</span> {ingredientText || '—'}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomIngredientText(null)}
                    data-tip="Goes back to the list built from the formulation. Your typed edits are thrown away."
                    className="mt-1 text-xs text-blue-600 hover:underline"
                  >
                    Back to the arranged list (discards typed changes)
                  </button>
                </>
              ) : (
                <>
                  <IngredientStatementEditor
                    items={statementItems}
                    onChange={setItemsEdit}
                    onReset={() => setItemsEdit(null)}
                  />
                  <div className="mt-2 px-3 py-2 text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-md">
                    <span className="font-semibold">Ingredients:</span> {ingredientText || '—'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomIngredientText(rawIngredientText)}
                    data-tip="Switches to a free-text box so you can type the statement exactly as you want it."
                    className="mt-1 text-xs text-blue-600 hover:underline"
                  >
                    Edit as text
                  </button>
                </>
              ))}
            </div>

            {/* Ingredient data whose sugars exceed its carbohydrate */}
            {sugarIssues.length > 0 && (
              <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md">
                <span className="text-amber-600 text-xs mt-0.5">⚠</span>
                <div className="text-xs text-amber-700 space-y-1">
                  <p>
                    Sugars are part of carbohydrate, but {sugarIssues.length === 1 ? 'this ingredient’s data says otherwise' : 'these ingredients’ data say otherwise'} (per 100 g).
                    The panel never declares more sugars than carbohydrate, or more added sugars than total sugars. Correct the values on the ingredient’s Nutrients tab.
                  </p>
                  <ul className="list-disc pl-4">
                    {sugarIssues.map(i => (
                      <li key={i.ingredientName}>
                        <strong>{i.ingredientName}</strong>:{' '}
                        {i.carbs == null
                          ? `${i.sugars} g sugars but no carbohydrate value`
                          : i.sugars > i.carbs
                            ? `${i.sugars} g sugars, ${i.carbs} g carbohydrate`
                            : `${i.addedSugars} g added sugars, ${i.sugars} g total sugars`}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Serving size warning */}
            {!servingSizeG && (
              <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md">
                <span className="text-amber-600 text-xs mt-0.5">⚠</span>
                <p className="text-xs text-amber-700">
                  No serving size set. Values shown per 100g. Set a serving size in the
                  formulation to see per-serving values.
                </p>
              </div>
            )}

            {/* Download / Print */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleDownload()}
                disabled={downloading}
                data-tip={`Saves the panel shown in the preview as a ${format.toUpperCase()} file.`}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Download size={14} />
                {downloading ? 'Generating…' : `Download ${format.toUpperCase()}`}
              </button>
              <button
                onClick={() => {
                  // "Save as PDF" in the print dialog proposes the page title as the file name
                  const prevTitle = document.title
                  document.title = activeFileName
                  window.addEventListener('afterprint', () => { document.title = prevTitle }, { once: true })
                  window.print()
                }}
                data-tip="Opens your browser’s print dialog with just the panel. Choose “Save as PDF” there for a PDF."
                className="flex items-center gap-2 px-4 py-2.5 border border-gray-200 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
              >
                <Printer size={14} />
                Print
              </button>
            </div>

            {/* Save to this iteration */}
            <div className="border-t border-gray-100 pt-4 space-y-3 print:hidden">
              <div>
                <h3 className="text-sm font-semibold text-gray-800">Saved to <Term t="version">v{version}</Term></h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Panels saved here belong to this iteration only and are kept exactly as shown, even if
                  ingredient data changes later.
                </p>
              </div>

              {viewing ? (
                <div className="flex items-start gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-md">
                  <Eye size={14} className="text-blue-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-blue-800">
                      Viewing a saved panel (FDA rules {viewing.rulesVersion}). Download and Print use this version.
                    </p>
                    <div className="flex gap-3 mt-1">
                      <button
                        onClick={() => setViewing(null)}
                        data-tip="Returns to the panel built from the formulation’s current data and your settings."
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Back to live panel
                      </button>
                      <button
                        onClick={() => startEditing(viewing)}
                        data-tip="Loads this panel’s settings into the builder so you can fix it, then save over it."
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Edit this panel
                      </button>
                      <button
                        onClick={() => { restoreOptions(viewing.options); setViewing(null) }}
                        data-tip="Copies this saved panel’s settings (layout, extras, statements) onto the live panel, with current data."
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Reuse these settings
                      </button>
                    </div>
                  </div>
                </div>
              ) : editing ? (
                <div className="space-y-2 px-3 py-3 bg-amber-50 border border-amber-200 rounded-md">
                  <div className="flex items-start gap-2">
                    <Pencil size={14} className="text-amber-700 mt-0.5 shrink-0" />
                    <p className="text-xs text-amber-800">
                      Editing <span className="font-semibold">{editing.name}</span>. Change any setting above, check
                      the preview, then save over it.
                    </p>
                  </div>
                  {editValuesChanged && (
                    <p className="text-xs text-amber-800">
                      Some values differ from the saved panel because the formulation, its ingredient data or the
                      serving size changed since it was saved. Saving changes updates them to what the preview shows.
                    </p>
                  )}
                  <input
                    value={saveName}
                    onChange={e => setSaveName(e.target.value)}
                    maxLength={120}
                    aria-label="Saved panel name"
                    data-tip="The saved panel’s name. Leave blank to keep its current name."
                    placeholder={editing.name}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => updateMutation.mutate(editing)}
                      disabled={updateMutation.isPending}
                      data-tip="Replaces the saved panel with the one in the preview."
                      className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors"
                    >
                      <Save size={14} />
                      {updateMutation.isPending ? 'Saving…' : 'Save changes'}
                    </button>
                    <button
                      onClick={() => saveMutation.mutate()}
                      disabled={saveMutation.isPending}
                      data-tip="Keeps the original and saves the preview as a new panel."
                      className="px-4 py-2 border border-gray-200 bg-white text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 disabled:opacity-50 transition-colors"
                    >
                      Save as new
                    </button>
                    <button
                      onClick={stopEditing}
                      data-tip="Stops editing. The saved panel stays as it was."
                      className="px-3 py-2 text-sm text-gray-600 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    value={saveName}
                    onChange={e => setSaveName(e.target.value)}
                    maxLength={120}
                    aria-label="Saved panel name"
                    data-tip="A name for the saved panel. It starts as NFP_project_formulation_version_client_date; change it if you like."
                    placeholder={defaultName}
                    className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={() => saveMutation.mutate()}
                    disabled={saveMutation.isPending}
                    data-tip={`Saves this panel to v${version} exactly as shown, so it reopens unchanged even if data changes later.`}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors shrink-0"
                  >
                    <Save size={14} />
                    {saveMutation.isPending ? 'Saving…' : 'Save'}
                  </button>
                </div>
              )}

              {savedError && <p className="text-xs text-red-600">Could not load saved panels.</p>}
              {saved && savedPanels.length === 0 && (
                <p className="text-xs text-gray-400">No panels saved for this iteration yet.</p>
              )}
              {savedPanels.length > 0 && (
                <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden">
                  {savedPanels.map(p => (
                    <li
                      key={p.id}
                      className={`flex items-center gap-1 px-3 py-2 ${
                        editing?.id === p.id ? 'bg-amber-50' : viewing?.id === p.id ? 'bg-blue-50' : 'bg-white'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-gray-800 truncate">{p.name}</p>
                        <p className="text-xs text-gray-400">
                          {formatDate(new Date(p.createdAt), 'MMM d, yyyy h:mm a')} · {p.model.calories} cal
                          {p.servingSizeG ? ` · serving ${p.model.servingSizeText}` : ' · per 100g'}
                        </p>
                      </div>
                      <button
                        onClick={() => setViewing(p)}
                        aria-label="View this saved panel"
                        data-tip="Shows this saved panel in the preview. Download and Print then use it."
                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded transition-colors"
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        onClick={() => startEditing(p)}
                        aria-label="Edit this saved panel"
                        data-tip="Loads this panel into the builder to fix it, then save over it."
                        className="p-1.5 text-gray-400 hover:text-amber-600 rounded transition-colors"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => handleDownload(p.model, savedNameFileName(p.name))}
                        disabled={downloading}
                        aria-label="Download this saved panel"
                        data-tip={`Downloads this saved panel as a ${format.toUpperCase()} file. Change the format under Download format.`}
                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded transition-colors disabled:opacity-50"
                      >
                        <Download size={15} />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete saved panel "${p.name}"?`)) deleteMutation.mutate(p.id)
                        }}
                        disabled={deleteMutation.isPending}
                        aria-label="Delete this saved panel"
                        data-tip="Permanently deletes this saved panel. The formulation isn’t affected."
                        className="p-1.5 text-gray-400 hover:text-red-600 rounded transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* FDA rounding rules reference */}
            <div className="border border-gray-200 rounded-lg overflow-hidden print:hidden">
              <button
                onClick={() => setRulesOpen(v => !v)}
                data-tip="Shows the FDA rounding rules used for each line of the panel, with their citations."
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <span className="flex items-center gap-2"><Scale size={13} /> FDA rounding rules applied to this panel</span>
                {rulesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {rulesOpen && (
                <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                  {ruleReferences().map(r => (
                    <div key={r.id} className="px-3 py-2">
                      <p className="text-xs font-semibold text-gray-700">{r.title}</p>
                      <p className="text-[11px] text-gray-400">{r.citation}</p>
                      <ul className="mt-1 space-y-0.5">
                        {r.lines.map(l => <li key={l} className="text-xs text-gray-600">• {l}</li>)}
                      </ul>
                      {r.note && <p className="text-[11px] text-gray-400 mt-1">{r.note}</p>}
                    </div>
                  ))}
                  <p className="px-3 py-2 text-[11px] text-gray-400">
                    Amounts exactly halfway between increments round up. Rounding guidance is a reference;
                    confirm against current FDA regulations before printing a commercial label.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right: live preview */}
          <div className="shrink-0 print:mx-auto">
            <p className="text-xs text-gray-400 mb-3 print:hidden">
              {viewing ? `Saved panel — ${viewing.name}` : editing ? `Editing — ${editing.name}` : 'Preview'}
            </p>
            <div>
              <NfpPanel model={activeModel} />
            </div>
            <p className="text-xs text-gray-400 mt-3 max-w-[340px] print:hidden">
              Values are FDA-rounded. Hover (or tab to) a dotted value to see the rule that was applied.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
