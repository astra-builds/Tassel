import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createCapture } from "../plugin/capture.js"
import { readSessions, setPaused } from "../plugin/store.js"

const events = JSON.parse(await fs.readFile(new URL("./fixtures/pong-session.json", import.meta.url), "utf8"))
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "tassel-"))
const replay = async (dir, evs = events) => {
  const handle = createCapture({ fallbackDir: dir })
  for (const e of evs) await handle({ ...e, location: { directory: dir } })
}

test("a real session yields one user and one assistant record with model and tokens", async () => {
  const d = await tmp()
  await replay(d)
  const recs = await readSessions(d)
  assert.deepEqual(recs.map((r) => r.role), ["user", "assistant"])
  assert.equal(recs[0].text, "Reply with exactly the word: pong")
  assert.equal(recs[1].text, "pong")
  assert.equal(recs[1].model, "nemotron-3.5-lightning-free")
  assert.equal(recs[1].provider, "opencode")
  assert.deepEqual(recs[1].tokens, { input: 25126, output: 4, reasoning: 58, cache: { read: 0, write: 0 } })
})
test("replaying the same events twice does not duplicate records", async () => {
  const d = await tmp()
  await replay(d); await replay(d)
  assert.equal((await readSessions(d)).length, 2)
})
test("nothing is written while paused; the .tassel notice and gitignore exist after logging", async () => {
  const d = await tmp()
  await setPaused(d, true)
  await replay(d)
  assert.equal((await readSessions(d)).length, 0)
  const d2 = await tmp()
  await replay(d2)
  assert.match(await fs.readFile(path.join(d2, ".gitignore"), "utf8"), /\.tassel\//)
  assert.match(await fs.readFile(path.join(d2, ".tassel/README.txt"), "utf8"), /nothing is uploaded/)
})
test("multi-step turns sum tokens and join text; missing tokens stay null", async () => {
  const d = await tmp()
  const mk = (type, data) => ({ type, created: 5, data: { sessionID: "s", assistantMessageID: "m", ...data } })
  await replay(d, [
    mk("session.step.started", { agent: "build", model: { id: "x", providerID: "p" } }),
    mk("session.step.ended", { tokens: { input: 10, output: 2, reasoning: 0, cache: { read: 1, write: 0 } }, cost: 0.5 }),
    mk("session.text.ended", { ordinal: 0, text: "one" }),
    mk("session.step.started", { agent: "build", model: { id: "x", providerID: "p" } }),
    mk("session.step.ended", { tokens: { input: 5, output: 3, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0.25 }),
    mk("session.text.ended", { ordinal: 1, text: "two" }),
    mk("session.execution.succeeded", {}),
    { type: "session.step.started", created: 9, data: { sessionID: "s", assistantMessageID: "n", model: { id: "y", providerID: "p" } } },
    { type: "session.text.ended", created: 9, data: { sessionID: "s", assistantMessageID: "n", ordinal: 0, text: "no usage" } },
    { type: "session.execution.interrupted", created: 10, data: { sessionID: "s" } },
  ])
  const [a, b] = await readSessions(d)
  assert.equal(a.text, "one\n\ntwo")
  assert.deepEqual(a.tokens, { input: 15, output: 5, reasoning: 0, cache: { read: 1, write: 0 } })
  assert.equal(a.cost, 0.75)
  assert.equal(b.tokens, null)
  assert.equal(b.outcome, "interrupted")
})

test("the model reply to a Tassel command notice is not logged, later turns are", async () => {
  const d = await tmp()
  const ev = (type, created, data) => ({ type, created, data: { sessionID: "s", ...data } })
  const turn = (id, text, t) => [
    ev("session.step.started", t, { assistantMessageID: id, model: { id: "m", providerID: "p" } }),
    ev("session.text.ended", t + 1, { assistantMessageID: id, ordinal: 0, text }),
    ev("session.step.ended", t + 2, { assistantMessageID: id, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0 }),
  ]
  await replay(d, [
    ev("session.inbox.enqueued", 10, { inboxID: "n1", item: { type: "synthetic", payload: { text: "Tassel result", metadata: { tassel: true } } } }),
    ...turn("relay", "Exported 3 messages", 11),
    ev("session.inbox.enqueued", 20, { inboxID: "u1", item: { type: "user", payload: { text: "real prompt" } } }),
    ...turn("real", "real answer", 21),
    ev("session.execution.succeeded", 30, {}),
  ])
  const recs = await readSessions(d)
  assert.deepEqual(recs.map((r) => r.id), ["u1", "real"])
})
