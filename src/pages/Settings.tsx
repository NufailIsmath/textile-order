import { useEffect, useRef, useState } from 'react'
import { Button, Card, ConfirmButton, Field, Input, PageHeader, Select, Table, Td, Th } from '../components/ui'
import type { Member, Role } from '../lib/remote'
import { normalizeData, readLocalData, useStore } from '../lib/store'
import { supabaseHost } from '../lib/supabase'
import type { LimitBasis } from '../lib/types'

export default function SettingsPage() {
  const { data, updateSettings, resetDemo, clearAll, replaceAll, mode, cloud } = useStore()
  const isCloud = mode === 'cloud'
  const canManage = !isCloud || cloud?.role === 'owner'
  const [localData] = useState(() => (isCloud ? readLocalData() : null))
  const s = data.settings
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [threshold, setThreshold] = useState(String(s.warningThreshold))

  const backup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `vfashion-backup-${new Date().toISOString().slice(0, 10)}.json`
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
        <Card title="Connection">
          {isCloud ? (
            <div className="flex items-start gap-3 text-sm" data-testid="connection-status">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />
              <div>
                <p className="font-medium text-slate-900">Cloud — shared database with sign-in</p>
                <p className="text-slate-600">Connected to <span className="font-mono text-xs">{supabaseHost}</span> as {cloud?.email} ({cloud?.role}).</p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 text-sm" data-testid="connection-status">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
              <div>
                <p className="font-medium text-slate-900">Browser only — no sign-in</p>
                <p className="text-slate-600">This copy of the app was built without Supabase settings, so data stays in this browser.</p>
                <details className="mt-2 rounded-lg bg-slate-50 p-3 text-slate-700 ring-1 ring-slate-200">
                  <summary className="cursor-pointer font-medium">How to turn on sign-in and shared data</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5">
                    <li>In your hosting dashboard (Vercel → Project → Settings → Environment Variables) add <code className="rounded bg-white px-1">VITE_SUPABASE_URL</code> and <code className="rounded bg-white px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code> for <strong>Production</strong>.</li>
                    <li>Redeploy (Deployments → ⋯ → Redeploy). Settings only take effect after a new build.</li>
                    <li>Reload this page — it should show a sign-in screen.</li>
                  </ol>
                  <p className="mt-2 text-xs text-slate-500">Never use the Supabase secret key here.</p>
                </details>
              </div>
            </div>
          )}
        </Card>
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
          <p className="mb-4 text-sm text-slate-600">
            {isCloud
              ? 'Data is stored in your shared cloud database and is the same on every device. You can still download a backup file at any time.'
              : 'All data is stored in this browser. Download a backup regularly, or move data to another computer by restoring the file there.'}
          </p>
          {isCloud && !canManage && <p className="mb-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Only the owner can restore, load demo data or clear data.</p>}
          {isCloud && canManage && localData && localData.customers.length > 0 && (
            <div className="mb-4 rounded-lg bg-indigo-50 p-4 text-sm text-indigo-900 ring-1 ring-indigo-200" data-testid="upload-local">
              <p className="font-medium">This browser has data saved from before you switched to the cloud</p>
              <p className="mt-1 text-indigo-800">
                {localData.customers.length} customers, {localData.orders.length} orders, {localData.payments.length} payments. Upload it to replace what is in the cloud.
              </p>
              <ConfirmButton
                className="mt-3"
                message={`Replace ALL cloud data with the ${localData.customers.length} customers saved in this browser?`}
                onConfirm={() => {
                  replaceAll(localData)
                  setMsg('Browser data uploaded to the cloud.')
                }}
              >
                Upload browser data to cloud
              </ConfirmButton>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={backup}>Download backup</Button>
            {canManage && <Button variant="secondary" onClick={() => fileRef.current?.click()}>Restore from backup…</Button>}
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) restore(f)
              }} />
            {canManage && (
              <>
                <ConfirmButton variant="secondary" message="Replace all data with the 10 demo customers?" onConfirm={() => { resetDemo(); setMsg('Demo data loaded.') }}>Load demo data</ConfirmButton>
                <ConfirmButton variant="danger" message={`Delete ALL customers, orders and payments${isCloud ? ' for everyone on the team' : ''}? Download a backup first.`} onConfirm={() => { clearAll(); setMsg('All data cleared.') }}>Clear all data</ConfirmButton>
              </>
            )}
          </div>
          {msg && <p className="mt-3 text-sm text-indigo-700" role="status">{msg}</p>}
        </Card>
        {isCloud && <TeamCard />}
      </div>
    </>
  )
}

function TeamCard() {
  const { remote, cloud, reloadMembers } = useStore()
  const isOwner = cloud?.role === 'owner'
  const [members, setMembers] = useState<Member[] | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('staff')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = () =>
    remote
      ?.listMembers()
      .then(setMembers)
      .catch((e: Error) => setError(e.message))
  useEffect(() => {
    void refresh()
  }, [remote]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      await refresh()
      reloadMembers()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const add = () => {
    const e = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return setError('Enter a valid email address')
    void act(async () => {
      await remote!.addMember(e, role)
      setEmail('')
    })
  }
  const me = cloud?.email.toLowerCase()

  return (
    <Card title="Team" actions={<span className="text-xs text-slate-500">Who can sign in and see this business's data</span>}>
      {isOwner && (
        <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(e) => (e.preventDefault(), add())}>
          <Field label="Email address" className="min-w-[220px] flex-1">{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="staff@yourbusiness.com" />}</Field>
          <Field label="Role">
            {(id) => (
              <Select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)} className="!w-auto">
                <option value="staff">Staff</option>
                <option value="owner">Owner</option>
              </Select>
            )}
          </Field>
          <Button type="submit" disabled={busy}>Add to team</Button>
        </form>
      )}
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
      {members === null ? (
        <p className="text-sm text-slate-500">Loading team…</p>
      ) : (
        <div className="-mx-5">
          <Table>
            <thead><tr><Th>Email</Th><Th>Role</Th><Th right>{isOwner ? 'Actions' : ''}</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => (
                <tr key={m.email}>
                  <Td>{m.email}{m.email === me && <span className="ml-2 text-xs text-slate-400">(you)</span>}</Td>
                  <Td className="capitalize">{m.role}</Td>
                  <Td right>
                    {isOwner && m.email !== me && (
                      <ConfirmButton size="sm" variant="dangerGhost" message={`Remove ${m.email} from the team? They will lose access immediately.`} onConfirm={() => void act(() => remote!.removeMember(m.email))}>
                        Remove
                      </ConfirmButton>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">New people: add their email here, then they open the app and choose <strong>Create account</strong> with that same email.</p>
    </Card>
  )
}
