import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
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

const packManifest = (url, sha) => ({ sources: [{ id: "up", repo: url, commit: sha, license: "MIT", skills: [{ name: "tdd", path: "skills/eng/tdd", about: "test first" }] }] })
async function localUpstream() {
  const { execFileSync } = await import("node:child_process")
  const up = await tmp(); const g = (...a) => execFileSync("git", a, { cwd: up, encoding: "utf8" }).trim()
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t")
  await fs.mkdir(path.join(up, "skills/eng/tdd"), { recursive: true })
  await fs.writeFile(path.join(up, "skills/eng/tdd/SKILL.md"), "---\nname: tdd\ndescription: test first development helper for building features\n---\n\n# TDD\n")
  g("add", "."); g("commit", "-qm", "i")
  return packManifest(pathToFileURL(up).href, g("rev-parse", "HEAD"))
}

test("setup-tassel prepares the project, installs the pack once, and is safe to repeat", async () => {
  const d = await tmp(); const home = path.join(await tmp(), "skills"); const manifest = await localUpstream()
  let reloads = 0
  const o = { ...opts, manifest, skillsDir: home, onSkillsInstalled: async () => { reloads++ } }
  const first = await runCommand(d, "setup-tassel", "", o)
  assert.match(first, /tdd/); assert.match(first, /recording/i); assert.match(first, /deploy/i)
  assert.match(await fs.readFile(path.join(d, ".gitignore"), "utf8"), /\.tassel\//)
  await fs.access(path.join(d, ".tassel/README.txt")); await fs.access(path.join(home, "tdd/SKILL.md"))
  assert.equal(reloads, 1)
  await runCommand(d, "setup-tassel", "", o) // second run: nothing left to download
  assert.equal(reloads, 1)
})
test("setup-tassel with a name also starts that work session", async () => {
  const d = await tmp(); const home = path.join(await tmp(), "skills"); const manifest = await localUpstream()
  const msg = await runCommand(d, "setup-tassel", "Login Page", { ...opts, manifest, skillsDir: home })
  assert.match(msg, /login-page/)
  assert.equal((await (await import("../plugin/store.js")).getState(d)).active.name, "login-page")
})
test("setup-tassel still sets up recording when the download fails", async () => {
  const d = await tmp(); const home = path.join(await tmp(), "skills")
  const manifest = packManifest("file:///nonexistent", "a".repeat(40))
  const msg = await runCommand(d, "setup-tassel", "", { ...opts, manifest, skillsDir: home })
  assert.match(msg, /could not download/i); assert.match(msg, /recording/i)
  await fs.access(path.join(d, ".tassel/README.txt"))
})

test("tassel-info stores details (quoted values ok), shows them, rejects unknown fields", async () => {
  const d = await tmp()
  assert.match(await runCommand(d, "tassel-info", "", opts), /name=/)
  const set = await runCommand(d, "tassel-info", 'name="Ada Lovelace" course=CS101 assignment=\'Project 2\' id=S1', opts)
  assert.match(set, /Ada Lovelace/)
  const { getConfig } = await import("../plugin/store.js")
  assert.deepEqual(await getConfig(d), { name: "Ada Lovelace", course: "CS101", assignment: "Project 2", id: "S1" })
  assert.match(await runCommand(d, "tassel-info", "colour=red", opts), /Unknown field/)
})
test("export cover uses saved details (saved name beats git name)", async () => {
  const d = await tmp(); await seed(d)
  await runCommand(d, "tassel-info", 'name="Grace H" course=CS101', {})
  await runCommand(d, "tassel-export", "md", { dbPath: "/nonexistent.db", now: Date.UTC(2026, 11, 24) })
  const f = (await fs.readdir(path.join(d, "tassel-report"))).find((x) => x.endsWith(".md"))
  const md = await fs.readFile(path.join(d, "tassel-report", f), "utf8")
  assert.ok(md.includes("Grace H") && md.includes("CS101")); assert.match(f, /grace-h/)
})
test("tassel-help lists commands and suggests the next step from the project's state", async () => {
  const d = await tmp(); const home = path.join(await tmp(), "skills")
  const manifest = { sources: [{ id: "x", repo: "r", commit: "a".repeat(40), license: "MIT", skills: [{ name: "tdd", path: "p" }] }] }
  const o = { ...opts, manifest, skillsDir: home }
  const first = await runCommand(d, "tassel-help", "", o)
  for (const c of ["/setup-tassel", "/tassel-start", "/tassel-stop", "/tassel-export", "/tassel-info", "/tassel-pause"]) assert.ok(first.includes(c), c)
  assert.match(first, /Next: .*\/setup-tassel/s)
  await fs.mkdir(path.join(home, "tdd"), { recursive: true }); await fs.writeFile(path.join(home, "tdd/SKILL.md"), "x")
  assert.match(await runCommand(d, "tassel-help", "", o), /Next: .*\/tassel-info/s)
  await runCommand(d, "tassel-info", "name=Ada course=C assignment=A", o)
  assert.match(await runCommand(d, "tassel-help", "", o), /Next: .*\/tassel-start/s)
  await runCommand(d, "tassel-start", "x", o)
  assert.match(await runCommand(d, "tassel-help", "", o), /Next: .*\/tassel-stop/s)
})
test("export warns when the AI still seems to be replying", async () => {
  const d = await tmp(); await seed(d)
  const { DatabaseSync } = await import("node:sqlite")
  const dbPath = path.join(await tmp(), "o.db"); const db = new DatabaseSync(dbPath)
  db.exec("create table session_v2 (id text primary key, directory text not null, parent_id text); create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, data text); create table session_part (message_id text, session_id text, ordinal integer, type text, data text);")
  db.prepare("insert into session_v2 values ('s',?,null)").run(d)
  db.prepare("insert into session_message values ('m','s','assistant',1,?,'{}')").run(Date.UTC(2026, 11, 24) - 5000)
  db.close()
  assert.match(await runCommand(d, "tassel-export", "md", { dbPath, now: Date.UTC(2026, 11, 24), author: "Ada" }), /still seems to be replying/i)
})
