'use client'

import { useState } from 'react'
import type { PrintSection, StepPrintStyle } from '@/lib/print-sections'

type Option = {
  key: PrintSection
  label: string
  hint: string
  disabledHint?: string  // set when the option is unavailable
}

// Render only while open (like the other inline dialogs) so the checkbox state
// resets to the defaults on every open.
export function PrintOptionsDialog({
  hasSteps,
  hasTargets,
  hasLines,
  hasNotes,
  onClose,
  onConfirm,
}: {
  hasSteps: boolean
  hasTargets: boolean
  hasLines: boolean
  hasNotes: boolean
  onClose: () => void
  onConfirm: (sections: PrintSection[], stepStyle: StepPrintStyle) => void
}) {
  const [stepStyle, setStepStyle] = useState<StepPrintStyle>('fields')
  const [checked, setChecked] = useState<Record<PrintSection, boolean>>({
    formulation: true,
    process: hasSteps,
    nutrients: false,
    contributions: false,
    validation: false,
    notes: false,
  })

  const options: Option[] = [
    {
      key: 'formulation',
      label: 'Formulation',
      hint: 'Ingredients, batch settings and notes',
    },
    {
      key: 'process',
      label: 'Process steps',
      hint: 'The method, in order',
      disabledHint: hasSteps ? undefined : 'No process steps defined',
    },
    {
      key: 'nutrients',
      label: 'Full nutrient profile',
      hint: 'All nutrients per 100 g and per serving',
      disabledHint: hasLines ? undefined : 'Add ingredients first',
    },
    {
      key: 'contributions',
      label: 'Nutrient contributions by ingredient',
      hint: 'Every macro, vitamin and mineral, split by the ingredients that supply it',
      disabledHint: hasLines ? undefined : 'Add ingredients first',
    },
    {
      key: 'validation',
      label: 'Validation vs project targets',
      hint: 'Pass / warn / fail for each project target',
      disabledHint: !hasTargets ? 'Project has no targets' : !hasLines ? 'Add ingredients first' : undefined,
    },
    {
      key: 'notes',
      label: 'Notes and findings',
      hint: 'The dated notes recorded on this iteration',
      disabledHint: hasNotes ? undefined : 'No notes on this iteration',
    },
  ]

  const selected = (Object.keys(checked) as PrintSection[]).filter(k => checked[k])
  const canPrint = selected.length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <form
        className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-5 space-y-4"
        onSubmit={e => {
          e.preventDefault()
          if (canPrint) onConfirm(selected, stepStyle)
        }}
      >
        <h3 className="text-base font-semibold text-gray-900">Print formulation</h3>
        <p className="text-sm text-gray-500">Choose which sections to include.</p>
        <div className="space-y-3">
          {options.map(o => {
            const disabled = !!o.disabledHint
            return (
              <div key={o.key}>
                <label
                  data-tip={o.disabledHint ? `Unavailable: ${o.disabledHint.toLowerCase()}.` : undefined}
                  className={`flex items-start gap-2 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    className="rounded border-gray-300 mt-0.5"
                    checked={checked[o.key] && !disabled}
                    disabled={disabled}
                    onChange={e => setChecked(prev => ({ ...prev, [o.key]: e.target.checked }))}
                  />
                  <span>
                    <span className="text-sm text-gray-800 block">{o.label}</span>
                    <span className="text-xs text-gray-400 block">{o.disabledHint ?? o.hint}</span>
                  </span>
                </label>
                {/* Outside the checkbox's label, so picking a style never unticks the section */}
                {o.key === 'process' && checked.process && !disabled && (
                  <div role="radiogroup" aria-label="How to print process steps" className="mt-1.5 ml-6 space-y-1">
                    {([
                      ['fields', 'With measurement fields', 'Each step’s loss and boxes for time, temperature, pH and more, blank ones to fill in at the bench'],
                      ['instructions', 'Instructions only', 'Just the numbered steps'],
                    ] as const).map(([value, label, tip]) => (
                      <label key={value} data-tip={tip} className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
                        <input
                          type="radio"
                          name="stepStyle"
                          value={value}
                          checked={stepStyle === value}
                          onChange={() => setStepStyle(value)}
                          className="border-gray-300"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {!canPrint && <p className="text-xs text-red-500">Select at least one section.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-200 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button type="submit" disabled={!canPrint}
            data-tip={canPrint
              ? 'Opens a printable page with the chosen sections in a new tab, from the last saved version.'
              : 'Tick at least one section to print.'}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            Print
          </button>
        </div>
      </form>
    </div>
  )
}
