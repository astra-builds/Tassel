import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { appendRecord, endSession, getState, isPaused, setPaused, startSession } from "../plugin/store.js"

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "tassel-"))

test("start then end records a named work session with its time range", async () => {
  const d = await tmp()
  const s = await startSession(d, "login-page", 1000)
  assert.deepEqual(s, { name: "login-page", start: 1000, end: null })
  assert.equal((await getState(d)).active.name, "login-page")
  const ended = await endSession(d, 5000)
  assert.deepEqual(ended, { name: "login-page", start: 1000, end: 5000 })
  const st = await getState(d)
  assert.equal(st.active, null)
  assert.deepEqual(st.sessions, [ended])
})
test("starting while a session is active, or ending with none, is refused", async () => {
  const d = await tmp()
  assert.equal(await endSession(d, 1), null)
  await startSession(d, "a", 1)
  assert.equal(await startSession(d, "b", 2), null)
})
test("session names are made filename-safe; same name twice gets a suffix", async () => {
  const d = await tmp()
  assert.equal((await startSession(d, "My Cool/Session!!", 1)).name, "my-cool-session")
  await endSession(d, 2)
  assert.equal((await startSession(d, "my-cool-session", 3)).name, "my-cool-session-2")
})
test("pausing does not erase session state", async () => {
  const d = await tmp()
  await startSession(d, "x", 1)
  await setPaused(d, true)
  assert.equal(await isPaused(d), true)
  assert.equal((await getState(d)).active.name, "x")
})
