import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { buildReport, toMarkdown, toDocx } from "../plugin/export.js"

const T = Date.UTC(2026, 11, 24, 10, 0, 0)
const tok = (i, o) => ({ input: i, output: o, reasoning: 0, cache: { read: 0, write: 0 } })
const records = [
  { id: "u1", ts: T, sessionID: "s1", role: "user", text: "Write a sort function" },
  { id: "a1", ts: T + 1000, sessionID: "s1", role: "assistant", text: "", model: "m1", provider: "p1", tokens: tok(100, 10), cost: 0.5 },
  { id: "a2", ts: T + 2000, sessionID: "s1", role: "assistant", text: "Here is `sort()`", model: "m1", provider: "p1", tokens: tok(50, 20), cost: 0.25 },
  { id: "u2", ts: T + 60000, sessionID: "s1", role: "user", text: "Add tests" },
  { id: "a3", ts: T + 61000, sessionID: "s1", role: "assistant", text: "Done", model: "m2", provider: "p2", tokens: null, cost: null },
]
const opts = { project: "my-project", author: "Ada", generatedAt: T + 99000 }

test("report totals: counts, token sums, models; null tokens are not counted as zero", () => {
  const r = buildReport(records, opts)
  assert.equal(r.totals.prompts, 2)
  assert.equal(r.totals.responses, 3)
  assert.deepEqual(r.totals.tokens, { input: 150, output: 30, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
  assert.equal(r.totals.withoutTokenData, 1)
  assert.deepEqual(r.totals.models, ["p1/m1", "p2/m2"])
  assert.equal(r.sessions[0].turns.length, 2)
})
test("markdown has prompts, replies, model, timestamps, tokens, and n/a for missing usage", () => {
  const md = toMarkdown(records, opts)
  for (const s of ["my-project", "Ada", "Write a sort function", "Here is `sort()`", "p1/m1", "2026-12-24 10:00:00 UTC", "150", "Add tests"]) assert.ok(md.includes(s), s)
  assert.match(md, /n\/a/)
})
test("markdown with no records still renders a valid report", () => {
  assert.match(toMarkdown([], opts), /No AI usage was recorded/)
})
test("docx is a valid zip whose document.xml contains the prompt text", async () => {
  const buf = await toDocx(records, opts)
  assert.equal(buf.subarray(0, 2).toString(), "PK")
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-docx-"))
  await fs.writeFile(path.join(dir, "r.docx"), buf)
  const xml = execFileSync("unzip", ["-p", path.join(dir, "r.docx"), "word/document.xml"]).toString()
  assert.ok(xml.includes("Write a sort function"))
  assert.ok(xml.includes("Here is `sort()`"))
})
test("multi-line prompts keep every line in markdown blockquote", () => {
  const md = toMarkdown([{ id: "u", ts: T, sessionID: "s", role: "user", text: "line1\nline2" }], opts)
  assert.ok(md.includes("> line1\n> line2"))
})
