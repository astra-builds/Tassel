import test from "node:test"
import assert from "node:assert/strict"
import { redact } from "../plugin/redact.js"

const R = "[REDACTED]"
test("masks common API keys and tokens", () => {
  for (const s of ["sk-abcdefghijklmnopqrstuvwx", "sk-ant-api03-abcdefghijklmnop", "ghp_abcdefghijklmnopqrstuvwxyz0123456789", "github_pat_11ABCDEFG0abcdefghijklmn", "AKIAABCDEFGHIJKLMNOP", "xoxb-1234567890-abcdef"]) {
    assert.equal(redact(`use ${s} now`), `use ${R} now`, s)
  }
})
test("masks bearer tokens and env-style secrets, keeps the name", () => {
  assert.equal(redact("Authorization: Bearer abc.def-123_xyz"), `Authorization: Bearer ${R}`)
  assert.equal(redact("DATABASE_PASSWORD=hunter2\nPORT=3000"), `DATABASE_PASSWORD=${R}\nPORT=3000`)
  assert.equal(redact('OPENAI_API_KEY="abc123"'), `OPENAI_API_KEY=${R}`)
})
test("masks private key blocks", () => {
  assert.equal(redact("a\n-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----\nb"), `a\n${R}\nb`)
})
test("leaves normal text and non-strings alone", () => {
  assert.equal(redact("write a sorting function in task-3"), "write a sorting function in task-3")
  assert.equal(redact(undefined), "")
})
