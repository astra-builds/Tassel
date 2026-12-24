// Turns stored records into a Markdown or Word report. Pure functions, no I/O.
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx"

const stamp = (ts) => (Number.isFinite(ts) ? new Date(ts).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "unknown time")
const modelName = (r) => (r.model ? `${r.provider ? r.provider + "/" : ""}${r.model}` : "unknown model")
const NO_TEXT = "(No text reply: the AI ran tools or edited files in this step.)"
const n = (x) => Number(x).toLocaleString("en-US")

export function buildReport(records, { project = "project", author = "", studentId = "", course = "", assignment = "", generatedAt = Date.now(), session = "" } = {}) {
  const totals = { prompts: 0, responses: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, withoutTokenData: 0, models: [] }
  const bySession = new Map()
  for (const r of [...records].sort((a, b) => a.ts - b.ts)) {
    if (!bySession.has(r.sessionID)) bySession.set(r.sessionID, { id: r.sessionID, started: r.ts, turns: [] })
    const s = bySession.get(r.sessionID)
    if (r.role === "user") {
      totals.prompts++
      s.turns.push({ prompt: r, responses: [] })
      continue
    }
    totals.responses++
    if (r.model && !totals.models.includes(modelName(r))) totals.models.push(modelName(r))
    if (r.tokens) {
      totals.tokens.input += r.tokens.input ?? 0
      totals.tokens.output += r.tokens.output ?? 0
      totals.tokens.reasoning += r.tokens.reasoning ?? 0
      totals.tokens.cacheRead += r.tokens.cache?.read ?? 0
      totals.tokens.cacheWrite += r.tokens.cache?.write ?? 0
    } else totals.withoutTokenData++
    if (!s.turns.length) s.turns.push({ prompt: null, responses: [] })
    s.turns[s.turns.length - 1].responses.push(r.text ? r : { ...r, text: NO_TEXT })
  }
  return { project, author, studentId, course, assignment, generatedAt, session, totals, sessions: [...bySession.values()] }
}

function summaryLines(r) {
  const t = r.totals
  const anyTokens = t.responses > t.withoutTokenData
  return [
    ["Prompts", n(t.prompts)],
    ["Responses", n(t.responses)],
    ["Models", t.models.join(", ") || "n/a"],
    ["Input tokens", anyTokens ? n(t.tokens.input) : "n/a"],
    ["Output tokens", anyTokens ? n(t.tokens.output) : "n/a"],
    ["Reasoning tokens", anyTokens ? n(t.tokens.reasoning) : "n/a"],
    ["Cache read / write tokens", anyTokens ? `${n(t.tokens.cacheRead)} / ${n(t.tokens.cacheWrite)}` : "n/a"],
    ...(t.withoutTokenData && anyTokens ? [["Responses without token data", n(t.withoutTokenData)]] : []),
  ]
}
const tokenNote = (x) => (x.tokens ? `${n(x.tokens.input)} in / ${n(x.tokens.output)} out tokens` : "tokens n/a")
const header = (r) => {
  const who = [r.author && `Student: ${r.author}${r.studentId ? ` (ID ${r.studentId})` : ""}`, r.course && `Course: ${r.course}`, r.assignment && `Assignment: ${r.assignment}`].filter(Boolean).join(" · ")
  return [
    `AI Usage Report: ${r.project}${r.session ? ` · session "${r.session}"` : ""}`,
    ...(who ? [who] : []),
    `Generated ${stamp(r.generatedAt)} from local Tassel logs (prompts and replies as recorded; likely secrets masked).`,
    'How to read this report: each Prompt is what the student typed. Each Response is the AI\'s reply with the model and the token counts the provider reported ("n/a" means not reported). This is a record of AI use, not an evaluation.',
  ]
}

export function toMarkdown(records, opts) {
  const r = buildReport(records, opts)
  const [title, ...intro] = header(r)
  const out = [`# ${title}`, "", ...intro.flatMap((l) => [l, ""])]
  if (!r.sessions.length) return [...out, "No AI usage was recorded for this project.", ""].join("\n")
  out.push("## Summary", "", "| | |", "|---|---|", ...summaryLines(r).map(([k, v]) => `| ${k} | ${v} |`), "")
  r.sessions.forEach((s, i) => {
    out.push(`## Session ${i + 1} · ${stamp(s.started)}`, "")
    for (const t of s.turns) {
      if (t.prompt) out.push(`### Prompt · ${stamp(t.prompt.ts)}`, "", ...t.prompt.text.split("\n").map((l) => `> ${l}`), "")
      for (const a of t.responses) out.push(`### Response · ${modelName(a)} · ${stamp(a.ts)} · ${tokenNote(a)}`, "", a.text, "")
    }
  })
  return out.join("\n")
}

export async function toDocx(records, opts) {
  const r = buildReport(records, opts)
  const [title, ...intro] = header(r)
  const para = (text, extra = {}) => new Paragraph({ children: [new TextRun(text)], ...extra })
  const lines = (text) => text.split("\n").map((l) => new Paragraph({ children: [new TextRun(l)] }))
  const heading = (text, level) => new Paragraph({ text, heading: level })
  const body = [heading(title, HeadingLevel.TITLE), ...intro.map((l) => para(l))]
  if (!r.sessions.length) body.push(para("No AI usage was recorded for this project."))
  else {
    body.push(heading("Summary", HeadingLevel.HEADING_1), ...summaryLines(r).map(([k, v]) => new Paragraph({ children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] })))
    r.sessions.forEach((s, i) => {
      body.push(heading(`Session ${i + 1} · ${stamp(s.started)}`, HeadingLevel.HEADING_1))
      for (const t of s.turns) {
        if (t.prompt) body.push(heading(`Prompt · ${stamp(t.prompt.ts)}`, HeadingLevel.HEADING_3), ...lines(t.prompt.text))
        for (const a of t.responses) body.push(heading(`Response · ${modelName(a)} · ${stamp(a.ts)} · ${tokenNote(a)}`, HeadingLevel.HEADING_3), ...lines(a.text))
      }
    })
  }
  return Packer.toBuffer(new Document({ sections: [{ children: body }] }))
}
