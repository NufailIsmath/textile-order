import { useRef, useState } from 'react'
import { Button, Card, ConfirmButton, Field, Input, PageHeader, Select } from '../components/ui'
import { normalizeData, useStore } from '../lib/store'
import type { LimitBasis } from '../lib/types'

export default function SettingsPage() {
  const { data, updateSettings, resetDemo, clearAll, replaceAll } = useStore()
  const s = data.settings
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [threshold, setThreshold] = useState(String(s.warningThreshold))

  const backup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `textile-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  const restore = async (f: File) => {
    try {
      const d = normalizeData(JSON.parse(await f.text()))
      replaceAll(d)
      setMsg(`Restored ${d.customers.length} customers, ${d.orders.length} orders, ${d.payments.length} payments.`)
    } catch {
      setMsg('That file is not a valid backup.')
    }
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <Card title="Business">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name">{(id) => <Input id={id} value={s.businessName} onChange={(e) => updateSettings({ businessName: e.target.value })} />}</Field>
            <Field label="Currency code" hint="ISO code, e.g. LKR, USD, INR, EUR">
              {(id) => <Input id={id} value={s.currency} maxLength={3} onChange={(e) => updateSettings({ currency: e.target.value.toUpperCase() })} />}
            </Field>
          </div>
        </Card>
        <Card title="Purchase limit rules">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Compare limit against" hint="Which amount turns a customer red when it reaches their maximum limit">
              {(id) => (
                <Select id={id} value={s.limitBasis} onChange={(e) => updateSettings({ limitBasis: e.target.value as LimitBasis })}>
                  <option value="outstanding">Outstanding (unpaid) balance</option>
                  <option value="purchases">Total purchases (all time)</option>
                </Select>
              )}
            </Field>
            <Field label="Warning threshold (%)" hint="Show amber 'near limit' from this usage">
              {(id) => <Input
                  id={id}
                  type="number"
                  min={1}
                  max={99}
                  value={threshold}
                  onChange={(e) => {
                    setThreshold(e.target.value)
                    const n = e.target.valueAsNumber
                    if (n >= 1 && n <= 99) updateSettings({ warningThreshold: Math.round(n) })
                  }}
                  onBlur={() => setThreshold(String(s.warningThreshold))}
                />}
            </Field>
          </div>
        </Card>
        <Card title="Data">
          <p className="mb-4 text-sm text-slate-600">All data is stored in this browser. Download a backup regularly, or move data to another computer by restoring the file there.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={backup}>Download backup</Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>Restore from backup…</Button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) restore(f)
              }} />
            <ConfirmButton variant="secondary" message="Replace all data with the 10 demo customers?" onConfirm={() => { resetDemo(); setMsg('Demo data loaded.') }}>Load demo data</ConfirmButton>
            <ConfirmButton variant="danger" message="Delete ALL customers, orders and payments? Download a backup first." onConfirm={() => { clearAll(); setMsg('All data cleared.') }}>Clear all data</ConfirmButton>
          </div>
          {msg && <p className="mt-3 text-sm text-indigo-700" role="status">{msg}</p>}
        </Card>
      </div>
    </>
  )
}
