/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { renderBanner, renderSystems, renderIncidents, renderHistory } from './render.mjs'

const params = new URLSearchParams(location.search)
const DATA_URL = params.get('data') || 'https://raw.githubusercontent.com/forke-org/forke-status/data/status.json'
const page = document.body.dataset.page
const $ = (s) => document.querySelector(s)
let data = window.__STATUS__ || null
let offset = 0

function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000)
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function render() {
  const d = data
  if (!d) return
  if (page === 'history') { $('#history').innerHTML = renderHistory(d); return }
  const open = new Set([...document.querySelectorAll('details.group[open]')].map((el) => el.dataset.group))
  const closed = new Set([...document.querySelectorAll('details.group:not([open])')].map((el) => el.dataset.group))
  $('#banner').innerHTML = renderBanner(d)
  $('#systems-slot').innerHTML = renderSystems(d, offset)
  document.querySelectorAll('details.group').forEach((el) => {
    if (open.has(el.dataset.group)) el.open = true
    if (closed.has(el.dataset.group)) el.open = false
  })
  $('#incidents-slot').innerHTML = renderIncidents(d)
  if (d.updatedAt) $('#updated').textContent = `Checked ${ago(d.updatedAt)}`
}

async function load() {
  const next = await fetch(`${DATA_URL}${DATA_URL.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
  if (next?.version === 2) data = next
  render()
}

document.addEventListener('click', (e) => {
  const shift = e.target.closest('[data-shift]')
  if (shift && !shift.disabled) { offset = Math.max(0, Math.min(11, offset + Number(shift.dataset.shift))); render() }
  if (e.target.closest('.info')) e.preventDefault()
})

const tip = document.createElement('div')
tip.className = 'tip'
tip.hidden = true
document.body.append(tip)
function showTip(el) {
  tip.textContent = el.dataset.tip
  tip.hidden = false
  const r = el.getBoundingClientRect()
  const t = tip.getBoundingClientRect()
  const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - 8)
  const top = r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8
  tip.style.transform = `translate(${left}px, ${top + scrollY}px)`
}
document.addEventListener('pointerover', (e) => { const el = e.target.closest('[data-tip]'); if (el) showTip(el) })
document.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tip.hidden = true })
document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el) showTip(el) })
document.addEventListener('focusout', () => { tip.hidden = true })

render()
load()
setInterval(load, 60000)
