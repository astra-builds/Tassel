---
name: github-push
description: Push the current branch to GitHub safely. Use when the student says "push", "upload my commits", or "publish this branch".
---

# GitHub push

1. `git status --short --branch`. If there are uncommitted changes, mention them (they will not be pushed) and offer to commit first.
2. Confirm the branch and remote with the student: `git remote -v`, `git branch --show-current`.
3. If the branch has no upstream: `git push -u origin <branch>`. Otherwise: `git push`.
4. If the push is rejected because the remote has new commits, run `git pull --rebase` only after explaining it and getting a yes; stop and ask on any conflict.

Never use `--force` or `--force-with-lease`, and never push directly to `main`/`master` without the student explicitly saying so; prefer a branch plus a pull request.
