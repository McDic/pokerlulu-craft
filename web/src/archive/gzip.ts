/**
 * Gzip through the browser's own CompressionStream: no library, and nothing leaves the machine.
 *
 * Hand logs are repetitive JSON and shrink about twelvefold, which keeps a year of archived hands
 * to a file that is easy to keep and copy.
 */

/** Gzip data starts with these two bytes, whatever the file is called. */
export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
}

/** Pieces are joined into blocks of about this many characters before being compressed. */
const BLOCK = 1 << 18

/**
 * Compresses text handed over in pieces, so a large archive is never held as one giant string.
 * Resolves to the compressed bytes, ready to wrap in a Blob.
 */
export async function gzipText(pieces: Iterable<string>): Promise<Uint8Array<ArrayBuffer>[]> {
  const encoder = new TextEncoder()
  const iterator = pieces[Symbol.iterator]()
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      let block = ''
      for (let next = iterator.next(); ; next = iterator.next()) {
        if (next.done) {
          if (block) controller.enqueue(encoder.encode(block))
          controller.close()
          return
        }
        block += next.value
        if (block.length >= BLOCK) break
      }
      controller.enqueue(encoder.encode(block))
    },
  })
  const reader = source.pipeThrough(new CompressionStream('gzip')).getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return parts
    parts.push(value)
  }
}

/** Decompresses gzip bytes to text. Rejects if the data is not valid gzip. */
export async function gunzipText(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })
  const reader = source.pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
  }
}
