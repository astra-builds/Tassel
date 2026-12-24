import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { appendRecord, readSessions, ensureGitignore, isPaused, setPaused } from "../plugin/store.js"

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "tassel-"))
const rec = (o = {}) => ({ id: "m1", ts: 1000, sessionID: "ses_1", role: "user", text: "hi", ...o })

test("append is idempotent per record id and read returns ts order", async () => {
  const d = await tmp()
  await appendRecord(d, rec({ id: "b", ts: 2000 }))
  await appendRecord(d, rec({ id: "a", ts: 1000 }))
  await appendRecord(d, rec({ id: "a", ts: 1000 }))
  const all = await readSessions(d)
  assert.deepEqual(all.map((r) => r.id), ["a", "b"])
})
test("redacts secrets before writing to disk", async () => {
  const d = await tmp()
  await appendRecord(d, rec({ text: "key is sk-abcdefghijklmnopqrstuvwx" }))
  const raw = (await fs.readdir(path.join(d, ".tassel/sessions"))).map((f) => f)
  const body = await fs.readFile(path.join(d, ".tassel/sessions", raw[0]), "utf8")
  assert.ok(!body.includes("sk-abcdefghijkl"))
  assert.ok(body.includes("[REDACTED]"))
})
test("ensureGitignore adds .tassel/ once and keeps existing content", async () => {
  const d = await tmp()
  await fs.writeFile(path.join(d, ".gitignore"), "node_modules")
  await ensureGitignore(d)
  await ensureGitignore(d)
  const g = await fs.readFile(path.join(d, ".gitignore"), "utf8")
  assert.equal(g, "node_modules\n.tassel/\n")
})
test("pause state persists and defaults to false", async () => {
  const d = await tmp()
  assert.equal(await isPaused(d), false)
  await setPaused(d, true)
  assert.equal(await isPaused(d), true)
  await setPaused(d, false)
  assert.equal(await isPaused(d), false)
})
test("readSessions on a project with no logs returns []", async () => {
  assert.deepEqual(await readSessions(await tmp()), [])
})

test("concurrent appends of the same record id store it once", async () => {
  const d = await tmp()
  await Promise.all(Array.from({ length: 5 }, () => appendRecord(d, rec({ id: "dup" }))))
  assert.equal((await readSessions(d)).length, 1)
})
test("readSessions ignores duplicate ids already on disk", async () => {
  const d = await tmp()
  await appendRecord(d, rec({ id: "x" }))
  const dir = path.join(d, ".tassel/sessions")
  const [f] = await fs.readdir(dir)
  await fs.appendFile(path.join(dir, f), JSON.stringify(rec({ id: "x" })) + "\n")
  assert.equal((await readSessions(d)).length, 1)
})

import { getConfig, setConfig } from "../plugin/store.js"
test("student details persist and merge; empty values clear a field", async () => {
  const d = await tmp()
  assert.deepEqual(await getConfig(d), {})
  await setConfig(d, { name: "Ada", course: "CS101" })
  await setConfig(d, { assignment: "Project 2", course: "" })
  assert.deepEqual(await getConfig(d), { name: "Ada", assignment: "Project 2" })
})
