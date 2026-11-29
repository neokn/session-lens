import { expect, test } from 'claude-code/testing'
import type { EventRow } from '../types'
import { pickEvents } from './digest/events'
import { filesOf, filesTotal, rangeLabel } from './digest/files'
import { type Row, scan } from './digest/record'

const at = (s: number) => `2026-01-01T00:00:${String(s).padStart(2, '0')}.000Z`
const read = (s: number, path: string, o: { start?: number; lines?: number; i?: number; isError?: boolean; depth?: number } = {}): EventRow => ({
  ts: at(s), who: o.depth ? 'Explore' : 'main', depth: o.depth ?? 0, kind: 'tool', name: 'Read', o: 10, i: o.i ?? 100,
  ...(o.isError ? { isError: true } : {}),
  file: { path, ...(o.start === undefined ? {} : { start: o.start, lines: o.lines ?? 0 }) },
})

test("a Read's result carries the lines it came back with, from its row", () => {
  const rows = [
    { t: 'assistant', id: 'a', ts: at(1), u: { i: 1, o: 1, cr: 0, cw: 0 }, c: [{ k: 'use', id: 'r1', name: 'Read', n: 40, fp: '/p/src/a.ts' }] },
    { t: 'user', id: null, ts: at(2), fl: { s: 165, n: 13, t: 1449 }, u: null, c: [{ k: 'res', id: 'r1', n: 400 }] },
  ] as unknown as Row[]
  const s = scan(rows)
  expect(s.uses.get('r1')?.fp).toBe('/p/src/a.ts')
  expect(s.results.get('r1')?.fl).toEqual({ s: 165, n: 13, t: 1449 })
})

test('the files: a row each, the ranges beneath, every level the sum of the one under it', () => {
  const log: EventRow[] = [
    read(1, 'src/a.ts', { start: 1, lines: 50, i: 500 }),
    read(2, 'src/a.ts', { start: 165, lines: 20, i: 200 }),
    // The same range again counts again.
    read(3, 'src/a.ts', { start: 165, lines: 20, i: 200 }),
    read(4, 'src/b.ts', { start: 1, lines: 10, i: 100 }),
    // An image comes back without line numbers; a failed read with none either, and 0 lines.
    read(5, 'docs/shot.png', { i: 3000 }),
    read(6, 'src/b.ts', { isError: true, i: 20 }),
    // Not a Read: no file.
    { ts: at(7), who: 'main', depth: 0, kind: 'tool', name: 'Bash', o: 10, i: 50 },
  ]
  const files = filesOf(pickEvents(log, 'all', 'files'))
  expect(files.map(f => [f.path, f.reads, f.read, f.back, f.errors, f.ranges.length])).toEqual([
    ['src/a.ts', 3, 90, 900, 0, 2],
    ['src/b.ts', 2, 10, 120, 1, 2],
    ['docs/shot.png', 1, 0, 3000, 0, 1],
  ])
  const a = files[0]
  expect(a?.ranges.map(r => [rangeLabel(r), r.reads, r.read, r.back])).toEqual([
    ['L1–50', 1, 50, 500],
    ['L165–184', 2, 40, 400],
  ])
  // The failed read sits last, and the image's range has no lines.
  expect(files[1]?.ranges.map(rangeLabel)).toEqual(['L1–10', 'failed'])
  expect(files[2]?.ranges.map(rangeLabel)).toEqual(['no lines'])
  // Each file's figures are its ranges', and the total its files'.
  for (const f of files) {
    expect(f.ranges.reduce((n, r) => n + r.reads, 0)).toBe(f.reads)
    expect(f.ranges.reduce((n, r) => n + r.read, 0)).toBe(f.read)
    expect(f.ranges.reduce((n, r) => n + r.back, 0)).toBe(f.back)
  }
  expect(filesTotal(files)).toEqual({ files: 3, reads: 6, read: 100, back: 4020 })
  // One line reads as one line.
  expect(rangeLabel({ key: 'x', start: 12, lines: 1, reads: 1, read: 1, back: 0 })).toBe('L12')
})

test("the files keep to who: main's reads apart from a subagent's", () => {
  const log = [read(1, 'src/a.ts', { start: 1, lines: 5 }), read(2, 'src/a.ts', { start: 1, lines: 5, depth: 1 }), read(3, 'src/c.ts', { start: 1, lines: 5, depth: 1 })]
  expect(filesOf(pickEvents(log, 'main', 'files')).map(f => [f.path, f.reads])).toEqual([['src/a.ts', 1]])
  expect(filesOf(pickEvents(log, 'sub', 'files')).map(f => [f.path, f.reads])).toEqual([['src/a.ts', 1], ['src/c.ts', 1]])
  // The other filters are unchanged: a Read is still a tool under `tool`.
  expect(pickEvents(log, 'all', 'tool')).toHaveLength(3)
})
