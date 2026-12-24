import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { recoverRecords, missingFrom } from "../plugin/recover.js"

async function fixtureDb() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-db-"))
  const file = path.join(dir, "opencode.db")
  const db = new DatabaseSync(file)
  db.exec(`create table session_v2 (id text primary key, directory text not null, parent_id text);
    create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, data text);
    create table session_part (message_id text, session_id text, ordinal integer, type text, data text);`)
  const session = (id, directory, parent = null) => db.prepare("insert into session_v2 values (?,?,?)").run(id, directory, parent)
  let seq = 0
  const msg = (sid, id, type, data) => db.prepare("insert into session_message values (?,?,?,?,?,?)").run(id, sid, type, seq++, data.time.created, JSON.stringify(data))
  const part = (sid, mid, ordinal, type, text) => db.prepare("insert into session_part values (?,?,?,?,?)").run(mid, sid, ordinal, type, JSON.stringify({ type, text }))
  for (const [sid, directory, parent] of [["s_in", "/work/proj"], ["s_sub", "/work/proj/packages/a"], ["s_other", "/work/proj-other"], ["s_far", "/elsewhere"], ["s_agent", "/work/proj", "s_in"]]) {
    session(sid, directory, parent)
    msg(sid, `u_${sid}`, "user", { time: { created: 1000 }, text: `prompt ${sid}` })
    msg(sid, `a_${sid}`, "assistant", { time: { created: 2000 }, model: { id: "m1", providerID: "p1" }, agent: "build", cost: 0, tokens: { input: 5, output: 2, reasoning: 1, cache: { read: 0, write: 0 } }, content: [] })
    part(sid, `a_${sid}`, 0, "reasoning", "secret thoughts")
    part(sid, `a_${sid}`, 1, "text", `answer ${sid}`)
  }
  db.close()
  return file
}

test("recovers only sessions inside the project, never siblings or subagent sessions", async () => {
  const dbPath = await fixtureDb()
  const recs = await recoverRecords("/work/proj", { dbPath })
  assert.deepEqual([...new Set(recs.map((r) => r.sessionID))].sort(), ["s_in", "s_sub"])
  const a = recs.find((r) => r.id === "a_s_in")
  assert.equal(a.text, "answer s_in")
  assert.equal(a.model, "m1"); assert.equal(a.provider, "p1")
  assert.deepEqual(a.tokens, { input: 5, output: 2, reasoning: 1, cache: { read: 0, write: 0 } })
  assert.ok(!recs.some((r) => r.text.includes("secret thoughts")))
})
test("recovered text is redacted", async () => {
  const dbPath = await fixtureDb()
  const db = new DatabaseSync(dbPath)
  db.prepare("update session_part set data=? where message_id='a_s_in' and ordinal=1").run(JSON.stringify({ type: "text", text: "token ghp_abcdefghijklmnopqrstuvwxyz0123456789" }))
  db.close()
  const a = (await recoverRecords("/work/proj", { dbPath })).find((r) => r.id === "a_s_in")
  assert.equal(a.text, "token [REDACTED]")
})
test("missing database returns []", async () => {
  assert.deepEqual(await recoverRecords("/work/proj", { dbPath: "/nonexistent/x.db" }), [])
})
test("missingFrom drops recovered records already logged (assistant by id, user by session+text)", () => {
  const logged = [{ id: "a1", sessionID: "s", role: "assistant", ts: 5, text: "x" }, { id: "inbox9", sessionID: "s", role: "user", ts: 1000, text: "hello" }]
  const recovered = [
    { id: "a1", sessionID: "s", role: "assistant", ts: 5, text: "x" },
    { id: "dbuser", sessionID: "s", role: "user", ts: 1100, text: "hello" },
    { id: "a2", sessionID: "s", role: "assistant", ts: 9, text: "y" },
  ]
  assert.deepEqual(missingFrom(logged, recovered).map((r) => r.id), ["a2"])
})

test("the model reply to a Tassel command notice is not recovered; real replies around it are", async () => {
  const dbPath = await fixtureDb()
  const db = new DatabaseSync(dbPath)
  db.prepare("insert into session_v2 values ('s_r','/work/proj',null)").run()
  const msg = (seq, id, type, data) => db.prepare("insert into session_message values (?,?,?,?,?,?)").run(id, "s_r", type, seq, data.time.created, JSON.stringify(data))
  const asst = (t) => ({ time: { created: t, completed: t }, model: { id: "m", providerID: "p" }, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } }, content: [] })
  msg(1, "r_user", "user", { time: { created: 10 }, text: "real prompt" })
  msg(2, "r_a1", "assistant", asst(11))
  msg(3, "r_note", "synthetic", { time: { created: 12 }, text: "notice", metadata: { tassel: true } })
  msg(4, "r_relay", "assistant", asst(13))
  msg(5, "r_a2", "assistant", asst(14))
  db.prepare("insert into session_part values (?,?,?,?,?)").run("r_a1", "s_r", 0, "text", JSON.stringify({ type: "text", text: "answer 1" }))
  db.prepare("insert into session_part values (?,?,?,?,?)").run("r_relay", "s_r", 0, "text", JSON.stringify({ type: "text", text: "relayed notice" }))
  db.prepare("insert into session_part values (?,?,?,?,?)").run("r_a2", "s_r", 0, "text", JSON.stringify({ type: "text", text: "answer 2" }))
  db.close()
  const ids = (await recoverRecords("/work/proj", { dbPath })).filter((r) => r.sessionID === "s_r").map((r) => r.id)
  assert.deepEqual(ids, ["r_user", "r_a1", "r_a2"])
})

import { isBusy } from "../plugin/recover.js"
test("isBusy: a recent unfinished reply in this project is busy; idle, old, or other projects are not", async () => {
  const dbPath = await fixtureDb()
  const db = new DatabaseSync(dbPath)
  const add = (sid, dir, type, created, seq) => {
    db.prepare("insert or ignore into session_v2 values (?,?,null)").run(sid, dir)
    db.prepare("insert into session_message values (?,?,?,?,?,?)").run(`${sid}-${seq}`, sid, type, seq, created, JSON.stringify({ time: { created } }))
  }
  add("b_busy", "/work/busyproj", "assistant", 125_000, 900)
  add("b_idle", "/work/idleproj", "assistant", 125_000, 900); add("b_idle", "/work/idleproj", "idle", 125_500, 901)
  add("b_old", "/work/oldproj", "assistant", 1_000, 900)
  db.close()
  const now = 130_000
  assert.equal(isBusy("/work/busyproj", { dbPath, now }), true)
  assert.equal(isBusy("/work/idleproj", { dbPath, now }), false)
  assert.equal(isBusy("/work/oldproj", { dbPath, now }), false)
  assert.equal(isBusy("/work/busyproj-other", { dbPath, now }), false)
  assert.equal(isBusy("/work/proj", { dbPath: "/nonexistent.db", now }), false)
})
