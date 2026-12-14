import { describe, expect, it } from 'vitest'

import { readTextWithLimit } from './http'

function streamRequest(chunks: Uint8Array[]): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  return new Request('http://localhost:8788/test', {
    method: 'POST',
    body: stream,
    duplex: 'half',
  } as RequestInit)
}

describe('readTextWithLimit', () => {
  it('reads a body under the cap when Content-Length is absent', async () => {
    const result = await readTextWithLimit(
      streamRequest([
        new TextEncoder().encode('hello '),
        new TextEncoder().encode('world'),
      ]),
      32,
    )
    expect(result).toEqual({ ok: true, text: 'hello world' })
  })

  it('rejects a chunked body as soon as it exceeds the cap', async () => {
    const result = await readTextWithLimit(
      streamRequest([new Uint8Array(16).fill(65), new Uint8Array(16).fill(66)]),
      20,
    )
    expect(result).toEqual({ ok: false, tooLarge: true })
  })

  it('rejects early when Content-Length exceeds the cap', async () => {
    const request = new Request('http://localhost:8788/test', {
      method: 'POST',
      headers: { 'Content-Length': '100' },
      body: 'small',
    })
    expect(await readTextWithLimit(request, 10)).toEqual({
      ok: false,
      tooLarge: true,
    })
  })
})
