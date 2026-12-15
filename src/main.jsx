import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Bell, ChartNoAxesColumn, Printer, Copy, KeyRound as KeyIcon, ShieldAlert, Trash2,  BriefcaseBusiness, Building2, CalendarDays, ChevronDown, ChevronRight, CircleUserRound, GraduationCap, House, Layers3, LogOut, Mail, MapPin, Menu, MessageCircle, Search, Settings, KeyRound, ShieldCheck, Sparkles, UserPlus, UsersRound, X } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { CAMPUSES, BACHELOR_PROGRAMS, MASTERS_PROGRAMS, DOCTORATE_PROGRAMS, MAJORS, SHS_STRANDS, yearOptions } from './programs.js'

const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')
const SESSION_KEY = 'ispsc-alumni-session'
const initials = (name = '') => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
const primaryNav = [['dashboard', 'Dashboard', House], ['directory', 'Directory', Search], ['batches', 'Batches', GraduationCap], ['connections', 'Connections', UsersRound], ['messages', 'Messages', MessageCircle], ['opportunities', 'Opportunities', BriefcaseBusiness], ['events', 'Events', CalendarDays], ['groups', 'Groups', Layers3]]
const secondaryNav = [['profile', 'Profile', CircleUserRound], ['settings', 'Settings', Settings]]
const adminNav = ['admin', 'Administration', ShieldAlert]
const analyticsNav = ['analytics', 'Analytics', ChartNoAxesColumn]
const reportNav = ['report', 'Print report', Printer]

function readSession() { try { const raw = window.localStorage.getItem(SESSION_KEY); const parsed = raw ? JSON.parse(raw) : null; return parsed && parsed.token && parsed.user ? parsed : null } catch { return null } }
function writeSession(session) { try { session ? window.localStorage.setItem(SESSION_KEY, JSON.stringify(session)) : window.localStorage.removeItem(SESSION_KEY) } catch { /* private browsing: session lasts for this tab only */ } }

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = data.detail
    const message = Array.isArray(detail) ? detail.map((item) => item.msg || 'Invalid input').join(' ') : typeof detail === 'string' ? detail : data?.error?.message || `Request failed (${response.status}).`
    const error = new Error(message); error.status = response.status; throw error
  }
  return data
}

function ProgramLists() {
  const list = (id, items) => <datalist id={id}>{items.map((item) => <option key={item} value={item} />)}</datalist>
  return <>{list('dl-bachelor', BACHELOR_PROGRAMS)}{list('dl-masters', MASTERS_PROGRAMS)}{list('dl-doctorate', DOCTORATE_PROGRAMS)}{list('dl-majors', MAJORS)}{list('dl-strands', SHS_STRANDS)}{list('dl-years', yearOptions())}</>
}
function Seal({ className = 'logo-mark' }) { return <span className={className}><img src="/ispsc-logo.png" alt="Ilocos Sur Polytechnic State College seal" width="512" height="512" /></span> }

function Field({ label, icon: Icon, ...props }) { return <label className="field"><span>{label}</span><div className="input-shell">{Icon && <Icon size={18} />}<input {...props} /></div></label> }
// Names typed in capitals read as shouting; show them in normal capitalisation.
const tidyName = (n = '') => n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : n
function Avatar({ person, large = false }) { return <span className={`avatar ${large ? 'avatar-large' : ''}`}>{person?.photo ? <img src={person.photo} alt="" className="avatar-img" /> : initials(person?.name)}</span> }
function EmptyPanel({ icon: Icon, title, text, action }) { return <div className="empty-panel"><span><Icon size={28} /></span><h3>{title}</h3><p>{text}</p>{action}</div> }
function StatCard({ icon: Icon, value, label, tone = 'green' }) { return <article className={`stat-card ${tone}`}><span className="stat-icon"><Icon /></span><div><b>{value}</b><small>{label}</small></div></article> }
function FeatureForm({ children, onSubmit, title }) { return <form className="feature-form" onSubmit={onSubmit}><h2>{title}</h2>{children}</form> }
function ConnectButton({ person, state, onConnect, onAccept }) { if (state?.status === 'accepted') return <span className="connected"><ShieldCheck size={14} /> Connected</span>; if (state?.incoming) return <button className="connect-button" onClick={() => onAccept(state.id)}>Accept</button>; if (state?.status === 'pending') return <span className="pending">Request sent</span>; return <button className="connect-button" onClick={() => onConnect(person.id)}><UserPlus size={15} /> Connect</button> }
function PersonCard({ person, connectionMap, onConnect, onAccept }) { return <article className="person-card"><Avatar person={person} /><div className="person-details"><b>{person.name}</b><span>{person.degree || 'ISPSC Graduate'}{person.batch_year ? ` · Class of ${person.batch_year}` : ''}</span><small>{person.job_title || 'Alumni member'}{person.company ? ` at ${person.company}` : ''}</small></div><ConnectButton person={person} state={connectionMap[person.id]} onConnect={onConnect} onAccept={onAccept} /></article> }

function SiteFooter() {
  return <footer className="site-footer">Developed by AI and Emerging Technologies Office &ndash; University of the Cordilleras</footer>
}

function AuthLayout({ children }) {
  return <main className="auth-page"><section className="auth-visual"><div className="leaf leaf-one" /><div className="leaf leaf-two" /><div className="auth-brand"><Seal /><strong>ISPSC Alumni Connect</strong></div><div className="auth-copy"><div className="gold-line" /><h1>Good to see you again.</h1><p>Your alumni community is waiting for you.</p></div><div className="campus"><Building2 size={92} /><span /></div></section><section className="auth-form-wrap"><div className="auth-form">{children}<SiteFooter /></div></section></main>
}

function ForgotPassword({ onBack }) {
  const [email, setEmail] = useState(''); const [sent, setSent] = useState(false); const [error, setError] = useState(''); const [saving, setSaving] = useState(false)
  async function submit(event) { event.preventDefault(); setSaving(true); setError(''); try { await request('/auth/password/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }); setSent(true) } catch (reason) { setError(reason.message) } finally { setSaving(false) } }
  if (sent) return <AuthLayout><div className="eyebrow">REQUEST RECEIVED</div><h2>Request sent</h2><p>If that email belongs to an alumni account, the alumni office will send you a one-time reset link. It can be used once and expires in an hour. Please allow some time for the office to respond.</p><button className="primary-button wide" onClick={onBack}><ArrowLeft size={16} /> Back to sign in</button></AuthLayout>
  return <AuthLayout><div className="eyebrow">FORGOTTEN PASSWORD</div><h2>Reset your password</h2><p>Enter the email address on your alumni profile and the alumni office will send you a link to choose a new password.</p><form onSubmit={submit}><Field label="Email address" icon={Mail} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />{error && <p className="error-box">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? 'Sending…' : 'Request reset link'}</button></form><p className="switch-auth"><button type="button" onClick={onBack}>Back to sign in</button></p></AuthLayout>
}

function ResetPassword({ token, onDone }) {
  const [form, setForm] = useState({ password: '', confirm: '' }); const [error, setError] = useState(''); const [saving, setSaving] = useState(false); const [done, setDone] = useState(false)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  async function submit(event) {
    event.preventDefault(); setError('')
    if (form.password !== form.confirm) { setError('The two passwords do not match.'); return }
    setSaving(true)
    try { await request('/auth/password/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password: form.password }) }); setDone(true) } catch (reason) { setError(reason.message) } finally { setSaving(false) }
  }
  if (done) return <AuthLayout><div className="eyebrow">ALL SET</div><h2>Password changed</h2><p>Your password has been changed and any other signed-in sessions have been ended. You can sign in with your new password now.</p><button className="primary-button wide" onClick={onDone}>Go to sign in</button></AuthLayout>
  return <AuthLayout><div className="eyebrow">CHOOSE A NEW PASSWORD</div><h2>Set your password</h2><p>Pick a new password of at least 8 characters for your alumni account.</p><form onSubmit={submit}><Field label="New password" icon={KeyRound} type="password" required minLength="8" maxLength="72" value={form.password} onChange={set('password')} /><Field label="Confirm new password" icon={KeyRound} type="password" required minLength="8" maxLength="72" value={form.confirm} onChange={set('confirm')} />{error && <p className="error-box">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</button></form><p className="switch-auth"><button type="button" onClick={onDone}>Back to sign in</button></p></AuthLayout>
}

function Auth({ onAuthenticated, onForgot }) {
  const [register, setRegister] = useState(false); const [form, setForm] = useState({ last_name: '', given_name: '', middle_name: '', email: '', password: '', degree: '', batch: '', campus: '', consent: false }); const [error, setError] = useState(''); const [saving, setSaving] = useState(false)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  async function submit(event) { event.preventDefault(); setSaving(true); setError(''); try { const mid = form.middle_name.trim() ? ` ${form.middle_name.trim()[0]}.` : ''; const body = register ? { ...form, name: `${form.given_name.trim()}${mid} ${form.last_name.trim()}`.trim(), batch: form.batch ? Number(form.batch) : null } : { email: form.email, password: form.password }; onAuthenticated(await request(`/auth/${register ? 'register' : 'login'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })) } catch (reason) { setError(reason.message) } finally { setSaving(false) } }
  return <main className="auth-page"><section className="auth-visual"><div className="leaf leaf-one" /><div className="leaf leaf-two" /><div className="auth-brand"><Seal /><strong>ISPSC Alumni Connect</strong></div><div className="auth-copy"><div className="gold-line" /><h1>Good to see you again.</h1><p>Your alumni community is waiting for you.</p></div><div className="campus"><Building2 size={92} /><span /></div></section><section className="auth-form-wrap"><div className="auth-form"><div className="eyebrow">{register ? 'WELCOME TO THE COMMUNITY' : 'WELCOME BACK'}</div><h2>{register ? 'Create your alumni profile' : 'Find your people'}</h2><p>{register ? 'Start with a few details. Your batch year puts you straight into your class circle.' : 'Sign in and reconnect with your alumni community.'}</p><form onSubmit={submit}>{register && <><div className="two-fields"><Field label="Last name" required value={form.last_name} onChange={set('last_name')} /><Field label="Given name" required value={form.given_name} onChange={set('given_name')} /></div><Field label="Middle name" value={form.middle_name} onChange={set('middle_name')} /><div className="two-fields"><Field label="Degree" list="dl-bachelor" autoComplete="off" placeholder="Start typing your course" value={form.degree} onChange={set('degree')} /><label className="field"><span>Batch year</span><div className="input-shell"><select value={form.batch} onChange={set('batch')}><option value="">Choose year</option>{yearOptions().map((y) => <option key={y} value={y}>{y}</option>)}</select></div></label></div><label className="field"><span>Campus</span><div className="input-shell"><select required value={form.campus} onChange={set('campus')}><option value="">Choose your campus</option>{CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div></label></>}<Field label="Email address" icon={Mail} type="email" required value={form.email} onChange={set('email')} /><Field label="Password" icon={ShieldCheck} type="password" required minLength="8" maxLength="72" value={form.password} onChange={set('password')} />{register && <label className="consent-box"><input type="checkbox" checked={form.consent} onChange={(event) => setForm({ ...form, consent: event.target.checked })} required /><span><b>Data privacy consent.</b> I explicitly and unambiguously consent to the collection, processing and storage of my personal data by Ilocos Sur Polytechnic State College – Alumni Affairs Office for the purpose of updating alumni records.</span></label>}{register && <label className="consent"><input required type="checkbox" /> I consent to my profile appearing in the alumni directory.</label>}{!register && <button type="button" className="link-button" onClick={onForgot}>Forgot your password?</button>}{error && <p className="error-box">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? 'Please wait…' : register ? 'Create my profile' : 'Sign in'}</button></form><div className="community-strip"><UsersRound /><span><b>ISPSC Alumni Connect</b><small>Network · Mentor · Collaborate · Give Back</small></span></div><p className="switch-auth">{register ? 'Already have an account?' : 'New to Alumni Connect?'} <button type="button" onClick={() => { setRegister(!register); setError('') }}>{register ? 'Sign in' : 'Register now'}</button></p><SiteFooter /></div></section></main>
}

function Directory({ alumni, user, connectionMap, onConnect, onAccept, compact = false }) {
  const [query, setQuery] = useState(''); const [degree, setDegree] = useState(''); const [year, setYear] = useState(''); const [campus, setCampus] = useState('')
  const degrees = useMemo(() => [...new Set([...BACHELOR_PROGRAMS, ...alumni.map((person) => person.degree).filter(Boolean)])].sort(), [alumni])
  const years = useMemo(() => [...new Set(alumni.map((person) => person.batch_year).filter(Boolean))].sort((a, b) => b - a), [alumni])
  const people = useMemo(() => alumni.filter((person) => person.id !== user.id
    && (!degree || person.degree === degree)
    && (!year || String(person.batch_year) === year)
    && (!campus || person.campus === campus)
    && Object.values(person).join(' ').toLowerCase().includes(query.toLowerCase())), [alumni, query, degree, year, campus, user.id])
  return <section className={compact ? 'directory-panel' : 'directory-page'}><div className="section-title"><div><span className="eyebrow">ALUMNI DIRECTORY</span><h2>{compact ? 'Find your people' : 'Connect with fellow ISPSC alumni'}</h2><p>{compact ? 'Discover fellow graduates and grow your network.' : 'Search by name, program, class year, workplace, or location.'}</p></div>{!compact && <span className="member-count">{people.length} member{people.length === 1 ? '' : 's'}</span>}</div><div className="directory-tools"><label className="search-box"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search alumni by name, program, or company" /></label><select className="filter-select" value={degree} onChange={(event) => setDegree(event.target.value)} aria-label="Filter by program"><option value="">All programs</option>{degrees.map((item) => <option key={item} value={item}>{item}</option>)}</select><select className="filter-select" value={campus} onChange={(event) => setCampus(event.target.value)} aria-label="Filter by campus"><option value="">All campuses</option>{CAMPUSES.map((item) => <option key={item} value={item}>{item}</option>)}</select><select className="filter-select" value={year} onChange={(event) => setYear(event.target.value)} aria-label="Filter by class year"><option value="">All class years</option>{years.map((item) => <option key={item} value={String(item)}>Class of {item}</option>)}</select>{(degree || year || campus || query) && <button className="filter-button" onClick={() => { setDegree(''); setYear(''); setCampus(''); setQuery('') }}>Clear</button>}</div><div className={compact ? 'compact-people' : 'people-grid'}>{people.length ? people.map((person) => <PersonCard key={person.id} person={person} connectionMap={connectionMap} onConnect={onConnect} onAccept={onAccept} />) : <EmptyPanel icon={Search} title="No alumni found" text="Try another name, degree, class year, or company." />}</div></section>
}

function Batches({ batches, user, connectionMap, onConnect, onAccept, headers, setPage }) {
  const [year, setYear] = useState(user.batch_year || null); const [circle, setCircle] = useState(null); const [loading, setLoading] = useState(false); const [error, setError] = useState('')
  useEffect(() => {
    if (!year) { setCircle(null); return }
    let active = true; setLoading(true); setError('')
    request(`/batches/${year}`, { headers }).then((data) => { if (active) setCircle(data) }).catch((reason) => { if (active) setError(reason.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [year])
  const members = (circle?.members || []).filter((person) => person.id !== user.id)
  return <section className="page-stack">
    <div className="section-title"><div><span className="eyebrow">YOUR CLASS CIRCLE</span><h1>Batches</h1><p>Everyone who graduated in the same year is in the same circle — automatically.</p></div>{user.batch_year && <span className="member-count">Your batch: {user.batch_year}</span>}</div>
    {!user.batch_year && <section className="content-card"><EmptyPanel icon={GraduationCap} title="Add your batch year to join your circle" text="Once your profile shows a batch year, you and every other graduate of that year see each other here." action={<button className="primary-button small" onClick={() => setPage('profile')}>Set my batch year</button>} /></section>}
    <section className="content-card"><div className="card-heading"><div><h2>All batches</h2><p>{batches.length} graduating year{batches.length === 1 ? '' : 's'} represented in the community.</p></div></div>{batches.length ? <div className="batch-chips">{batches.map((item) => <button key={item.year} className={`batch-chip ${item.year === year ? 'active' : ''} ${item.mine ? 'mine' : ''}`} onClick={() => setYear(item.year)}><b>Batch {item.year}</b><small>{item.member_count} member{item.member_count === 1 ? '' : 's'}{item.mine ? ' · yours' : ''}</small></button>)}</div> : <EmptyPanel icon={GraduationCap} title="No batch years recorded yet" text="Batch circles appear as alumni add their graduation year to their profile." />}</section>
    {error && <p className="error-box">{error}</p>}
    {year && <section className="content-card"><div className="card-heading"><div><h2>Batch {year}{circle?.mine ? ' — your circle' : ''}</h2><p>{loading ? 'Loading classmates…' : `${circle?.member_count || 0} member${circle?.member_count === 1 ? '' : 's'} in this graduating class.`}</p></div></div>{members.length ? <div className="people-grid">{members.map((person) => <PersonCard key={person.id} person={person} connectionMap={connectionMap} onConnect={onConnect} onAccept={onAccept} />)}</div> : !loading && <EmptyPanel icon={UsersRound} title="You are the first here" text="Invite your classmates to register with this batch year and they will appear in this circle." />}</section>}
  </section>
}

function personLine(person) {
  const bits = [person.degree || 'ISPSC Graduate']
  if (person.batch_year) bits.push(`Class of ${person.batch_year}`)
  if (person.campus) bits.push(person.campus)
  return bits.join(' \u00b7 ')
}
function ConnectionRow({ person, trailing }) { return <article className="person-row"><Avatar person={person} /><div><b>{person.name}</b><span>{personLine(person)}</span></div>{trailing}</article> }

function Connections({ connections, user, onAccept }) {
  const [groupBy, setGroupBy] = useState('batch')
  const incoming = connections.filter((item) => item.status === 'pending' && item.direction === 'incoming')
  const outgoing = connections.filter((item) => item.status === 'pending' && item.direction === 'outgoing')
  const accepted = connections.filter((item) => item.status === 'accepted')

  // Grouped by graduating year or by degree programme. Your own group leads, because
  // that is the one you look for first; the rest follow in a stable order, with the
  // "not recorded" bucket last so an incomplete profile never tops the list.
  const groups = useMemo(() => {
    const keyOf = (person) => groupBy === 'batch' ? (person.batch_year ? String(person.batch_year) : '') : (person.degree || '')
    const mine = groupBy === 'batch' ? (user.batch_year ? String(user.batch_year) : '') : (user.degree || '')
    const buckets = new Map()
    for (const item of accepted) {
      const key = keyOf(item.alumni)
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(item)
    }
    return [...buckets.entries()].map(([key, items]) => ({
      key,
      label: key ? (groupBy === 'batch' ? `Batch ${key}` : key) : (groupBy === 'batch' ? 'No batch year recorded' : 'No program recorded'),
      mine: Boolean(key) && key === mine,
      items: items.slice().sort((a, b) => a.alumni.name.localeCompare(b.alumni.name)),
    })).sort((a, b) => {
      if (a.mine !== b.mine) return a.mine ? -1 : 1
      if (Boolean(a.key) !== Boolean(b.key)) return a.key ? -1 : 1
      return groupBy === 'batch' ? Number(b.key) - Number(a.key) : a.key.localeCompare(b.key)
    })
  }, [accepted, groupBy, user.batch_year, user.degree])

  return <section className="page-stack">
    <div className="section-title"><div><span className="eyebrow">YOUR NETWORK</span><h1>Connections</h1><p>Manage your alumni network and stay in touch.</p></div><span className="member-count">{accepted.length} connection{accepted.length === 1 ? '' : 's'}</span></div>
    {incoming.length > 0 && <section className="content-card"><div className="card-heading"><div><h2>Connection requests</h2><p>People who want to connect with you.</p></div></div>{incoming.map((item) => <ConnectionRow key={item.id} person={item.alumni} trailing={<button className="connect-button" onClick={() => onAccept(item.id)}>Accept</button>} />)}</section>}
    {outgoing.length > 0 && <section className="content-card"><div className="card-heading"><div><h2>Requests you sent</h2><p>Waiting for the other alumnus to accept.</p></div></div>{outgoing.map((item) => <ConnectionRow key={item.id} person={item.alumni} trailing={<span className="pending">Request sent</span>} />)}</section>}
    <section className="content-card">
      <div className="card-heading"><div><h2>Your connections</h2><p>{accepted.length} accepted connection{accepted.length === 1 ? '' : 's'}, grouped by {groupBy === 'batch' ? 'graduating year' : 'degree program'}.</p></div>
        <div className="group-toggle"><button className={groupBy === 'batch' ? 'active' : ''} onClick={() => setGroupBy('batch')}>By batch</button><button className={groupBy === 'program' ? 'active' : ''} onClick={() => setGroupBy('program')}>By program</button></div></div>
      {accepted.length ? groups.map((group) => <div className="connection-group" key={group.key || 'unrecorded'}>
        <header className="group-heading"><b>{group.label}{group.mine ? ' \u00b7 yours' : ''}</b><small>{group.items.length} connection{group.items.length === 1 ? '' : 's'}</small></header>
        {group.items.map((item) => <ConnectionRow key={item.id} person={item.alumni} trailing={<span className="connected"><ShieldCheck size={14} /> Connected</span>} />)}
      </div>) : <EmptyPanel icon={UserPlus} title="Start building your network" text="Visit the directory or your batch circle to find and connect with fellow graduates." />}
    </section>
  </section>
}

function Dashboard({ alumni, user, connections, connectionMap, events, opportunities, batchCount, onConnect, onAccept, setPage }) {
  const accepted = connections.filter((item) => item.status === 'accepted').length
  const upcoming = useMemo(() => events.filter((item) => new Date(item.starts_at) >= new Date()).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)), [events])
  const suggestions = useMemo(() => { const batchmates = alumni.filter((person) => person.id !== user.id && user.batch_year && person.batch_year === user.batch_year); const others = alumni.filter((person) => person.id !== user.id && !batchmates.includes(person)); return [...batchmates, ...others].slice(0, 3) }, [alumni, user])
  return <><div className="welcome-row"><div><span className="eyebrow">YOUR ALUMNI COMMUNITY</span><h1>Welcome back, {user.name.split(' ')[0]}.</h1><p>Reconnect, collaborate, and grow with the ISPSC alumni network.</p></div><button className="profile-chip" onClick={() => setPage('profile')}><Avatar person={user} /><span>{user.name}<small>{user.role === 'admin' ? 'Administrator' : 'Alumni member'}</small></span><ChevronDown size={16} /></button></div>
    <div className="stats-grid"><StatCard icon={UsersRound} value={alumni.length} label="Alumni" /><StatCard icon={UserPlus} value={accepted} label="Connections" tone="blue" />{user.batch_year ? <StatCard icon={GraduationCap} value={Math.max(batchCount - 1, 0)} label={`Batch ${user.batch_year} classmates`} tone="cream" /> : <StatCard icon={CalendarDays} value={upcoming.length} label="Upcoming events" tone="cream" />}<StatCard icon={BriefcaseBusiness} value={opportunities.length} label="Opportunities" tone="gold" /></div>
    <div className="dashboard-grid">
      <section className="content-card connection-list"><div className="card-heading"><div><h2>{user.batch_year ? `People from Batch ${user.batch_year} and beyond` : 'Recent alumni connections'}</h2><p>People you may know from ISPSC</p></div><button onClick={() => setPage('directory')}>View all <ChevronRight size={16} /></button></div>{suggestions.length ? suggestions.map((person) => <article className="person-row" key={person.id}><Avatar person={person} /><div><b>{person.name}</b><span>{person.degree || 'ISPSC Graduate'}{person.batch_year ? ` · Class of ${person.batch_year}` : ''}</span></div><ConnectButton person={person} state={connectionMap[person.id]} onConnect={onConnect} onAccept={onAccept} /></article>) : <EmptyPanel icon={UsersRound} title="Your community is growing" text="Invite fellow graduates to join the ISPSC alumni network." />}</section>
      <section className="content-card event-list"><div className="card-heading"><div><h2>Upcoming events</h2><p>Save your place in the community</p></div><button onClick={() => setPage('events')}>View all <ChevronRight size={16} /></button></div>{upcoming.length ? upcoming.slice(0, 3).map((item) => { const when = new Date(item.starts_at); return <article className="event-row" key={item.id}><span className="date-badge"><b>{when.getDate()}</b><small>{when.toLocaleString('en', { month: 'short' }).toUpperCase()}</small></span><div><b>{item.title}</b><span>{item.location ? `${item.location} · ` : ''}{when.toLocaleString()}</span></div></article> }) : <EmptyPanel icon={CalendarDays} title="No upcoming events" text="Publish an event to bring the alumni community together." action={<button className="primary-button small" onClick={() => setPage('events')}>Create an event</button>} />}</section>
      <Directory compact alumni={alumni} user={user} connectionMap={connectionMap} onConnect={onConnect} onAccept={onAccept} />
    </div></>
}

function RecipientPicker({ people, value, onChange }) {
  const [q, setQ] = useState(''), [year, setYear] = useState(''), [course, setCourse] = useState(''), [campus, setCampus] = useState('')
  const years = [...new Set(people.map((p) => p.batch_year).filter(Boolean))].sort((a, b) => b - a)
  const courses = [...new Set([...BACHELOR_PROGRAMS, ...people.map((p) => p.degree).filter(Boolean)])].sort()
  const term = q.trim().toLowerCase()
  const matches = people.filter((p) => (!year || String(p.batch_year) === year) && (!course || p.degree === course) && (!campus || p.campus === campus) && (!term || `${p.name} ${p.degree || ''} ${p.company || ''}`.toLowerCase().includes(term)))
  const chosen = people.find((p) => String(p.id) === String(value))
  const chip = (active, label, click) => <button type="button" className={`chip ${active ? 'active' : ''}`} onClick={click} key={label}>{label}</button>
  return <div className="recipient-picker">
    <label className="field"><span>To</span>{chosen ? <div className="chosen-recipient"><b>{chosen.name}</b><small>{[chosen.batch_year && `Batch ${chosen.batch_year}`, chosen.degree, chosen.campus].filter(Boolean).join(' · ')}</small><button type="button" className="ghost-button" onClick={() => onChange('')}>Change</button></div> : <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, course or workplace" />}</label>
    {!chosen && <>
      <div className="chip-row"><small>Batch</small>{chip(!year, 'All', () => setYear(''))}{years.map((y) => chip(String(y) === year, String(y), () => setYear(String(y) === year ? '' : String(y))))}</div>
      <div className="chip-row chip-scroll"><small>Campus</small>{chip(!campus, 'All', () => setCampus(''))}{CAMPUSES.map((c) => chip(c === campus, c, () => setCampus(c === campus ? '' : c)))}</div>
      <div className="chip-row chip-scroll"><small>Course</small>{chip(!course, 'All', () => setCourse(''))}{courses.map((c) => chip(c === course, c, () => setCourse(c === course ? '' : c)))}</div>
      <div className="recipient-list" role="listbox" aria-label="Members">{matches.length ? matches.map((p) => <button type="button" role="option" className="recipient-row" key={p.id} onClick={() => onChange(String(p.id))}><b>{p.name}</b><small>{[p.batch_year && `Batch ${p.batch_year}`, p.degree].filter(Boolean).join(' · ')}</small></button>) : <p className="form-hint">No members match. Try another batch, course or name.</p>}</div></>}
  </div>
}
function Messages({ alumni, user, headers }) { const [rows, setRows] = useState([]), [recipient, setRecipient] = useState(''), [body, setBody] = useState(''), [error, setError] = useState(''); const load = () => request('/messages', { headers }).then(setRows).catch((e) => setError(e.message)); useEffect(() => { load() }, []); async function send(e) { e.preventDefault(); setError(''); if (!recipient) { setError('Choose who to send this to first.'); return } try { await request('/messages', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient_id: Number(recipient), body }) }); setBody(''); load() } catch (reason) { setError(reason.message) } } return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">ALUMNI CONVERSATIONS</span><h1>Messages</h1><p>Send a private note to a fellow member.</p></div></div><FeatureForm title="New message" onSubmit={send}><RecipientPicker people={alumni.filter((a) => a.id !== user.id)} value={recipient} onChange={setRecipient} /><textarea required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message" /><button className="primary-button small">Send message</button></FeatureForm>{error && <p className="error-box">{error}</p>}<section className="content-card"><div className="card-heading"><div><h2>Your conversations</h2><p>Newest messages appear first.</p></div></div><div className="message-list">{rows.length ? rows.map((m) => <article className={`message-bubble ${m.outgoing ? 'outgoing' : ''}`} key={m.id}><b>{m.outgoing ? 'You' : m.other?.name}</b><p>{m.body}</p><small>{new Date(m.created_at).toLocaleString()}</small></article>) : <EmptyPanel icon={MessageCircle} title="No messages yet" text="Choose someone above and send the first hello." />}</div></section></section> }

function GroupSpace({ group, headers, user, onLeave, setPage }) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState('posts'), [posts, setPosts] = useState([]), [members, setMembers] = useState([]), [body, setBody] = useState(''), [error, setError] = useState('')
  const base = `/groups/${group.id}`
  const loadPosts = () => request(`${base}/posts`, { headers }).then(setPosts).catch((e) => setError(e.message))
  const loadMembers = () => request(`${base}/members`, { headers }).then(setMembers).catch((e) => setError(e.message))
  useEffect(() => { if (open) { setError(''); tab === 'posts' ? loadPosts() : loadMembers() } }, [open, tab])
  async function post(e) { e.preventDefault(); setError(''); try { await request(`${base}/posts`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) }); setBody(''); loadPosts() } catch (r) { setError(r.message) } }
  async function remove(id) { try { await request(`${base}/posts/${id}`, { method: 'DELETE', headers }); loadPosts() } catch (r) { setError(r.message) } }
  async function leave() { try { await request(`${base}/leave`, { method: 'POST', headers }); onLeave() } catch (r) { setError(r.message) } }
  if (!open) return <div className="group-actions"><button className="connect-button" onClick={() => setOpen(true)}>Open group</button></div>
  return <div className="group-space">
    <div className="group-toggle"><button className={tab === 'posts' ? 'active' : ''} onClick={() => setTab('posts')}>Discussion</button><button className={tab === 'members' ? 'active' : ''} onClick={() => setTab('members')}>Members ({group.member_count})</button></div>
    {error && <p className="error-box">{error}</p>}
    {tab === 'posts' ? <>
      <form className="group-post-form" onSubmit={post}><textarea required maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Share something with this group" /><button className="primary-button small">Post</button></form>
      {posts.length ? posts.map((p) => <article className="group-post" key={p.id}><b>{p.author?.name || 'Former member'}</b><small>{[p.author?.batch_year && `Batch ${p.author.batch_year}`, new Date(p.created_at).toLocaleString()].filter(Boolean).join(' \u00b7 ')}</small><p>{p.body}</p>{(p.mine || user.role === 'admin') && <button className="link-button" onClick={() => remove(p.id)}>Remove</button>}</article>) : <p className="print-sub">No posts yet. Start the conversation.</p>}
    </> : <>
      {members.map((m) => <ConnectionRow key={m.id} person={m} trailing={m.id !== user.id ? <button className="connect-button" onClick={() => setPage('messages')}>Message</button> : <span className="connected">You</span>} />)}
    </>}
    <div className="group-actions"><button className="filter-button" onClick={() => setOpen(false)}>Close</button><button className="link-button" onClick={leave}>Leave group</button></div>
  </div>
}
function Groups({ headers, user, setPage }) {
  const [items, setItems] = useState([]), [name, setName] = useState(''), [description, setDescription] = useState(''), [program, setProgram] = useState(''), [batch, setBatch] = useState(''), [campus, setCampus] = useState(''), [fCampus, setFCampus] = useState(''), [fBatch, setFBatch] = useState(''), [fProgram, setFProgram] = useState(''), [error, setError] = useState('')
  const load = () => request('/groups', { headers }).then(setItems).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  async function create(e) {
    e.preventDefault(); setError('')
    try { await request('/groups', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, description, program, campus: campus || null, batch_year: batch ? Number(batch) : null }) }); setName(''); setDescription(''); setProgram(''); setBatch(''); setCampus(''); load() } catch (reason) { setError(reason.message) }
  }
  async function join(id) { try { await request(`/groups/${id}/join`, { method: 'POST', headers }); load() } catch (reason) { setError(reason.message) } }
  const matches = (item) => (item.batch_year && item.batch_year === user.batch_year) || (item.program && item.program === user.degree) || (item.campus && item.campus === user.campus)
  const years = [...new Set(items.map((i) => i.batch_year).filter(Boolean))].sort((a, b) => b - a)
  const programs = [...new Set(items.map((i) => i.program).filter(Boolean))].sort()
  const shown = items.filter((i) => (!fBatch || String(i.batch_year) === fBatch) && (!fProgram || i.program === fProgram) && (!fCampus || i.campus === fCampus)).sort((a, b) => Number(!!matches(b)) - Number(!!matches(a)))
  return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">COMMUNITY SPACES</span><h1>Groups</h1><p>Bring alumni together by batch year, course, interest, or profession.</p></div></div>
    <FeatureForm title="Create a group" onSubmit={create}>
      <div className="two-fields"><label className="field"><span>Course (optional)</span><input list="dl-bachelor" autoComplete="off" placeholder="Start typing the course" value={program} onChange={(e) => setProgram(e.target.value)} /></label>
        <label className="field"><span>Batch year (optional)</span><select value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">Any batch (open to everyone)</option>{(user.role === 'admin' ? yearOptions() : (user.batch_year ? [user.batch_year] : [])).map((y) => <option key={y} value={y}>{y}</option>)}</select></label></div>
      <label className="field"><span>Campus (optional)</span><select value={campus} onChange={(e) => setCampus(e.target.value)}><option value="">Any campus</option>{CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name (leave blank to use the course and batch)" />
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this group for?" />
      <button className="primary-button small">Create group</button></FeatureForm>
    {error && <p className="error-box">{error}</p>}
    {(years.length > 0 || programs.length > 0) && <div className="two-fields"><label className="field"><span>Show batch</span><select className="solid-select" value={fBatch} onChange={(e) => setFBatch(e.target.value)}><option value="">All batches</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      <label className="field"><span>Show course</span><select className="solid-select" value={fProgram} onChange={(e) => setFProgram(e.target.value)}><option value="">All courses</option>{programs.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
      <label className="field"><span>Show campus</span><select className="solid-select" value={fCampus} onChange={(e) => setFCampus(e.target.value)}><option value="">All campuses</option>{CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label></div>}
    <div className="feature-grid">{shown.length ? shown.map((item) => <article className="content-card" key={item.id}><span className="event-type">{item.member_count} member{item.member_count === 1 ? '' : 's'}{matches(item) ? ' \u00b7 matches you' : ''}</span><h2>{item.name}</h2>{(item.program || item.batch_year || item.campus) && <p className="print-sub">{[item.program, item.batch_year && `Batch ${item.batch_year}`, item.campus].filter(Boolean).join(' \u00b7 ')}</p>}<p>{item.description || 'A new alumni community group.'}</p>{item.joined || user.role === 'admin' ? <GroupSpace group={item} headers={headers} user={user} onLeave={load} setPage={setPage} /> : <button className="connect-button" onClick={() => join(item.id)}>Join group</button>}</article>) : <EmptyPanel icon={Layers3} title={items.length ? 'No groups match' : 'Start the first group'} text={items.length ? 'Try another batch or course.' : 'Create a space for your batch, course, profession, or shared interest.'} />}</div></section>
}

function Events({ headers, onChanged }) { const [items, setItems] = useState([]), [form, setForm] = useState({ title: '', location: '', starts_at: '', details: '' }), [error, setError] = useState(''); const load = () => request('/events', { headers }).then((rows) => { setItems(rows); onChanged?.(rows) }).catch((e) => setError(e.message)); useEffect(() => { load() }, []); const set = (key) => (e) => setForm({ ...form, [key]: e.target.value }); async function create(e) { e.preventDefault(); setError(''); try { await request('/events', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, starts_at: new Date(form.starts_at).toISOString() }) }); setForm({ title: '', location: '', starts_at: '', details: '' }); load() } catch (reason) { setError(reason.message) } } async function rsvp(id) { try { await request(`/events/${id}/rsvp`, { method: 'POST', headers }); load() } catch (reason) { setError(reason.message) } } return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">COMMUNITY CALENDAR</span><h1>Events</h1><p>Meet, learn, and celebrate with the ISPSC alumni community.</p></div></div><FeatureForm title="Create an event" onSubmit={create}><div className="form-grid"><input required value={form.title} onChange={set('title')} placeholder="Event title" /><input required type="datetime-local" value={form.starts_at} onChange={set('starts_at')} /><input value={form.location} onChange={set('location')} placeholder="Location or online link" /></div><textarea value={form.details} onChange={set('details')} placeholder="A short description" /><button className="primary-button small">Publish event</button></FeatureForm>{error && <p className="error-box">{error}</p>}<section className="event-cards">{items.length ? items.map((item) => <article className="event-card" key={item.id}><span className="date-badge"><b>{new Date(item.starts_at).getDate()}</b><small>{new Date(item.starts_at).toLocaleString('en', { month: 'short' }).toUpperCase()}</small></span><div><span className="event-type">{item.rsvp_count} RSVP{item.rsvp_count === 1 ? '' : 's'}</span><h2>{item.title}</h2><p>{item.location && `${item.location} · `}{new Date(item.starts_at).toLocaleString()}</p><p>{item.details}</p><button className={item.rsvped ? 'filter-button' : 'connect-button'} disabled={item.rsvped} onClick={() => rsvp(item.id)}>{item.rsvped ? 'RSVP confirmed' : 'RSVP'}</button></div></article>) : <EmptyPanel icon={CalendarDays} title="No events yet" text="Create an event to invite the alumni community." />}</section></section> }

function Opportunities({ headers, onChanged }) { const [items, setItems] = useState([]), [form, setForm] = useState({ title: '', company: '', location: '', employment_type: 'Full-time', description: '' }), [error, setError] = useState(''); const load = () => request('/opportunities', { headers }).then((rows) => { setItems(rows); onChanged?.(rows) }).catch((e) => setError(e.message)); useEffect(() => { load() }, []); const set = (key) => (e) => setForm({ ...form, [key]: e.target.value }); async function create(e) { e.preventDefault(); setError(''); try { await request('/opportunities', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); setForm({ title: '', company: '', location: '', employment_type: 'Full-time', description: '' }); load() } catch (reason) { setError(reason.message) } } async function apply(id) { try { await request(`/opportunities/${id}/apply`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'Interested in this opportunity.' }) }); load() } catch (reason) { setError(reason.message) } } return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">CAREER COMMUNITY</span><h1>Opportunities</h1><p>Share roles, projects, and collaborations with ISPSC alumni.</p></div></div><FeatureForm title="Share an opportunity" onSubmit={create}><div className="form-grid"><input required value={form.title} onChange={set('title')} placeholder="Role or opportunity" /><input required value={form.company} onChange={set('company')} placeholder="Company or organization" /><input value={form.location} onChange={set('location')} placeholder="Location" /><select value={form.employment_type} onChange={set('employment_type')}><option>Full-time</option><option>Part-time</option><option>Internship</option><option>Project</option></select></div><textarea value={form.description} onChange={set('description')} placeholder="Describe the opportunity and how to apply" /><button className="primary-button small">Post opportunity</button></FeatureForm>{error && <p className="error-box">{error}</p>}<div className="opportunity-grid">{items.length ? items.map((item) => <article className="opportunity-card" key={item.id}><span className="briefcase-icon"><BriefcaseBusiness /></span><span className="event-type">{item.employment_type}</span><h2>{item.title}</h2><p>{item.company}</p><small><MapPin size={14} /> {item.location || 'Location to be confirmed'}</small><p>{item.description}</p><button className={item.applied ? 'filter-button' : 'connect-button'} disabled={item.applied} onClick={() => apply(item.id)}>{item.applied ? 'Application sent' : 'Apply interest'}</button></article>) : <EmptyPanel icon={BriefcaseBusiness} title="No opportunities yet" text="Share the first role, internship, project, or collaboration." />}</div></section> }

const EMPLOYMENT = [['employed', 'Employed'], ['self_employed', 'Self-employed or business owner'], ['further_study', 'In further study'], ['seeking', 'Looking for work'], ['not_seeking', 'Not looking for work']]

const YEAR_FIELDS = ['hs_year', 'shs_year', 'batch_year', 'masters_year', 'doctorate_year']
const TEXT_FIELDS = ['campus', 'student_number', 'degree', 'major', 'job_title', 'company', 'location', 'bio', 'shs_strand', 'masters_degree', 'doctorate_degree', 'emp_year', 'emp_nature', 'emp_agency_contact', 'emp_supervisor', 'emp_supervisor_contact',
  'sex', 'last_name', 'given_name', 'middle_name', 'maiden_name', 'street', 'barangay', 'municipality', 'province', 'landline', 'mobile', 'fb_account', 'company_address',
  'cp_name', 'cp_relationship', 'cp_address', 'cp_mobile', 'secondary_college', 'bs_college', 'ms_college', 'phd_college', 'masters_major', 'doctorate_major', 'prof_ed_units', 'photo']
// Resizes in the browser so the stored picture stays small (about 300 px wide JPEG).
function resizePhoto(file) {
  // Any photo is cropped to a 4:5 portrait (like the form's picture box) around the upper
  // middle, where faces are, and scaled to 400 x 500, so a huge or oddly shaped picture
  // still comes out the right size.
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image()
    img.onload = () => {
      const W = 400, H = 500, ratio = W / H
      let sw = img.width, sh = img.height
      if (sw / sh > ratio) sw = Math.round(sh * ratio); else sh = Math.round(sw / ratio)
      const sx = Math.round((img.width - sw) / 2), sy = Math.round((img.height - sh) * 0.15)
      const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H)
      URL.revokeObjectURL(url); resolve(canvas.toDataURL('image/jpeg', 0.88))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image.')) }
    img.src = url
  })
}
// Evens out a picture that is dull or soft before it is saved: stretches a narrow tonal
// range and sharpens lightly, so a phone photo or a small logo reads clearly at 600 x 750.
function enhance(canvas) {
  const ctx = canvas.getContext('2d'), { width: w, height: h } = canvas, img = ctx.getImageData(0, 0, w, h), d = img.data
  const hist = new Array(256).fill(0)
  for (let k = 0; k < d.length; k += 4) hist[Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2])]++
  const total = w * h; let lo = 0, hi = 255, acc = 0
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.01) { lo = v; break } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.01) { hi = v; break } }
  if (hi - lo > 30 && hi - lo < 225) { const f = 255 / (hi - lo); for (let k = 0; k < d.length; k += 4) for (let c = 0; c < 3; c++) d[k + c] = Math.max(0, Math.min(255, (d[k + c] - lo) * f)) }
  const src = new Uint8ClampedArray(d), a = 0.35
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[o + c] = (1 + 4 * a) * src[o + c] - a * (src[o - 4 + c] + src[o + 4 + c] + src[o - w * 4 + c] + src[o + w * 4 + c]) }
  ctx.putImageData(img, 0, 0)
}
// Finds a logo or small subject sitting in a large blank margin, so it can be framed larger.
function contentBox(img) {
  const k = Math.min(1, 240 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (d[o + 3] > 16 && (d[o] < 235 || d[o + 1] < 235 || d[o + 2] < 235)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } }
  if (x1 < 0 || (x1 - x0 + 1) * (y1 - y0 + 1) > 0.55 * w * h) return null
  const padX = (x1 - x0 + 1) * 0.1, padY = (y1 - y0 + 1) * 0.1
  const sx = Math.max(0, x0 - padX) / k, sy = Math.max(0, y0 - padY) / k, ex = Math.min(w, x1 + 1 + padX) / k, ey = Math.min(h, y1 + 1 + padY) / k
  return { x: sx, y: sy, w: ex - sx, h: ey - sy }
}
function PhotoCropper({ file, onSave, onCancel }) {
  const [img, setImg] = useState(null), [box, setBox] = useState(null), [zoom, setZoom] = useState(1), [px, setPx] = useState(0.5), [py, setPy] = useState(0.15), [bad, setBad] = useState(false)
  const canvas = useRef(null)
  const area = (i, b) => b || { x: 0, y: 0, w: i.width, h: i.height }
  const fitZoom = (a) => Math.min(500 / a.w, 625 / a.h) / Math.max(500 / a.w, 625 / a.h)
  useEffect(() => {
    const url = URL.createObjectURL(file); const i = new Image()
    i.onload = () => { const b = contentBox(i); setBox(b); if (b) { setZoom(fitZoom(b)); setPx(0.5); setPy(0.5) } setImg(i) }
    i.onerror = () => setBad(true); i.src = url; return () => URL.revokeObjectURL(url)
  }, [file])
  // zoom 1 fills the frame (cropping the overflow); below 1 the whole picture is shown
  // with white margins, so a logo or a wide picture is never cut or stretched.
  const draw = (c, W, H) => {
    if (!img || !c) return; c.width = W; c.height = H
    const a = area(img, box), scale = Math.max(W / a.w, H / a.h) * zoom, w = a.w * scale, h = a.h * scale
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, a.x, a.y, a.w, a.h, (W - w) * px, (H - h) * py, w, h)
  }
  const fitWhole = () => { if (!img) return; setZoom(fitZoom(area(img, box))); setPx(0.5); setPy(0.5) }
  useEffect(() => { draw(canvas.current, 400, 500) }, [img, box, zoom, px, py])
  function save() { const c = document.createElement('canvas'); draw(c, 600, 750); enhance(c); onSave(c.toDataURL('image/jpeg', 0.92)) }
  if (bad) return <div className="photo-cropper"><p className="error-box">That file could not be read as a picture. Try a JPEG or PNG.</p><button type="button" className="ghost-button" onClick={onCancel}>Close</button></div>
  return <div className="photo-cropper"><canvas ref={canvas} className="crop-canvas" />
    <div className="crop-controls"><small>Adjust until your face is centred, then save. Quality is evened out automatically when you save. For a logo or a wide picture, press Fit whole picture.</small><button type="button" className="ghost-button" onClick={fitWhole}>Fit whole picture</button>
      <label>Zoom<input type="range" min="0.3" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
      <label>Left / right<input type="range" min="0" max="1" step="0.01" value={px} onChange={(e) => setPx(Number(e.target.value))} /></label>
      <label>Up / down<input type="range" min="0" max="1" step="0.01" value={py} onChange={(e) => setPy(Number(e.target.value))} /></label>
      <div className="group-actions"><button type="button" className="primary-button small" onClick={save} disabled={!img}>Save photo</button><button type="button" className="ghost-button" onClick={onCancel}>Cancel</button></div></div></div>
}
function Profile({ user, headers, onUpdated }) {
  const [form, setForm] = useState(() => Object.fromEntries([...YEAR_FIELDS, ...TEXT_FIELDS, 'employment_status'].map((k) => [k, user[k] ?? ''])))
  const [notice, setNotice] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false), [cropFile, setCropFile] = useState(null)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  async function save(e) {
    e.preventDefault(); setSaving(true); setNotice(''); setError('')
    const body = { ...form, employment_status: form.employment_status || null }
    YEAR_FIELDS.forEach((k) => { body[k] = form[k] ? Number(form[k]) : null })
    TEXT_FIELDS.forEach((k) => { if (body[k] === '') body[k] = null })
    try { const data = await request('/me', { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); onUpdated(data); setNotice(form.batch_year ? `Saved. You are now in the Batch ${form.batch_year} circle.` : 'Your profile has been saved.') } catch (reason) { setError(reason.message) } finally { setSaving(false) }
  }
  // The picture saves on its own: it should not depend on scrolling to the Save button.
  async function savePhoto(photo) {
    setError(''); setNotice('')
    try { const data = await request('/me', { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ photo }) }); setForm((f) => ({ ...f, photo: data.photo || '' })); onUpdated(data); setNotice(photo ? 'Photo saved. You do not need to press Save profile for the photo.' : 'Photo removed.') } catch (reason) { setError(reason.message) }
  }
  function choosePhoto(event) { const input = event.target; const file = input.files?.[0]; if (!file) return; setError(''); setNotice(''); setCropFile(file); input.value = '' }

  const text = (key, label, extra = {}) => <label className="field"><span>{label}</span><input value={form[key]} onChange={set(key)} {...extra} /></label>
  const year = (key, label) => { const years = yearOptions(); const current = form[key] && !years.includes(Number(form[key])) ? [Number(form[key])] : []; return <label className="field"><span>{label}</span><select value={form[key]} onChange={set(key)}><option value="">Choose year</option>{[...current, ...years].map((y) => <option key={y} value={y}>{y}</option>)}</select></label> }
  const pick = (key, label, list) => text(key, label, { list, autoComplete: 'off', placeholder: 'Click to choose, or type', className: 'combo-input' })
  return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">ALUMNI MEMBERSHIP FORM · ISPSC-AAF-001</span><h1>Profile</h1><p>Your alumni membership record, laid out like the official form.</p></div><button type="button" className="ghost-button" onClick={() => window.print()}><Printer size={16} /> Print my record</button></div>
    <FeatureForm title="Alumni membership form and directory information" onSubmit={save}>
      <h3 className="form-heading">Colored picture</h3>
      <div className="photo-field">{form.photo ? <img src={form.photo} alt="Your photo" className="photo-preview" /> : <div className="photo-preview empty">No photo</div>}<div>{cropFile ? <PhotoCropper file={cropFile} onCancel={() => setCropFile(null)} onSave={async (data) => { await savePhoto(data); setCropFile(null) }} /> : <input type="file" accept="image/*" onChange={choosePhoto} />}{(notice || error) && <p className={error ? "error-box" : "photo-notice"}>{error || notice}</p>}<small>Colored picture, white background, with a name tag only. It is stored resized and is visible to you and the alumni office only.</small>{form.photo && <button type="button" className="ghost-button" onClick={() => savePhoto('')}>Remove photo</button>}</div></div>
      <h3 className="form-heading">Name</h3>
      <div className="form-grid">{text('last_name', 'Last name')}{text('given_name', 'Given name')}{text('middle_name', 'Middle name')}{text('maiden_name', 'Maiden name (if married woman)')}<label className="field"><span>Sex</span><select value={form.sex} onChange={set('sex')}><option value="">Choose</option><option value="male">Male</option><option value="female">Female</option></select></label>{text('student_number', 'Student number')}</div>
      <h3 className="form-heading">Home address</h3>
      <div className="form-grid">{text('street', 'Street')}{text('barangay', 'Barangay')}{text('municipality', 'Municipality')}{text('province', 'Province')}</div>
      <h3 className="form-heading">Contact</h3>
      <div className="form-grid">{text('landline', 'Landline')}{text('mobile', 'Mobile #')}<label className="field"><span>E-mail address</span><input value={user.email} readOnly /></label>{text('fb_account', 'FB account')}</div>
      <h3 className="form-heading">Employment Information</h3>
      <div className="form-grid">{text('job_title', 'Position')}{text('emp_year', 'Year of Employment')}{text('emp_nature', 'Nature of Work')}</div>
      <div className="form-grid">{text('company', 'Agency/Company')}{text('emp_agency_contact', 'Agency/Company Email address or Contact Number')}{text('company_address', 'Agency/Company address (optional)')}</div>
      <div className="form-grid">{text('emp_supervisor', 'Name of Employer/Supervisor')}{text('emp_supervisor_contact', 'Contact Number of Employer/Supervisor')}</div>
      <label className="field"><span>What are you doing now?</span><select value={form.employment_status} onChange={set('employment_status')}><option value="">Prefer not to say</option>{EMPLOYMENT.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <h3 className="form-heading">Contact person</h3>
      <div className="form-grid">{text('cp_name', 'Name')}{text('cp_relationship', 'Relationship')}{text('cp_address', 'Address')}{text('cp_mobile', 'Mobile #')}</div>
      <h3 className="form-heading">Degree/s pursued at ISPSC</h3>
      <div className="form-grid"><label className="field"><span>Campus</span><select value={form.campus} onChange={set('campus')}><option value="">Choose your campus</option>{CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label></div>
      <h4 className="form-subheading">Secondary</h4><div className="form-grid">{text('secondary_college', 'College / Former name')}{year('hs_year', 'Year graduated')}</div>
      <h4 className="form-subheading">AB / BS</h4><div className="form-grid">{pick('degree', 'Degree (specify)', 'dl-bachelor')}{pick('major', 'Major', 'dl-majors')}{text('bs_college', 'College / Former name')}{year('batch_year', 'Year graduated (your batch)')}</div>
      <h4 className="form-subheading">MA / MS</h4><div className="form-grid">{pick('masters_degree', 'Degree (specify)', 'dl-masters')}{pick('masters_major', 'Major', 'dl-majors')}{text('ms_college', 'College / Former name')}{year('masters_year', 'Year graduated')}</div>
      <h4 className="form-subheading">Professional education</h4><div className="form-grid">{text('prof_ed_units', 'Units earned')}</div>
      <h4 className="form-subheading">PhD / EdD</h4><div className="form-grid">{pick('doctorate_degree', 'Degree (specify)', 'dl-doctorate')}{pick('doctorate_major', 'Major', 'dl-majors')}{text('phd_college', 'College / Former name')}{year('doctorate_year', 'Year graduated')}</div>
      <details className="more-details"><summary>Senior high school (optional)</summary><div className="form-grid">{pick('shs_strand', 'Strand', 'dl-strands')}{year('shs_year', 'Year graduated')}</div></details>
      <p className="form-hint"><Sparkles size={14} /> Your bachelor graduation year decides which class circle you appear in. Only your name, program, job, company and town show on your directory card; your address, phone numbers, contact person and photo are visible to you and the alumni office only.</p>
      <textarea value={form.bio} onChange={set('bio')} placeholder="A short introduction" /><button className="primary-button small" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>{error && <p className="error-box">{error}</p>}{notice && <p className="success-note">{notice}</p>}</FeatureForm>
    <PrintRecord people={[user]} title="Alumni record" /></section>
}
const pct = (value) => value === null || value === undefined ? '—' : `${value}%`
const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v)
function recordGroups(people) {
  const map = new Map()
  people.forEach((p) => { const key = `${p.batch_year || 'No batch'}|${p.degree || 'No degree'}`; if (!map.has(key)) map.set(key, { key, year: p.batch_year || 0, degree: p.degree || 'No degree', members: [] }); map.get(key).members.push(p) })
  return [...map.values()].sort((a, b) => b.year - a.year || a.degree.localeCompare(b.degree)).map((g) => ({ ...g, title: `${g.year ? `Batch ${g.year}` : 'No batch'} · ${g.degree}` }))
}
function PrintRecord({ people, title, generated, stats, kind = 'records' }) {
  const fullName = (p) => [p.last_name, p.given_name, p.middle_name].some(Boolean) ? `${dash(p.last_name)}, ${dash(p.given_name)} ${p.middle_name || ''}`.trim() : p.name
  const rows = (p) => [
    ['Personal information', [['Campus', p.campus], ['Name (last, given, middle)', fullName(p)], ['Maiden name (if married woman)', p.maiden_name], ['Sex', p.sex ? p.sex[0].toUpperCase() + p.sex.slice(1) : ''], ['Home address', [p.street, p.barangay, p.municipality, p.province].filter(Boolean).join(', ')]]],
    ['Contact', [['Landline', p.landline], ['Mobile #', p.mobile], ['E-mail address', p.email], ['FB account', p.fb_account]]],
    ['Employment Information', [['Position', p.job_title], ['Year of Employment', p.emp_year], ['Nature of Work', p.emp_nature], ['Agency/Company', p.company], ['Agency/Company Email address or Contact Number', p.emp_agency_contact], ['Agency/Company address', p.company_address], ['Name of Employer/Supervisor', p.emp_supervisor], ['Contact Number of Employer/Supervisor', p.emp_supervisor_contact], ['Current status', (EMPLOYMENT.find(([k]) => k === p.employment_status) || [])[1]]]],
    ['Contact person', [['Name', p.cp_name], ['Relationship', p.cp_relationship], ['Address', p.cp_address], ['Mobile #', p.cp_mobile]]],
  ]
  const degrees = (p) => [['Secondary', '', '', p.secondary_college, p.hs_year], ['AB / BS', p.degree, p.major, p.bs_college, p.batch_year], ['MA / MS', p.masters_degree, p.masters_major, p.ms_college, p.masters_year], ['Professional education (units earned)', p.prof_ed_units, '', '', ''], ['PhD / EdD', p.doctorate_degree, p.doctorate_major, p.phd_college, p.doctorate_year], ['Senior high school', p.shs_strand, '', '', p.shs_year]]
  return <div className="print-area"><div className="print-head"><Seal className="print-seal" /><div><b>Ilocos Sur Polytechnic State College</b><span>Alumni Connect — {title}</span><small>Printed {new Date(generated || Date.now()).toLocaleString()}</small></div></div>
    {kind === 'summary' && stats && <PrintSummary stats={stats} people={people} />}{kind === 'names' && <PrintNames people={people} />}
    {kind === 'records' && recordGroups(people).map((group) => <section className="print-group" key={group.key}><h2 className="group-title">{group.title} <small>· {group.members.length} member{group.members.length === 1 ? '' : 's'}</small></h2>{group.members.map((p) => <article className="print-record" key={p.id}><div className="record-top"><div><h2>{p.name}</h2><p className="print-sub">{[p.batch_year && `Batch ${p.batch_year}`, p.student_number && `Student no. ${p.student_number}`].filter(Boolean).join(' · ')}</p></div>{p.photo ? <img src={p.photo} alt="" className="record-photo" /> : <div className="record-photo empty">Colored picture</div>}</div>
      {rows(p).map(([heading, items]) => <section key={heading}><h3>{heading}</h3><table><tbody>{items.map(([label, value]) => <tr key={label}><th>{label}</th><td>{dash(value)}</td></tr>)}</tbody></table></section>)}
      <section><h3>Degree/s pursued at ISPSC</h3><table className="degree-table"><thead><tr><th>Level</th><th>Degree</th><th>Major</th><th>College / Former name</th><th>Year graduated</th></tr></thead><tbody>{degrees(p).map((row) => <tr key={row[0]}><th>{row[0]}</th><td>{dash(row[1])}</td><td>{dash(row[2])}</td><td>{dash(row[3])}</td><td>{dash(row[4])}</td></tr>)}</tbody></table></section>
      {(p.or_number || p.amount_paid || p.date_paid) && <section><h3>For office use</h3><table><tbody><tr><th>Official receipt number</th><td>{dash(p.or_number)}</td></tr><tr><th>Amount paid</th><td>{dash(p.amount_paid)}</td></tr><tr><th>Date paid</th><td>{dash(p.date_paid)}</td></tr></tbody></table></section>}</article>)}</section>)}</div>
}
function PrintSummary({ stats }) {
  const table = (rows, label) => <table className="summary-table"><thead><tr><th>{label}</th><th>Members</th><th>Answered</th><th>In work</th><th>Rate</th></tr></thead><tbody>{rows.map((row) => <tr key={row.label}><td>{row.label}</td><td>{row.members}</td><td>{row.respondents}</td><td>{row.in_work}</td><td>{pct(row.employment_rate)}</td></tr>)}</tbody></table>
  const tally = (rows, none) => rows.length ? <table className="summary-table"><tbody>{rows.map((row) => <tr key={row.label}><td>{row.label}</td><td>{row.count}</td></tr>)}</tbody></table> : <p>{none}</p>
  return <div className="print-summary"><h2>Summary</h2><p className="print-sub">{stats.members} members · {stats.respondents} answered the employment question{stats.response_rate !== null && stats.response_rate !== undefined ? ` (${pct(stats.response_rate)})` : ''}</p>
    <h3>By batch</h3><p className="print-note">Employment rate is a share of each batch's respondents.</p>{table(stats.by_batch, 'Batch')}
    <h3>By campus</h3><p className="print-note">Employment rate is a share of each campus's respondents.</p>{table(stats.by_campus || [], 'Campus')}
    <h3>By degree program</h3><p className="print-note">Employment rate is a share of each program's respondents.</p>{table(stats.by_program, 'Program')}
    <h3>Where they work</h3><p className="print-note">Most frequent employers on record.</p>{tally(stats.top_employers, 'No employers recorded yet.')}
    <h3>Where they live</h3><p className="print-note">Most frequent locations on record.</p>{tally(stats.top_locations, 'No locations recorded yet.')}</div>
}
function PrintNames({ people }) {
  const groups = {}; people.forEach((p) => { const k = p.batch_year || 'No batch'; (groups[k] = groups[k] || []).push(p) })
  const years = Object.keys(groups).sort((a, b) => (Number(b) || 0) - (Number(a) || 0))
  return <div className="print-summary"><h2>Names per batch</h2><p className="print-sub">{people.length} member{people.length === 1 ? '' : 's'} in {years.length} batch{years.length === 1 ? '' : 'es'}</p>{years.map((year) => <div className="batch-names" key={year}><b>{year === 'No batch' ? 'No batch' : `Batch ${year}`} — {groups[year].length} member{groups[year].length === 1 ? '' : 's'}</b><ol>{groups[year].map((p) => <li key={p.id}>{p.name}{p.degree ? ` — ${p.degree}` : ''}{p.campus ? ` (${p.campus})` : ''}</li>)}</ol></div>)}</div>
}
function Report({ headers }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [batch, setBatch] = useState(''), [degree, setDegree] = useState(''), [campus, setCampus] = useState(''), [kind, setKind] = useState('summary')
  const [stats, setStats] = useState(null)
  useEffect(() => { request('/admin/report', { headers }).then(setData).catch((reason) => setError(reason.message)); request('/analytics', { headers }).then(setStats).catch(() => {}) }, [])
  const members = (data?.members || []).filter((m) => (!batch || String(m.batch_year) === batch) && (!degree || m.degree === degree) && (!campus || m.campus === campus))
  const degrees = [...new Set([...BACHELOR_PROGRAMS, ...(data?.members || []).map((m) => m.degree).filter(Boolean)])].sort()
  const years = [...new Set((data?.members || []).map((m) => m.batch_year).filter(Boolean))].sort((a, b) => b - a)
  return <section className="page-stack report-page"><div className="section-title"><div><span className="eyebrow">ADMINISTRATION</span><h1>Print report</h1><p>Choose a report, then print it: the summary tables, the names per batch, or each member's full record (contains personal contact details — store accordingly).</p></div>
    <div className="report-actions"><select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Report"><option value="summary">Summary report</option><option value="names">Names per batch</option><option value="records">Member records</option></select><select value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">All batches</option>{years.map((y) => <option key={y} value={y}>Batch {y}</option>)}</select><select value={campus} onChange={(e) => setCampus(e.target.value)} aria-label="Campus"><option value="">All campuses</option>{CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select><select value={degree} onChange={(e) => setDegree(e.target.value)} aria-label="Degree program"><option value="">All programs</option>{degrees.map((d) => <option key={d} value={d}>{d}</option>)}</select><button className="primary-button small" disabled={!members.length} onClick={() => window.print()}><Printer size={16} /> Print {kind === 'summary' ? 'summary' : kind === 'names' ? 'names' : `records (${members.length})`}</button></div></div>
    {error && <p className="error-box">{error}</p>}{!data && !error && <p>Loading…</p>}
    {data && <PrintRecord people={members} title={kind === 'summary' ? 'Summary report' : kind === 'names' ? 'Names per batch' : 'Member records'} generated={data.generated_at} stats={stats} kind={kind} />}</section>
}

function ChangePassword({ headers, onRenewed }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' }), [notice, setNotice] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  async function save(e) {
    e.preventDefault(); setNotice(''); setError('')
    if (form.new_password !== form.confirm) { setError('The two new passwords do not match.'); return }
    setSaving(true)
    try {
      const data = await request('/auth/password', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ current_password: form.current_password, new_password: form.new_password }) })
      onRenewed(data); setForm({ current_password: '', new_password: '', confirm: '' }); setNotice('Your password has been changed. Any other signed-in sessions have been ended.')
    } catch (reason) { setError(reason.message) } finally { setSaving(false) }
  }
  return <FeatureForm title="Change password" onSubmit={save}><div className="form-grid"><input type="password" required autoComplete="current-password" value={form.current_password} onChange={set('current_password')} placeholder="Current password" /><input type="password" required minLength="8" maxLength="72" autoComplete="new-password" value={form.new_password} onChange={set('new_password')} placeholder="New password" /><input type="password" required minLength="8" maxLength="72" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} placeholder="Confirm new password" /></div><p className="form-hint"><KeyRound size={14} /> Changing your password signs out every other device.</p><button className="primary-button small" disabled={saving}>{saving ? 'Saving…' : 'Change password'}</button>{error && <p className="error-box">{error}</p>}{notice && <p className="success-note">{notice}</p>}</FeatureForm>
}

function SettingsPage({ user, headers, onUpdated, onRenewed }) {
  const [visibility, setVisibility] = useState(user.directory_visible || 'alumni'), [notice, setNotice] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false)
  async function save(e) { e.preventDefault(); setSaving(true); setNotice(''); setError(''); try { const data = await request('/me', { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ directory_visible: visibility }) }); onUpdated(data); setNotice('Your directory preference has been saved.') } catch (reason) { setError(reason.message) } finally { setSaving(false) } }
  return <section className="page-stack"><div className="section-title"><div><span className="eyebrow">ACCOUNT PREFERENCES</span><h1>Settings</h1><p>Choose how your profile appears to the alumni community.</p></div></div><FeatureForm title="Directory visibility" onSubmit={save}><label className="field"><span>Who can find you in the directory and in your batch circle?</span><select value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="alumni">All signed-in alumni</option><option value="private">Only me (hide my profile)</option></select></label><button className="primary-button small" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>{error && <p className="error-box">{error}</p>}{notice && <p className="success-note">{notice}</p>}</FeatureForm><ChangePassword headers={headers} onRenewed={onRenewed} /></section>
}

function Bar({ value, max }) { return <span className="mini-bar"><i style={{ width: `${max ? Math.round(100 * value / max) : 0}%` }} /></span> }

function Analytics({ headers }) {
  const [data, setData] = useState(null); const [error, setError] = useState('')
  useEffect(() => { request('/analytics', { headers }).then(setData).catch((reason) => setError(reason.message)) }, [])
  if (error) return <section className="page-stack"><p className="error-box">{error}</p></section>
  if (!data) return <section className="page-stack"><p className="form-hint">Loading figures…</p></section>
  const maxStatus = Math.max(1, ...data.breakdown.map((row) => row.count))
  return <section className="page-stack">
    <div className="section-title"><div><span className="eyebrow">ALUMNI OUTCOMES</span><h1>Career analytics</h1><p>Employment figures across the alumni community, from what members report on their own profiles.</p></div><span className="member-count">{data.members} member{data.members === 1 ? '' : 's'}</span></div>

    <div className="stats-grid">
      <StatCard icon={UsersRound} value={data.members} label="Alumni on record" />
      <StatCard icon={CircleUserRound} value={`${data.respondents}`} label={`Answered (${pct(data.response_rate)} of members)`} tone="blue" />
      <StatCard icon={BriefcaseBusiness} value={pct(data.employment_rate)} label="In work, of those who answered" tone="gold" />
      <StatCard icon={ShieldAlert} value={data.unknown} label="Have not answered" tone="cream" />
    </div>

    <div className="danger-note neutral"><ShieldAlert size={17} /><div><b>Read the two figures separately.</b><span>The employment rate counts only the {data.respondents} member{data.respondents === 1 ? '' : 's'} who answered the question. The other {data.unknown} are counted as unknown, not as unemployed. With {data.respondents} answer{data.respondents === 1 ? '' : 's'} these percentages move sharply with each new reply, so treat them as indicative until far more members respond.</span></div></div>

    <section className="content-card"><div className="card-heading"><div><h2>What members are doing</h2><p>Share of the {data.respondents} who answered.</p></div></div>
      {data.respondents ? data.breakdown.map((row) => <article className="admin-row" key={row.status}><div className="admin-batch"><b>{row.label}</b><small>{row.count} member{row.count === 1 ? '' : 's'}</small></div><Bar value={row.count} max={maxStatus} /><span className="stat-figure">{pct(row.share)}</span></article>)
        : <EmptyPanel icon={BriefcaseBusiness} title="Nobody has answered yet" text="Members choose their status on the Profile page. Ask them to update it and these figures fill in." />}
    </section>

    <section className="content-card"><div className="card-heading"><div><h2>By batch</h2><p>Employment rate is a share of each batch's respondents.</p></div></div>
      <table className="data-table"><thead><tr><th>Batch</th><th>Members</th><th>Answered</th><th>In work</th><th>Rate</th></tr></thead>
        <tbody>{data.by_batch.map((row) => <tr key={row.label}><td>{row.label}</td><td>{row.members}</td><td>{row.respondents}</td><td>{row.in_work}</td><td>{pct(row.employment_rate)}</td></tr>)}</tbody></table>
    </section>

    <section className="content-card"><div className="card-heading"><div><h2>By degree program</h2><p>Employment rate is a share of each program's respondents.</p></div></div>
      <table className="data-table"><thead><tr><th>Program</th><th>Members</th><th>Answered</th><th>In work</th><th>Rate</th></tr></thead>
        <tbody>{data.by_program.map((row) => <tr key={row.label}><td>{row.label}</td><td>{row.members}</td><td>{row.respondents}</td><td>{row.in_work}</td><td>{pct(row.employment_rate)}</td></tr>)}</tbody></table>
    </section>

    <div className="feature-grid">
      <section className="content-card"><div className="card-heading"><div><h2>Where they work</h2><p>Most frequent employers on record.</p></div></div>
        {data.top_employers.length ? data.top_employers.map((row) => <article className="person-row" key={row.label}><div><b>{row.label}</b></div><span className="stat-figure">{row.count}</span></article>) : <p className="form-hint">No employers recorded yet.</p>}</section>
      <section className="content-card"><div className="card-heading"><div><h2>Where they live</h2><p>Most frequent locations on record.</p></div></div>
        {data.top_locations.length ? data.top_locations.map((row) => <article className="person-row" key={row.label}><div><b>{row.label}</b></div><span className="stat-figure">{row.count}</span></article>) : <p className="form-hint">No locations recorded yet.</p>}</section>
    </div>

    <section className="content-card"><div className="card-heading"><div><h2>Can these figures support a model?</h2><p>Whether the data can carry predictive analysis yet.</p></div></div>
      <p className="analytics-note">{data.modelling.ready
        ? `Yes: ${data.modelling.respondents} members have answered, past the ${data.modelling.threshold} needed for the results to mean anything.`
        : `Not yet. ${data.modelling.respondents} member${data.modelling.respondents === 1 ? ' has' : 's have'} answered; around ${data.modelling.threshold} are needed before a model could separate a real pattern from chance. Until then these are counts, not predictions.`}</p>
    </section>
  </section>
}

function AdminPasswordReset({ headers }) {
  const [people, setPeople] = useState([]); const [choice, setChoice] = useState(''); const [issued, setIssued] = useState(null)
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [copied, setCopied] = useState(false); const [queue, setQueue] = useState([])
  const loadQueue = () => request('/admin/reset-requests', { headers }).then(setQueue).catch((reason) => setError(reason.message))
  useEffect(() => { request('/alumni', { headers }).then(setPeople).catch((reason) => setError(reason.message)); loadQueue() }, [])
  async function issueFor(id) {
    setBusy(true); setError(''); setIssued(null); setCopied(false)
    try { setIssued(await request(`/admin/users/${id}/password-reset`, { method: 'POST', headers })); loadQueue() }
    catch (reason) { setError(reason.message) } finally { setBusy(false) }
  }
  async function dismiss(id) { try { await request(`/admin/reset-requests/${id}/dismiss`, { method: 'POST', headers }); loadQueue() } catch (reason) { setError(reason.message) } }
  // Built from this browser's own origin, never from a server-side Host header.
  const link = issued ? `${window.location.origin}/?token=${issued.token}` : ''
  async function issue(event) {
    event.preventDefault(); setBusy(true); setError(''); setIssued(null); setCopied(false)
    try { setIssued(await request(`/admin/users/${choice}/password-reset`, { method: 'POST', headers })) }
    catch (reason) { setError(reason.message) } finally { setBusy(false) }
  }
  async function copy() { try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setCopied(false) } }
  return <section className="content-card">
    <div className="card-heading"><div><h2>Reset a member's password</h2><p>Issue a one-time link and give it to the member directly. Works without email.</p></div></div>
    {queue.length > 0 && <div className="reset-queue"><b>{queue.length} member{queue.length > 1 ? 's' : ''} asked for a reset</b>{queue.map((item) => <div className="reset-queue-row" key={item.id}><span><b>{item.member.name}</b><small>{item.member.email}{item.member.batch_year ? ` · Batch ${item.member.batch_year}` : ''} · {new Date(item.requested_at).toLocaleString()}</small></span><button className="connect-button" type="button" disabled={busy} onClick={() => issueFor(item.member.id)}>Issue link</button><button className="ghost-button" type="button" onClick={() => dismiss(item.id)}>Dismiss</button></div>)}</div>}
    <form className="reset-issue" onSubmit={issue}>
      <select required value={choice} onChange={(event) => { setChoice(event.target.value); setIssued(null) }}><option value="">Choose a member</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}{person.batch_year ? ` · Batch ${person.batch_year}` : ''}</option>)}</select>
      <button className="primary-button small" disabled={busy || !choice}>{busy ? 'Issuing…' : 'Issue reset link'}</button>
    </form>
    {error && <p className="error-box">{error}</p>}
    {issued && <div className="issued-link"><b>One-time link for {issued.member.name}</b><code>{link}</code><div className="issued-actions"><button className="connect-button" type="button" onClick={copy}><Copy size={14} /> {copied ? 'Copied' : 'Copy link'}</button><small>Single use · expires in {issued.expires_in_minutes} minutes · they choose the new password</small></div></div>}
  </section>
}

function AdminMembership({ headers }) {
  const [people, setPeople] = useState([]), [id, setId] = useState(''), [form, setForm] = useState({ or_number: '', amount_paid: '', date_paid: '' }), [notice, setNotice] = useState(''), [error, setError] = useState('')
  useEffect(() => { request('/admin/report', { headers }).then((data) => setPeople(data.members)).catch((reason) => setError(reason.message)) }, [])
  function choose(value) { setId(value); setNotice(''); const m = people.find((p) => String(p.id) === value); setForm({ or_number: m?.or_number || '', amount_paid: m?.amount_paid || '', date_paid: m?.date_paid || '' }) }
  async function save(event) { event.preventDefault(); setError(''); setNotice(''); try { const saved = await request(`/admin/users/${id}/membership`, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); setPeople(people.map((p) => p.id === saved.id ? { ...p, ...saved } : p)); setNotice('Saved to the member\'s record.') } catch (reason) { setError(reason.message) } }
  return <section className="content-card"><div className="card-heading"><div><h2>Membership payment (office use)</h2><p>The official receipt block of the membership form. Only administrators can set it.</p></div></div>
    <form className="form-grid" onSubmit={save}><label className="field"><span>Member</span><select required value={id} onChange={(e) => choose(e.target.value)}><option value="">Choose a member</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.batch_year ? ` · Batch ${p.batch_year}` : ''}</option>)}</select></label>
      <label className="field"><span>Official receipt number</span><input value={form.or_number} onChange={(e) => setForm({ ...form, or_number: e.target.value })} /></label>
      <label className="field"><span>Amount paid</span><input value={form.amount_paid} onChange={(e) => setForm({ ...form, amount_paid: e.target.value })} /></label>
      <label className="field"><span>Date paid</span><input type="date" value={form.date_paid} onChange={(e) => setForm({ ...form, date_paid: e.target.value })} /></label>
      <button className="primary-button small" disabled={!id}>Save payment</button></form>{error && <p className="error-box">{error}</p>}{notice && <p className="success-note">{notice}</p>}</section>
}
function AdminBatches({ headers, user }) {
  const [data, setData] = useState({ batches: [], without_batch: 0 }); const [confirm, setConfirm] = useState({}); const [busy, setBusy] = useState(0)
  const [notice, setNotice] = useState(''); const [error, setError] = useState('')
  const load = () => request('/admin/batches', { headers }).then(setData).catch((reason) => setError(reason.message))
  useEffect(() => { load() }, [])
  async function remove(year) {
    setBusy(year); setError(''); setNotice('')
    try {
      const result = await request(`/admin/batches/${year}?confirm=${year}`, { method: 'DELETE', headers })
      setNotice(result.deleted === 0
        ? `Batch ${year} had no members to remove.`
        : `Removed ${result.deleted} member${result.deleted === 1 ? '' : 's'} from Batch ${year}.${result.kept_self ? ' Your own administrator account was kept.' : ''}`)
      setConfirm({ ...confirm, [year]: '' }); load()
    } catch (reason) { setError(reason.message) } finally { setBusy(0) }
  }
  return <section className="page-stack">
    <div className="section-title"><div><span className="eyebrow">ADMINISTRATION</span><h1>Manage batches</h1><p>Remove every member of a graduating year. This cannot be undone.</p></div><span className="member-count">Administrator</span></div>
    <div className="danger-note"><ShieldAlert size={17} /><div><b>Deleting a batch is permanent.</b><span>Every profile in that year is removed, along with their connections, messages, posts and RSVPs. Your own account ({user.email}) is never deleted, even if it belongs to the batch you remove.</span></div></div>
    {notice && <p className="success-note">{notice}</p>}{error && <p className="error-box">{error}</p>}
    <section className="content-card"><div className="card-heading"><div><h2>Batches</h2><p>{data.batches.length} graduating year{data.batches.length === 1 ? '' : 's'}{data.without_batch ? ` · ${data.without_batch} member${data.without_batch === 1 ? '' : 's'} with no batch year` : ''}.</p></div></div>
      {data.batches.length ? data.batches.map((item) => <article className="admin-row" key={item.year}>
        <div className="admin-batch"><b>Batch {item.year}</b><small>{item.member_count} member{item.member_count === 1 ? '' : 's'}{item.mine ? ' · your batch' : ''}</small></div>
        <input className="confirm-input" value={confirm[item.year] || ''} onChange={(e) => setConfirm({ ...confirm, [item.year]: e.target.value })} placeholder={`Type ${item.year} to confirm`} aria-label={`Type ${item.year} to confirm deleting this batch`} />
        <button className="danger-button" disabled={String(confirm[item.year] || '') !== String(item.year) || busy === item.year} onClick={() => remove(item.year)}><Trash2 size={15} /> {busy === item.year ? 'Removing…' : 'Delete batch'}</button>
      </article>) : <EmptyPanel icon={UsersRound} title="No batches yet" text="Batches appear once members record a graduation year." />}
    </section>
    <AdminPasswordReset headers={headers} />
  </section>
}

function Notifications({ requests, onAccept, setPage }) {
  const [open, setOpen] = useState(false)
  return <div className="bell-wrap"><button title="Notifications" onClick={() => setOpen(!open)}><Bell size={20} />{requests.length > 0 && <i />}</button>{open && <><div className="bell-backdrop" onClick={() => setOpen(false)} /><div className="bell-panel"><header><b>Notifications</b><button onClick={() => setOpen(false)}><X size={15} /></button></header>{requests.length ? requests.map((item) => <article className="person-row" key={item.id}><Avatar person={item.alumni} /><div><b>{item.alumni.name}</b><span>wants to connect{item.alumni.batch_year ? ` · Batch ${item.alumni.batch_year}` : ''}</span></div><button className="connect-button" onClick={() => { onAccept(item.id); setOpen(false) }}>Accept</button></article>) : <p className="bell-empty">You are all caught up.</p>}<footer><button className="text-button" onClick={() => { setPage('connections'); setOpen(false) }}>Open connections <ChevronRight size={14} /></button></footer></div></>}</div>
}

function AppShell({ session, onLogout, onUserUpdated, onRenewed }) {
  const { token, user } = session; const [member, setMember] = useState(user); const [page, setPage] = useState('dashboard'); const [menuOpen, setMenuOpen] = useState(false)
  const [alumni, setAlumni] = useState([]); const [connections, setConnections] = useState([]); const [events, setEvents] = useState([]); const [opportunities, setOpportunities] = useState([]); const [batches, setBatches] = useState([])
  const [notice, setNotice] = useState(''); const [error, setError] = useState('')
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token])
  useEffect(() => { setMember(user) }, [user])
  const fail = (reason) => { if (reason.status === 401) { onLogout() } else { setError(reason.message) } }
  const load = () => Promise.all([request('/alumni', { headers }), request('/connections', { headers }), request('/events', { headers }), request('/opportunities', { headers }), request('/batches', { headers })])
    .then(([people, relationRows, eventRows, opportunityRows, batchRows]) => { setAlumni(people); setConnections(relationRows); setEvents(eventRows); setOpportunities(opportunityRows); setBatches(batchRows); setError('') })
    .catch(fail)
  useEffect(() => { load() }, [])
  const updateMember = (next) => { setMember(next); onUserUpdated(next); load() }
  const connectionMap = useMemo(() => Object.fromEntries(connections.map((item) => [item.alumni.id, { ...item, incoming: item.status === 'pending' && item.direction === 'incoming' }])), [connections])
  const incomingRequests = useMemo(() => connections.filter((item) => item.status === 'pending' && item.direction === 'incoming'), [connections])
  const batchCount = useMemo(() => batches.find((item) => item.year === member.batch_year)?.member_count || 0, [batches, member.batch_year])
  async function connect(id) { try { await request(`/connections/${id}`, { method: 'POST', headers }); setNotice('Connection request sent.'); load() } catch (reason) { setNotice(reason.message) } }
  async function accept(id) { try { await request(`/connections/${id}/accept`, { method: 'POST', headers }); setNotice('Connection accepted.'); load() } catch (reason) { setNotice(reason.message) } }
  const content = page === 'dashboard' ? <Dashboard alumni={alumni} user={member} connections={connections} connectionMap={connectionMap} events={events} opportunities={opportunities} batchCount={batchCount} onConnect={connect} onAccept={accept} setPage={setPage} />
    : page === 'directory' ? <Directory alumni={alumni} user={member} connectionMap={connectionMap} onConnect={connect} onAccept={accept} />
    : page === 'batches' ? <Batches batches={batches} user={member} connectionMap={connectionMap} onConnect={connect} onAccept={accept} headers={headers} setPage={setPage} />
    : page === 'connections' ? <Connections connections={connections} user={member} onAccept={accept} />
    : page === 'messages' ? <Messages alumni={alumni} user={member} headers={headers} />
    : page === 'groups' ? <Groups headers={headers} user={user} setPage={setPage} />
    : page === 'events' ? <Events headers={headers} onChanged={setEvents} />
    : page === 'opportunities' ? <Opportunities headers={headers} onChanged={setOpportunities} />
    : page === 'report' && member.role === 'admin' ? <Report headers={headers} />
    : page === 'analytics' && member.role === 'admin' ? <Analytics headers={headers} />
    : page === 'admin' && member.role === 'admin' ? <><AdminBatches headers={headers} user={member} /><AdminMembership headers={headers} /></>
    : page === 'profile' ? <Profile user={member} headers={headers} onUpdated={updateMember} />
    : <SettingsPage user={member} headers={headers} onUpdated={updateMember} onRenewed={onRenewed} />
  return <div className="app-shell"><aside className={`sidebar ${menuOpen ? 'open' : ''}`}><div className="sidebar-brand"><Seal /><span><b>ISPSC</b><small>Alumni Connect</small></span><button className="close-menu" onClick={() => setMenuOpen(false)}><X /></button></div><nav>{primaryNav.map(([key, label, Icon]) => <button key={key} className={page === key ? 'active' : ''} onClick={() => { setPage(key); setMenuOpen(false) }}><Icon size={18} />{label}{key === 'connections' && incomingRequests.length > 0 && <em>{incomingRequests.length}</em>}</button>)}<div className="nav-separator" />{(member.role === 'admin' ? [analyticsNav, reportNav, adminNav, ...secondaryNav] : secondaryNav).map(([key, label, Icon]) => <button key={key} className={page === key ? 'active' : ''} onClick={() => { setPage(key); setMenuOpen(false) }}><Icon size={18} />{label}</button>)}</nav><div className="sidebar-user"><Avatar person={member} /><div><b title={member.name}>{tidyName(member.name)}</b><small>{member.batch_year ? `Batch ${member.batch_year}` : member.degree || 'ISPSC Alumni'}</small></div><button onClick={onLogout} title="Sign out"><LogOut size={17} /></button></div></aside>
    <main className="main-area"><header className="topbar"><button className="menu-button" onClick={() => setMenuOpen(true)}><Menu /></button><div className="mobile-brand"><Seal className="mobile-seal" /> ISPSC Alumni Connect</div><div className="top-actions"><Notifications requests={incomingRequests} onAccept={accept} setPage={setPage} /><button className="profile-chip compact" onClick={() => setPage('profile')}><Avatar person={member} /><ChevronDown size={15} /></button></div></header>{notice && <div className="notice" onClick={() => setNotice('')}>{notice} <X size={15} /></div>}{error && <div className="error-box page-error">{error}</div>}<div className="page-content fade-in" key={page}>{content}</div><SiteFooter /></main>
    <nav className="mobile-nav">{primaryNav.slice(0, 4).map(([key, label, Icon]) => <button key={key} className={page === key ? 'active' : ''} onClick={() => setPage(key)}><Icon size={19} /><span>{label}</span></button>)}</nav></div>
}

function App() {
  const stored = useMemo(() => readSession(), [])
  const resetToken = useMemo(() => { try { return new URLSearchParams(window.location.search).get('token') || '' } catch { return '' } }, [])
  const [session, setSession] = useState(stored); const [restoring, setRestoring] = useState(Boolean(stored))
  const [view, setView] = useState(resetToken ? 'reset' : 'signin')
  useEffect(() => {
    if (!stored) return
    let active = true
    request('/me', { headers: { Authorization: `Bearer ${stored.token}` } })
      .then((user) => { if (active) { const next = { token: stored.token, user }; setSession(next); writeSession(next) } })
      .catch(() => { if (active) { setSession(null); writeSession(null) } })
      .finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])
  const start = (data) => { const next = { token: data.access_token, user: data.user }; setSession(next); writeSession(next); setView('signin') }
  const stop = () => { setSession(null); writeSession(null) }
  const renew = (data) => { const next = { token: data.access_token, user: data.user }; setSession(next); writeSession(next) }
  const leaveReset = () => { try { window.history.replaceState({}, '', '/') } catch { /* history blocked */ } stop(); setView('signin') }
  const update = (user) => { setSession((current) => { if (!current) return current; const next = { ...current, user }; writeSession(next); return next }) }
  // A reset link wins over an existing session: the token it carries is about to
  // invalidate that session anyway.
  if (view === 'reset' && resetToken) return <ResetPassword token={resetToken} onDone={leaveReset} />
  if (restoring) return <main className="splash"><Seal /><p>Restoring your session…</p></main>
  if (session) return <AppShell key={session.user.id} session={session} onLogout={stop} onUserUpdated={update} onRenewed={renew} />
  return view === 'forgot' ? <ForgotPassword onBack={() => setView('signin')} /> : <Auth onAuthenticated={start} onForgot={() => setView('forgot')} />
}

createRoot(document.getElementById('root')).render(<><ProgramLists /><App /></>)
