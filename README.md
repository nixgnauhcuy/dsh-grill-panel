# dsh-grill-panel

English | [中文](README.zh.md)

[![ci](https://github.com/nixgnauhcuy/dsh-grill-panel/actions/workflows/ci.yml/badge.svg)](https://github.com/nixgnauhcuy/dsh-grill-panel/actions/workflows/ci.yml)

Answer a **Grill Me** round in the DSH right sidebar: the questions come from the
transcript, the choices become clickable, and the answers go back as one plain
message — without typing into the composer and without touching the draft you
already have there.

The Skill is unchanged. `grill-me` still invokes `grilling`, the assistant still
writes its rounds into the transcript, and you can still answer by hand.

## What it does

- Watches committed session events. A round only counts when the Skill was
  actually invoked — a `skill` tool call naming `grilling`/`grill-me`, or an
  injected `user/message` whose `source.kind` is `skill-invocation`. Once armed,
  the panel stays armed for that session (Grill Me is an interview that spans
  several turns); invoking any *other* Skill disarms it.
- Parses the round's grammar from the assistant message: `❓ **Qn** - **Title**`
  headers, `A:`/`A)`/`1.`-style options, and `➡️` recommendations. It only shows
  buttons when the option list is unambiguous; anything half-matched is left in
  the chat as ordinary text. Both the line-per-option layout and the
  one-paragraph `(A) … (B) … (C) …` layout are understood, and so is a
  `Q8. …` line followed by one `选项：a) …；b) …；c) …` line (`推荐 a` still
  highlights). Full-width punctuation (`Q1｜…` separators, `（A）`/`A）` options)
  and an option's own badge (`…【推荐】`) are read the same way. A message
  without any `❓` counts as a round only when at least two of its questions each
  carry two or more options.
- Highlights the options a recommendation points at (`先 A，B 次之` marks A and B;
  a ranking such as `A > B > C` marks only the first entry; anything after
  `因为`/`由于` is treated as the explanation, not a recommendation). Highlighting
  never preselects — the click stays yours.
- The sidebar chip draws a question-mark glyph before its title: the bundle
  registers `sidebar.right.pane.tab.title` for its own kind, and the same glyph
  is the guide capsule's icon. A host without that seat keeps the plain title.
- Opens the right-sidebar tab when a new round lands while that session is on
  screen, or when you switch back to a session whose round this Client has
  already seen. History replay and page reloads never pop the panel open.
- Sends one message per submission, e.g.

  ```
  Grill Me answers:
  Q1. Transport for the new client: local socket
  Q2. Scope of the migration: deprecate in 0.4
  ```

  Every question accepts several picks; the answer lists all selected options in
  option order (`web / desktop`) and the interviewer reads the combination. A
  custom answer always wins over a stale click.

## Install

The package carries both halves: a Host row (the `grillMe` session projection)
and a Client bundle (the sidebar tab). One profile entry mounts both.

### From this repository (recommended)

```powershell
dsh plugin --profile desktop add github:nixgnauhcuy/dsh-grill-panel#<full-40-char-commit>
```

Pin a full commit SHA: DSH resolves a git installation's origin only for
`git+https://…#<sha>` (optionally `path:<subdir>`), and upgrades are manual for
git-installed bundles. `lib/` is committed, so nothing is built at install time —
the package has no runtime dependencies.

Then restart DeepSeek Harness. To remove it:

```powershell
dsh plugin --profile desktop remove dsh-grill-panel
```

### From the plugin market (Discover)

This repository publishes its own market index:

```
https://raw.githubusercontent.com/nixgnauhcuy/dsh-grill-panel/main/market/index.json
```

Open **Plugins → Discover → Add index source**, paste that URL, and the entry
shows up with its description and version list. **Install** pins the same git
commit the GitHub install above pins; **Update** appears when a newer release is
listed. The index is `market/index.json` (format 1, validated by
`@deepseek-ai/dsh-plugin-market-index`), and `scripts/market.mjs` regenerates it
from `package.json` and git:

```powershell
node scripts/market.mjs           # add the current version at HEAD
node scripts/market.mjs --check   # fail unless HEAD is listed (CI gate)
```

The release gate accepts a listed commit that the tag contains, so the order is:
commit the code, run `node scripts/market.mjs` (it pins that commit), commit
`market/index.json`, then tag.

### From a release zip (no Node, no git)

Download `dsh-grill-panel-<version>.zip` from
[Releases](https://github.com/nixgnauhcuy/dsh-grill-panel/releases), unzip it, and
point the bundled installer at the target profile:

```powershell
node dsh-grill-panel/scripts/install.mjs --profile "$env:DSH_PROFILE_DIR"
```

`install.mjs` finds the profile from `DSH_PROFILE_DIR`, or falls back to
`~/.dsh/profiles/<DSH_PROFILE or desktop>`; `--profile <dir>` points it somewhere
explicit. It copies `lib/`, `locale/`, `package.json`, `cordis.patch.yml`,
`LICENSE`, the README and itself into `<profile>/node_modules/dsh-grill-panel`,
then appends the name to `dsh.profile.bundles` in the profile's `package.json`.
Running it twice is harmless; it never touches `dependencies`, because the package
is not published to npm.

To remove it:

```powershell
node dsh-grill-panel/scripts/install.mjs --uninstall
```

No Node on the target? Do what the installer does by hand:

- copy `lib/`, `locale/`, `package.json`, `cordis.patch.yml` and `README.md` into
  `<profile>/node_modules/dsh-grill-panel/`;
- append `"dsh-grill-panel"` to `dsh.profile.bundles` in `<profile>/package.json`;
- restart DSH.

Requirements: DSH `>=0.2.2-rc.3 <0.3.0` (declared in `engines.dsh`) with the
`@deepseek-ai/dsh-client-ui-sidebar-right` package present — it ships in the
stock desktop app. The plugin needs no permissions and no API keys.

### Working on it

```powershell
node scripts/build-client.mjs   # writes lib/ (committed, since there is no install-time build)
node --test "test/*.test.mjs"   # 39 checks
node scripts/pack.mjs           # dist/dsh-grill-panel-<version>.zip
node scripts/market.mjs         # market/index.json for Discover
node scripts/install.mjs        # local profile install for manual testing
```

## What it will not do

- It never edits the Skill files, the agent instructions, or the installed
  packages.
- It never turns a non-armed message into buttons, and never invents option
  labels from prose.
- It never writes to the composer: answers go through the session's
  conversation scope (`conversation.send`), so the draft, attachments and queue
  are untouched.
- A failed send shows the error in the panel and keeps your selections; nothing
  is retried silently.

## Layout

| Path | Role |
| --- | --- |
| `src/index.js` | Host plugin: registers the `grillMe` projection |
| `src/shared/round.js` | The round grammar and answer serialization (shared) |
| `src/shared/arming.js` | Invocation evidence extracted from events (shared) |
| `src/client/panel.js` | Sidebar tab body, written without JSX or imports |
| `scripts/build-client.mjs` | Copies the Host half and emits `lib/client.js` |
| `scripts/install.mjs` | Copies the package into a profile and registers the bundle |
| `scripts/pack.mjs` | Writes the distributable zip into `dist/` |
| `scripts/market.mjs` | Regenerates `market/index.json` and checks it against HEAD |
| `market/index.json` | The plugin market index this repository serves |
| `cordis.patch.yml` | The one Host row this bundle inserts |

`lib/` is committed on purpose: a git-installed bundle is copied as-is, so the
built Client half must be in the repository. The Client bundle is a classic
script that registers itself with `window.__ModuleLoader__.load({ id, factory })`;
the factory resolves `react` from DSH's module table and never touches the DOM at
load time.

## Known limits

- Round detection is grammar-based, not semantic: a reply that *quotes* the
  Grill Me format while armed will parse. That is the documented trade-off of
  arming per session instead of per round.
- A question whose option list the parser cannot prove is shown as prose, not as
  an incomplete control.
- The panel sends with `queue` mode, so an answer can land while the agent is
  still finishing the round's turn.

## License

[MIT](LICENSE)
