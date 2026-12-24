---
name: github-pr-inspect
description: Inspect a pull request: summary, files changed, review comments, and CI checks. Use when the student asks "what's in this PR", "did the checks pass", or wants to review a teammate's PR.
---

# GitHub: inspect a pull request

Read-only. Needs `gh` (`gh auth status`). Use the PR number or URL the student gives, or the current branch's PR.

1. `gh pr view <pr> --comments` — title, description, state, reviewers, comments.
2. `gh pr checks <pr>` — CI results; for a failure, `gh run view <run-id> --log-failed`.
3. `gh pr diff <pr> --name-only`, then read the diffs of the important files.
4. Summarize for a beginner: what it does, risks or bugs you noticed, failing checks, and what is left before it can merge.

Never approve, comment, close, or merge on the student's behalf unless they explicitly ask for that exact action.
