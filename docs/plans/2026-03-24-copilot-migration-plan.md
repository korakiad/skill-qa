# Copilot Skill + Agent Migration — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Restructure the LSEG QA toolkit from root-level SKILL.md into `.github/` directory with proper Copilot-compatible skills and agents.

**Architecture:** Separate knowledge (`.github/skills/lseg-qa/SKILL.md`) from execution (`.github/agents/*.agent.md`). Skill contains shared domain knowledge; agents contain workflow instructions. References move under the skill directory.

**Tech Stack:** GitHub Copilot agent skills (agentskills.io SKILL.md standard), Copilot custom agents (`.agent.md` format)

---

### Task 1: Create directory structure

**Files:**
- Create: `.github/skills/lseg-qa/references/` (directory)
- Create: `.github/agents/` (directory)

**Step 1: Create directories**

```bash
mkdir -p .github/skills/lseg-qa/references
mkdir -p .github/agents
```

**Step 2: Verify**

```bash
find .github -type d
```

Expected:
```
.github
.github/skills
.github/skills/lseg-qa
.github/skills/lseg-qa/references
.github/agents
```

**Step 3: Commit**

```bash
git add .github/
git commit -m "chore: create .github directory structure for Copilot skills and agents"
```

Note: `git add` on empty dirs won't work — this commit happens with Task 2.

---

### Task 2: Create SKILL.md (knowledge layer)

**Files:**
- Create: `.github/skills/lseg-qa/SKILL.md`
- Source: `SKILL.md` (root)

**Step 1: Write the new SKILL.md**

Content is the current root `SKILL.md` with these changes:

1. **Add** YAML frontmatter:
```yaml
---
name: lseg-qa
description: Domain knowledge for testing LSEG Workspace sub-apps — iframe architecture, frame discovery, observation patterns, and knowledge evolution
---
```

2. **Remove** the Workflows section (lines 7-14 of current file):
```markdown
## Workflows

| Workflow | Input | Description | File |
...
When a workflow is requested, read the corresponding workflow file for the full procedure.
```

3. **Remove** the References section at the end (lines 152-155):
```markdown
## References

- [references/layout-shell.md](references/layout-shell.md) — ...
```

4. **Keep everything else unchanged:** Architecture, Authentication, Finding the Sub-App Frame, Observing the App, Knowledge Evolution (full section), Rules.

**Step 2: Verify file exists and has frontmatter**

```bash
head -5 .github/skills/lseg-qa/SKILL.md
```

Expected:
```
---
name: lseg-qa
description: Domain knowledge for testing LSEG Workspace sub-apps — iframe architecture, frame discovery, observation patterns, and knowledge evolution
---
```

**Step 3: Commit**

```bash
git add .github/skills/lseg-qa/SKILL.md
git commit -m "feat: add SKILL.md knowledge layer with Copilot-compatible frontmatter"
```

---

### Task 3: Move reference files

**Files:**
- Move: `references/layout-shell.md` → `.github/skills/lseg-qa/references/layout-shell.md`
- Move: `references/wcag-criteria.md` → `.github/skills/lseg-qa/references/wcag-criteria.md`
- Move: `references/axe-core-guide.md` → `.github/skills/lseg-qa/references/axe-core-guide.md`

**Step 1: Copy files to new location**

```bash
cp references/layout-shell.md .github/skills/lseg-qa/references/
cp references/wcag-criteria.md .github/skills/lseg-qa/references/
cp references/axe-core-guide.md .github/skills/lseg-qa/references/
```

No content changes — files move as-is.

**Step 2: Verify all 3 files exist**

```bash
ls -la .github/skills/lseg-qa/references/
```

Expected: 3 files — `layout-shell.md`, `wcag-criteria.md`, `axe-core-guide.md`

**Step 3: Commit**

```bash
git add .github/skills/lseg-qa/references/
git commit -m "feat: move reference docs under skill directory"
```

---

### Task 4: Create qa-regression agent

**Files:**
- Create: `.github/agents/qa-regression.agent.md`
- Source: `workflows/regression.md`

**Step 1: Write the agent file**

Content structure:

1. **YAML frontmatter:**
```yaml
---
name: qa-regression
description: Execute LSEG Workspace regression tests from TestRail cases or mock JSON. Interprets vague test steps, executes via playwright-cli, captures full evidence (screenshots, traces, video), and produces structured reports.
tools:
  - playwright-cli
---
```

2. **Add skill reference line** at the top of the body:
```markdown
Read the `lseg-qa` skill for LSEG Workspace architecture, frame discovery, authentication, and observation patterns.
```

3. **Body:** Full content of `workflows/regression.md` with these adjustments:
   - Remove `# Workflow: Regression Testing (regression)` header — replace with nothing (frontmatter covers it)
   - Remove `(see Knowledge Evolution in SKILL.md)` reference in Execution Flow step 2 — replace with `(see lseg-qa skill)`
   - Remove `(see Layout Shell)` reference in Execution Flow step 3 — replace with `(see lseg-qa skill)`
   - Keep everything else: User Inputs, Test Case Format, Execution Flow, Handling Vague Test Cases, Dependency Detection, Evidence Collection, Output format

**Step 2: Verify frontmatter**

```bash
head -7 .github/agents/qa-regression.agent.md
```

Expected:
```
---
name: qa-regression
description: Execute LSEG Workspace regression tests from TestRail cases or mock JSON. Interprets vague test steps, executes via playwright-cli, captures full evidence (screenshots, traces, video), and produces structured reports.
tools:
  - playwright-cli
---
```

**Step 3: Commit**

```bash
git add .github/agents/qa-regression.agent.md
git commit -m "feat: add qa-regression Copilot agent"
```

---

### Task 5: Create qa-a11y agent

**Files:**
- Create: `.github/agents/qa-a11y.agent.md`
- Source: `workflows/a11y.md`

**Step 1: Write the agent file**

Content structure:

1. **YAML frontmatter:**
```yaml
---
name: qa-a11y
description: Run WCAG 2.2 AA accessibility audits on LSEG Workspace sub-apps. Combines axe-core automated scanning with agent judgment and visual inspection.
tools:
  - playwright-cli
---
```

2. **Add skill reference line** at the top of the body:
```markdown
Read the `lseg-qa` skill for LSEG Workspace architecture, frame discovery, authentication, and observation patterns.
```

3. **Body:** Full content of `workflows/a11y.md` with these adjustments:
   - Remove `# Workflow: Accessibility Testing (a11y)` header
   - Change `See [references/axe-core-guide.md](../references/axe-core-guide.md)` → `See axe-core-guide.md in the lseg-qa skill references`
   - Change `See [references/wcag-criteria.md](../references/wcag-criteria.md)` → `See wcag-criteria.md in the lseg-qa skill references`
   - Change the References section at the bottom:
     ```markdown
     ## References

     - See `lseg-qa` skill → `references/wcag-criteria.md` — WCAG 2.2 AA criteria with automation classification
     - See `lseg-qa` skill → `references/axe-core-guide.md` — How to inject and run axe-core via playwright-cli
     ```
   - Keep everything else: User Inputs, How This Works, 5 sections (axe-core, judgment, Front Door Rule, keyboard nav, evidence), Output format, Severity mapping, A11y-Specific Rules

**Step 2: Verify frontmatter**

```bash
head -7 .github/agents/qa-a11y.agent.md
```

Expected:
```
---
name: qa-a11y
description: Run WCAG 2.2 AA accessibility audits on LSEG Workspace sub-apps. Combines axe-core automated scanning with agent judgment and visual inspection.
tools:
  - playwright-cli
---
```

**Step 3: Commit**

```bash
git add .github/agents/qa-a11y.agent.md
git commit -m "feat: add qa-a11y Copilot agent"
```

---

### Task 6: Create copilot-instructions.md

**Files:**
- Create: `.github/copilot-instructions.md`

**Step 1: Write the file**

```markdown
# LSEG Workspace QA Toolkit

This repository contains skills and agents for testing LSEG Workspace sub-apps using playwright-cli.

## Available Agents

- `qa-regression` — Execute regression test cases from TestRail or mock JSON
- `qa-a11y` — Run WCAG 2.2 AA accessibility audits

## Conventions

- All test output goes to `output/<slug>/` (auto-created by agents)
- Evidence files: screenshots, traces, video in `output/<slug>/evidence/`
- Knowledge files: `output/<slug>/knowledge.md` — persistent, tracked in git
- Test cases: mock JSON in `mock/` directory

## Prerequisites

- playwright-cli skill must be available
- Browser must be launched with `--persistent` flag for auth
```

**Step 2: Verify**

```bash
cat .github/copilot-instructions.md
```

**Step 3: Commit**

```bash
git add .github/copilot-instructions.md
git commit -m "feat: add Copilot project-wide instructions"
```

---

### Task 7: Create .gitignore

**Files:**
- Create: `.gitignore` (root)

**Step 1: Write the file**

```gitignore
# Evidence files (generated per test run)
output/*/evidence/
output/**/regression-*.json
output/**/a11y-report.json

# Playwright artifacts
.playwright-cli/

# knowledge.md is NOT ignored — it's persistent value
```

**Step 2: Verify**

```bash
cat .gitignore
```

**Step 3: Commit**

```bash
git add .gitignore
git commit -m "chore: add .gitignore for evidence artifacts"
```

---

### Task 8: Remove old files

**Files:**
- Delete: `SKILL.md` (root)
- Delete: `workflows/regression.md`
- Delete: `workflows/a11y.md`
- Delete: `workflows/` (directory)
- Delete: `references/layout-shell.md`
- Delete: `references/wcag-criteria.md`
- Delete: `references/axe-core-guide.md`
- Delete: `references/` (directory)

**Step 1: Remove files via git**

```bash
git rm SKILL.md
git rm -r workflows/
git rm -r references/
```

**Step 2: Verify old files gone, new files present**

```bash
ls SKILL.md workflows/ references/ 2>&1
# Should show "No such file or directory" for all three

ls .github/skills/lseg-qa/SKILL.md .github/agents/ .github/copilot-instructions.md
# Should show all new files
```

**Step 3: Commit**

```bash
git commit -m "refactor: remove old root-level skill and workflow files

Content has been migrated to:
- .github/skills/lseg-qa/SKILL.md (knowledge layer)
- .github/skills/lseg-qa/references/ (reference docs)
- .github/agents/qa-regression.agent.md (regression workflow)
- .github/agents/qa-a11y.agent.md (a11y workflow)"
```

---

### Task 9: Final verification

**Step 1: Verify complete directory structure**

```bash
find .github -type f | sort
```

Expected:
```
.github/agents/qa-a11y.agent.md
.github/agents/qa-regression.agent.md
.github/copilot-instructions.md
.github/skills/lseg-qa/SKILL.md
.github/skills/lseg-qa/references/axe-core-guide.md
.github/skills/lseg-qa/references/layout-shell.md
.github/skills/lseg-qa/references/wcag-criteria.md
```

**Step 2: Verify no content was lost**

```bash
wc -l .github/skills/lseg-qa/SKILL.md .github/agents/*.agent.md .github/skills/lseg-qa/references/*.md
```

Approximate expected line counts:
- SKILL.md: ~130 lines (was 155, minus workflow table and references section)
- qa-regression.agent.md: ~155 lines (was 147, plus frontmatter + skill reference)
- qa-a11y.agent.md: ~185 lines (was 178, plus frontmatter + skill reference)
- references: unchanged (67 + 112 + 145 = 324 lines)

**Step 3: Verify old files are gone**

```bash
git status
```

Expected: clean working tree, all changes committed.

**Step 4: Review full commit history on this branch**

```bash
git log --oneline feature/migrate-to-github-copilot-structure --not master
```

Expected commits (newest first):
```
refactor: remove old root-level skill and workflow files
chore: add .gitignore for evidence artifacts
feat: add Copilot project-wide instructions
feat: add qa-a11y Copilot agent
feat: add qa-regression Copilot agent
feat: move reference docs under skill directory
feat: add SKILL.md knowledge layer with Copilot-compatible frontmatter
Add design doc for Copilot skill+agent migration
```
