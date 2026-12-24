---
name: github-status
description: Check the state of a git/GitHub project in plain language: current branch, uncommitted changes, unpushed commits, and open PRs. Use when the student asks "what's the status", "where am I", or before any commit/push/PR.
---

# GitHub status

Read-only. Run these and summarize in plain language for a beginner:

1. `git status --short --branch` — branch, whether it is ahead/behind, changed and untracked files.
2. `git log --oneline -5` — latest commits.
3. `git remote -v` — if there is no remote, say so and offer to help add one (ask first).
4. If `gh` is installed and logged in (`gh auth status`): `gh pr status` for PRs on this branch.

Report: which branch, what is changed, what is not yet pushed, and the sensible next step
(commit / push / open a PR). Never change anything in this skill. Ignore `.tassel/`
(Tassel's private log; it is git-ignored and must never be committed).
