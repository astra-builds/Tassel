// Reads the bundled skills/<name>/SKILL.md files so the plugin can register them with OpenCode.
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const SKILLS_DIR = fileURLToPath(new URL("../skills", import.meta.url))

export async function loadSkills(dir = SKILLS_DIR) {
  let names
  try { names = await fs.readdir(dir) } catch { return [] }
  const out = []
  for (const name of names.sort()) {
    const file = path.join(dir, name, "SKILL.md")
    let raw
    try { raw = (await fs.readFile(file, "utf8")).replace(/\r\n/g, "\n") } catch { continue }
    const m = raw.match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/)
    if (!m) continue
    const description = m[1].match(/^description:\s*(.+)$/m)?.[1]?.trim()
    if (description) out.push({ name, description, path: file, content: m[2].trim() })
  }
  return out
}
