// The /tassel-* commands as plain functions: (projectDir, name, arg) -> message for the student.
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { toDocx, toMarkdown } from "./export.js"
import { missingFrom, recoverRecords } from "./recover.js"
import { installPack, planPack, readManifest, skillsHome } from "./packs.js"
import { endSession, getState, isPaused, readSessions, setPaused, startSession } from "./store.js"
import { loadSkills } from "./skills.js"

export const COMMANDS = {
  "tassel-status": "Show what Tassel is recording for this project",
  "tassel-pause": "Pause AI-usage recording for this project",
  "tassel-resume": "Resume AI-usage recording for this project",
  "tassel-start": "Start a named work session (/tassel-start <name>)",
  "tassel-stop": "End the work session and write its report",
  "tassel-skills": "Preview the starter skill pack; '/tassel-skills install' downloads it",
  "tassel-export": "Export the AI-usage report: md (default), docx, or both",
}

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

  if (name === "tassel-skills") {
    const home = skillsDir ?? skillsHome()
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
    const who = author ?? gitUser(dir)
    const written = await writeReports(dir, inSession, "both", `${s.name}${who ? "-" + slug(who) : ""}`, { project: path.basename(dir), author: who, generatedAt: now, session: s.name })
    return `Session "${s.name}" finished: ${inSession.filter((r) => r.role === "user").length} prompt(s) recorded. Report:\n${written.join("\n")}`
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
    const who = author ?? gitUser(dir)
    const base = `ai-usage-${slug(who || path.basename(dir))}-${new Date(now).toISOString().slice(0, 10)}`
    const written = await writeReports(dir, records, format, base, { project: path.basename(dir), author: who, generatedAt: now })
    const note = extra.length ? ` (${extra.length} message(s) recovered from OpenCode's history for this project)` : ""
    return `Exported ${records.length} message(s)${note}:\n${written.join("\n")}`
  }
  return `Unknown Tassel command: ${name}`
}
