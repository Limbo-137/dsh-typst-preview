/**
 * The page half of `scripts/navigate-check.mjs`.
 *
 * Loaded as a classic script before the built `lib/client.js`, so the module
 * table and the transports are already stubbed when the bundle registers. The
 * tab mounts on `load`, i.e. after the bundle has run, and exposes two probes
 * the driver evaluates over CDP: `__snapshot()` and `__navigate({ line })`.
 *
 * Nothing here talks to a host: the source pages are generated, so the check
 * claims only what it can prove — a line navigation brings the source face
 * forward, pages the file in until the line exists, marks it, and scrolls it
 * into view.
 */

const TOTAL_LINES = 200
const PAGE_LINES = 30
const SESSION = 's1'
const FILE = '/w/probe.typ'
const CONTENT_ID = 'dsh-resource://file/session/s1/w/probe.typ'

const sourceRequests = []
const errors = []
window.addEventListener('error', (event) => errors.push(String(event.message)))
window.addEventListener('unhandledrejection', (event) => errors.push(`unhandled rejection: ${String(event.reason)}`))
window.__renderError = undefined

/* ------------------------------------------------------------- the host routes */

/** One page of the probe file, in the shape `/api/typst-preview/source` answers. */
function pageAt(offset) {
  const last = Math.min(TOTAL_LINES, offset + PAGE_LINES - 1)
  const lines = []
  for (let line = offset; line <= last; line += 1) lines.push(`line ${line} of the probe file`)
  return {
    ok: true,
    file: FILE,
    offset,
    lines: lines.length,
    eof: last >= TOTAL_LINES,
    nextOffset: last + 1,
    text: lines.join('\n'),
    classes: ['typst-text'],
    spans: [],
  }
}

function json(value) {
  return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
}

window.fetch = async (input, init) => {
  const url = String(input)
  if (url.includes('/api/typst-preview/source')) {
    sourceRequests.push(url)
    let offset = 1
    try {
      offset = Number(JSON.parse(String(init?.body ?? '{}')).offset ?? 1)
    } catch {
      /* a malformed body is the host's problem, not this stub's */
    }
    return json(pageAt(Number.isFinite(offset) && offset >= 1 ? offset : 1))
  }
  if (url.includes('/api/typst-preview/open')) {
    return json({ ok: true, token: 'stub-token', url: '/stub-preview', ws: '/stub-ws', file: FILE, root: '/w' })
  }
  if (url.includes('/api/typst-preview/close')) return json({ ok: true, stopped: true })
  if (url.includes('/api/typst-preview/status')) return json({ ok: true })
  return json({ ok: false, error: `unexpected request ${url}` })
}

/* ------------------------------------------------------------- module table */

let spec
window.__ModuleLoader__ = {
  load(value) {
    spec = value
  },
}

/* ------------------------------------------------------------------ mounting */

window.addEventListener('load', () => {
  if (spec === undefined) {
    errors.push('the client bundle never registered')
    return
  }
  // `createElement(type, props, key)` overwrites `props.children` with the third
  // argument, so the automatic runtime's separate key must go back into props.
  const jsx = (type, props, key) =>
    window.React.createElement(type, key === undefined || key === null ? props : { ...props, key })
  const client = spec.factory((id) => {
    if (id === 'react') return window.React
    if (id === 'react/jsx-runtime') {
      return { Fragment: window.React.Fragment, jsx, jsxs: jsx, jsxDEV: jsx }
    }
    if (id === '@deepseek-ai/dsh-client-ui-primitives') {
      return { CodeBlock: () => null, writeClipboard: async () => true }
    }
    throw new Error(`unexpected require ${id}`)
  })
  client.installStyles()

  let navigation = { params: { line: 120 }, revision: 0 }
  /** What the stubbed column answers for a split, and what the tab then asks for. */
  const splitState = { blocked: undefined, splitResult: 'pane-2' }
  /** Every `tab.actions.openResource` the tab makes. */
  const opened = []
  /** `full` = a host with the split column; `plain` = one that predates it. */
  let hostMode = 'full'
  const stage = document.getElementById('stage')
  const root = window.ReactDOM.createRoot(stage)

  function tabInfo() {
    return {
      panel: { id: 'panel-1' },
      tab: {
        ...(hostMode === 'full'
          ? {
              actions: {
                openResource: (address, options) => {
                  opened.push({ address, options })
                },
              },
            }
          : {}),
        id: 'tab-1',
        kind: 'typst-preview',
        contentId: CONTENT_ID,
        visible: true,
        multiple: false,
        signal: new AbortController().signal,
        navigation: { params: navigation.params, revision: navigation.revision },
      },
      sidebar: { fullscreen: false },
    }
  }

  class Boundary extends window.React.Component {
    static getDerivedStateFromError(error) {
      window.__renderError = String(error && error.stack ? error.stack : error)
      return { failed: true }
    }
    render() {
      return this.state && this.state.failed ? null : this.props.children
    }
  }

  function props() {
    return {
      sessionId: SESSION,
        useTabInfo: tabInfo,
        useSessions: (select) => select({ byId: { [SESSION]: { cwd: '/w' } } }),
        useResource: () => ({ status: 'ready', value: { absolutePath: FILE } }),
        read: async () => ({ text: '', offset: 1, eof: true }),
      t: (key) => key,
      ...(hostMode === 'full'
        ? { panes: { split: () => splitState.splitResult, blocked: () => splitState.blocked } }
        : {}),
    }
  }

  function render() {
    root.render(
      window.React.createElement(Boundary, null, window.React.createElement(client.TypstPreviewTab, props())),
    )
  }

  /** Swap the stubbed host between the split column and one without it. */
  window.__host = (mode) => {
    hostMode = mode === 'plain' ? 'plain' : 'full'
    render()
  }
  window.__splitState = splitState
  window.__opened = opened

  window.__navigate = (params) => {
    navigation = { params, revision: navigation.revision + 1 }
    render()
  }

  window.__snapshot = () => {
    const body = document.querySelector('[data-typst-stage="source"]')
    const row = document.querySelector('[data-typst-target="true"]')
    const bounds = body === null ? undefined : body.getBoundingClientRect()
    const rowBounds = row === null ? undefined : row.getBoundingClientRect()
    return {
      sourceVisible: body !== null && body.style.display !== 'none',
      target: row === null ? null : Number(row.getAttribute('data-typst-line')),
      rows: body === null ? 0 : body.querySelectorAll('[data-typst-line]').length,
      scrollTop: body === null ? -1 : Math.round(body.scrollTop),
      targetInView:
        bounds !== undefined &&
        rowBounds !== undefined &&
        rowBounds.top >= bounds.top - 1 &&
        rowBounds.bottom <= bounds.bottom + 1,
      sourceRequests: sourceRequests.length,
      splitButton: document.querySelector('[data-typst-tool="split"]') !== null,
      contentId: CONTENT_ID,
      openRequests: opened.length,
      renderError: window.__renderError,
      errors,
    }
  }

  render()
})
