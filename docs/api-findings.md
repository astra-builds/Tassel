# OpenCode 2.5.1 capture findings (verified by running a real session)

Plugin loads from a local directory path in `opencode.jsonc` `plugins` (needs package.json with `main`).
Default export `{ id, setup(ctx), server() }`; V2 `setup` runs, V1 `server()` is NOT called when V2 is present.
No `@opencode/plugin` import is needed.

Source of truth: `ctx.event.subscribe()`. Each event: `{id, created, type, location:{directory}, data:{...}}`.

| Need | Event | Fields |
|---|---|---|
| Session/project | `session.created` | data.sessionID, data.projectID, location.directory |
| User prompt | `session.inbox.enqueued` | data.item.type=="user", data.item.payload.text, created |
| Model/provider | `session.step.started` | data.assistantMessageID, data.model{id,providerID}, data.agent |
| Response text | `session.text.ended` | data.assistantMessageID, data.ordinal, data.text |
| Tokens/cost | `session.step.ended` | data.assistantMessageID, data.tokens{input,output,reasoning,cache{read,write}}, data.cost, data.finish |
| Turn finished | `session.execution.succeeded` / `.failed` / `.interrupted` | data.sessionID |

A turn may contain several steps (tool calls) -> sum tokens per assistantMessageID, join texts by ordinal.
`session.reasoning.*` carries chain-of-thought: NOT logged (not needed for disclosure).
Token check: events 25126/4/58 == `session_v2.tokens_*` in `~/.local/share/opencode/opencode.db`.
Free/unmetered models report cost 0; tokens still present.

Recovery: `session_v2.directory` + `session_message(data json: user{text}, assistant{model,...})`; scope with `WHERE directory = <project>` (or under it). Read via built-in `node:sqlite` (read-only), no dependency.
