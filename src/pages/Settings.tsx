import { useEffect, useRef, useState } from 'react'
import { Button, Card, ConfirmButton, Field, Input, PageHeader, Select, Table, Td, Th, Modal } from '../components/ui'
import type { Member, Role } from '../lib/remote'
import { normalizeData, readLocalData, useStore } from '../lib/store'
import { supabaseHost } from '../lib/supabase'
import type { Data, LimitBasis } from '../lib/types'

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
    const payload = { app: 'VFashion', version: 1, exportedAt: new Date().toISOString(), ...data }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `vfashion-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  const [pending, setPending] = useState<{ data: Data; name: string; exportedAt: string } | null>(null)
  const [importError, setImportError] = useState('')
  const readBackup = async (f: File) => {
    setImportError('')
    try {
      const raw = JSON.parse(await f.text())
      const d = normalizeData(raw)
      const when = typeof raw?.exportedAt === 'string' ? raw.exportedAt : new Date(f.lastModified).toISOString()
      setPending({ data: d, name: f.name, exportedAt: when })
    } catch {
      setImportError('That file is not a VFashion backup. Choose the .json file you downloaded with “Download backup”.')
    }
  }
  const confirmImport = () => {
    if (!pending) return
    replaceAll(pending.data)
    setMsg(`Restored ${pending.data.customers.length} customers, ${pending.data.orders.length} orders and ${pending.data.payments.length} payments from ${pending.name}.`)
    setPending(null)
  }


  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid items-start gap-6 xl:grid-cols-2">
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
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <p className="text-sm font-semibold text-slate-900">Backup &amp; restore</p>
              <p className="mt-0.5 text-xs text-slate-500">Download a copy of everything as a .json file. Import it later to restore, or to move to another device.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={backup}>Download backup</Button>
                {canManage && <Button variant="secondary" onClick={() => fileRef.current?.click()}>Import backup (.json)</Button>}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                data-testid="import-file"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) readBackup(f)
                }}
              />
              {importError && <p role="alert" className="mt-2 text-sm text-red-700">{importError}</p>}
            </div>
            {canManage && (
              <div className="rounded-xl p-4 ring-1 ring-red-200">
                <p className="text-sm font-semibold text-red-700">Danger zone</p>
                <p className="mt-0.5 text-xs text-slate-500">These replace or delete data{isCloud ? ' for everyone on the team' : ''}. Download a backup first.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <ConfirmButton
                    variant="secondary"
                    title="Load demo data?"
                    message="This replaces ALL current customers, orders and payments with the 10 demo customers."
                    extra={<Button size="sm" variant="secondary" onClick={backup}>Download backup first</Button>}
                    onConfirm={() => { resetDemo(); setMsg('Demo data loaded.') }}
                  >
                    Load demo data
                  </ConfirmButton>
                  <ConfirmButton
                    variant="danger"
                    title="Delete all data?"
                    confirmLabel="Delete everything"
                    requireText="DELETE"
                    message={<>This permanently deletes <strong>{data.customers.length} customers, {data.orders.length} orders and {data.payments.length} payments</strong>{isCloud ? ' for everyone on the team' : ''}. It cannot be undone.</>}
                    extra={<Button size="sm" variant="secondary" onClick={backup}>Download backup first</Button>}
                    onConfirm={() => { clearAll(); setMsg('All data cleared.') }}
                  >
                    Clear all data
                  </ConfirmButton>
                </div>
              </div>
            )}
          </div>
          {pending && (
            <Modal
              open
              onClose={() => setPending(null)}
              title="Restore this backup?"
              footer={
                <>
                  <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
                  <Button variant="danger" onClick={confirmImport} data-testid="confirm-import">Replace with backup</Button>
                </>
              }
            >
              <div className="space-y-3 text-sm text-slate-700" data-testid="import-preview">
                <p><strong>{pending.name}</strong> · saved {new Date(pending.exportedAt).toLocaleString()}</p>
                <dl className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center ring-1 ring-slate-200">
                  <div><dt className="text-xs text-slate-500">Customers</dt><dd className="text-lg font-semibold">{pending.data.customers.length}</dd></div>
                  <div><dt className="text-xs text-slate-500">Orders</dt><dd className="text-lg font-semibold">{pending.data.orders.length}</dd></div>
                  <div><dt className="text-xs text-slate-500">Payments</dt><dd className="text-lg font-semibold">{pending.data.payments.length}</dd></div>
                </dl>
                <p className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
                  Your current data ({data.customers.length} customers, {data.orders.length} orders, {data.payments.length} payments){isCloud ? ' — for everyone on the team —' : ''} will be replaced.
                </p>
                <Button size="sm" variant="secondary" onClick={backup}>Download current data first</Button>
              </div>
            </Modal>
          )}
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
