'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound } from 'lucide-react'
import { readErrorMessage } from '@/lib/utils'
import { btnDanger, btnPrimary, btnSecondary, Card, Field, formatDate, inputCls, Notice } from '@/components/settings/ui'

type AiSettings = {
  availability: 'all' | 'reading' | 'none'
  ownKey: { provider: 'anthropic' | 'openai'; hint: string; model: string | null; updatedAt: string } | null
  canManageKey: boolean
  keyStorageReady: boolean
  billingExempt: boolean
}

const KEY = ['ai-settings']
const PROVIDER_LABEL = { anthropic: 'Claude (Anthropic)', openai: 'OpenAI' } as const

export function AiSettingsPanel() {
  const { data, isLoading, error } = useQuery<AiSettings>({
    queryKey: KEY,
    queryFn: async () => {
      const r = await fetch('/api/settings/ai')
      if (!r.ok) throw new Error(await readErrorMessage(r, 'Could not load AI settings'))
      return r.json()
    },
  })

  if (error) return <Notice tone="error">{(error as Error).message}</Notice>
  if (isLoading || !data) return <p className="text-sm text-gray-500">Loading…</p>

  return (
    <div className="space-y-6">
      <StatusCard data={data} />
      <OwnKeyCard data={data} />
    </div>
  )
}

function StatusCard({ data }: { data: AiSettings }) {
  const { availability, ownKey } = data
  return (
    <Card
      tour="settings-ai-status"
      title="AI features"
      description="Sous Chef, label and photo reading, lab intake, formulation import and AI research use AI. With your team’s own Claude or OpenAI key, every one of them runs on your account with that provider, so you pay them directly for what you use and your Benchtop subscription stays low."
    >
      {availability === 'all' ? (
        <Notice tone="success">
          AI is on for every feature{ownKey ? `, using your team’s ${PROVIDER_LABEL[ownKey.provider]} key` : data.billingExempt ? ', using Benchtop’s key for this internal account' : ''}.
        </Notice>
      ) : availability === 'reading' ? (
        <Notice tone="info">
          Reading labels, photos and spec sheets works on Benchtop’s AI, up to a fair-use amount each month.{' '}
          {data.canManageKey ? 'Add a key below' : 'An owner or admin on your team can add a key'} to turn on Sous Chef, product page reading,
          lab intake sorting, formulation import and AI research, and to read without a monthly limit.
        </Notice>
      ) : (
        <Notice tone="info">
          AI is off. Everything else in Benchtop works as usual.{' '}
          {data.canManageKey ? 'Add a key below to turn it on.' : 'An owner or admin on your team can add a key to turn it on.'}
        </Notice>
      )}
    </Card>
  )
}

function OwnKeyCard({ data }: { data: AiSettings }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const { ownKey, canManageKey } = data

  const remove = useMutation({
    mutationFn: async () => {
      const r = await fetch('/api/settings/ai', { method: 'DELETE' })
      if (!r.ok) throw new Error(await readErrorMessage(r, 'Could not remove the key'))
    },
    onSuccess: () => {
      toast.success('Key removed.')
      queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <Card
      tour="settings-ai-key"
      title="Your team’s AI key"
      description="Add your team’s own Claude or OpenAI API key. Your team’s AI runs on your account with that provider, and you pay them directly for what you use. Most providers let you set a monthly spending limit in their console."
    >
      {ownKey ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-gray-800">
            <KeyRound size={16} className="text-gray-500" />
            <span>
              <span className="font-medium">{PROVIDER_LABEL[ownKey.provider]}</span> key ending <span className="font-mono">{ownKey.hint}</span>
              {ownKey.model && <> · <span className="font-mono">{ownKey.model}</span></>}
              <span className="text-gray-500"> · added {formatDate(ownKey.updatedAt)}</span>
            </span>
          </div>
          {canManageKey && !editing && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(true)} className={btnSecondary}
                data-tip="Replace this key with another one">Replace</button>
              <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className={btnDanger}
                data-tip="Stops using this key. Only label and photo reading keeps working, on Benchtop’s AI.">Remove</button>
            </div>
          )}
        </div>
      ) : !canManageKey ? (
        <p className="text-sm text-gray-500">An owner or admin on your team can add one.</p>
      ) : !editing ? (
        <button type="button" onClick={() => setEditing(true)} className={btnPrimary}
          data-tip="Add a Claude or OpenAI API key for your whole team">Add a key</button>
      ) : null}

      {canManageKey && editing && (
        data.keyStorageReady
          ? <KeyForm onDone={() => { setEditing(false); queryClient.invalidateQueries({ queryKey: KEY }) }} onCancel={() => setEditing(false)} />
          : <Notice tone="warning">Saving your own key isn’t available yet. Please try again later.</Notice>
      )}

      <ul className="mt-4 text-xs text-gray-500 space-y-1 list-disc pl-4">
        <li>A <strong>Claude</strong> or an <strong>OpenAI</strong> key runs every AI feature. With OpenAI, you choose the model.</li>
        <li>The key is stored encrypted and is never shown again. Anyone on your team uses it through Benchtop; only owners and admins can change it.</li>
      </ul>
    </Card>
  )
}

function KeyForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [provider, setProvider] = useState<'anthropic' | 'openai'>('anthropic')
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<string[] | null>(null)
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState<'check' | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pick = (p: 'anthropic' | 'openai') => { setProvider(p); setModels(null); setModel(''); setError(null) }

  async function checkOpenAi() {
    setBusy('check'); setError(null)
    const r = await fetch('/api/settings/ai/models', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey }),
    })
    setBusy(null)
    if (!r.ok) { setError(await readErrorMessage(r, 'Could not check the key')); return }
    const body = await r.json() as { models: string[]; suggested: string | null }
    setModels(body.models)
    setModel(body.suggested ?? '')
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (provider === 'openai' && !models) return checkOpenAi()
    setBusy('save'); setError(null)
    const r = await fetch('/api/settings/ai', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(provider === 'openai' ? { provider, apiKey, model } : { provider, apiKey }),
    })
    setBusy(null)
    if (!r.ok) { setError(await readErrorMessage(r, 'Could not save the key')); return }
    toast.success('Key saved. Your team’s AI now runs on it.')
    onDone()
  }

  return (
    <form onSubmit={save} className="mt-4 space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <div className="flex gap-2" role="radiogroup" aria-label="Provider">
        {(['anthropic', 'openai'] as const).map(p => (
          <button key={p} type="button" role="radio" aria-checked={provider === p} onClick={() => pick(p)}
            className={`flex-1 py-1.5 text-sm rounded-md border transition-colors ${
              provider === p ? 'bg-blue-50 border-blue-300 text-blue-700 font-medium' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}>
            {PROVIDER_LABEL[p]}
          </button>
        ))}
      </div>
      <Field
        label="API key"
        htmlFor="ai-key"
        hint={provider === 'anthropic'
          ? 'From console.anthropic.com › API keys. Starts with sk-ant-.'
          : 'From platform.openai.com › API keys. Starts with sk-.'}
      >
        <input id="ai-key" type="password" autoComplete="off" required value={apiKey}
          onChange={e => { setApiKey(e.target.value); setModels(null) }} className={`${inputCls} font-mono`} />
      </Field>
      {provider === 'openai' && models && (
        <Field label="Model" htmlFor="ai-model" hint="Models this key can use, for every AI feature. The suggested one is picked for you.">
          <select id="ai-model" value={model} onChange={e => setModel(e.target.value)} className={inputCls} required>
            {models.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnSecondary}>Cancel</button>
        <button type="submit" disabled={!apiKey.trim() || busy !== null || (provider === 'openai' && !!models && !model)} className={btnPrimary}
          data-tip="Checks the key with the provider before saving it">
          {busy === 'check' ? 'Checking…' : busy === 'save' ? 'Saving…' : provider === 'openai' && !models ? 'Check key' : 'Save key'}
        </button>
      </div>
    </form>
  )
}
