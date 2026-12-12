# Daintree plugin: Hermes Agent

Standalone Daintree plugin registering the official
[Nous Research Hermes Agent](https://github.com/NousResearch/hermes-agent) CLI
(PyPI `hermes-agent`, console script `hermes`) as a first-class Daintree agent:
named launch in the classic REPL, source-grounded status detection, explicit
session-id resume, first-prompt forms, and off-PATH discovery.

Daintree exposes `contributes.agents` through installed user-scope plugins.
This package follows the standalone convention of
the [Pi](https://github.com/Digital-Frontier-LDA/daintree-plugin-pi) plugin.

## What it contributes

- `agent:register` (the only capability):
  - `id: hermes`, `command: hermes`, base `args: ["chat", "--cli"]` — `--cli`
    forces the classic prompt_toolkit REPL and overrides any
    `display.interface: tui` setting
  - interactive prompt form `hermes chat --cli -q "{prompt}"` (seeds the first
    turn, REPL stays open)
  - headless prompt form `hermes chat --cli -Q -q "{prompt}"`
    (`exits-after-reply`)
  - explicit session-id resume only:
    `hermes chat --cli --no-restore-cwd --resume <id>`; Daintree captures
    `<YYYYMMDD_HHMMSS>_<6 lowercase hex>` from complete, unqualified exit hints.
    Profile-qualified sessions can be resumed manually using Hermes's own hint.
  - detection (conservative detector — not a complete state tracker): the
    source-grounded classic slow-command busy line `⏳ <status>`, the boot
    banner markers, and the idle `❯` prompt
  - discovery: `packages.pypi: hermes-agent` plus `nativePaths:
    ~/.local/bin/hermes`; `executableNames: ["hermes"]`
- `skills`: `operating-hermes` (CLI usage doc).

Normal prompts and confirmations are preserved: no `permissionBypassArgs`
(`--yolo` is not declared or passed), no `launchMcp` injection, no model
catalog or model claims, `supportsContextInjection: false`.

## Schema and compatibility

- Manifest `$schema` is pinned to the Daintree revision
  `65dbea3a71e9cf6dc4f312cea5387f400000689e` (not a moving ref).
- `engines.daintree: ">=0.54.0"` — the tested validator version.
- The live Daintree validator passed this draft's first revision; the
  corrections below were applied on top.

## Immutable source links

- Daintree plugin SDK, revision `65dbea3a71e9cf6dc4f312cea5387f400000689e`:
  - Plugin manifest schema (pinned):
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/schemas/plugin.schema.json>
  - Agent contribution schema:
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/agents.ts>
  - Manifest-level agent checks:
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/validation/agents.ts>
  - Launch/resume/prompt-form composition:
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/shared/types/agentSettings.ts>
  - Plugin authoring brief:
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/docs/plugins/agent-brief.md>
  - Distribution (`.dntr`) contract:
    <https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/docs/plugins/distribution.md>
- Hermes Agent, revision `f58fcc8118d9db092ad60d363d4a28520e08ac5a`
  (official `NousResearch/hermes-agent`, MIT; PyPI `hermes-agent` 0.21.0):
  - Package identity (`hermes` console script):
    <https://github.com/NousResearch/hermes-agent/blob/f58fcc8118d9db092ad60d363d4a28520e08ac5a/pyproject.toml>
  - Argument surface, incl. `chat` subparser and `--cli`
    (`_parser.py:269-272`):
    <https://github.com/NousResearch/hermes-agent/blob/f58fcc8118d9db092ad60d363d4a28520e08ac5a/hermes_cli/_parser.py>
  - `approvals` defaults, `single_query_mode: deny` (`config_defaults.py:1498-1516`):
    <https://github.com/NousResearch/hermes-agent/blob/f58fcc8118d9db092ad60d363d4a28520e08ac5a/hermes_cli/config_defaults.py>
  - Exit resume hint (`cli_session_mixin.py:1308`):
    <https://github.com/NousResearch/hermes-agent/blob/f58fcc8118d9db092ad60d363d4a28520e08ac5a/hermes_cli/cli_session_mixin.py>
  - Session-id generation, timestamp + six lowercase hex (`cli.py:2825`):
    <https://github.com/NousResearch/hermes-agent/blob/f58fcc8118d9db092ad60d363d4a28520e08ac5a/cli.py>
  - Full path/line evidence for every manifest field: [EVIDENCE.md](./EVIDENCE.md)

## Static checks

The live Daintree validator accepted the standalone manifest and referenced
assets. Run the package validator from the clean export on authorized Linux
with the pre-provisioned pinned SDK:

```sh
daintree-plugin validate
```

Ignore status: `.dntr` artifacts and `SHA256SUMS` are excluded from the source
tree (see `.gitignore`); `package.json`, `.dntrignore`, `EVIDENCE.md`,
`.planning/`, `audit-logs/` are dev-only inputs, excluded from the bundle by
`.dntrignore`.

## Packaging (authorized Linux, pre-provisioned pinned SDK only)

Runtime dist files are **not needed**: this plugin ships no code Daintree
executes — it is declarative. The release `.dntr` bundles exactly:
`plugin.json`, `icons/`, `skills/`, `README.md`, `LICENSE`.

Exact steps on the authorized Linux machine:

```sh
# Set REVIEWED_HEAD to the exact approved commit in the proof checkout.
set -eu
export_dir=$(mktemp -d)
git archive --format=tar "$REVIEWED_HEAD" > "$export_dir/source.tar"
mkdir "$export_dir/plugin"
tar -xf "$export_dir/source.tar" -C "$export_dir/plugin"
cd "$export_dir/plugin"

daintree-plugin validate
daintree-plugin package --skip-build
artifact=digitalfrontier.hermes-0.1.0.dntr
unzip -t "$artifact"
unzip -Z1 "$artifact"
unzip -p "$artifact" plugin.json > "$export_dir/packaged-plugin.json"
cmp "$export_dir/packaged-plugin.json" plugin.json
sha256sum "$artifact" > SHA256SUMS
cat SHA256SUMS
```

The expected archive order is `plugin.json`, `LICENSE`, `README.md`,
`icons/hermes.svg` and `skills/operating-hermes.md`.

`SHA256SUMS` and the `.dntr` are machine-local release artifacts: the `.dntr`
is never committed to the source tree (`.gitignore`), and cross-platform byte
identity of builds is not guaranteed (`docs/plugins/distribution.md`), so the
artifact is built once, on Linux, and pinned by SHA-256.

## Disposable-project validation

Validate the identical bundle without touching a real plugin directory or
activating anything:

```sh
(cd "$export_dir/plugin" && daintree-plugin validate)
```

This checks schema/manifest conformance only. The built `.dntr` is the release
artifact; it is not validated as a path.

## Activation (owner's action; separate from everything above)

1. Install the built artifact:
   `daintree-plugin install digitalfrontier.hermes-0.1.0.dntr --sha256 <sha256sums line>`
   (or the `daintree://plugin/install?url=…&sha256=…` deep link).
2. Daintree plugin manager → enable the plugin (grants the `agent:register`
   capability). The agent then appears as a launchable named terminal `hermes`.

## Known limitations (pending Linux runtime proof)

- The live Daintree validator passed the first draft; every runtime behavior
  remains unexercised until the offline Linux tests in EVIDENCE.md §7 run.
- The busy-state detector is conservative on purpose: it matches only the
  classic slow-command line (`⏳ <status>`) plus the default boot-banner and
  idle-prompt matchers. This is **not** a promise of complete state tracking —
  a turn that streams model output without any slow command may not register a
  primary match.
- Headless single-query form (`-Q -q`): when such a session hits a dangerous
  command, Hermes applies `approvals.single_query_mode` — default `deny`
  (blocks instantly; `config_defaults.py:1498-1516`). Actual safety/effective
  settings are per-installation and require Linux proof.
- Resume capture (`/exit` → hint scrape → `--no-restore-cwd --resume <id>`)
  and `-q` first-turn seeding are source-verified, runtime-pending.
- Model/provider flags are not declared by the plugin; no model claims are
  made. If needed they are pass-through chat flags (`-m`, `--provider` after
  `chat`) supplied from Daintree agent settings.

The **pinned support claim awaits the Linux runs + PA review.**
