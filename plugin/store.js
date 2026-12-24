// Local, project-scoped storage under <project>/.tassel. No network, no database.
import fs from "node:fs/promises"
import path from "node:path"
import { redact } from "./redact.js"

const root = (projectDir) => path.join(projectDir, ".tassel")
const sessionsDir = (projectDir) => path.join(root(projectDir), "sessions")
const statePath = (projectDir) => path.join(root(projectDir), "state.json")
const day = (ts) => new Date(ts).toISOString().slice(0, 10)
const exists = (p) => fs.access(p).then(() => true, () => false)

async function readJsonl(file) {
  const out = []
  for (const line of (await fs.readFile(file, "utf8")).split("\n")) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip a torn line */ }
  }
  return out
}

// OpenCode may run several plugin instances that all see the same events, so appends are
// serialized per file (check-then-append must be atomic) and reads also dedupe by id.
const locks = new Map()
function withLock(key, fn) {
  const run = (locks.get(key) ?? Promise.resolve()).then(fn, fn)
  locks.set(key, run.catch(() => {}))
  return run
}

/** Append one record (secrets redacted). Records with an already-stored id are ignored. */
export async function appendRecord(projectDir, record) {
  await fs.mkdir(sessionsDir(projectDir), { recursive: true })
  const safe = { ...record, text: redact(record.text) }
  const file = path.join(sessionsDir(projectDir), `${day(record.ts)}-${record.sessionID}.jsonl`)
  await withLock(file, async () => {
    if ((await exists(file)) && (await readJsonl(file)).some((r) => r.id === record.id)) return
    await fs.appendFile(file, JSON.stringify(safe) + "\n")
  })
}

/** All stored records for this project, oldest first. */
export async function readSessions(projectDir) {
  if (!(await exists(sessionsDir(projectDir)))) return []
  const all = []
  for (const f of (await fs.readdir(sessionsDir(projectDir))).filter((f) => f.endsWith(".jsonl"))) {
    all.push(...(await readJsonl(path.join(sessionsDir(projectDir), f))))
  }
  const seen = new Set()
  return all.filter((r) => !seen.has(r.id) && seen.add(r.id)).sort((a, b) => a.ts - b.ts)
}

/** Make sure `.tassel/` is git-ignored (logs may hold private prompts). */
export async function ensureGitignore(projectDir) {
  const file = path.join(projectDir, ".gitignore")
  const current = (await exists(file)) ? await fs.readFile(file, "utf8") : ""
  if (current.split(/\r?\n/).some((l) => l.trim() === ".tassel/" || l.trim() === ".tassel")) return
  const sep = current === "" || current.endsWith("\n") ? "" : "\n"
  await fs.writeFile(file, `${current}${sep}.tassel/\n`)
}

const configPath = (projectDir) => path.join(root(projectDir), "config.json")
/** Student details for the report cover: { name, id, course, assignment } (only fields that are set). */
export async function getConfig(projectDir) {
  try { return JSON.parse(await fs.readFile(configPath(projectDir), "utf8")) } catch { return {} }
}
/** Merge `patch` into the saved details; an empty string clears that field. */
export async function setConfig(projectDir, patch) {
  const next = { ...(await getConfig(projectDir)), ...patch }
  for (const k of Object.keys(next)) if (!next[k]) delete next[k]
  await fs.mkdir(root(projectDir), { recursive: true })
  await fs.writeFile(configPath(projectDir), JSON.stringify(next, null, 1) + "\n")
  return next
}

const EMPTY_STATE = { paused: false, active: null, sessions: [] }

/** { paused, active: {name,start,end:null}|null, sessions: [{name,start,end}] } */
export async function getState(projectDir) {
  try { return { ...EMPTY_STATE, ...JSON.parse(await fs.readFile(statePath(projectDir), "utf8")) } } catch { return { ...EMPTY_STATE } }
}
async function saveState(projectDir, state) {
  await fs.mkdir(root(projectDir), { recursive: true })
  await fs.writeFile(statePath(projectDir), JSON.stringify(state, null, 1) + "\n")
}

export async function isPaused(projectDir) { return (await getState(projectDir)).paused === true }
export async function setPaused(projectDir, paused) { await saveState(projectDir, { ...(await getState(projectDir)), paused }) }

const safeName = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "session"

/** Begin a named work session. Returns null if one is already active. Recording itself is always on. */
export async function startSession(projectDir, name, now = Date.now()) {
  const st = await getState(projectDir)
  if (st.active) return null
  let unique = safeName(name), n = 2
  while (st.sessions.some((x) => x.name === unique)) unique = `${safeName(name)}-${n++}`
  const active = { name: unique, start: now, end: null }
  await saveState(projectDir, { ...st, active })
  return active
}

/** End the active session. Returns it, or null if none is active. */
export async function endSession(projectDir, now = Date.now()) {
  const st = await getState(projectDir)
  if (!st.active) return null
  const done = { ...st.active, end: now }
  await saveState(projectDir, { ...st, active: null, sessions: [...st.sessions, done] })
  return done
}

const NOTICE = `Tassel records your OpenCode prompts and the AI's replies (with model and token counts)
for this project, so you can disclose your AI usage. Everything stays in this folder on your
machine; nothing is uploaded. This folder is git-ignored.

  /tassel-status   show what is being recorded
  /tassel-pause    stop recording    /tassel-resume   start again
  /tassel-start    begin a named work session   /tassel-stop   end it and get its report
  /tassel-export   write a Markdown / Word report

Likely secrets (API keys, tokens, passwords) are masked before being written.
`

/** Tell the student, in the project itself, what is being recorded. Written once. */
export async function ensureNotice(projectDir) {
  const file = path.join(root(projectDir), "README.txt")
  if (await exists(file)) return
  await fs.mkdir(root(projectDir), { recursive: true })
  await fs.writeFile(file, NOTICE)
}
