import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { createRemote, type Role } from '../lib/remote'
import type { CloudSession } from '../lib/store'
import { cloudEnabled, supabase } from '../lib/supabase'
import { Button, Field, Input } from './ui'

type Mode = 'signin' | 'signup' | 'reset'

/**
 * Email links (confirm sign-up, reset password) come back as
 *   https://site/#access_token=…  or  https://site/#error=…&error_description=…
 * (or ?code=… / ?error=…). Read any error once, then tidy the address so the
 * hash router doesn't treat the tokens as a page.
 */
function readAuthRedirect(): { error: string; isAuthReturn: boolean } {
  const hash = new URLSearchParams(location.hash.replace(/^#\/?/, ''))
  const query = new URLSearchParams(location.search)
  const desc = hash.get('error_description') || query.get('error_description')
  const isAuthReturn = hash.has('access_token') || hash.has('error') || query.has('code') || query.has('error')
  let error = ''
  if (desc) {
    error = /expired|invalid/i.test(desc)
      ? 'That email link has expired or was already used. If you already confirmed your email, just sign in below — otherwise request a new link.'
      : desc.replace(/\+/g, ' ')
  }
  return { error, isAuthReturn }
}
const authRedirect = readAuthRedirect()
function tidyAuthUrl() {
  if (authRedirect.isAuthReturn) history.replaceState(null, '', location.pathname + '#/')
}

/**
 * In cloud mode, requires a signed-in team member before rendering the app.
 * In local mode (no Supabase keys configured) it renders the app straight away.
 */
export default function AuthGate({ children }: { children: (cloud?: CloudSession) => ReactNode }) {
  if (!cloudEnabled || !supabase) return <>{children(undefined)}</>
  return <CloudGate>{children}</CloudGate>
}

function CloudGate({ children }: { children: (cloud: CloudSession) => ReactNode }) {
  const sb = supabase!
  const remote = useMemo(() => createRemote(sb), [sb])
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [role, setRole] = useState<Role | null | undefined>(undefined)
  const [roleError, setRoleError] = useState('')
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session)
      tidyAuthUrl()
    })
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
      if (s) tidyAuthUrl()
    })
    return () => data.subscription.unsubscribe()
  }, [sb])

  const email = session?.user.email ?? ''
  useEffect(() => {
    if (!session) {
      setRole(undefined)
      return
    }
    setRole(undefined)
    setRoleError('')
    remote
      .myRole()
      .then(setRole)
      .catch((e: Error) => {
        setRoleError(e.message)
        setRole(null)
      })
  }, [session?.user.id, remote]) // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = () => void sb.auth.signOut()

  if (session === undefined || (session && role === undefined)) return <Splash text="Connecting…" />
  if (!session) return <AuthScreen />
  if (recovering) return <NewPasswordScreen onDone={() => setRecovering(false)} />
  if (!role)
    return (
      <Shell>
        <h1 className="text-xl font-bold text-slate-900">No access yet</h1>
        <p className="mt-2 text-sm text-slate-600">
          You're signed in as <strong>{email}</strong>, but this email isn't on the team list. Ask the owner to add it in <em>Settings → Team</em>, then reload.
        </p>
        {roleError && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{roleError}</p>}
        <div className="mt-6 flex gap-2">
          <Button onClick={() => location.reload()}>Reload</Button>
          <Button variant="secondary" onClick={signOut}>Sign out</Button>
        </div>
      </Shell>
    )
  return <>{children({ remote, role, email, signOut })}</>
}

function Logo() {
  return (
    <div className="mb-6 flex items-center gap-2.5">
      <img src="./vfashion-logo.jpg" alt="VFashion logo" className="h-14 w-14 rounded-xl shadow" />
      <div className="leading-tight">
        <p className="text-lg font-bold text-slate-900">VFashion</p>
        <p className="text-xs text-slate-500">Orders & payments</p>
      </div>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-slate-100 to-indigo-50 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl ring-1 ring-slate-200">
        <Logo />
        {children}
      </div>
    </div>
  )
}

function Splash({ text }: { text: string }) {
  return (
    <div className="flex min-h-full items-center justify-center" role="status">
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        {text}
      </div>
    </div>
  )
}

function AuthScreen() {
  const sb = supabase!
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(authRedirect.error)
  const [info, setInfo] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!email.trim()) return setError('Enter your email')
    if (mode !== 'reset' && password.length < 6) return setError('Password must be at least 6 characters')
    setBusy(true)
    try {
      // always come back to the app's main page (never a long preview/deployment URL)
      const redirectTo = location.origin + location.pathname.replace(/index\.html$/, '')
      if (mode === 'signin') {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectTo } })
        if (error) throw error
        if (!data.session) setInfo('Account created. Check your email for a confirmation link, then sign in.')
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo })
        if (error) throw error
        setInfo('If that email has an account, a password reset link is on its way.')
      }
    } catch (err) {
      const msg = (err as Error).message
      setError(/invalid login/i.test(msg) ? 'Wrong email or password.' : /not confirmed/i.test(msg) ? 'Please confirm your email first (check your inbox).' : msg)
    } finally {
      setBusy(false)
    }
  }

  const titles: Record<Mode, string> = { signin: 'Sign in', signup: 'Create your account', reset: 'Reset password' }
  return (
    <Shell>
      <h1 className="text-xl font-bold text-slate-900">{titles[mode]}</h1>
      <p className="mt-1 text-sm text-slate-500">{mode === 'signup' ? 'Use the email the owner added to the team.' : 'Shared customer, order and payment records.'}</p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        {mode !== 'reset' && (
          <Field label="Password">
            {(id) => <Input id={id} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
        )}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
        {info && <p role="status" className="rounded-lg bg-emerald-50 p-2.5 text-sm text-emerald-800">{info}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</Button>
      </form>
      <div className="mt-5 flex justify-between text-sm">
        {mode === 'signin' ? (
          <>
            <button className="text-indigo-600 hover:underline cursor-pointer" onClick={() => setMode('signup')}>Create account</button>
            <button className="text-slate-500 hover:underline cursor-pointer" onClick={() => setMode('reset')}>Forgot password?</button>
          </>
        ) : (
          <button className="text-indigo-600 hover:underline cursor-pointer" onClick={() => setMode('signin')}>← Back to sign in</button>
        )}
      </div>
    </Shell>
  )
}

function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 6) return setError('Password must be at least 6 characters')
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password })
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }
  return (
    <Shell>
      <h1 className="text-xl font-bold text-slate-900">Choose a new password</h1>
      <form onSubmit={save} className="mt-6 space-y-4">
        <Field label="New password">{(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">Save password</Button>
      </form>
    </Shell>
  )
}
