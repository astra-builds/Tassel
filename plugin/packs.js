// Optional skill packs: downloaded from a pinned commit of a public repo, never "latest".
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const MANIFEST_PATH = fileURLToPath(new URL("../skills.json", import.meta.url))

export function skillsHome() {
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "tassel", "skills")
}
export async function readManifest(file = MANIFEST_PATH) { return JSON.parse(await fs.readFile(file, "utf8")) }

const exists = (p) => fs.access(p).then(() => true, () => false)
const validName = (n) => /^[a-z0-9][a-z0-9-]*$/.test(n)
const validPath = (p) => typeof p === "string" && p && !path.isAbsolute(p) && !p.split("/").includes("..")

/** Names of pack skills not yet present in `home`. */
export async function missingSkills(manifest, home) {
  const out = []
  for (const src of manifest.sources) for (const s of src.skills) if (!(await exists(path.join(home, s.name, "SKILL.md")))) out.push(s.name)
  return out
}

/** Plain-language preview. Reads nothing from the network and writes nothing. */
export async function planPack(manifest, home, bundled = []) {
  const lines = ["Already built into Tassel (always on): " + bundled.join(", ") + ".", ""]
  for (const src of manifest.sources) {
    lines.push(`To install from ${src.repo} (${src.license}, pinned to commit ${src.commit.slice(0, 7)}):`)
    for (const s of src.skills) {
      const have = (await exists(path.join(home, s.name, "SKILL.md"))) ? " [installed]" : ""
      lines.push(`  - ${s.name}: ${s.about ?? ""}${s.scripts ? " (includes scripts the AI may run)" : ""}${have}`)
    }
  }
  lines.push("", `They are saved in ${home}. Run /tassel-skills install to download them.`)
  return lines.join("\n")
}

/** Download the pinned commit and copy each listed skill folder into `home`. */
export async function installPack(manifest, home) {
  const installed = [], skipped = []
  await fs.mkdir(home, { recursive: true })
  for (const src of manifest.sources) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tassel-pack-"))
    try {
      const git = (...a) => execFileSync("git", a, { cwd: tmp, stdio: "pipe", encoding: "utf8" })
      git("init", "-q"); git("fetch", "-q", "--depth", "1", src.repo, src.commit); git("checkout", "-q", "FETCH_HEAD")
      for (const s of src.skills) {
        const from = path.join(tmp, s.path ?? "")
        if (!validName(s.name) || !validPath(s.path) || !(await exists(path.join(from, "SKILL.md")))) { skipped.push(s.name); continue }
        const to = path.join(home, s.name)
        await fs.rm(to, { recursive: true, force: true })
        await fs.cp(from, to, { recursive: true })
        installed.push(s.name)
      }
    } finally { await fs.rm(tmp, { recursive: true, force: true }) }
  }
  return { installed, skipped }
}
