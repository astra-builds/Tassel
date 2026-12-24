---
name: github-branch
description: Create or switch git branches safely for a feature or fix. Use when the student wants to start new work, "make a branch", or is about to work directly on main.
---

# GitHub branch

1. Run `git status --short`. If there are uncommitted changes, tell the student and ask whether to commit them first or carry them to the new branch. Do not stash or discard anything without asking.
2. Suggest a short lowercase name like `feature/login-page` or `fix/nav-bug`; confirm it with the student.
3. `git switch -c <name>` (from the current branch; if on main, run `git pull --ff-only` first when a remote exists).
4. Confirm with `git branch --show-current`.

Never delete branches, never `git reset`, never `git checkout .`, never force anything. To switch
to an existing branch use `git switch <name>`; if it refuses because of local changes, explain why instead of forcing.
