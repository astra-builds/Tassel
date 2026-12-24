// Basic secret redaction. Best-effort: catches common key formats, not every secret.
const MASK = "[REDACTED]"

const BLOCKS = [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g]
const TOKENS = [
  /\bsk-[A-Za-z0-9_-]{16,}/g, // OpenAI / Anthropic style
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /\bAIza[0-9A-Za-z_-]{30,}/g, // Google API key
]
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi
// NAME=value where NAME mentions a secret-ish word
const ENV = /\b([A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)[A-Za-z0-9_]*)(\s*=\s*)("[^"\n]*"|'[^'\n]*'|[^\s"']+)/gi

export function redact(text) {
  if (typeof text !== "string") return ""
  let out = text
  for (const re of BLOCKS) out = out.replace(re, MASK)
  for (const re of TOKENS) out = out.replace(re, MASK)
  out = out.replace(BEARER, `$1${MASK}`)
  out = out.replace(ENV, `$1$2${MASK}`)
  return out.replace(/(=)\s*\[REDACTED\]/g, "=[REDACTED]")
}
