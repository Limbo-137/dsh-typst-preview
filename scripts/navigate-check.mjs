#!/usr/bin/env node
/**
 * Drives the built browser half in headless Chrome and checks the one thing the
 * Node-only checks cannot: that a line navigation handed to the tab really
 * lands the reader on that line.
 *
 * The page (`scripts/navigate-harness/harness.js`) stubs the module table, the
 * transports and the slot props, then mounts the real `TypstPreviewTab`. The
 * "host" answers with generated source pages, so this proves the tab's own
 * behaviour — face switch, paged catch-up, target marking, scrolling, and the
 * stop at end of file — not the highlighter or the preview server, which the
 * other checks cover.
 *
 * Run: node scripts/navigate-check.mjs
 */
import { spawn } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = dirname(here)

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUG_PORT = 9334
const USER_DATA = '/tmp/cdp-typst-navigate'

const sleep = (ms) => new Promise((settle) => setTimeout(settle, ms))

let failures = 0
const log = (line) => console.log(line)
function check(label, ok, detail = '') {
  if (ok) log(`  PASS  ${label}`)
  else {
    failures += 1
    log(`  FAIL  ${label}${detail === '' ? '' : ` — ${detail}`}`)
  }
}

/* ------------------------------------------------------------- the local page */

const files = new Map([
  ['/client.js', [join(packageRoot, 'lib/client.js'), 'text/javascript']],
  ['/react.js', [join(packageRoot, 'node_modules/react/umd/react.production.min.js'), 'text/javascript']],
  ['/react-dom.js', [join(packageRoot, 'node_modules/react-dom/umd/react-dom.production.min.js'), 'text/javascript']],
  ['/harness.js', [join(here, 'navigate-harness/harness.js'), 'text/javascript']],
])

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>navigate-check</title>
    <style>
      html, body { margin: 0; height: 100%; background: #fff; }
      #stage { width: 640px; height: 400px; }
    </style>
  </head>
  <body>
    <div id="stage"></div>
    <script src="/react.js"></script>
    <script src="/react-dom.js"></script>
    <script src="/harness.js"></script>
    <script src="/client.js"></script>
  </body>
</html>
`

const server = createServer((request, response) => {
  const url = (request.url ?? '/').split('?')[0] ?? '/'
  if (url === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(page)
    return
  }
  if (url === '/stub-preview') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>stub preview</title>')
    return
  }
  const entry = files.get(url)
  if (entry === undefined) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'content-type': entry[1] })
  response.end(readFileSync(entry[0]))
})
await new Promise((settle) => server.listen(0, '127.0.0.1', settle))
const port = server.address().port

/* ------------------------------------------------------------- Chrome + CDP */

rmSync(USER_DATA, { recursive: true, force: true })
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--window-size=1200,900',
    `http://127.0.0.1:${port}/`,
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)
chrome.stderr.on('data', () => {})

async function target() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const reply = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
      const list = await reply.json()
      const found = list.find((entry) => entry.type === 'page')
      if (found?.webSocketDebuggerUrl !== undefined) return found
    } catch {
      /* not up yet */
    }
    await sleep(250)
  }
  throw new Error('Chrome DevTools endpoint never came up')
}

const socket = new WebSocket((await target()).webSocketDebuggerUrl)
const pending = new Map()
const consoleErrors = []
let nextId = 1

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id !== undefined) {
    pending.get(message.id)?.(message)
    pending.delete(message.id)
    return
  }
  if (message.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(String(message.params?.exceptionDetails?.exception?.description ?? 'exception'))
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params?.type === 'error') {
    consoleErrors.push(message.params.args.map((arg) => String(arg.value ?? arg.description ?? '')).join(' '))
  }
})
await new Promise((settle, fail) => {
  socket.addEventListener('open', settle)
  socket.addEventListener('error', fail)
})

function send(method, params = {}) {
  const id = nextId++
  return new Promise((settle) => {
    pending.set(id, settle)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (reply.result?.exceptionDetails !== undefined) {
    throw new Error(String(reply.result.exceptionDetails.exception?.description ?? 'evaluate failed'))
  }
  return reply.result?.result?.value
}

async function waitFor(expression, timeoutMs = 20_000, label = expression) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await evaluate(expression).catch(() => undefined)
    if (value === true) return
    if (Date.now() > deadline) {
      const state = await evaluate('typeof window.__snapshot === "function" ? window.__snapshot() : window.__diagnostic')
      throw new Error(
        `timed out waiting for ${label} — ${JSON.stringify(state)}\nconsole: ${consoleErrors.join(' | ')}`,
      )
    }
    await sleep(100)
  }
}

const snapshot = () => evaluate('window.__snapshot()')

try {
  await send('Runtime.enable')
  await waitFor('typeof window.__snapshot === "function"', 20_000, 'the tab to mount')
  log('navigate-check: a line navigation lands the reader on its line')

  /* ------------------------------------------------- a first navigation, on mount */
  await waitFor('window.__snapshot().sourceVisible === true', 10_000, 'the source face')
  check('mounting a tab with a line shows the source face', true)

  await waitFor(
    'window.__snapshot().target === 120 && window.__snapshot().rows === 120',
    10_000,
    'line 120 to be paged in and marked',
  )
  const paged = await snapshot()
  check(
    'pages the file in until the asked-for line exists',
    paged.rows === 120 && paged.sourceRequests === 4,
    `rows=${String(paged.rows)} page requests=${String(paged.sourceRequests)}`,
  )
  check('marks exactly the asked-for line', paged.target === 120, `target=${String(paged.target)}`)
  check(
    'scrolls the target line into view',
    paged.targetInView === true && paged.scrollTop > 0,
    `scrollTop=${String(paged.scrollTop)} inView=${String(paged.targetInView)}`,
  )

  /* -------------------------------------------------- a second navigation, later */
  await evaluate('window.__navigate({ line: 2 })')
  await waitFor('window.__snapshot().target === 2', 10_000, 'the second target line')
  const second = await snapshot()
  check(
    'a second navigation moves the reader to its line',
    second.target === 2 && second.scrollTop <= 2 && second.sourceVisible === true,
    `target=${String(second.target)} scrollTop=${String(second.scrollTop)}`,
  )

  /* ------------------------------------------- an unreachable line stops at EOF */
  await evaluate('window.__navigate({ line: 9990 })')
  await waitFor('window.__snapshot().rows === 200', 10_000, 'the file to be read to its end')
  const atEnd = await snapshot()
  await sleep(1200)
  const settled = await snapshot()
  check(
    'an unreachable line stops at end of file instead of spinning',
    settled.sourceRequests === atEnd.sourceRequests && settled.rows === 200,
    `${String(atEnd.sourceRequests)} requests then ${String(settled.sourceRequests)}`,
  )
  /* -------------------------------------- the face a split-opened tab should show */
  await evaluate('window.__navigate({ face: "preview" })')
  await waitFor('window.__snapshot().sourceVisible === false', 10_000, 'the preview face the navigation asked for')
  const askedPreview = await snapshot()
  check('a navigation can name the face its occurrence shows', askedPreview.sourceVisible === false)
  await evaluate('window.__navigate({ face: "source" })')
  await waitFor('window.__snapshot().sourceVisible === true', 10_000, 'the source face the navigation asked for')

  /* ------------------------------------- the split button, through the host's own split */
  const beforeSplit = await snapshot()
  check('a host with the split column shows the split button', beforeSplit.splitButton === true)
  await evaluate(`document.querySelector('[data-typst-tool="split"]').click()`)
  await waitFor(
    `window.__snapshot().openRequests === ${String(beforeSplit.openRequests + 1)}`,
    10_000,
    'the split to ask the host for the other face',
  )
  const opened = await evaluate('window.__opened[window.__opened.length - 1]')
  check(
    'the split asks for the other face in a new pane',
    opened.options?.preferNewPane === true &&
      opened.options?.params?.face === 'preview' &&
      opened.address === beforeSplit.contentId,
    JSON.stringify(opened),
  )

  /* --------------------------------- a column that refuses must leave the layout alone */
  await evaluate('window.__splitState.blocked = "busy"')
  const refused = await snapshot()
  await evaluate(`document.querySelector('[data-typst-tool="split"]').click()`)
  await sleep(300)
  const afterRefusal = await snapshot()
  check(
    'a column that refuses the split is not asked to open a duplicate tab',
    afterRefusal.openRequests === refused.openRequests,
    `${String(refused.openRequests)} then ${String(afterRefusal.openRequests)}`,
  )
  await evaluate('window.__splitState.blocked = undefined')

  /* -------------------------------------------- a host that predates the split column */
  await evaluate('window.__host("plain")')
  await waitFor('window.__snapshot().splitButton === false', 10_000, 'the button to disappear on an old host')
  check('a host without the split column shows no button', true)
  await evaluate('window.__host("full")')
  await waitFor('window.__snapshot().splitButton === true', 10_000, 'the button to come back with the column')
  const restored = await snapshot()
  check('no page errors', restored.errors.length === 0, restored.errors.join(' | '))
  check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '))
} finally {
  socket.close()
  chrome.kill('SIGTERM')
  server.close()
  // Chrome may still be writing its profile out while it shuts down; a leftover
  // temp directory is not worth failing the check over.
  await sleep(300)
  try {
    rmSync(USER_DATA, { recursive: true, force: true, maxRetries: 5 })
  } catch {
    /* the next run clears it */
  }
}

if (failures > 0) {
  log(`NAVIGATE FAILED (${String(failures)})`)
  process.exitCode = 1
} else {
  log('NAVIGATE OK')
}
