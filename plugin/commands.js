// The /tassel-* commands as plain functions: (projectDir, name, arg) -> message for the student.
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { toDocx, toMarkdown } from "./export.js"
import { isBusy, missingFrom, recoverRecords } from "./recover.js"
import { installPack, missingSkills, planPack, readManifest, skillsHome } from "./packs.js"
import { endSession, ensureGitignore, ensureNotice, getConfig, getState, isPaused, readSessions, setConfig, setPaused, startSession } from "./store.js"
import { loadSkills } from "./skills.js"

export const COMMANDS = {
  "tassel-status": "Show what Tassel is recording for this project",
  "tassel-pause": "Pause AI-usage recording for this project",
  "tassel-resume": "Resume AI-usage recording for this project",
  "setup-tassel": "One-time setup for this project: recording + starter skills (optionally: /setup-tassel <session-name>)",
  "tassel-info": "Save your details for the report cover: /tassel-info name=\"Ada\" course=CS101 assignment=\"Project 2\"",
  "tassel-help": "List the Tassel commands and suggest what to do next",
  "tassel-start": "Start a named work session (/tassel-start <name>)",
  "tassel-stop": "End the work session and write its report",
  "tassel-skills": "Preview the starter skill pack; '/tassel-skills install' downloads it",
  "tassel-export": "Export the AI-usage report: md (default), docx, or both",
}

const FIELDS = ["name", "id", "course", "assignment"]
const BUSY_NOTE = "\nNote: the AI still seems to be replying, so its latest answer may be missing. Run this again once it finishes."
function parseKeyValues(text) {
  const out = {}
  for (const m of text.matchAll(/([A-Za-z]+)=(?:"([^"]*)"|'([^']*)'|(\S*))/g)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ""
  return out
}
const skillsHome_ = (d) => d ?? skillsHome()
const gitUser = (dir) => { try { return execFileSync("git", ["config", "user.name"], { cwd: dir, encoding: "utf8" }).trim() } catch { return "" } }
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

async function gather(dir, dbPath) {
  const logged = await readSessions(dir)
  const recovered = await recoverRecords(dir, dbPath ? { dbPath } : undefined).catch(() => [])
  const extra = missingFrom(logged, recovered)
  return { records: [...logged, ...extra], recoveredCount: extra.length }
}

async function writeReports(dir, records, format, base, opts) {
  const outDir = path.join(dir, "tassel-report")
  await fs.mkdir(outDir, { recursive: true })
  const written = []
  if (format !== "docx") { const f = path.join(outDir, `${base}.md`); await fs.writeFile(f, toMarkdown(records, opts)); written.push(f) }
  if (format !== "md") { const f = path.join(outDir, `${base}.docx`); await fs.writeFile(f, await toDocx(records, opts)); written.push(f) }
  return written
}

export async function runCommand(dir, name, arg = "", { dbPath, now = Date.now(), author, manifest, skillsDir, onSkillsInstalled } = {}) {
  if (name === "tassel-pause") { await setPaused(dir, true); return "Tassel is paused: nothing new will be recorded until /tassel-resume. Existing logs are untouched." }
  if (name === "tassel-resume") { await setPaused(dir, false); return "Tassel is recording again." }

  if (name === "tassel-info") {
    const given = parseKeyValues(arg)
    const bad = Object.keys(given).filter((k) => !FIELDS.includes(k))
    if (bad.length) return `Unknown field: ${bad.join(", ")}. Use: ${FIELDS.map((f) => f + "=...").join(" ")}`
    const cfg = Object.keys(given).length ? await setConfig(dir, given) : await getConfig(dir)
    const shown = FIELDS.filter((f) => cfg[f]).map((f) => `${f}=${cfg[f]}`).join(", ")
    return shown ? `Report details: ${shown}.` : 'No details saved yet. Example: /tassel-info name="Ada Lovelace" course=CS101 assignment="Project 2" (id=... is optional).'
  }

  if (name === "tassel-help") {
    const cfg = await getConfig(dir), st = await getState(dir)
    let missing = false
    try { missing = (await missingSkills(manifest ?? (await readManifest()), skillsHome_(skillsDir))).length > 0 } catch { /* no manifest: skip */ }
    const next = missing ? "/setup-tassel (recording + starter skills)"
      : st.paused ? "/tassel-resume (recording is paused)"
      : !(cfg.name && cfg.course && cfg.assignment) ? '/tassel-info name="Your Name" course=CS101 assignment="Project 1" (for your report cover)'
      : st.active ? `/tassel-stop when you finish "${st.active.name}" to get its report`
      : "/tassel-start <name> before you begin a piece of work"
    const list = Object.entries({ "setup-tassel": COMMANDS["setup-tassel"], ...COMMANDS }).filter(([k], i, a) => a.findIndex(([x]) => x === k) === i && k !== "tassel-help").map(([k, v]) => `  /${k}: ${v}`)
    return `Tassel commands:\n${list.join("\n")}\n\nJust ask in plain words for GitHub, deploying to Vercel, or design help; the skills are picked for you.\nNext: ${next}`
  }

  if (name === "setup-tassel") {
    await ensureGitignore(dir); await ensureNotice(dir); await setPaused(dir, false)
    const home = skillsHome_(skillsDir)
    const lines = ["Tassel is set up for this project. Recording is on (local only, git-ignored)."]
    try {
      const m = manifest ?? (await readManifest())
      const need = await missingSkills(m, home)
      if (need.length) { const r = await installPack(m, home); await onSkillsInstalled?.(); lines.push(`Downloaded starter skills: ${r.installed.join(", ")}.`) }
      else lines.push("Starter skills are already installed.")
    } catch (err) {
      lines.push(`Could not download the starter skills (is git installed and are you online?): ${String(err.message).split("\n")[0]}. Recording still works; run /setup-tassel again later.`)
    }
    if (arg.trim()) { const s = await startSession(dir, arg.trim(), now); lines.push(s ? `Work session "${s.name}" started; run /tassel-stop when you finish to get its report.` : "A work session is already running.") }
    lines.push("Just ask in plain words, e.g. \"deploy to vercel\", \"commit my work\", \"open a pull request\", \"make this page look better\". Reports: /tassel-stop or /tassel-export.")
    return lines.join("\n")
  }

  if (name === "tassel-skills") {
    const home = skillsHome_(skillsDir)
    let m
    try { m = manifest ?? (await readManifest()) } catch (err) { return `Tassel could not read its skill list: ${err.message}` }
    if (arg.trim().toLowerCase() !== "install") {
      return planPack(m, home, (await loadSkills()).map((s) => s.name))
    }
    try {
      const r = await installPack(m, home)
      await onSkillsInstalled?.()
      return `Installed: ${r.installed.join(", ") || "nothing"}.${r.skipped.length ? ` Skipped: ${r.skipped.join(", ")}.` : ""} They are ready to use${onSkillsInstalled ? " now" : " after restarting OpenCode"}. Saved in ${home}.`
    } catch (err) {
      return `Tassel could not download the skills (is git installed and are you online?): ${String(err.message).split("\n")[0]}`
    }
  }

  if (name === "tassel-start") {
    const stamp = new Date(now).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13)
    const s = await startSession(dir, arg.trim() || `session-${stamp}`, now)
    if (!s) return `A session is already running (${(await getState(dir)).active.name}). Run /tassel-stop first.`
    await setPaused(dir, false)
    return `Session "${s.name}" started. Everything you ask the AI is being recorded. Run /tassel-stop when you finish to get this session's report.`
  }
  if (name === "tassel-stop") {
    const s = await endSession(dir, now)
    if (!s) return "No session is running. Start one with /tassel-start <name>."
    const { records } = await gather(dir, dbPath)
    const inSession = records.filter((r) => r.ts >= s.start && r.ts <= s.end)
    const cfg = await getConfig(dir)
    const who = author ?? (cfg.name || gitUser(dir))
    const written = await writeReports(dir, inSession, "both", `${s.name}${who ? "-" + slug(who) : ""}`, { project: path.basename(dir), author: who, studentId: cfg.id, course: cfg.course, assignment: cfg.assignment, generatedAt: now, session: s.name })
    return `Session "${s.name}" finished: ${inSession.filter((r) => r.role === "user").length} prompt(s) recorded. Report:\n${written.join("\n")}${isBusy(dir, { ...(dbPath && { dbPath }), now }) ? BUSY_NOTE : ""}`
  }

  const logged = await readSessions(dir)
  if (name === "tassel-status") {
    const prompts = logged.filter((r) => r.role === "user").length
    const state = (await isPaused(dir)) ? "PAUSED" : "recording"
    return `Tassel is ${state}. ${prompts} prompt(s) and ${logged.length - prompts} response(s) logged locally in ${path.join(dir, ".tassel")} (git-ignored, never uploaded). Export with /tassel-export.`
  }

  if (name === "tassel-export") {
    const format = (arg.trim().toLowerCase() || "md")
    if (!["md", "docx", "both"].includes(format)) return "Unknown format. Use /tassel-export md, docx, or both."
    const { records, recoveredCount } = await gather(dir, dbPath)
    const extra = { length: recoveredCount }
    const cfg = await getConfig(dir)
    const who = author ?? (cfg.name || gitUser(dir))
    const base = `ai-usage-${slug(who || path.basename(dir))}-${new Date(now).toISOString().slice(0, 10)}`
    const written = await writeReports(dir, records, format, base, { project: path.basename(dir), author: who, studentId: cfg.id, course: cfg.course, assignment: cfg.assignment, generatedAt: now })
    const note = extra.length ? ` (${extra.length} message(s) recovered from OpenCode's history for this project)` : ""
    return `Exported ${records.length} message(s)${note}:\n${written.join("\n")}${isBusy(dir, { ...(dbPath && { dbPath }), now }) ? BUSY_NOTE : ""}`
  }
  return `Unknown Tassel command: ${name}`
}
