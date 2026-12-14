# Disposable-profile evidence: install, start, uninstall, rollback

This is the evidence DSH STORE's remediation asks for ("一次性 Profile 的安装、启动与卸载证据").
It was produced on a throwaway `DSH_HOME`, never on the real profile, and every command below is
reproducible by anyone with the same host. It is not a security audit, and it does not claim
Linux or Windows coverage.

- **Tested commit**: `2e07f4f3c0fae36528933eb3e61330dd46217805` (the manifest change that
  declares `engines.node` and `dsh.compatibility`). This document was added afterwards and
  changes no runtime code. The same run was repeated on **DSH `0.1.5-rc.2` with plugin `0.3.3`**
  and is recorded verbatim in [the second run](#second-run-dsh-015-rc2-plugin-033) below.
- **Host**: macOS (darwin arm64), Node `v22.23.2`, DSH `0.1.5-rc.1`, tinymist `v0.15.0-rc1`.
- **Isolation**: `DSH_HOME=/tmp/dsh-evidence` with its own `profiles/web/package.json`
  (`bundles: [@deepseek-ai/dsh-base, @deepseek-ai/dsh-web-app, dsh-typst-preview]`). The real
  `~/.dsh` was never written to; the app's own token was read from its boot line and used
  through a cookie jar.
- **Cleanup**: the temp home was deleted and the run left **no** `tinymist` processes behind.

## Install

```console
$ pnpm add "github:Limbo-137/dsh-typst-preview#2e07f4f3c0fae36528933eb3e61330dd46217805"
Progress: resolved 8, reused 7, downloaded 1, added 8, done
dependencies:
+ dsh-typst-preview 0.3.1
Done in 5.9s using pnpm v11.25.0

$ node -e "const d=require('./node_modules/dsh-typst-preview/package.json');console.log(d.version, JSON.stringify(d.engines), JSON.stringify(d.dsh.compatibility))"
0.3.1 {"node":">=22"} {"dsh":">=0.1.5-rc.1 <0.2.0","dshReleases":{"0.1.5-rc.1":"compatible"},"profiles":["web"]}

$ ls node_modules/dsh-typst-preview/lib/index.js node_modules/dsh-typst-preview/lib/client.js
node_modules/dsh-typst-preview/lib/client.js  node_modules/dsh-typst-preview/lib/index.js
```

No lifecycle script ran (the package declares none) and no build was attempted: `lib/` is
committed, so the install is a checkout of the published artifact.

## Start

```console
$ DSH_HOME=/tmp/dsh-evidence dsh --profile web --port 3099 --no-open
dsh web: http://127.0.0.1:3099/?token=…

$ curl -s -b jar http://127.0.0.1:3099/api/typst-preview/status
{"ok":true,"executable":"/Users/limbo/.local/bin/tinymist","pagePrefix":"/api/typst-preview/p/",
 "wsPrefix":"/api/typst-preview/ws/","highlight":{"enabled":true,"lines":800,"servers":[]},
 "processes":0,"instances":[]}

$ curl -s -X POST -d '{"file":"/tmp/dsh-evidence/ws/evidence.typ","cwd":"/tmp/dsh-evidence/ws",
                       "sessionId":"evidence","invert":"never"}' …/api/typst-preview/open
open ok: True | token: 63dac0c0 | url: /api/typst-preview/p/63dac0c0f2f50deca2/

$ curl -s -o /dev/null -w '%{http_code} %{size_download} bytes\n' …/api/typst-preview/p/63dac0c0f2f50deca2/
200 1647735 bytes

$ curl -s -X POST -d '{"file":"…/evidence.typ","offset":1}' …/api/typst-preview/source
source route ok: True | class list | lines 4

$ curl -s -X POST -d '{"token":"…"}' …/api/typst-preview/close   ; # then:
instances 0 | processes 0
```

The 1.65 MB body is tinymist's own preview page served through the plugin's proxy; the source
route is the semantic-token path added in v0.3.0. Closing the tab returns both counts to zero.

## Uninstall

Same disposable profile, same probe, with the plugin row present and then removed:

```console
-- plugin NOT in the profile (uninstalled) --
  app root                  HTTP 200
  /api/typst-preview/status HTTP 404
  not found

-- plugin installed again (same disposable profile) --
  app root                  HTTP 200
  /api/typst-preview/status HTTP 200
  {"ok":true,"executable":"/Users/limbo/.local/bin/tinymist",…
```

Removing the dependency and the `dsh.profile.bundles` entry is enough: the app boots without it
and the plugin's routes are gone (404), while the app itself keeps serving (200).

## Rollback

```console
$ pnpm add "github:Limbo-137/dsh-typst-preview#v0.3.0"
+ dsh-typst-preview 0.3.0
Done in 3.9s using pnpm v11.25.0
rolled back to version 0.3.0
v0.3.0 plugin serves again: ok = True | processes = None
```

`processes = None` is the point: the older release predates that status field, so the probe is
looking at the rolled-back build, not at a cached one.

## What this evidence does not cover

- Only macOS arm64 with Node 22.23.2, DSH 0.1.5-rc.1 and DSH 0.1.5-rc.2. The manifest declares
  `>=22` and `0.1.5-rc.1`/`0.1.5-rc.2` `compatible` for exactly that reason; other releases are
  `unknown` until tested.
- No visual check: the preview page was verified by HTTP status and byte count, not by eye.
- No security review. The plugin spawns a local `tinymist`, reads the `.typ` files it is asked
  about and proxies its own child processes over the app origin — see the permissions section in
  the README for the exact bounds, and expect `user-reviewed` rather than an automatic pass for
  a plugin whose whole job is to drive an external compiler.

## Second run: DSH `0.1.5-rc.2`, plugin `0.3.3`

Same protocol as above, repeated on the next release so the `0.1.5-rc.2: compatible` claim in the
manifest rests on the same kind of transcript rather than on a version-range argument.

- **Tested artifact**: the packed release tarball (`dsh-typst-preview-0.3.3.tgz`, published as the
  release asset `dsh-typst-preview.tgz`) — installed from that file rather than through a
  working-tree link; its checksum is in the release's own notes.
- **Host**: macOS (darwin arm64), Node `v22.23.2`, tinymist `v0.15.0-rc1`. The `dsh` binary on
  `PATH` stamps itself `0.1.5-rc.1`, but its `^0.1.5-rc.1` ranges resolve upward, so the shell it
  boots is **`0.1.5-rc.2`**; that was read back off disk rather than assumed:
  `@deepseek-ai/dsh-base` and `@deepseek-ai/dsh-web-app` both resolve to `…/0.1.5-rc.2/…`.
- **Isolation**: `DSH_HOME=/tmp/dsh-evidence-rc2`, a profile created by the CLI itself. The real
  `~/.dsh` was never written to; the app's token was read from its boot line and used through a
  cookie jar.
- **Cleanup**: the temp home was deleted (`rm -rf /tmp/dsh-evidence-rc2`) and the run left **no**
  `tinymist` processes behind.

### Install

```console
$ DSH_HOME=/tmp/dsh-evidence-rc2 dsh plugin --profile web add /…/dsh-typst-preview-0.3.3.tgz
dsh: initialized profile web at /tmp/dsh-evidence-rc2/profiles/web
dependencies:
+ dsh-typst-preview file:/…/dsh-typst-preview-0.3.3.tgz
Done in 239ms using pnpm v11.25.0

$ node -e "const d=require('./node_modules/dsh-typst-preview/package.json');console.log(d.version, JSON.stringify(d.engines), JSON.stringify(d.dsh.compatibility))"
0.3.3 {"node":">=22"} {"dsh":">=0.1.5-rc.1 <0.2.0","dshReleases":{"0.1.5-rc.1":"compatible","0.1.5-rc.2":"compatible"},"profiles":["web"]}

$ node -e "const s=require('./node_modules/dsh-typst-preview/package.json').scripts||{};console.log(Object.keys(s).filter(k=>/install|prepare|prepack|postpack/.test(k)))"
[]

$ ls -la node_modules/dsh-typst-preview/lib/index.js node_modules/dsh-typst-preview/lib/client.js
-rw-r--r--  wheel  47832 node_modules/dsh-typst-preview/lib/index.js
-rw-r--r--  wheel  39840 node_modules/dsh-typst-preview/lib/client.js
```

### Start

```console
$ DSH_HOME=/tmp/dsh-evidence-rc2 dsh --profile web --port 3099 --no-open
dsh web: http://127.0.0.1:3099/?token=…

$ curl -s -b jar http://127.0.0.1:3099/api/typst-preview/status
{"ok":true,"executable":"/Users/limbo/.local/bin/tinymist","pagePrefix":"/api/typst-preview/p/",
 "wsPrefix":"/api/typst-preview/ws/","highlight":{"enabled":true,"lines":800,"servers":[]},
 "processes":0,"instances":[]}

$ curl -s -X POST -d '{"file":"/tmp/dsh-evidence-rc2/ws/evidence.typ","cwd":"/tmp/dsh-evidence-rc2/ws",
                       "sessionId":"evidence-rc2","invert":"never"}' …/api/typst-preview/open
{"ok":true,"token":"578108ddfec3e0dc76","url":"/api/typst-preview/p/578108ddfec3e0dc76/",
 "ws":"/api/typst-preview/ws/578108ddfec3e0dc76",…}

$ curl -s -o /dev/null -w '%{http_code} %{size_download} bytes\n' …/api/typst-preview/p/578108ddfec3e0dc76/
200 1647735 bytes

$ curl -s -X POST -d '{"file":"…/evidence.typ","offset":1}' …/api/typst-preview/source
{"ok":true,…,"lineCount":5,"lines":5,"eof":true,"nextOffset":6,"text":"#set text(font: …"}

$ curl -s -b jar …/api/typst-preview/status      # instance is live
… "highlight":{"enabled":true,"lines":800,"servers":[{"root":"/tmp/dsh-evidence-rc2/ws","files":1}]},
   "processes":1,"instances":[{"token":"578108ddfec3e0dc76",…

$ curl -s -X POST -d '{"token":"…"}' …/api/typst-preview/close   ; # then:
{"ok":true,"stopped":true} | processes 0
```

The 1,647,735-byte body is the same byte count as the `0.1.5-rc.1` run above, and the page route,
the WebSocket rewrite and the semantic-token source route all behave identically.

### Client half

The browser half is the other half of the compatibility question, and it is the half that touches
a versioned shell API. Two checks, both against the shell that actually served this instance:

```console
$ curl -s …/ | grep -o 'dsh-typst-preview/client.js'
dsh-typst-preview/client.js            # the rc.2 shell preloads our client bundle
```
```js
// the shell's frozen module table, and the module it points at (from the served bundle):
//   "@deepseek-ai/dsh-client-ui-primitives": Zg
//   const Zg = Object.freeze({ …, CodeBlock: a8, …, writeClipboard: Rn })
```

So the specifier the plugin's client bundle `require()`s is still registered under rc.2, and both
symbols it uses are still exported. A headless browser reached the app in the same run and
confirmed the bundle is really requested at boot; `scripts/gui-check.mjs` then stopped on
*fixture* grounds (a throwaway home has no session to open), not on anything the plugin did, so
the click-through of the Sidebar tab was **not** repeated in this run — the client half is covered
by the module-table check above, by `scripts/render-check.mjs`, and by the fact that the `lib/`
tree rebuilt against `@deepseek-ai/dsh-client-ui-primitives@0.1.5-rc.2` is byte-identical to the
one built against `0.1.5-rc.1`.

### Uninstall

```console
-- plugin NOT in the profile (uninstalled) --
  app root                   HTTP 303
  /api/typst-preview/status  HTTP 404
  not found
```

Same conclusion as before: dropping the dependency and the `dsh.profile.bundles` entry is enough —
the app boots and keeps serving, the plugin's routes are gone.

## Third run: DSH `0.1.7-rc.2` (the desktop app), plugin `0.3.4`

The native app stopped shipping a `dsh` CLI on `PATH` and runs its profile from an asar-packed
runtime, so this run first had to reproduce the app's own conditions rather than assume them.

- **Tested artifact**: the packed release tarball `dsh-typst-preview-0.3.4.tgz` (published as the
  release asset `dsh-typst-preview.tgz`), installed from that file.
- **Host**: macOS arm64, with the desktop app's **bundled** runtime —
  `@deepseek-ai/dsh-desktop-runtime` `0.1.7-rc.2`, Node `v24.21.0`, pnpm `11.7.0`; tinymist
  `v0.15.0-rc1` at `~/.local/bin/tinymist`.
- **The condition that matters**: the app's *host process* runs with
  `PATH=/usr/bin:/bin:/usr/sbin:/sbin` (read off the live process), so `tinymist` is **not** on
  `PATH`. Everything below was run with exactly that `PATH`.
- **Isolation**: `DSH_HOME=/tmp/dsh-017b`, profile created by the app's own CLI, invoked without
  Electron's UI as
  `ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" "…/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js"`.
  The real `~/.dsh` was never written to.
- **Cleanup**: the temp home was deleted and the run left **no** `tinymist` processes behind.

### Install

```console
$ DSH_HOME=/tmp/dsh-017b PATH=/tmp/dsh-bin:/usr/bin:/bin:/usr/sbin:/sbin \
    ELECTRON_RUN_AS_NODE=1 "…/DeepSeek Harness" "…/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js" \
    plugin --profile web add /…/dsh-typst-preview-0.3.4.tgz
dependencies:
+ dsh-typst-preview file:/…/dsh-typst-preview-0.3.4.tgz
Done in 392ms using pnpm v11.7.0

$ node -e "const d=require('./node_modules/dsh-typst-preview/package.json');console.log(d.version, JSON.stringify(d.dsh.compatibility))"
0.3.4 {"dsh":">=0.1.5-rc.1 <0.1.6-0 || >=0.1.7-rc.1 <0.2.0-0",
       "dshReleases":{"0.1.5-rc.1":"compatible","0.1.5-rc.2":"compatible","0.1.7-rc.2":"compatible"},
       "profiles":["web"]}
```

The version the app enforces is not this field. `evaluatePluginCompatibility` in
`@deepseek-ai/dsh-app-boot` reads only `peerDependencies` whose name is `@deepseek-ai/dsh` or starts
with `@deepseek-ai/dsh-`, and tests them with `semver.satisfies(runtime, range,
{ includePrerelease: true })`; `engines.dsh` and `dsh.compatibility` are declarative — the manifest
package's own README says so ("Current installers and loaders do not enforce `dsh.manifestVersion`
or `engines.dsh`"). With `includePrerelease: true` the plugin's peer `^0.1.5-rc.1` admits
`0.1.7-rc.2`, which is why the install is not refused; the declared range above is what a *reader*
and the storefront see, and it is written the awkward way on purpose (see the README).

### Start

```console
$ DSH_HOME=/tmp/dsh-017b PATH=/usr/bin:/bin:/usr/sbin:/sbin \
    ELECTRON_RUN_AS_NODE=1 "…/DeepSeek Harness" "…/bin.js" --profile web --port 3099 --no-open
dsh web: http://127.0.0.1:3099/?token=…

$ curl -s -b jar …/api/typst-preview/status
{"ok":true,"executable":"/Users/limbo/.local/bin/tinymist",…,"processes":0,"instances":[]}

$ curl -s -X POST -d '{"file":"/tmp/dsh-017b/ws/probe-typst.typ","cwd":"/tmp/dsh-017b/ws",
                       "sessionId":"native","invert":"never"}' …/api/typst-preview/open
{"ok":true,"token":"124344d7d7e430d262","url":"/api/typst-preview/p/124344d7d7e430d262/",
 "ws":"/api/typst-preview/ws/124344d7d7e430d262",…}

$ curl -s -o /dev/null -w '%{http_code} %{size_download} bytes\n' …/api/typst-preview/p/124344d7d7e430d262/
200 1647738 bytes

$ curl -s -X POST -d '{"file":"…/probe-typst.typ","cwd":"…/ws","offset":1}' …/api/typst-preview/source
{"ok":true,…,"lineCount":6,"lines":6,"eof":true,"classes":["comment","string","raw","keyword",…]}

$ curl -s -X POST -d '{"token":"…"}' …/api/typst-preview/close   ; # then processes 0
{"ok":true,"stopped":true}
```

### The bug this run found

The same source route against **plugin 0.3.3** on the same host answered

```json
{"ok":false,"error":"spawn tinymist ENOENT"}
```

while the preview route answered normally. The two halves did not agree on which `tinymist` they
run: the preview manager resolves the configured name once (`resolveTinymistPath`: `PATH` first,
then `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.cargo/bin`), and the source
highlighter was handed the *raw* config value (`'tinymist'`), which it then `spawn`s with a
`cwd`. Under a shell whose `PATH` includes `~/.local/bin` both work and the difference is
invisible; under the desktop app's `/usr/bin:/bin:/usr/sbin:/sbin` the source face degrades to the
plain paged reader. 0.3.4 passes the resolved executable to the highlighter, and the transcript
above is what that looks like — the preview *and* the token runs, on a `PATH` with no `tinymist` on
it at all. `node scripts/smoke.mjs` now fails on the old code and passes on the new one for the
same reason.

### Client half

The session-scoped tab body is still the documented pair: `ctx.sidebarRightTabs.register({ id, kind,
patterns?, priority?, canOpen?, title, guide?, keepMounted? })` and
`ctx.slots.register({ name: 'sidebar.right.pane.tab', key: definition.id }, Body)` reading
`{ sidebar, panel, tab }` from the framework-injected `useTabInfo()`. That is verbatim what the
0.1.7 package's own README prescribes and what its shipped `files`, `documentpreview`, `plan`,
`schedule`, `browser`, `terminal` and `subagent` types do, and the `.typ` claim still wins: the
built-in text preview registers as `priority: 'fallback'` over `dsh-resource://file/**`, the
plugin as `priority: 'extension'` over `*.typ`, and the resolver ranks by band first.

```console
$ node -e "…performance.getEntriesByType('resource')…"   # in a headless Chrome on the running app
dsh-typst-preview/client.js            # fetched, in the same bundle request as the shell's own plugins
                                         # console errors: none
```

**Not covered**: the pixel-level click-through of the new docking panel. The right bar in 0.1.7 is
a `data-rightbar-*` DockKit surface whose expand control moved into the conversation header's
corner seat — the control keeps its `data-sidebar-right-expand` attribute, but the two selectors
`scripts/gui-check.mjs` drives the panel with (`data-dockkit-add-tab`, `data-files-state`) are gone,
and the script's session fixture is stale as well (a throwaway home lists no session row, so it
never reaches the panel). The client half is therefore covered by the registration contract above,
by the fetched-and-errorless bundle, and by `scripts/render-check.mjs` — not by an eye on the panel.

### The desktop app has a second origin (found by this run, fixed in 0.3.5)

Reported from the app: the tab mounts and the **source** face works, but the **preview** stays
blank. The app's own code explains it.

- `DeepSeek Harness.app` serves its window from `dsh-app://app/`. Its main bundle registers
  `protocol.handle("dsh-app", …)`, whose `app` branch hands the request to
  `forwardWebRequest(request, hostUrl, hostCookie)` — an ordinary HTTP forward. That is why every
  `fetch` the tab makes (`open`, `close`, `source`) answers normally.
- A WebSocket cannot travel that way. The shell says so itself: `@deepseek-ai/dsh-api-gateway`
  builds its own socket as
  `new URL(REMOTE_STREAM_MUX_PATH.slice(1), globals.__DSH_TRANSPORT__?.streamBaseUrl ?? document.baseURI)`
  — a fallback to `streamBaseUrl` that only exists because the document's own base is not usable —
  and `@deepseek-ai/dsh-client-connection/README.md` describes the field as "the HTTP origin of its
  owned Host … the Gateway uses that origin for its WebSocket".
- The plugin rewrites tinymist's socket to
  `new URL("/api/typst-preview/ws/<token>", window.location.href)`, a **relative** path. Served
  through `dsh-app://app/api/typst-preview/p/<token>/`, that resolves against a `dsh-app:` URL, and
  no WebSocket can be constructed from a scheme that is not http(s)/ws(s). The page loads; the
  socket never opens; the render never arrives. Source worked all along because it is a `fetch`.

0.3.5 resolves the preview document — and the toolbar's "open in new tab" — against
`__DSH_TRANSPORT__.streamBaseUrl` when the shell publishes one. The document then lives on the
app's HTTP origin, its own relative socket resolves to `ws://127.0.0.1:19387/…`, and that request
still satisfies the plugin's same-origin fence (`Origin` host equals `Host`). In a browser the
global is absent and the paths are used unchanged.

**What was verified for this fix**: framing the absolute
`http://127.0.0.1:19387/api/typst-preview/p/<token>/` inside an ordinary HTTP document rendered the
compiled file (4 SVG nodes and the probe's own text) in a headless browser, so the page and its
data path are intact when addressed that way; `smoke`, `leak-check` and `render-check` stay green,
in the last case with no `tinymist` on `PATH`. **What was not**: the desktop document itself — the
app's window needs a one-time token, so a `dsh-app://app` page embedding that frame could not be
reproduced from outside the app. That half rests on the shell using the same field for exactly the
same reason.

### A dead token looked exactly like "the preview never opens" (fixed in 0.3.6)

The report that followed 0.3.5 came with a console capture: tinymist's page had loaded — its own
"plugin initialized, build info" line is in it — and then the same WebSocket failed over and over:

```
WebSocket connection to 'ws://127.0.0.1:19387/api/typst-preview/ws/d4d9b7a359264353b6e' failed
CloseEvent {…, code: 1006, …}
```

Note the URL: **absolute, on the HTTP origin**. That is what 0.3.5 was for, and it is what the
page now gets. The socket still failed because the *token was dead*: probing the running app shows
the difference plainly.

```console
# live token
$ curl -s -o /dev/null -w '%{http_code}' -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
    -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
    …/api/typst-preview/ws/<live token>
101
# after closing that same instance
$ curl -s -o /dev/null -w '%{http_code}' … …/api/typst-preview/ws/<same token>
000          # the route destroys the socket; a browser reports that as code 1006
```

`open` is idempotent per (file, colour), so any second caller asking for the same file gets the
*same* instance — and closing it takes the first caller's preview with it. That is how the token in
the capture died: this run's own `curl` probes reused and then closed the tab's instance. The
lesson is in the plugin, not only in the probe: the page has no way to notice. It retries the token
it was loaded with, for as long as the tab is open, and nothing on screen distinguishes "instance
gone" from "still compiling".

0.3.6 closes that: while a preview is the visible face, the tab asks
`/api/typst-preview/status` every five seconds and, when its token is no longer listed, re-opens
the preview and reloads the document — a few seconds of blank instead of a permanent one. The check
only ever treats an explicit "not in the list" as gone; an unreachable or unparsable answer is
"unknown" and changes nothing, so a broken host cannot start a re-open loop.

**What was verified**: the two curl outcomes above (101 live, destroyed dead, on the running app),
that the app's own instance for a file survives a relay probe, and that `smoke` (20/20), `leak-check`
and `render-check` stay green. **What was not**: the recovery itself end to end in the app's window
— that still needs a restart to pick the build up.

### What actually blocks the socket, and why 0.3.5 was the wrong turn (fixed in 0.3.7)

0.3.5 moved the preview **document** onto the app's HTTP origin, on the reasoning that a page whose
own base is `dsh-app:` cannot construct the WebSocket its body needs. That reasoning was right about
the scheme and wrong about the remedy. The app decides this itself, in the desktop main bundle:

```js
session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["ws://127.0.0.1/*"] }, (details, callback) => {
  if (hostUrl === void 0 || hostCookie === void 0 || details.webContentsId !== mainWindow?.webContents.id) { callback({}); return }
  const target = new URL(hostUrl)
  if (new URL(details.url).host !== target.host) { callback({}); return }
  const headers = …                    // lower-cased copy of details.requestHeaders
  if (headers.origin !== "dsh-app://app") { callback({ cancel: true }); return }
  callback({ requestHeaders: { ...headers, origin: target.origin, cookie: hostCookie, "sec-fetch-site": "same-origin" } })
})
```

A loopback WebSocket is allowed **only** when its `Origin` is `dsh-app://app`, and then the app
rewrites that origin to the host's real one, attaches the host cookie and marks it same-origin. So:

- **0.3.4 and earlier** — document on `dsh-app://app/…`, socket URL relative. The socket never got as
  far as a handshake: a relative URL there resolves against `dsh-app:`, which is not a scheme a
  WebSocket can be built from. The preview stayed blank. (The original report.)
- **0.3.5** — document moved to `http://127.0.0.1:19387/…`, socket URL therefore absolute and correct,
  but its `Origin` is now the HTTP origin, so the interceptor above **cancels** every attempt. The
  console capture shows exactly that: tinymist's page loaded and ran, and the handshake failed with
  `code 1006` over and over against `ws://127.0.0.1:19387/api/typst-preview/ws/<token>`.
- **0.3.7** — document back on the app's own origin (the host-issued path, as a relative iframe `src`),
  and the **socket address written by the host as an absolute** `ws[s]://<host>/api/typst-preview/ws/<token>`.
  The page is then a document the app owns, its `Origin` is `dsh-app://app`, the interceptor admits and
  rewrites it, and the plugin's own same-origin fence sees the rewritten `Origin` matching `Host`.

The absolute address is built from the request's `Host` (`x-forwarded-proto`/`req.socket.encrypted`
choose `wss`), so a browser gets its own origin and a reverse-proxied deployment still gets a
WebSocket-scheme URL. tinymist's preview page is one self-contained document — two inline scripts and
`data:` URIs, no external assets — so nothing else about the document's origin matters.

**Verified**: the served page now carries
`new URL("ws://127.0.0.1:3099/api/typst-preview/ws/<token>", window.location.href)`, and a headless
browser loading that page still renders the compiled file (4 SVG nodes and the probe's own text);
`smoke` (20/20, no `tinymist` on `PATH`), `leak-check` and `render-check` stay green. **Not verified**:
the app's own window, which needs a restart to take the build — that half rests on the interceptor
above, read out of the shipped main bundle.

## Fourth run: DSH `0.2.0-rc.1`, plugin `0.3.8`

The app was updated from `0.1.7-rc.2` to `0.2.0-rc.1` with the plugin already installed, and the
question was whether it still holds. It does — but the manifest did not, and that turned out to be
the whole story.

- **Runtime**: `@deepseek-ai/dsh-desktop-runtime` `0.2.0-rc.1` (core, `host-webserver`,
  `client-ui-sidebar-right` and `client-ui-primitives` all `0.2.0-rc.1`; cordis still `4.0.4`).
  Tested with the app's own bundle, in a disposable `DSH_HOME`, as in the third run.
- **What did not change**: the app's `ws://127.0.0.1/*` interceptor (same `Origin: dsh-app://app`
  rule, verbatim), `forwardWebRequest`'s origin check and host-cookie injection, the
  `sidebarRightTabs` register contract (`patterns`/`canOpen`/`priority`/`guide`/`keepMounted`), the
  slots the plugin registers into (`sidebar.right.pane.tab` and `.title`, declared by
  `rightbar.session`), `useTabInfo`, `locale.register(ns, localeOrDicts, dict)`, the remote
  `workspaceFiles.read`, and the two primitives symbols (`CodeBlock`, `writeClipboard`). Rebuilding
  the client bundle against `@deepseek-ai/dsh-client-ui-primitives@0.2.0-rc.1` produced a
  **byte-identical** `lib/client.js`, which is the same evidence the 0.1.5 run used.

### The one thing that did break: an install is refused

`dsh plugin --profile web add …` on `0.2.0-rc.1` said no:

```console
dsh: installation rejected: Plugin dsh-typst-preview@0.3.7 is incompatible with dsh 0.2.0-rc.1:
     peerDependencies {"@deepseek-ai/dsh-client-ui-primitives":"^0.1.5-rc.1"}. …
     To accept this risk explicitly, grant the exact-version exemption for
     dsh-typst-preview@0.3.7 on dsh 0.2.0-rc.1 with `dsh plugin allow-version` …
dsh: nothing was installed.
```

That is `evaluatePluginCompatibility` doing exactly what it says on the tin: for every
`@deepseek-ai/dsh*` peer it asks whether the **runtime version** satisfies the range. Our peer range
was `^0.1.5-rc.1`, i.e. `<0.2.0` — so `0.2.0-rc.1` failed it. Note what this is *not*: it is not
about `@deepseek-ai/dsh-client-ui-primitives`'s own version, which tracks the runtime, and it is not
enforced at boot (the already-installed plugin loaded and ran fine). It gates install and update, so
on a fresh profile the plugin would simply have been uninstallable, and in the app it would have
been stuck at whatever version was installed before the upgrade.

0.3.8 widens the peer range to the same explicit prerelease lines as the declared range —
`>=0.1.5-rc.1 <0.1.6-0 || >=0.1.7-rc.1 <0.2.0-0 || >=0.2.0-rc.1 <0.3.0-0` — and adds
`0.2.0-rc.1: compatible` to `dshReleases`. The range was checked against every release we have
evidence for, in both the plain and the `includePrerelease` reading: `0.1.5-rc.1/rc.2`,
`0.1.7-rc.2`, `0.1.7`, `0.2.0-rc.1` and `0.2.0` pass; `0.1.6-alpha.1` and `0.3.0-rc.1` do not.

### Verified after the fix

A **plain** install (no `allow-version` exemption, fresh `DSH_HOME`) succeeds on `0.2.0-rc.1`, and
the installed build then answers end to end:

```console
$ curl -b jar …/api/typst-preview/status          # 200
{"ok":true,"executable":"/Users/limbo/.local/bin/tinymist",…,"processes":0,"instances":[]}
$ # open → page → source → close
page: 200 1647751 bytes
new URL("ws://127.0.0.1:3099/api/typst-preview/ws/<token>", window.location.href)
WebSocket relay: OPEN
close: {"ok":true,"stopped":true}
```

The shell also still preloads `dsh-typst-preview/client.js`, and `smoke` (20/20), `leak-check` and
`render-check` are green on the new baseline. **Not covered**: a first-principles visual pass in the
app's own window — the app has to be restarted onto 0.3.8 for that, and the tabs it already had open
were opened by 0.3.7.

## Fifth run: DSH `0.2.1-rc.5` (the desktop app), plugin `0.3.8` → `0.3.9`

This run is not a disposable-profile pass: the app on this host had already been updated to
`0.2.1-rc.5`, with plugin `0.3.8` installed in its own `desktop` profile, so the checks below ran
against that live installation rather than a throwaway `DSH_HOME`.

### Why the plugin routes are reachable without the app's one-time token

The app answers `/` and most `/api/*` with `401` unless the request carries the one-time token it
prints on boot. The plugin's own routes (`/api/typst-preview/*`) are exempt, which is what made a
header-only check possible.

### Verified on the live app

```console
$ curl -s http://127.0.0.1:51597/api/typst-preview/status
{"ok":true,"executable":"/Users/limbo/.local/bin/tinymist",…}
$ curl -s -X POST …/api/typst-preview/open -d '{"file":"…/typst-preview-probe.typ","cwd":"…"}'
{"ok":true,"token":"d2875ff2ae7131a535","url":"/api/typst-preview/p/d2875ff2ae7131a535/",…}
# page: 200, 1 647 766 bytes; the page builds its socket as
#   new URL("ws://127.0.0.1:51597/api/typst-preview/ws/d2875ff2ae7131a535", window.location.href)
# source: 200, 1068 bytes, 36 lines, with semantic token runs
# relay over the upgraded WebSocket: OPEN
$ curl -s -X POST …/api/typst-preview/close -d '{"token":"d2875ff2ae7131a535"}'
{"ok":true,"stopped":true}    # and the process table was back to zero tinymist processes
```

So the host half — start, page proxy, absolute socket address, relay, source, close — is unchanged
on `0.2.1-rc.5`, which is what the added `"0.2.1-rc.5": "compatible"` entry rests on. `smoke` (20/20)
and `leak-check` (15/15) are unchanged by the version.

### What 0.4.0 adds

A **split** button, shown only on hosts that have the two-pane column (DSH 0.2 and later). It asks
the column's own split — `ctx.sidebarRight.split`, read through `ctx.reflect.get` so that a 0.1.x
host without the service still loads the plugin — to put this file's other face in a second pane,
through `tab.actions.openResource(contentId, { preferNewPane: true, revealIfOpened: false, params:
{ face } })`. The new occurrence reads `params.face` and opens on that face, so the pair is
preview+source instead of two previews. Availability is the column's own word: `splitBlock` is
consulted first, and a column that refuses never reaches the open, because the controller's
`preferNewPane` plan silently degrades to a duplicate tab in the active pane.

### What 0.3.9 adds

A `.typ` line reference now lands on its line. The tab reads `navigation.params.line` (the field the
built-in text preview reads for `line`), brings the **Source** face forward, keeps paging until that
line is loaded, scrolls it into view and marks it with `data-typst-target`. A second navigation to
another line moves the reader again; a line past the end of the file settles at the end instead of
paging forever. The preview face is untouched, and a host that never hands a line over behaves
exactly as before.

`installStyles` is now exported from the client module so the new check can mount the tab with the
real stylesheet.

### How it is checked

- `scripts/render-check.mjs` (now 11/11): rows carry their 1-based source line, no row is marked
  without a navigation, and a navigation target marks exactly one row.
- `scripts/navigate-check.mjs` (8/8, new): mounts the built bundle in headless Chrome over CDP with
  the module table, transports and slot props stubbed, then drives a 200-line file — line 120 must
  arrive after four source pages, be the only marked row, and be scrolled into view; a second
  navigation to line 2 must move the reader; line 9990 must stop at end of file without a request
  loop. It also fails on any page or console error.

### Not covered

- No first-principles **visual** pass in the app's own window: this host denied screen capture
  (`could not create image from display`) and assistive access (`-1728`), so the pixels were never
  inspected.
- The hand-over itself — `openResource(address, { params: { line } })` — is the host's code, taken
  from the same shape the built-in text preview consumes. The check proves what this plugin does
  with a line once it arrives, not that every caller passes one.

### What 0.4.0 adds

A **split** button, shown only on hosts that have the two-pane column (DSH 0.2 and later). It asks
the column's own split — `ctx.sidebarRight.split`, read through `ctx.reflect.get` so that a 0.1.x
host without the service still loads the plugin — to put this file's other face in a second pane,
through `tab.actions.openResource(contentId, { preferNewPane: true, revealIfOpened: false, params:
{ face } })`. The new occurrence reads `params.face` and opens on that face, so the pair is
preview+source instead of two previews. Availability is the column's own word: `splitBlock` is
consulted first, and a column that refuses never reaches the open, because the controller's
`preferNewPane` plan silently degrades to a duplicate tab in the active pane.

### How 0.4.0 is checked

- `scripts/navigate-check.mjs` (now 13/13): the four added assertions stub the column — the button
  appears only with `panes` + `tab.actions`, the click asks for the *other* face in a new pane, a
  column that answers `blocked` is not asked to open anything, and a host without the split face
  shows no button.
- `scripts/render-check.mjs` 11/11, `scripts/smoke.mjs` 20/20 against a real `tinymist`,
  `scripts/leak-check.mjs` 15/15.

### Not covered by 0.4.0

- No live click in the desktop app: the host denies screen capture and assistive access, and the
  desktop profile still installs this plugin from GitHub, so the button could not be reached in the
  running 0.2.1-rc.5 window. The API shape was read out of that app's own `dockkit`/`sidebar-right`
  bundles (`split`, `splitBlock`, `openResource` with `preferNewPane`, `navigation` params), which is
  also where the built-in types take it from.
- The split button is absent on 0.1.x by design; `render-check` still covers the tab body on the
  shape 0.1.x mounts.

### 0.4.1: declaring DSH 0.3.0

DSH 0.3.0-alpha.1 checked the plugin against the primitives **peer** range, because the manifest had
no top-level `engines.dsh` (the `dsh.engines.dsh` field is not read by app-boot), and that range
stopped at `<0.3.0-0`. On a 0.3.0 host the plugin was therefore skipped as a profile bundle
(`skippedBundles`) and installing or updating it was refused. 0.4.1 adds a top-level `engines.dsh`,
extends the range with `>=0.3.0-alpha.1 <0.4.0-0` in all four places (`engines.dsh`,
`dsh.engines.dsh`, `dsh.compatibility.dsh`, the primitives peer), records `0.3.0-rc.2: compatible`,
and moves the build baseline to `@deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.2`.

Evidence gathered without a 0.3.0 runtime: app-boot's `src/plugin-compatibility.ts` is
byte-identical between 0.2.2-rc.5 and 0.3.0-rc.2 (own `engines.dsh` decides alone, otherwise
`@deepseek-ai/dsh*` peers are tested with `includePrerelease`); sidebar-right
`lib/types/index.d.ts` is identical between 0.2.2-rc.5 and 0.3.0-rc.2; primitives still exports
`CodeBlock` (with the same `CodeBlockProps`) and `writeClipboard`, with its browser bundle now at
the `./client` export while the module table resolves the bare id and `<id>/client` to the same
exports; client registration is still `window.__ModuleLoader__.load({ id, factory })`. Typecheck
against the rc.2 types passes, and render 11/11, navigate 13/13, smoke 20/20 and leak 15/15 were
re-run on 0.2.2-rc.5.

Not covered: no DSH 0.3.0 host was started (local Node is 22.23.2; 0.3.0 requires
`^24.22.3 || >=26.13.1`), so the 0.3.0 compatibility is a declaration plus API-diff result, not a
live load and click.
