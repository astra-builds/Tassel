---
name: github-pr-create
description: Open a GitHub pull request from the current branch with a clear title and description. Use when the student says "open a PR", "make a pull request", or finishes a feature branch.
---

# GitHub: create a pull request

Requires the GitHub CLI (`gh auth status`). If missing, give the install/login steps and stop.

1. The branch must be pushed (use the github-push skill first if not) and must not be `main`/`master`.
2. Read `git log --oneline main..HEAD` and `git diff main...HEAD --stat` (use the repo's default branch name).
3. Draft a title (under 70 characters) and a description: what changed, why, how to test. Show it to the student.
4. After approval: `gh pr create --title "<title>" --body "<body>"`.
5. Print the PR URL.

Do NOT merge. Merging needs the student's explicit approval in this conversation, and is a separate step (`gh pr merge` only if they ask, after review checks are green).
