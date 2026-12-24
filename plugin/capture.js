// Turns OpenCode V2 events into Tassel records. See docs/api-findings.md for the event shapes.
import { appendRecord, ensureGitignore, ensureNotice, isPaused } from "./store.js"

const zero = () => ({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })
const END = new Set(["session.execution.succeeded", "session.execution.failed", "session.execution.interrupted"])

/** Returns `handle(event)`; await it to know the event was processed. */
export function createCapture({ fallbackDir, onError = () => {} }) {
  const pending = new Map() // assistantMessageID -> in-flight assistant turn
  const skipNext = new Set() // sessions whose next assistant message is a reply to a Tassel command notice
  const prepared = new Set() // directories whose .gitignore/notice are already handled
  const dirOf = (e) => e.location?.directory ?? fallbackDir

  async function write(dir, record) {
    if (await isPaused(dir)) return
    if (!prepared.has(dir)) {
      await ensureGitignore(dir)
      await ensureNotice(dir)
      prepared.add(dir)
    }
    await appendRecord(dir, record)
  }

  async function handle(e) {
    try {
      const d = e.data ?? {}
      const dir = dirOf(e)
      if (e.type === "session.inbox.enqueued" && d.item?.type === "user") {
        await write(dir, { id: d.inboxID, ts: e.created, sessionID: d.sessionID, role: "user", text: d.item.payload?.text ?? "" })
      } else if (e.type === "session.inbox.enqueued" && d.item?.type === "synthetic" && d.item.payload?.metadata?.tassel) {
        skipNext.add(d.sessionID)
      } else if (e.type === "session.step.started") {
        const fresh = !pending.has(d.assistantMessageID)
        const t = pending.get(d.assistantMessageID) ?? { texts: [], tokens: zero(), cost: 0, hasTokens: false, skip: false }
        if (fresh && skipNext.delete(d.sessionID)) t.skip = true
        Object.assign(t, { dir, sessionID: d.sessionID, agent: d.agent, model: d.model?.id, provider: d.model?.providerID, ts: e.created })
        pending.set(d.assistantMessageID, t)
      } else if (e.type === "session.text.ended") {
        const t = pending.get(d.assistantMessageID)
        if (t) { t.texts[d.ordinal ?? t.texts.length] = d.text; t.ts = e.created }
      } else if (e.type === "session.step.ended") {
        const t = pending.get(d.assistantMessageID)
        if (t && d.tokens) {
          t.tokens.input += d.tokens.input ?? 0
          t.tokens.output += d.tokens.output ?? 0
          t.tokens.reasoning += d.tokens.reasoning ?? 0
          t.tokens.cache.read += d.tokens.cache?.read ?? 0
          t.tokens.cache.write += d.tokens.cache?.write ?? 0
          t.cost += d.cost ?? 0
          t.hasTokens = true
          t.ts = e.created
        }
      } else if (END.has(e.type)) {
        for (const [id, t] of [...pending]) {
          if (t.sessionID !== d.sessionID) continue
          pending.delete(id)
          if (t.skip) continue
          const text = t.texts.filter((x) => x != null).join("\n\n")
          if (!text && !t.hasTokens) continue
          await write(t.dir, {
            id, ts: t.ts, sessionID: t.sessionID, role: "assistant", text,
            provider: t.provider, model: t.model, agent: t.agent,
            tokens: t.hasTokens ? t.tokens : null, cost: t.hasTokens ? t.cost : null,
            outcome: e.type.split(".").pop(),
          })
        }
      }
    } catch (err) {
      onError(err) // logging must never break the student's session
    }
  }
  return handle
}
