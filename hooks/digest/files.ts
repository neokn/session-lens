import type { EventRow } from '../../types'

// The files the Reads read, a row each, and under each the ranges of lines read. Pure: every figure of a level is the
// sum of the level beneath, so a file's reads are its ranges' and the total's its files'.

// One range of lines a file was read at, and how often. `start` and `lines` are the result's: a result without line
// numbers (an image, a read still running) has neither, and a failed read is a range of its own, 0 lines.
export type FileRange = { key: string; start?: number; lines?: number; reads: number; read: number; back: number; isError?: boolean }
// A file: how often it was read, how many lines that came to (each read counted), and what the results put into the
// context (↑, estimated).
export type FileSum = { path: string; reads: number; read: number; back: number; errors: number; ranges: FileRange[] }
export type FilesTotal = { files: number; reads: number; read: number; back: number }

const rangeKey = (x: EventRow) => (x.isError ? 'error' : x.file?.start === undefined ? 'whole' : `${x.file.start}+${x.file.lines ?? 0}`)

/** The files of `rows` (the events with a `file`), the most read first, each with its ranges by the line they start at. */
export function filesOf(rows: EventRow[]): FileSum[] {
  const byPath = new Map<string, FileSum>()
  for (const x of rows) {
    if (!x.file) continue
    const f = byPath.get(x.file.path) ?? { path: x.file.path, reads: 0, read: 0, back: 0, errors: 0, ranges: [] }
    byPath.set(x.file.path, f)
    const key = rangeKey(x)
    let r = f.ranges.find(y => y.key === key)
    if (!r) {
      r = { key, reads: 0, read: 0, back: 0, ...(x.isError ? { isError: true } : x.file.start === undefined ? {} : { start: x.file.start, lines: x.file.lines ?? 0 }) }
      f.ranges.push(r)
    }
    const lines = x.isError ? 0 : (x.file.lines ?? 0)
    const back = x.i ?? 0
    r.reads += 1
    r.read += lines
    r.back += back
    f.reads += 1
    f.read += lines
    f.back += back
    if (x.isError) f.errors += 1
  }
  // By the line each starts at; those without line numbers next, the failed last.
  const order = (r: FileRange) => (r.isError ? 2e9 : (r.start ?? 1e9))
  for (const f of byPath.values()) f.ranges.sort((a, b) => order(a) - order(b) || (a.lines ?? 0) - (b.lines ?? 0))
  return [...byPath.values()].sort((a, b) => b.reads - a.reads || b.back - a.back || a.path.localeCompare(b.path))
}

export const filesTotal = (files: FileSum[]): FilesTotal => files.reduce((t, f) => ({ files: t.files + 1, reads: t.reads + f.reads, read: t.read + f.read, back: t.back + f.back }), { files: 0, reads: 0, read: 0, back: 0 })

/** A range as a person reads it: `L165–184`, one line `L12`, `no lines` (no line numbers) or `failed`. */
export const rangeLabel = (r: FileRange) => (r.isError ? 'failed' : r.start === undefined ? 'no lines' : (r.lines ?? 0) <= 1 ? `L${r.start}` : `L${r.start}–${r.start + (r.lines ?? 0) - 1}`)
