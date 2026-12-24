// The /tassel-* commands as plain functions: (projectDir, name, arg) -> message for the student.
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { toDocx, toMarkdown } from "./export.js"
import { missingFrom, recoverRecords } from "./recover.js"
import { isPaused, readSessions, setPaused } from "./store.js"

export const COMMANDS = {
  "tassel-status": "Show what Tassel is recording for this project",
  "tassel-pause": "Pause AI-usage recording for this project",
  "tassel-resume": "Resume AI-usage recording for this project",
  "tassel-export": "Export the AI-usage report: md (default), docx, or both",
}

const gitUser = (dir) => { try { return execFileSync("git", ["config", "user.name"], { cwd: dir, encoding: "utf8" }).trim() } catch { return "" } }
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

export async function runCommand(dir, name, arg = "", { dbPath, now = Date.now(), author } = {}) {
  if (name === "tassel-pause") { await setPaused(dir, true); return "Tassel is paused: nothing new will be recorded until /tassel-resume. Existing logs are untouched." }
  if (name === "tassel-resume") { await setPaused(dir, false); return "Tassel is recording again." }

  const logged = await readSessions(dir)
  if (name === "tassel-status") {
    const prompts = logged.filter((r) => r.role === "user").length
    const state = (await isPaused(dir)) ? "PAUSED" : "recording"
    return `Tassel is ${state}. ${prompts} prompt(s) and ${logged.length - prompts} response(s) logged locally in ${path.join(dir, ".tassel")} (git-ignored, never uploaded). Export with /tassel-export.`
  }

  if (name === "tassel-export") {
    const format = (arg.trim().toLowerCase() || "md")
    if (!["md", "docx", "both"].includes(format)) return "Unknown format. Use /tassel-export md, docx, or both."
    const recovered = await recoverRecords(dir, dbPath ? { dbPath } : undefined).catch(() => [])
    const extra = missingFrom(logged, recovered)
    const records = [...logged, ...extra]
    const who = author ?? gitUser(dir)
    const opts = { project: path.basename(dir), author: who, generatedAt: now }
    const outDir = path.join(dir, "tassel-report")
    await fs.mkdir(outDir, { recursive: true })
    const base = `ai-usage-${slug(who || path.basename(dir))}-${new Date(now).toISOString().slice(0, 10)}`
    const written = []
    if (format !== "docx") { const f = path.join(outDir, `${base}.md`); await fs.writeFile(f, toMarkdown(records, opts)); written.push(f) }
    if (format !== "md") { const f = path.join(outDir, `${base}.docx`); await fs.writeFile(f, await toDocx(records, opts)); written.push(f) }
    const note = extra.length ? ` (${extra.length} message(s) recovered from OpenCode's history for this project)` : ""
    return `Exported ${records.length} message(s)${note}:\n${written.join("\n")}`
  }
  return `Unknown Tassel command: ${name}`
}
