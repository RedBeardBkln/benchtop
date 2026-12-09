'use client'

import { useMemo, useState } from 'react'
import { AMOUNT_RULES, declareAmount, declareDvPct, describeBands, isDvTiered } from '@/lib/fda-rounding'
import { convertToUnit, vitaminUnitOptions } from '@/lib/units'

// The free calculators on /tools. They run entirely in the browser on the same pure functions the
// app uses (lib/fda-rounding, lib/units), so their answers always match Benchtop's.

const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-[15px] focus:outline-none focus:ring-2 focus:ring-lcd-500'
const label = 'block text-sm font-medium text-gray-700 mb-1'

function num(s: string): number | null {
  const v = Number(s.replace(/,/g, '').trim())
  return s.trim() !== '' && Number.isFinite(v) && v >= 0 ? v : null
}

function fmt(n: number, max = 2): string {
  return n.toLocaleString('en-US', { maximumFractionDigits: max })
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border-[1.5px] border-ink-900 bg-white p-5 sm:p-6 shadow-[4px_4px_0_var(--color-ink-900)]">{children}</div>
}

function Result({ children }: { children: React.ReactNode }) {
  return <div aria-live="polite" className="mt-5 rounded-lg bg-lcd-50 border border-lcd-300 p-4">{children}</div>
}

// FDA Daily Values for adults and children 4 and older (21 CFR 101.9(c)), by rule nutrient name
const DAILY_VALUES: Record<string, number> = {
  'Total Fat': 78, 'Saturated Fat': 20, Cholesterol: 300, Sodium: 2300, 'Total Carbohydrate': 275,
  'Dietary Fiber': 28, 'Added Sugars': 50, 'Vitamin D': 20, Calcium: 1300, Iron: 18, Potassium: 4700,
}

const ROUNDING_NUTRIENTS = AMOUNT_RULES.flatMap(r =>
  r.names.filter(n => n !== 'Polyunsaturated Fat' && n !== 'Monounsaturated Fat').map(name => ({ name, rule: r })))

// ─── Nutrition Facts rounding ───────────────────────────────────────────────

export function RoundingCalculator() {
  const [name, setName] = useState('Total Fat')
  const [amount, setAmount] = useState('4.3')
  const entry = ROUNDING_NUTRIENTS.find(n => n.name === name)!
  const value = num(amount)
  const declared = value == null ? null : declareAmount(entry.rule, value)
  const dv = DAILY_VALUES[name]
  const dvPct = value == null || dv == null ? null : declareDvPct(value, dv, isDvTiered(name))
  const unit = entry.rule.unit === 'cal' ? '' : ` ${entry.rule.unit}`
  const shown = declared && (declared.text.startsWith('<') ? `less than ${declared.text.slice(1)}${unit}` : `${declared.text}${unit}`)

  return (
    <Panel>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="r-nutrient" className={label}>Nutrient</label>
          <select id="r-nutrient" className={field} value={name} onChange={e => setName(e.target.value)}>
            {ROUNDING_NUTRIENTS.map(n => <option key={n.name} value={n.name}>{n.name === 'Energy' ? 'Calories' : n.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="r-amount" className={label}>Unrounded amount per serving ({entry.rule.unit})</label>
          <input id="r-amount" inputMode="decimal" className={field} value={amount} onChange={e => setAmount(e.target.value)} />
        </div>
      </div>
      {declared && (
        <Result>
          <div className="text-sm text-gray-600">Declare on the label</div>
          <div className="text-3xl font-semibold text-gray-900">{shown}</div>
          {dvPct && <div className="mt-1 text-gray-800">{fmt(dvPct.declared, 0)}% Daily Value <span className="text-sm text-gray-500">({fmt(dvPct.actual, 1)}% before rounding, {dvPct.tier})</span></div>}
          <div className="mt-3 text-sm text-gray-700">
            Rule applied: <strong>{describeBands(entry.rule)[declared.bandIndex]}</strong> ({entry.rule.citation})
          </div>
          {entry.rule.note && <div className="mt-1 text-sm text-gray-500">{entry.rule.note}</div>}
        </Result>
      )}
      {amount.trim() !== '' && value == null && <p className="mt-3 text-sm text-red-700">Enter a number of zero or more.</p>}
      <details className="mt-4 text-sm text-gray-600">
        <summary className="cursor-pointer font-medium text-gray-800">All bands for {name === 'Energy' ? 'calories' : name.toLowerCase()}</summary>
        <ul className="mt-2 list-disc pl-5 space-y-1">{describeBands(entry.rule).map(l => <li key={l}>{l}</li>)}</ul>
      </details>
    </Panel>
  )
}

// ─── Protein %DV (PDCAAS) ───────────────────────────────────────────────────

export function ProteinDvCalculator() {
  const [protein, setProtein] = useState('10')
  const [pdcaas, setPdcaas] = useState('0.7')
  const p = num(protein)
  const raw = num(pdcaas)
  const score = raw == null ? null : Math.min(1, raw)
  const corrected = p != null && score != null ? p * score : null
  const dv = corrected == null ? null : declareDvPct(corrected, 50, false)

  return (
    <Panel>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="p-g" className={label}>Protein per serving (g)</label>
          <input id="p-g" inputMode="decimal" className={field} value={protein} onChange={e => setProtein(e.target.value)} />
        </div>
        <div>
          <label htmlFor="p-score" className={label}>PDCAAS of the protein (0 to 1)</label>
          <input id="p-score" inputMode="decimal" className={field} value={pdcaas} onChange={e => setPdcaas(e.target.value)} />
        </div>
      </div>
      {raw != null && raw > 1 && <p className="mt-3 text-sm text-gray-600">PDCAAS is capped at 1.0, so 1.0 is used.</p>}
      {dv && corrected != null && p != null && (
        <Result>
          <div className="text-sm text-gray-600">Protein %Daily Value</div>
          <div className="text-3xl font-semibold text-gray-900">{fmt(dv.declared, 0)}%</div>
          <div className="mt-2 text-sm text-gray-700">
            {fmt(p)} g × {fmt(score!, 3)} = {fmt(corrected)} g corrected protein. {fmt(corrected)} g ÷ 50 g = {fmt(dv.actual, 1)}%, rounded to the nearest whole percent.
          </div>
          <div className="mt-1 text-sm text-gray-500">Without the correction it would read {fmt(Math.round((p / 50) * 100), 0)}%.</div>
        </Result>
      )}
    </Panel>
  )
}

// ─── Vitamin units ──────────────────────────────────────────────────────────

const VITAMINS = [
  { name: 'Vitamin D', standard: 'mcg', dv: 20 },
  { name: 'Vitamin A', standard: 'mcg RAE', dv: 900 },
  { name: 'Vitamin E', standard: 'mg', dv: 15 },
  { name: 'Folate', standard: 'mcg DFE', dv: 400 },
] as const

export function VitaminUnitConverter() {
  const [vitamin, setVitamin] = useState<(typeof VITAMINS)[number]['name']>('Vitamin D')
  const v = VITAMINS.find(x => x.name === vitamin)!
  const options = useMemo(() => vitaminUnitOptions(vitamin), [vitamin])
  const [from, setFrom] = useState(options[0]?.value ?? 'IU')
  const fromUnit = options.some(o => o.value === from) ? from : options[0].value
  const [amount, setAmount] = useState('1000')
  const value = num(amount)
  const converted = value == null ? null : convertToUnit(value, fromUnit, v.standard, vitamin)

  return (
    <Panel>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="v-vit" className={label}>Vitamin</label>
          <select id="v-vit" className={field} value={vitamin} onChange={e => setVitamin(e.target.value as typeof vitamin)}>
            {VITAMINS.map(x => <option key={x.name}>{x.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="v-amt" className={label}>Amount</label>
          <input id="v-amt" inputMode="decimal" className={field} value={amount} onChange={e => setAmount(e.target.value)} />
        </div>
        <div>
          <label htmlFor="v-unit" className={label}>Unit</label>
          <select id="v-unit" className={field} value={fromUnit} onChange={e => setFrom(e.target.value)}>
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>
      {converted != null && (
        <Result>
          <div className="text-sm text-gray-600">Label unit</div>
          <div className="text-3xl font-semibold text-gray-900">{fmt(converted, 3)} {v.standard}</div>
          <div className="mt-1 text-gray-800">{fmt((converted / v.dv) * 100, 1)}% of the {fmt(v.dv)} {v.standard} Daily Value, before rounding</div>
        </Result>
      )}
      {vitamin === 'Vitamin E' && (
        <p className="mt-4 text-sm text-gray-600">
          Natural (d-alpha) and synthetic (dl-alpha) vitamin E convert differently. If a spec sheet just says “IU”, ask the supplier which form it is.
        </p>
      )}
    </Panel>
  )
}

// ─── Batch scaler ───────────────────────────────────────────────────────────

type Row = { name: string; weight: string }

export function BatchScaler() {
  const [rows, setRows] = useState<Row[]>([
    { name: 'Flour', weight: '450' },
    { name: 'Water', weight: '300' },
    { name: 'Salt', weight: '9' },
  ])
  const [target, setTarget] = useState('50000')
  const weights = rows.map(r => num(r.weight) ?? 0)
  const total = weights.reduce((a, b) => a + b, 0)
  const t = num(target)
  const factor = total > 0 && t != null ? t / total : null

  const update = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  return (
    <Panel>
      <p className="text-sm text-gray-600 mb-3">Enter the formula in any one weight unit (g, kg, lb…). The scaled weights come out in the same unit.</p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-[15px]">
          <thead>
            <tr className="text-left text-sm text-gray-600">
              <th scope="col" className="pb-2 pr-2 font-medium">Ingredient</th>
              <th scope="col" className="pb-2 pr-2 font-medium">Weight</th>
              <th scope="col" className="pb-2 pr-2 font-medium text-right">% of batch</th>
              <th scope="col" className="pb-2 pr-2 font-medium text-right">Scaled weight</th>
              <th scope="col" className="pb-2"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1 pr-2"><input aria-label={`Ingredient ${i + 1} name`} className={field} value={r.name} onChange={e => update(i, { name: e.target.value })} /></td>
                <td className="py-1 pr-2 w-32"><input aria-label={`Ingredient ${i + 1} weight`} inputMode="decimal" className={field} value={r.weight} onChange={e => update(i, { weight: e.target.value })} /></td>
                <td className="py-1 pr-2 text-right tabular-nums">{total > 0 ? `${fmt((weights[i] / total) * 100, 2)}%` : '–'}</td>
                <td className="py-1 pr-2 text-right tabular-nums font-semibold">{factor != null ? fmt(weights[i] * factor, 2) : '–'}</td>
                <td className="py-1">
                  <button type="button" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} disabled={rows.length <= 1}
                    className="px-2 py-1 text-sm text-gray-500 hover:text-red-700 disabled:opacity-30" aria-label={`Remove ${r.name || `ingredient ${i + 1}`}`}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200">
              <td className="pt-2 pr-2 font-semibold">Total</td>
              <td className="pt-2 pr-2 tabular-nums font-semibold">{fmt(total, 2)}</td>
              <td className="pt-2 pr-2 text-right tabular-nums">{total > 0 ? '100%' : '–'}</td>
              <td className="pt-2 pr-2 text-right tabular-nums font-semibold">{factor != null ? fmt(total * factor, 2) : '–'}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <button type="button" onClick={() => setRows(rs => [...rs, { name: '', weight: '' }])} className="mt-3 text-sm font-medium text-blue-700 hover:underline">
        + Add ingredient
      </button>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 items-end">
        <div>
          <label htmlFor="b-target" className={label}>Target batch weight (same unit)</label>
          <input id="b-target" inputMode="decimal" className={field} value={target} onChange={e => setTarget(e.target.value)} />
        </div>
        {factor != null && <div className="text-gray-800">Scale factor: <strong className="tabular-nums">{fmt(factor, 4)}</strong></div>}
      </div>
    </Panel>
  )
}
