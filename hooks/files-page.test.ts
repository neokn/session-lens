import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'session-lens',
  component: 'Pane',
  requestId: 'session-lens',
  props: { title: 'Session lens', isFocused: false, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 400 }, view: {} },
} as const
const square = { color: 'permission', isFilled: true, categoryName: 'System tools', tokens: 1, percentage: 1, squareFullness: 1 }
const at = (s: number) => `2026-01-01T00:00:${String(s).padStart(2, '0')}.000Z`
const step = { i: 100, o: 50, cr: 20_000, cw: 0 }

// A Read call and its result as jq leaves them: the call keeps the whole path, the result's row the lines it came back with.
const read = (n: number, path: string, fl?: { s: number; n: number; t: number }, size = 800) => [
  { t: 'assistant', id: `a${n}`, ts: at(n * 2), u: step, md: 'claude-opus-5-5', ef: 'medium', c: [{ k: 'use', id: `r${n}`, name: 'Read', n: 40, sk: null, pl: 0, fp: path, d: path }] },
  { t: 'user', id: null, ts: at(n * 2 + 1), ...(fl ? { fl } : {}), u: null, c: [{ k: 'res', id: `r${n}`, n: size, e: false, r: '1 line' }] },
]
const RECORD = [
  { t: 'user', id: null, o: 'human', pv: 'read some files', ts: at(0), u: null, c: [{ k: 'text', n: 15, w: 0 }] },
  ...read(1, '/work/app/src/a.ts', { s: 1, n: 50, t: 200 }, 2000),
  ...read(2, '/work/app/src/a.ts', { s: 165, n: 20, t: 200 }),
  ...read(3, '/work/app/src/a.ts', { s: 165, n: 20, t: 200 }),
  // An image comes back with no line numbers; a file under the home folder is named from `~`.
  ...read(4, '/home/u/notes/shot.png', undefined, 12000),
  { t: 'assistant', id: 'a9', ts: at(20), u: step, md: 'claude-opus-5-5', c: [{ k: 'text', n: 8, w: 0, x: 'Done.' }] },
].map(r => JSON.stringify(r))

test('the log page draws the files the Reads read: the total, a row a file, and its ranges once opened', async ($, on) => {
  mock.clock(on)
  on('command.register', () => ({ value: { command: 'session-lens' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: '' }))
  on('env.get', (_, e) => ({ value: JSON.stringify(e).includes('HOME') ? '/home/u' : undefined }))
  on('session.root', () => ({ value: '/work/app' }))
  on('session.cwd', () => ({ value: '/work/app' }))
  on('session.id', () => ({ value: 'sid' }))
  on('session.messages', () => ({ value: [] }))
  on('agent.list', () => ({ value: [] }))
  on('fs.list', () => ({ value: [{ name: 'sid.jsonl', kind: 'file' as const, size: 100, mtimeMs: 0, isLink: false }] }))
  on('fs.read', () => ({ value: '{}' }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        window: 200000,
        breakdown: {
          model: 'm', maxTokens: 200000, autocompactSource: 'auto' as const, isAutoCompactEnabled: true, apiUsage: null, percentage: 1, totalTokens: 2000, rawMaxTokens: 200000,
          categories: [{ name: 'System tools', tokens: 600, color: 'permission', kind: 'used', isDeferred: false }],
          gridRows: [[square]], mcpTools: [], memoryFiles: [], agents: [],
        },
      },
    },
  }))
  const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
  on('process.run', (_, e) => {
    const argv = (e as { argv: string[] }).argv
    if (argv[0] === 'jq' || argv.some(a => a.includes('api-request-shape'))) return argv.includes('--version') ? ran('jq-1.7') : { value: { exitCode: 2, stdout: '', stderr: 'no', isStdoutTruncated: false, isStderrTruncated: false } }
    const size = RECORD.reduce((n, l) => n + l.length + 1, 0)
    return ran(`${size} ${size}\n${Number(argv[5]) === 0 ? `${RECORD.join('\n')}\n` : ''}`)
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'session-lens', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', viewport: { columns: 100, rows: 400 } })
  const press = (key: string) => $.ui.press({ plugin: 'session-lens', key, requestId: 'session-lens', surface: 'terminal' })
  const button = async (re: RegExp) => (await ui.find({ type: 'Button', text: re }))?.text
  const text = async (re: RegExp) => (await ui.find({ type: 'Text', text: re }))?.text

  await press('node-log-all')
  await press('log-kind-files')
  // The total: two files, four reads, the lines every read came back with (50 + 20 + 20; the image none).
  expect(await text(/^2 files · 4 reads · 90 lines · ↑/)).toBeTruthy()
  // A row a file, the most read first: reads, lines, ↑; the image's lines are not known.
  expect(await button(/▸ src\/a\.ts {2}2 ranges\s+3\s+90\s+\S+$/)).toBeTruthy()
  expect(await button(/▸ ~\/notes\/shot\.png {2}1 range\s+1\s+-\s+\S+$/)).toBeTruthy()
  // The event rows are not drawn under files.
  expect(await text(/^Turn\s+Time\s+Agent/)).toBeFalsy()
  expect(await text(/^\s+L1–50/)).toBeFalsy()

  // A file opens to its ranges by the line each starts at, each with its own reads and lines.
  await press('node-log-file-src/a.ts')
  expect(await text(/^\s+L1–50\s+×1\s+50\s+\S+$/)).toBeTruthy()
  expect(await text(/^\s+L165–184\s+×2\s+40\s+\S+$/)).toBeTruthy()
  expect(await text(/no lines/)).toBeFalsy()
  // Expand all opens every file; collapse all closes them.
  await press('node-log-open-all')
  expect(await text(/^\s+no lines\s+×1\s+-\s+\S+$/)).toBeTruthy()
  await press('node-log-close-all')
  expect(await text(/L165–184/)).toBeFalsy()

  // Main read every one: under subagents there is none.
  await press('log-who-sub')
  expect(await text(/^0 files · 0 reads · 0 lines/)).toBeTruthy()
  expect(await text(/^No files read$/)).toBeTruthy()
  await ui.unmount()
})
