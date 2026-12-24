import test from "node:test"
import assert from "node:assert/strict"
import { loadSkills } from "../plugin/skills.js"

const dir = new URL("../skills", import.meta.url).pathname

test("loads every bundled skill with name, description, path and content", async () => {
  const skills = await loadSkills(dir)
  assert.deepEqual(skills.map((s) => s.name).sort(), [
    "frontend-design", "frontend-ui-engineering", "github-branch", "github-commit",
    "github-pr-create", "github-pr-inspect", "github-push", "github-status", "vercel-deploy",
  ])
  for (const s of skills) {
    assert.ok(s.description.length > 20, s.name)
    assert.ok(s.path.endsWith(`${s.name}/SKILL.md`))
    assert.ok(s.content.startsWith("# "), s.name) // frontmatter stripped
  }
})
test("GitHub skills never allow destructive git or merging without approval", async () => {
  const text = (await loadSkills(dir)).filter((s) => s.name.startsWith("github-")).map((s) => s.content).join("\n")
  assert.match(text, /Never use `--force`/)
  assert.match(text, /Do NOT merge/)
  assert.ok(!/git push --force(?!-)/.test(text.replace(/Never[^\n]*/g, "")))
})
test("a missing skills directory yields no skills", async () => {
  assert.deepEqual(await loadSkills("/nonexistent/skills"), [])
})
