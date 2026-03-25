# Debug from Copilot CLI Sessions

Reference for locating and reading Copilot CLI session data to debug agent behavior.

## Copilot CLI Home

```
~/.copilot/                          # %USERPROFILE%\.copilot\ on Windows
├── config.json                      # CLI settings (theme, model, experimental flags)
├── permissions-config.json          # Tool permission rules
├── command-history-state.json       # Prompt history
├── session-store.db                 # SQLite index of all sessions (WAL mode)
├── session-state/                   # Per-session data (main debug target)
│   ├── <session-id>/               # Directory per session
│   └── <session-id>.jsonl          # Legacy format (older sessions)
└── logs/                            # Process-level logs
    └── process-<timestamp>-<pid>.log
```

## Session Directory Structure

Each session is a directory under `~/.copilot/session-state/<uuid>/`:

```
<session-id>/
├── workspace.yaml          # Session metadata (cwd, branch, summary, timestamps)
├── events.jsonl            # Full conversation log — the main debug file
├── checkpoints/
│   └── index.md            # Named checkpoints (if any)
├── rewind-snapshots/
│   ├── index.json          # Snapshot index with user messages + file states
│   └── backups/            # File content backups at each snapshot point
│       └── <hash>-<ts>     # Actual file content at snapshot time
├── files/                  # Session file cache (may be empty)
├── research/               # Agent research artifacts (may be empty)
├── vscode.metadata.json    # VS Code integration metadata
└── inuse.<pid>.lock        # Lock file when session is active
```

## How to Find a Session

### By recency (most recent first)

```bash
ls -t ~/.copilot/session-state/ | head -5
```

### By summary/topic

```bash
# Read workspace.yaml from recent sessions to find by summary
for d in $(ls -t ~/.copilot/session-state/ | head -10); do
  f=~/.copilot/session-state/$d/workspace.yaml
  [ -f "$f" ] && echo "=== $d ===" && cat "$f" && echo
done
```

### By session ID (from `copilot --resume`)

```bash
ls ~/.copilot/session-state/<session-id>/
```

## Key Files for Debugging

### workspace.yaml — Session Overview

```yaml
id: cf06446e-ff9d-4864-9dcd-3d22de780ca1
cwd: G:\claude-project\lseg-qa-skill
git_root: G:\claude-project\lseg-qa-skill
repository: korakiad/skill-qa
branch: feature/migrate-to-github-copilot-structure
summary: Run Test On Mock JSON         # Auto-generated session summary
created_at: 2026-03-24T10:49:31.746Z
updated_at: 2026-03-24T13:55:54.104Z
```

**Use for:** Quick identification — which project, branch, when, what was the task.

### events.jsonl — Full Conversation Log

One JSON object per line. This is the primary debug file.

**Event types:**

| Type | What it contains |
|------|-----------------|
| `session.start` | Session ID, model, cwd, git context |
| `session.model_change` | Model switches during session |
| `user.message` | User prompts (raw + transformed with system context) |
| `assistant.turn_start` | Start of agent turn |
| `assistant.message` | Agent text responses |
| `tool.call` | Tool invocations (playwright-cli, read, edit, bash, etc.) |
| `tool.result` | Tool execution results |
| `assistant.turn_end` | End of agent turn with token usage |

**How to read:**

```bash
# Count lines (= number of events)
wc -l ~/.copilot/session-state/<id>/events.jsonl

# Read in chunks (large files)
# First 10 events
head -10 ~/.copilot/session-state/<id>/events.jsonl | python -m json.tool

# Search for specific patterns
grep -i "click\|dblclick\|right-click" ~/.copilot/session-state/<id>/events.jsonl

# Find all tool calls
grep '"type":"tool.call"' ~/.copilot/session-state/<id>/events.jsonl

# Find all user messages
grep '"type":"user.message"' ~/.copilot/session-state/<id>/events.jsonl

# Find failed steps
grep -i "fail\|error\|timeout" ~/.copilot/session-state/<id>/events.jsonl
```

### rewind-snapshots/index.json — Conversation Timeline

Lists every user message as a snapshot with:
- `userMessage` — what the user said
- `timestamp` — when
- `gitCommit` / `gitBranch` — repo state at that moment
- `files` — which files were modified and their content hashes
- `filePathMap` — maps hash IDs to actual file paths

**Use for:** Reconstructing the conversation flow without reading the full events.jsonl.

### rewind-snapshots/backups/ — File State at Each Point

Each backup file contains the actual file content at snapshot time. Named `<contentHash>-<timestamp>`.

**Use for:** Seeing what a file looked like at a specific point in the session (e.g., what was knowledge.md before the agent modified it).

## Debug Workflows

### "Why did the agent fail at step X?"

1. Find the session: `ls -t ~/.copilot/session-state/ | head -5`
2. Confirm it's the right one: read `workspace.yaml` for summary
3. Search events for the step: `grep -i "step X\|step_no.*X" events.jsonl`
4. Find tool calls around that step: `grep "tool.call" events.jsonl` and look at playwright-cli commands
5. Check what interaction methods were used vs. not used

### "Did the agent try alternative interactions?"

```bash
# Search for all interaction types in a session
grep -oiE "click|dblclick|double.click|right.click|press|keyboard|Enter|context.menu" \
  ~/.copilot/session-state/<id>/events.jsonl | sort | uniq -c | sort -rn
```

### "What was the agent's reasoning?"

```bash
# Extract assistant messages (agent reasoning)
grep '"type":"assistant.message"' ~/.copilot/session-state/<id>/events.jsonl
```

## Process Logs

```
~/.copilot/logs/process-<timestamp>-<pid>.log
```

Lower-level runtime logs. Useful for:
- CLI crashes or startup failures
- MCP server connection issues
- Model API errors

Not useful for debugging agent behavior (use events.jsonl instead).

## Tips

- Sessions are sorted by modification time with `ls -t`
- Active sessions have an `inuse.<pid>.lock` file
- `workspace.yaml` summary is auto-generated — good for quick search
- events.jsonl can be very large (100K+ tokens) — always read in chunks or grep
- Use `copilot --resume` to re-enter a session interactively
- Use `copilot --resume=<session-id>` for a specific session
