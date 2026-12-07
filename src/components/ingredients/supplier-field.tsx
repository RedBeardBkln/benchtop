'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'

type SupplierRow = { id: string; name: string }

const key = (s: string) => s.trim().toLowerCase()

/** The account's suppliers, active and archived, for matching a typed supplier name. */
export function useSupplierNames(enabled = true) {
  const active = useQuery<SupplierRow[]>({
    queryKey: ['suppliers'],
    queryFn: () => fetch('/api/suppliers').then(r => (r.ok ? r.json() : [])),
    enabled,
  })
  const archived = useQuery<SupplierRow[]>({
    queryKey: ['suppliers', 'archived'],
    queryFn: () => fetch('/api/suppliers?archived=1').then(r => (r.ok ? r.json() : [])),
    enabled,
  })
  return { active: active.data ?? [], archived: archived.data ?? [] }
}

/**
 * Type a supplier's name: pick one of your suppliers to link the ingredient to it, or type a new
 * name to add it to your Suppliers when the ingredient is saved. Blank leaves the ingredient unlinked.
 */
export function SupplierField({ value, onChange, active, archived, inputClass }: {
  value: string
  onChange: (v: string) => void
  active: SupplierRow[]
  archived: SupplierRow[]
  inputClass: string
}) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)

  const typed = value.trim()
  const exact = active.find(s => key(s.name) === key(typed))
  const archivedMatch = exact ? undefined : archived.find(s => key(s.name) === key(typed))

  const matches = useMemo(() => {
    const q = key(value)
    const list = q ? active.filter(s => key(s.name).includes(q)) : active
    // Names starting with what's typed come first
    return [...list].sort((a, b) => Number(!key(a.name).startsWith(q)) - Number(!key(b.name).startsWith(q))).slice(0, 8)
  }, [active, value])

  const options: Array<{ kind: 'pick'; name: string } | { kind: 'new'; name: string }> = [
    ...matches.map(s => ({ kind: 'pick' as const, name: s.name })),
    ...(typed && !exact && !archivedMatch ? [{ kind: 'new' as const, name: typed }] : []),
  ]
  const showList = open && options.length > 0

  function choose(i: number) {
    const o = options[i]
    if (o) onChange(o.name)
    setOpen(false)
  }

  return (
    <div className="relative">
      <input
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); setHighlight(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={e => {
          if (!showList) {
            if (e.key === 'ArrowDown') { setOpen(true); e.preventDefault() }
            return
          }
          if (e.key === 'ArrowDown') { setHighlight(h => Math.min(h + 1, options.length - 1)); e.preventDefault() }
          else if (e.key === 'ArrowUp') { setHighlight(h => Math.max(h - 1, 0)); e.preventDefault() }
          else if (e.key === 'Enter') { choose(highlight); e.preventDefault() }
          else if (e.key === 'Escape') { setOpen(false); e.preventDefault() }
        }}
        placeholder={active.length > 0 ? 'Pick or type a supplier' : 'e.g. Univar'}
        maxLength={255}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-label="Supplier"
        autoComplete="off"
        data-tip="Links this ingredient to one of your suppliers, or type a new name to add it to your Suppliers. Leave blank if it doesn’t apply."
        className={inputClass}
      />
      {showList && (
        <ul role="listbox" className="absolute z-10 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-gray-200 rounded-md shadow-lg py-1">
          {options.map((o, i) => (
            <li
              key={`${o.kind}-${o.name}`}
              role="option"
              aria-selected={i === highlight}
              // Keep focus in the input so the choice lands before it blurs
              onMouseDown={e => { e.preventDefault(); choose(i) }}
              onMouseEnter={() => setHighlight(i)}
              className={`px-3 py-1.5 text-sm cursor-pointer flex items-center gap-1.5 ${i === highlight ? 'bg-blue-50' : ''} ${o.kind === 'new' ? 'text-blue-600 border-t border-gray-100' : 'text-gray-800'}`}
            >
              {o.kind === 'new' ? <><Plus size={13} className="shrink-0" /><span className="truncate">Add “{o.name}” as a new supplier</span></> : <span className="truncate">{o.name}</span>}
            </li>
          ))}
        </ul>
      )}
      {typed && (
        <p className={`text-xs mt-1 ${archivedMatch ? 'text-amber-600' : 'text-gray-400'}`}>
          {exact
            ? `Links to your supplier ${exact.name}.`
            : archivedMatch
              ? `${archivedMatch.name} is archived, so it won’t be linked. Restore it from Suppliers to link it.`
              : 'New supplier. It’s added to your Suppliers and linked when you save.'}
        </p>
      )}
    </div>
  )
}
