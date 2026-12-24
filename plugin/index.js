// Tassel: local AI-usage log for course projects. Requires OpenCode with the V2 plugin API.
import { createCapture } from "./capture.js"
import { COMMANDS, runCommand } from "./commands.js"
import { sessionDirectory } from "./recover.js"
import { skillsHome } from "./packs.js"
import { loadSkills } from "./skills.js"

export default {
  id: "tassel",
  async setup(ctx) {
    const warn = (err) => console.error("[tassel]", err?.message ?? err)
    const handle = createCapture({ fallbackDir: ctx.location?.directory ?? process.cwd(), onError: warn })
    const dirs = new Map() // sessionID -> project directory, learned from events
    const abort = new AbortController()

    void (async () => {
      for await (const event of ctx.event.subscribe({ signal: abort.signal })) {
        if (event.data?.sessionID && event.location?.directory) dirs.set(event.data.sessionID, event.location.directory)
        await handle(event)
      }
    })().catch((err) => { if (!abort.signal.aborted) warn(err) })

    await ctx.command.transform((editor) => {
      for (const [name, description] of Object.entries(COMMANDS)) {
        editor.add({
          name,
          description,
          execute: async ({ sessionID, prompt }) => {
            let text
            try {
              const dir = dirs.get(sessionID) ?? sessionDirectory(sessionID) ?? ctx.location?.directory
              text = dir ? await runCommand(dir, name, prompt?.text ?? "", { onSkillsInstalled: registerSkills }) : "Tassel could not tell which project this session belongs to."
            } catch (err) { text = `Tassel command failed: ${err?.message ?? err}` }
            // OpenCode has no "print to user" call, so the model relays the result in one short reply.
            // The notice is tagged so Tassel does not log that reply as the student's AI usage.
            await ctx.session.synthetic({
              sessionID,
              description: name,
              metadata: { tassel: true },
              text: `Tassel command result. Reply to the student with exactly the text below. Do not use any tools.\n\n${text}`,
            })
          },
        })
      }
    })
    // Bundled skills are always on; downloaded pack skills (/tassel-skills install) are added too.
    const registerSkills = async () => {
      try {
        const skills = [...(await loadSkills()), ...(await loadSkills(skillsHome()))]
        await ctx.skill.transform((editor) => {
          for (const s of skills) if (!editor.get(s.name)) editor.add({ id: s.name, name: s.name, description: s.description, autoinvoke: true, path: s.path, content: s.content })
        })
      } catch (err) { warn(err) } // skills are a bonus; never stop logging because of them
    }
    await registerSkills()

    return () => abort.abort()
  },
}
