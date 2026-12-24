---
name: vercel-deploy
description: Deploy the current project to Vercel using the official Vercel CLI (preview by default, production only when approved). Use when the student says "deploy", "put this online", or "get a live link".
---

# Vercel deploy

Use Vercel's own CLI. Do not build custom deployment tooling.

1. Check the CLI: `vercel --version`. If missing: `npm i -g vercel` (ask first).
2. Check login: `vercel whoami`. If not logged in, tell the student to run `vercel login` themselves (it opens a browser).
3. Check the project is linked (`.vercel/project.json`). If not, run `vercel link` and let the student answer the prompts; do not guess a team or project name.
4. Make sure the project builds locally first if it has a build script (`npm run build`); fix or report errors before deploying.
5. **Preview deploy (default):** `vercel`. Report the preview URL.
6. **Production deploy:** only after the student explicitly asks for production in this conversation: `vercel --prod`. Report the URL.
7. On failure: `vercel logs <deployment-url>` or `vercel inspect <url> --logs`, explain the cause in plain language, and propose a fix.

Environment variables: use `vercel env ls` to list names only. Never print, echo, or commit secret values, and never put them in a file under version control. Do not run `vercel remove`, change domains, or alter team settings.
