/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'

const DATA = process.argv[2] || 'data/status.json'
const CONFIG = JSON.parse(await readFile(new URL('./components.json', import.meta.url)))
const NOTES = JSON.parse(await readFile(new URL('./notes.json', import.meta.url)))
const FALSE_ALARMS = JSON.parse(await readFile(new URL('./false-alarms.json', import.meta.url)))
const UA = 'ForkeStatus/2.0 (+https://status.forke.space)'
const DAYS = 366
const SAMPLES = 288
const SLOW_MS = 4000
const RANK = { operational: 0, degraded: 1, down: 2 }

async function probe(url, expect) {
  const started = Date.now()
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(15000) })
    const ms = Date.now() - started
    const ok = expect.includes(res.status)
    return { status: !ok ? 'down' : ms > SLOW_MS ? 'degraded' : 'operational', ms, reason: ok ? '' : `HTTP ${res.status}` }
  } catch (err) {
    return { status: 'down', ms: Date.now() - started, reason: `No response (${err.cause?.code || err.name || 'error'})` }
  }
}

const RETRY_DELAYS = [10000, 20000]
const CONTROLS = ['https://www.google.com/generate_204', 'https://api.github.com/zen', 'https://www.cloudflare.com/cdn-cgi/trace']

async function probeHTTP(c) {
  let result = await probe(c.url, c.expect)
  for (const delay of RETRY_DELAYS) {
    if (result.status === 'operational') break
    await new Promise((r) => setTimeout(r, delay))
    result = await probe(c.url, c.expect)
  }
  return result
}

async function checkerOnline() {
  const results = await Promise.all(CONTROLS.map((url) => probe(url, [200, 204])))
  return results.some((r) => r.status !== 'down')
}

let data = {}
try { data = JSON.parse(await readFile(DATA, 'utf8')) } catch {}
if (data.version !== 2) data = { version: 2, components: {}, incidents: [] }

const falseAlarm = (iso) => FALSE_ALARMS.some((prefix) => iso.startsWith(prefix))
data.incidents = data.incidents.filter((i) => !falseAlarm(i.started_at))
for (const comp of Object.values(data.components)) {
  const dropped = comp.samples.filter((s) => s.status === 'down' && falseAlarm(s.t))
  if (!dropped.length) continue
  comp.samples = comp.samples.filter((s) => !dropped.includes(s))
  for (const s of dropped) {
    const day = comp.days[s.t.slice(0, 10)]
    if (day) { day.checks -= 1; day.down -= 1 }
  }
}
const signature = (d) => [d.status, ...d.incidents.filter((i) => !i.resolved_at).map((i) => i.id + i.impact)].join('|')
const before = signature(data)

const now = new Date()
const day = now.toISOString().slice(0, 10)
const all = CONFIG.groups.flatMap((g) => g.components.map((c) => ({ ...c, group: g.id })))
const results = {}
const http = all.filter((c) => c.url)
const probed = await Promise.all(http.map((c) => probeHTTP(c)))
http.forEach((c, i) => { results[c.id] = probed[i] })
if (http.every((c) => results[c.id].status === 'down') && !(await checkerOnline())) {
  console.log('This runner cannot reach the internet; nothing recorded.')
  process.exit(0)
}

for (const c of all) {
  const r = results[c.id]
  const comp = data.components[c.id] ||= { id: c.id, days: {}, samples: [] }
  Object.assign(comp, { id: c.id, name: c.name, group: c.group, description: c.description })
  const openIncident = data.incidents.find((i) => i.component === c.id && !i.resolved_at)
  if (!r) { comp.status ||= 'unknown'; continue }
  const prev = comp.samples.at(-1)
  comp.samples.push({ t: now.toISOString(), status: r.status, ms: r.ms ?? null })
  comp.samples = comp.samples.slice(-SAMPLES)
  const d = comp.days[day] ||= { checks: 0, operational: 0, degraded: 0, down: 0, msTotal: 0 }
  d.checks += 1
  d[r.status] += 1
  if (r.ms != null && r.status !== 'down') d.msTotal += r.ms
  comp.days = Object.fromEntries(Object.entries(comp.days).sort().slice(-DAYS))
  comp.status = r.status
  comp.lastCheck = { t: now.toISOString(), ms: r.ms ?? null, reason: r.reason || '' }

  const open = openIncident
  const bad = r.status !== 'operational'
  const confirmed = prev && prev.status !== 'operational'
  if (bad && !open && confirmed) {
    data.incidents.unshift({ id: `${c.id}-${now.toISOString().replace(/[-:]/g, '').slice(0, 13)}`, component: c.id, name: c.name, impact: r.status, started_at: now.toISOString(), resolved_at: null, reason: r.reason })
  }
  if (bad && open && RANK[r.status] > RANK[open.impact]) open.impact = r.status
  if (!bad && open) open.resolved_at = now.toISOString()
}

const names = Object.fromEntries(all.map((c) => [c.id, c.name]))
const cutoff = new Date(now - DAYS * 86400000).toISOString()
data.incidents = data.incidents
  .filter((i) => i.started_at >= cutoff && names[i.component])
  .map((i) => ({ ...i, name: names[i.component] || i.name || i.component, title: NOTES[i.id]?.title || '', note: NOTES[i.id]?.note || '' }))
  .slice(0, 500)
data.groups = CONFIG.groups.map((g) => ({ id: g.id, name: g.name, description: g.description, components: g.components.map((c) => c.id) }))
for (const id of Object.keys(data.components)) if (!names[id]) delete data.components[id]
delete data.mail
const visible = Object.values(data.components).filter((c) => RANK[c.status] != null)
data.status = visible.reduce((s, c) => (RANK[c.status] > RANK[s] ? c.status : s), 'operational')
data.updatedAt = now.toISOString()
await mkdir(DATA.split('/').slice(0, -1).join('/') || '.', { recursive: true })
await writeFile(DATA, JSON.stringify(data))
if (process.env.GITHUB_OUTPUT && signature(data) !== before) await writeFile(process.env.GITHUB_OUTPUT, 'changed=true\n', { flag: 'a' })
console.log(all.map((c) => `${c.id}: ${data.components[c.id].status}`).join('\n'))
