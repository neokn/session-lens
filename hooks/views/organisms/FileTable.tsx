import { type FileSum, filesTotal, rangeLabel } from '../../digest/files'
import { cutStart, fit, k, left, width } from '../layout'
import { MoreRow } from '../molecules/MoreRow'
import { T, G } from '../palette'
import type { UI } from '../ui'
import type { ListPage } from './UseTable'

const COLS = [['Reads', 7], ['Lines', 8], ['↑', 9]] as const
const colsOf = (reads: string, lines: string, back: string) => [reads, lines, back].map((v, n) => left(v, COLS[n]?.[1] ?? 8)).join('')

// The files the Reads read: the total, a row for each file with how often it was read and how many lines that came to,
// and, opened, the ranges of lines it was read at, each with its own figures. Lines count every read: a range read
// twice counts twice; a file or range with no line numbers (an image) shows `-`, not 0. A file's row opens under `log-file-<path>`; the files and each file's ranges page on their own.
export function FileTable({ ui, files, rowWidth: RW, isOpen, onToggle, pageOf }: { ui: UI; files: FileSum[]; rowWidth: number; isOpen: (key: string) => boolean; onToggle: (key: string) => () => unknown; pageOf: (key: string, total: number) => ListPage }) {
  const { Box, Text, Button } = ui
  const NW = Math.max(16, RW - COLS.reduce((n, [, w]) => n + w, 0))
  const t = filesTotal(files)
  const page = pageOf('log-files', files.length)
  return (
    <Box flexDirection="column">
      <Text color={T.text.muted}>{`${t.files} files · ${t.reads} reads · ${t.read} lines · ↑${k(t.back)}`}</Text>
      <Text color={T.text.muted}>{`${fit('File', NW)}${colsOf('Reads', 'Lines', '↑')}`}</Text>
      {files.length === 0 ? <Text color={T.text.muted}>No files read</Text> : null}
      {files.slice(0, page.shown).map(f => {
        const key = `log-file-${f.path}`
        const open = isOpen(key)
        const tail = `  ${f.ranges.length} range${f.ranges.length === 1 ? '' : 's'}${f.errors > 0 ? ` · ${G.failed} ${f.errors}` : ''}`
        const name = `${open ? G.open : G.shut} ${cutStart(f.path, Math.max(8, NW - 3 - width(tail)))}${tail}`
        const rangePage = pageOf(key, f.ranges.length)
        return (
          <Box key={`file-${f.path}`} flexDirection="column">
            <Button plain key={`node-${key}`} label={`${fit(name, NW)}${colsOf(String(f.reads), f.ranges.some(r => r.start !== undefined) ? String(f.read) : '-', k(f.back))}`} onPress={onToggle(key)} />
            {open
              ? f.ranges.slice(0, rangePage.shown).map(r => (
                  <Text key={`${key}-${r.key}`} color={r.isError ? T.state.danger : T.text.soft}>
                    {`${fit(`    ${r.isError ? `${G.failed} ` : ''}${rangeLabel(r)}`, NW)}${colsOf(`×${r.reads}`, r.start === undefined && !r.isError ? '-' : String(r.read), k(r.back))}`}
                  </Text>
                ))
              : null}
            {open ? <MoreRow ui={ui} listKey={key} indent={4} more={rangePage.more} fewer={rangePage.fewer} /> : null}
          </Box>
        )
      })}
      <MoreRow ui={ui} listKey="log-files" indent={0} more={page.more} fewer={page.fewer} />
    </Box>
  )
}
