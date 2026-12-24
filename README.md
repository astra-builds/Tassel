# Tassel

A small [OpenCode](https://opencode.ai) plugin for course projects. It quietly keeps a **local record of your AI-assisted work** (your prompts, the AI's replies, model, timestamps, token counts) so you can hand it to your professor, and it adds beginner-friendly GitHub and Vercel skills.

Tassel is for **documentation and academic-integrity disclosure**: a simple proof of work for each teammate. It does not score, rank, or monitor anyone, and nothing leaves your computer.

## Install

Requires OpenCode 2.x and Node 22.13+. Works on Linux, macOS and Windows (tested by CI on all three; `git` must be installed).

```sh
opencode plugin add github:astra-builds/Tassel
```

Or add it by hand to `opencode.jsonc` (per project, or `~/.config/opencode/opencode.jsonc` for all projects):

```jsonc
{ "plugins": ["github:astra-builds/Tassel"] }
```

Then, at the start of every new project (or any time you want to check things are set up), type this in OpenCode:

```
/setup-tassel
```

or `/setup-tassel login-page` to also start a named work session. It is safe to run again: it turns on recording, downloads the starter skills only if they are missing (from one pinned version, listed in `skills.json`), and tells you what it did.

After that you never type skill names. Just ask in plain words: "deploy to vercel", "commit my work", "open a pull request", "make this page look better". OpenCode shows the AI each skill's description and the AI picks the right one.

## What gets recorded (and where)

- Your prompts, the AI's final replies, the model/provider, timestamps, token counts and cost (when the provider reports them).
- Stored only in `<your project>/.tassel/` on your machine. **Never uploaded.** Tassel adds `.tassel/` to your `.gitignore` automatically, and writes a `.tassel/README.txt` explaining this.
- Not recorded: the model's hidden reasoning, tool output, or file contents.
- Likely secrets (API keys, tokens, `PASSWORD=...` lines, private keys) are masked before anything is written. This is best-effort; don't paste secrets into prompts.

## Commands

| Command | What it does |
|---|---|
| `/tassel-status` | Shows whether recording is on and how much is logged |
| `/tassel-pause` / `/tassel-resume` | Stop / restart recording for this project |
| `/tassel-help` | Lists the commands and tells you the next thing to do |
| `/tassel-info name="..." course=... assignment="..."` | Saves your details (`id=...` optional) for the report cover |
| `/tassel-start <name>` | Begins a named work session (e.g. `/tassel-start login-page`) |
| `/tassel-stop` | Ends the session and writes its report, named after the session, in Markdown and Word |
| `/setup-tassel [name]` | One-time project setup: recording + starter skills (+ optional session) |
| `/tassel-skills` / `/tassel-skills install` | Preview / download only the starter skill pack |
| `/tassel-export [md\|docx\|both]` | Writes the report to `tassel-report/` (Markdown by default) |

Recording is always on; `/tassel-start` and `/tassel-stop` just mark where a piece of work begins and ends, so you get one report per session.

Each command's result is shown by one short model reply; Tassel does not count that reply as your AI usage.

The report is named `ai-usage-<your git user.name>-<date>`, so teammates' reports don't collide. If something was missed live, export also fills gaps from OpenCode's own history, **only for sessions in this project folder** (never other projects).

## Skills included

`github-first-time` (set up git + GitHub from scratch), `github-status`, `github-branch`, `github-commit`, `github-push`, `github-pr-create`, `github-pr-inspect`, `github-conflicts` (resolve merge conflicts safely): beginner GitHub workflows. They never force-push, reset, or delete, ask before committing/pushing, and never merge without your explicit approval.

`vercel-deploy`: deploys with the official `vercel` CLI (preview by default; production only when you ask).

`frontend-design`, `frontend-ui-engineering`: guidance for better-looking, accessible UI.

`explain-changes`: after the AI edits your code, it explains what changed and why, and asks you a quick question, so you understand your own submission.

**Starter pack** (installed by `/setup-tassel`, from [Matt Pocock's skills](https://github.com/mattpocock/skills), MIT-licensed, pinned to one commit): `grilling` (asks questions to sharpen a plan before coding), `tdd` (test-first features), `diagnosing-bugs` (a method for "it's broken"; includes scripts), `code-review` (check your changes before handing in). The list lives in `skills.json`.

## Limits

- Needs OpenCode's current (V2) plugin API. Older OpenCode versions are not supported.
- Token counts are exactly what the provider reports; some free/local models report none (shown as `n/a`).
- If you export while the AI is still replying, Tassel warns you that the latest answer may be missing; just run it again when the reply finishes.
- Reply steps where the AI only ran tools or edited files are shown as "No text reply" in the report.

## Development

```sh
npm install
npm test
```

How OpenCode's events map to log records is in `docs/api-findings.md`.
