---
name: github-conflicts
description: Help resolve git merge or rebase conflicts step by step without losing anyone's work. Use when git reports "CONFLICT", "merge conflict", or files contain <<<<<<< markers.
---

# GitHub: merge conflicts

Do not panic the student: a conflict just means two people changed the same lines.

1. `git status` to see the state and the conflicted files. Explain what is going on in one or two sentences.
2. Safety first: tell the student they can always undo with `git merge --abort` (or `git rebase --abort`), which returns to how things were before.
3. For each conflicted file, read it and explain the two sides: the part between `<<<<<<<` and `=======` is the current branch, between `=======` and `>>>>>>>` is the incoming change.
4. Propose a resolution that keeps the intent of both sides where possible. Show it and get approval before editing; if the choice depends on what the student or teammate meant, ask.
5. Remove every marker line, re-run the project or its tests if there are any, then `git add <file>` and `git commit` (or `git rebase --continue`).

Never use `git checkout --theirs/--ours` on whole files, `git reset --hard`, or force-push without explaining the loss of work and getting an explicit yes.
