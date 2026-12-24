import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { runCommand } from "../plugin/commands.js"
import { appendRecord, isPaused, readSessions } from "../plugin/store.js"

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "tassel-"))
const opts = { dbPath: "/nonexistent.db", now: Date.UTC(2026, 11, 24), author: "Ada" }
const seed = async (d) => {
  await appendRecord(d, { id: "u", ts: 1000, sessionID: "s", role: "user", text: "hello" })
  await appendRecord(d, { id: "a", ts: 2000, sessionID: "s", role: "assistant", text: "hi", model: "m", provider: "p", tokens: { input: 1, output: 2, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0 })
}

test("pause/resume toggle recording and say so", async () => {
  const d = await tmp()
  assert.match(await runCommand(d, "tassel-pause", "", opts), /paused/i)
  assert.equal(await isPaused(d), true)
  assert.match(await runCommand(d, "tassel-resume", "", opts), /resumed|recording/i)
  assert.equal(await isPaused(d), false)
})
test("status reports local-only, counts, and paused state", async () => {
  const d = await tmp(); await seed(d)
  const s = await runCommand(d, "tassel-status", "", opts)
  assert.match(s, /local/i); assert.match(s, /1 prompt/); assert.match(s, /recording/i)
})
test("export writes markdown and docx into tassel-report/ and reports the paths", async () => {
  const d = await tmp(); await seed(d)
  const msg = await runCommand(d, "tassel-export", "both", opts)
  const files = await fs.readdir(path.join(d, "tassel-report"))
  assert.ok(files.some((f) => f.endsWith(".md")) && files.some((f) => f.endsWith(".docx")))
  assert.match(msg, /tassel-report/)
  const md = await fs.readFile(path.join(d, "tassel-report", files.find((f) => f.endsWith(".md"))), "utf8")
  assert.ok(md.includes("hello") && md.includes("Ada"))
})
test("export defaults to markdown only and rejects unknown formats without writing", async () => {
  const d = await tmp(); await seed(d)
  await runCommand(d, "tassel-export", "", opts)
  assert.deepEqual((await fs.readdir(path.join(d, "tassel-report"))).filter((f) => f.endsWith(".docx")), [])
  const d2 = await tmp(); await seed(d2)
  assert.match(await runCommand(d2, "tassel-export", "pdf", opts), /md|docx|both/)
  await assert.rejects(fs.access(path.join(d2, "tassel-report")))
})
test("export while paused still works, and does not modify the log", async () => {
  const d = await tmp(); await seed(d); await runCommand(d, "tassel-pause", "", opts)
  await runCommand(d, "tassel-export", "md", opts)
  assert.equal((await readSessions(d)).length, 2)
})

test("start/stop: report is named after the session and holds only that session's messages", async () => {
  const d = await tmp()
  await appendRecord(d, { id: "old", ts: 500, sessionID: "s0", role: "user", text: "BEFORE-SESSION" })
  assert.match(await runCommand(d, "tassel-start", "Login Page", { ...opts, now: 1000 }), /login-page/)
  await appendRecord(d, { id: "in", ts: 2000, sessionID: "s1", role: "user", text: "INSIDE-SESSION" })
  await appendRecord(d, { id: "late", ts: 9000, sessionID: "s2", role: "user", text: "AFTER-SESSION" })
  const msg = await runCommand(d, "tassel-stop", "", { ...opts, now: 5000 })
  const files = await fs.readdir(path.join(d, "tassel-report"))
  assert.ok(files.includes("login-page-ada.md") && files.includes("login-page-ada.docx"), files.join())
  assert.match(msg, /login-page/)
  const md = await fs.readFile(path.join(d, "tassel-report/login-page-ada.md"), "utf8")
  assert.ok(md.includes("INSIDE-SESSION") && md.includes('session "login-page"'))
  assert.ok(!md.includes("BEFORE-SESSION") && !md.includes("AFTER-SESSION"))
})
test("start resumes a paused project; double start and stop-without-start are explained", async () => {
  const d = await tmp()
  assert.match(await runCommand(d, "tassel-stop", "", opts), /no session/i)
  await runCommand(d, "tassel-pause", "", opts)
  await runCommand(d, "tassel-start", "x", opts)
  assert.equal(await isPaused(d), false)
  assert.match(await runCommand(d, "tassel-start", "y", opts), /already/i)
})
test("start without a name picks a dated default", async () => {
  const d = await tmp()
  assert.match(await runCommand(d, "tassel-start", "", { ...opts, now: Date.UTC(2026, 11, 24, 9, 5) }), /session-20261224-0905/)
})
test("tassel-skills previews by default and installs only on 'install'", async () => {
  const d = await tmp(); const home = path.join(await tmp(), "skills")
  const manifest = { sources: [{ id: "x", repo: "file:///nonexistent", commit: "a".repeat(40), license: "MIT", skills: [{ name: "tdd", path: "p", about: "test first" }] }] }
  const preview = await runCommand(d, "tassel-skills", "", { ...opts, manifest, skillsDir: home })
  assert.match(preview, /tdd/); assert.match(preview, /tassel-skills install/)
  await assert.rejects(fs.access(home))
  const failed = await runCommand(d, "tassel-skills", "install", { ...opts, manifest, skillsDir: home })
  assert.match(failed, /could not|failed/i)
})
