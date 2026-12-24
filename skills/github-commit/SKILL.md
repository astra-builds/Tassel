---
name: github-commit
description: Review and commit changes with a clear message. Use when the student says "commit", "save my work", or asks to record changes in git.
---

# GitHub commit

1. `git status --short` and `git diff` (and `git diff --staged`). Summarize what changed in plain language.
2. Check for things that must not be committed: `.env*`, keys, tokens, `node_modules/`, build output, large binaries, and `.tassel/`. If found, do not stage them; suggest adding them to `.gitignore` and ask.
3. Propose the files to stage by name (avoid `git add .` / `-A` unless the student confirms everything is intended) and a message: short imperative summary, e.g. `Add login form validation`.
4. Ask for approval, then `git add <files>` and `git commit -m "<message>"`.
5. Show the result with `git log --oneline -1`.

Never use `--amend`, `--no-verify`, or rewrite history unless the student explicitly asks and understands the effect.
