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
