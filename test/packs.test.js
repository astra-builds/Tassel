import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { installPack, planPack } from "../plugin/packs.js"

const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim()
async function upstream() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-up-"))
  git(d, "init", "-q"); git(d, "config", "user.email", "t@t"); git(d, "config", "user.name", "t")
  await fs.mkdir(path.join(d, "skills/eng/tdd"), { recursive: true })
  await fs.writeFile(path.join(d, "skills/eng/tdd/SKILL.md"), "---\nname: tdd\ndescription: test first development helper for building features\n---\n\n# TDD\n")
  await fs.writeFile(path.join(d, "skills/eng/tdd/extra.md"), "more")
  await fs.mkdir(path.join(d, "skills/eng/nope"), { recursive: true })
  await fs.writeFile(path.join(d, "skills/eng/nope/README.md"), "no skill file")
  git(d, "add", "."); git(d, "commit", "-qm", "init")
  return { url: pathToFileURL(d).href, sha: git(d, "rev-parse", "HEAD") }
}
const manifest = (u, skills) => ({ sources: [{ id: "up", repo: u.url, commit: u.sha, license: "MIT", skills }] })

test("plan lists what would be downloaded without touching disk", async () => {
  const u = await upstream()
  const home = path.join(os.tmpdir(), "tassel-nohome-" + Date.now())
  const text = await planPack(manifest(u, [{ name: "tdd", path: "skills/eng/tdd" }]), home, ["frontend-design"])
  assert.match(text, /tdd/); assert.match(text, new RegExp(u.sha.slice(0, 7))); assert.match(text, /frontend-design/)
  await assert.rejects(fs.access(home))
})
test("install copies the pinned skill folder and reports it", async () => {
  const u = await upstream(); const home = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-home-"))
  const r = await installPack(manifest(u, [{ name: "tdd", path: "skills/eng/tdd" }]), home)
  assert.deepEqual(r.installed, ["tdd"])
  assert.match(await fs.readFile(path.join(home, "tdd/SKILL.md"), "utf8"), /^---/)
  assert.equal(await fs.readFile(path.join(home, "tdd/extra.md"), "utf8"), "more")
})
test("a folder without SKILL.md, or a path escaping the repo, is refused", async () => {
  const u = await upstream(); const home = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-home-"))
  const r = await installPack(manifest(u, [{ name: "nope", path: "skills/eng/nope" }, { name: "evil", path: "../../etc" }, { name: "../bad", path: "skills/eng/tdd" }]), home)
  assert.deepEqual(r.installed, [])
  assert.equal(r.skipped.length, 3)
})
test("a bad commit fails cleanly and installs nothing", async () => {
  const u = await upstream(); const home = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-home-"))
  const m = manifest(u, [{ name: "tdd", path: "skills/eng/tdd" }]); m.sources[0].commit = "0".repeat(40)
  await assert.rejects(installPack(m, home))
  assert.deepEqual(await fs.readdir(home), [])
})
