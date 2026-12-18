import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { loadBytes, loadFiles } from './loadFiles'
import { ENTRY_POST, JACKPOT, SHOWDOWN, TWO_MAX, sessionFile } from '../test/sampleHands'

const encode = (text: string) => new TextEncoder().encode(text)

async function zipOf(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip()
  for (const [name, content] of Object.entries(files)) zip.file(name, content)
  return zip.generateAsync({ type: 'uint8array' })
}

describe('loadBytes', () => {
  it("reads Pokerlulu's zip: Korean file names, one text file per session", async () => {
    const bytes = await zipOf({
      '홀덤 1_261201_2100.txt': sessionFile(SHOWDOWN, ENTRY_POST),
      '홀덤 6_261201_2102.txt': sessionFile(TWO_MAX),
    })
    const result = await loadBytes('PokerLulu_핸드히스토리_261201-261201.zip', bytes)
    expect(result.warnings).toEqual([])
    expect(result.files).toEqual([{ name: 'PokerLulu_핸드히스토리_261201-261201.zip', kind: 'zip', texts: 2, hands: 3 }])
    expect(result.entries.map(e => [e.id, e.source, e.excluded, e.hand?.table ?? null])).toEqual([
      ['1000000000000000001', '홀덤 1_261201_2100.txt', null, '홀덤 1'],
      ['1000000000000000002', '홀덤 1_261201_2100.txt', null, '홀덤 1'],
      ['1000000000000000003', '홀덤 6_261201_2102.txt', 'twoMaxTable', null],
    ])
    expect(result.entries[0].hand!.players[1].name).toBe('룰루짱')
  })

  it('reads a text file from inside the zip on its own', async () => {
    const result = await loadBytes('홀덤 2_261217_2200.txt', encode(sessionFile(JACKPOT)))
    expect(result.files).toEqual([{ name: '홀덤 2_261217_2200.txt', kind: 'text', texts: 1, hands: 1 }])
    expect(result.entries[0].hand!.jackpotFee).toBe(19)
  })

  it('skips what is not a hand history in a zip: folders, macOS copies, other files', async () => {
    const bytes = await zipOf({
      'export/홀덤 1_261201_2100.txt': sessionFile(SHOWDOWN),
      '__MACOSX/export/._홀덤 1_261201_2100.txt': 'binary resource fork',
      'readme.md': '# not a hand',
    })
    const result = await loadBytes('PokerLulu.zip', bytes)
    expect(result.files[0]).toMatchObject({ kind: 'zip', texts: 1, hands: 1 })
    expect(result.entries[0].source).toBe('홀덤 1_261201_2100.txt')
  })

  it('refuses text that is not UTF-8 rather than reading broken characters', async () => {
    // "홀덤" in CP949, the legacy Korean Windows encoding.
    const cp949 = new Uint8Array([0xc8, 0xa6, 0xb4, 0xfd])
    const result = await loadBytes('old.txt', cp949)
    expect(result.files[0].kind).toBe('unreadable')
    expect(result.warnings).toMatchObject([{ code: 'fileUnreadable', detail: 'not a zip, and not UTF-8 text' }])

    const zipped = await loadBytes('mixed.zip', await zipOf({ 'a.txt': sessionFile(SHOWDOWN), 'b.txt': cp949 }))
    expect(zipped.entries).toHaveLength(1)
    expect(zipped.warnings).toMatchObject([{ code: 'fileUnreadable', file: 'mixed.zip › b.txt', detail: 'not UTF-8 text' }])
  })

  it('names a damaged entry as damaged, not as an encoding problem', async () => {
    const zip = new JSZip()
    zip.file('a.txt', sessionFile(SHOWDOWN), { compression: 'DEFLATE' })
    zip.file('b.txt', sessionFile(ENTRY_POST))
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    // The first entry's compressed data starts after its 30-byte header, name and extra field.
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    bytes[30 + view.getUint16(26, true) + view.getUint16(28, true)] = 0xff
    const result = await loadBytes('cut.zip', bytes)
    expect(result.entries.map(e => e.source)).toEqual(['b.txt'])
    expect(result.warnings).toMatchObject([{ code: 'fileUnreadable', file: 'cut.zip › a.txt', detail: 'damaged in the zip' }])
  })

  it('says why a file is rejected', async () => {
    const damaged = await loadBytes('cut.zip', new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3]))
    expect(damaged.warnings).toMatchObject([{ code: 'fileUnreadable', detail: 'damaged zip' }])
    const empty = await loadBytes('notes.txt', encode('nothing to see'))
    expect(empty.warnings).toMatchObject([
      { code: 'fileUnreadable', detail: 'no Pokerlulu hands in it' },
      { code: 'unknownLine', detail: '1 line(s) before the first hand' },
    ])
  })
})

describe('loadFiles', () => {
  it('reports a file it cannot open and still loads the rest', async () => {
    // What Chrome hands over for a folder dragged in: reading it fails.
    const folder = { name: 'PokerLulu_핸드히스토리', arrayBuffer: () => Promise.reject(new Error('A requested file or directory could not be found')) } as unknown as File
    const text = new File([sessionFile(SHOWDOWN)], '홀덤 1_261201_2100.txt', { type: 'text/plain' })
    const result = await loadFiles([folder, text])
    expect(result.entries).toHaveLength(1)
    expect(result.files.map(f => [f.name, f.kind])).toEqual([
      ['PokerLulu_핸드히스토리', 'unreadable'],
      ['홀덤 1_261201_2100.txt', 'text'],
    ])
    expect(result.warnings).toMatchObject([
      { code: 'fileUnreadable', file: 'PokerLulu_핸드히스토리', detail: 'could not be read: A requested file or directory could not be found' },
    ])
  })
})
