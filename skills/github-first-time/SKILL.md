---
name: github-first-time
description: Set up git and GitHub for a project from scratch: initialize the repo, make a first commit, create the GitHub repository, and connect them. Use when the student says "put this on GitHub", "I have no repo yet", or git commands fail with "not a git repository" or "no remote".
---

# GitHub first-time setup

Go one step at a time, explain each in a sentence, and confirm before anything that publishes code.

1. Check: `git --version`, `git rev-parse --is-inside-work-tree`, `git remote -v`, `gh auth status`. If `git` is missing, give install steps for their OS and stop. If `gh` is missing or not logged in, say `gh auth login` is the student's step (it opens a browser).
2. Identity: `git config user.name` and `git config user.email`. If empty, ask the student for them (never invent) and set them with `git config --global`.
3. Ignore file: make sure `.gitignore` exists and covers `node_modules/`, `.env*`, build output, and `.tassel/`. Show it to the student.
4. `git init -b main` (only if not already a repo), `git add` the intended files by name, review `git status`, then `git commit -m "Initial commit"`.
5. Ask: public or private, and the repo name. Class projects are usually private unless told otherwise. After approval: `gh repo create <name> --private --source . --remote origin --push`.
6. Show the URL (`gh repo view --web` or `git remote -v`).

Never publish `.env` files or keys. If any were committed, stop and tell the student before pushing.
