// Minimal zip reader for tests (central directory + zlib), so tests need no `unzip` binary.
import zlib from "node:zlib"

export function readZipEntry(buf, wanted) {
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error("not a zip")
  let p = buf.readUInt32LE(eocd + 16)
  for (let i = 0, n = buf.readUInt16LE(eocd + 10); i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42), name = buf.toString("utf8", p + 46, p + 46 + nameLen)
    if (name === wanted) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const raw = buf.subarray(start, start + size)
      return (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8")
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  throw new Error("entry not found: " + wanted)
}
