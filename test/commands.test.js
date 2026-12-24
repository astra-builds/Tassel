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
