# Migrate to GitHub Copilot Skill + Agent Structure — Design Doc

**Date:** 2026-03-24
**Status:** Approved
**Branch:** `feature/migrate-to-github-copilot-structure`

## Summary

Restructure the LSEG QA testing toolkit from a root-level SKILL.md into a proper `.github/` structure compatible with GitHub Copilot's skill and agent system. Separates knowledge (skill) from execution (agents).

## Motivation

- Current SKILL.md at root has no YAML frontmatter — Copilot can't auto-discover it
- Company uses GitHub Copilot (not Claude Code) — must follow `.github/` conventions
- Workflows mix knowledge with execution — separating them enables context isolation via agents
- Team (QA + devs) needs a standard install path: clone repo, get skills + agents

## Key Decisions

1. **Approach:** Skill + Agents (Approach B from brainstorming)
2. **Skill:** Knowledge layer only — architecture, frame discovery, auth, observation patterns, knowledge evolution
3. **Agents:** 2 execution agents — `qa-regression` and `qa-a11y`, each loading the skill
4. **No per-app agents** — one agent + dynamic `output/<slug>/knowledge.md` per app scales better
5. **Output folders** — auto-created at runtime by agents, no init step needed
6. **Format:** agentskills.io SKILL.md standard — portable between Copilot and Claude Code

## Directory Structure

```
.github/
├── copilot-instructions.md          ← project-wide context (equivalent to CLAUDE.md)
├── skills/lseg-qa/
│   ├── SKILL.md                     ← knowledge: architecture, frame discovery, auth, observation, knowledge evolution
│   └── references/
│       ├── layout-shell.md          ← LSEG Workspace Layout Shell structure
│       ├── wcag-criteria.md         ← WCAG 2.2 AA criteria with automation classification
│       └── axe-core-guide.md        ← axe-core injection via playwright-cli
├── agents/
│   ├── qa-regression.agent.md       ← execution: regression testing workflow
│   └── qa-a11y.agent.md             ← execution: a11y testing workflow
mock/                                ← test case mock data (unchanged)
output/                              ← auto-created by agents at runtime
docs/plans/                          ← design documents (unchanged)
.gitignore                           ← ignore evidence, keep knowledge.md
```

## File Migration

| Source | Destination | Action |
|--------|-------------|--------|
| `SKILL.md` | `.github/skills/lseg-qa/SKILL.md` | Remove workflow routing, add YAML frontmatter |
| `references/*` | `.github/skills/lseg-qa/references/` | Move as-is |
| `workflows/regression.md` | `.github/agents/qa-regression.agent.md` | Add YAML frontmatter, adjust links |
| `workflows/a11y.md` | `.github/agents/qa-a11y.agent.md` | Add YAML frontmatter, adjust links |
| (new) | `.github/copilot-instructions.md` | Project-wide instructions |
| (new) | `.gitignore` | Ignore evidence artifacts |

## What Gets Deleted

- `workflows/` directory — content moves into agent files
- Root `SKILL.md` — moves into `.github/skills/lseg-qa/`

## SKILL.md Changes

**Keep:** Architecture, Authentication, Finding the Sub-App Frame, Observing the App, Knowledge Evolution, Rules
**Remove:** Workflow table, References section link (agents reference directly)
**Add:** YAML frontmatter (`name: lseg-qa`, `description: ...`)

## Agent File Design

Both agents follow the same pattern:
- YAML frontmatter: `name`, `description`, `tools: [playwright-cli]`
- Body: workflow instructions from corresponding `workflows/*.md`
- Adjustments: remove doc-style headers, remove relative links back to SKILL.md, add "Read lseg-qa skill for architecture details"

## .gitignore Policy

```
Ignored: output/*/evidence/, regression-*.json, a11y-report.json, .playwright-cli/
Tracked: output/*/knowledge.md (persistent value)
```

## Future Considerations (not in scope)

- `AGENTS.md` at root for team discovery
- `.github/instructions/*.instructions.md` for path-specific rules
- Plugin packaging for broader distribution
- Persistent agent memory (when Copilot supports it)
