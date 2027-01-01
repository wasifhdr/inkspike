# Warm Editorial — Inkspike Visual Design Contract

Adapted from the portable Warm Editorial design system for **Inkspike**, an MCP-first personal X post draft desk.

## Domain Status Semantics

| Meaning | Token | Inkspike Usage |
|---|---|---|
| Primary action / brand | `orange` / `orange-deep` | Single primary button per screen (`New draft`, `Save edit`, `Sign in`), one accent phrase in display headlines |
| Liked / saved / connected | `green` / `green-deep` | Liked reaction, MCP OK status, saved confirmation |
| Super liked / active dark nav | `gold` / `gold-deep` | Super liked reaction, active top nav pill on `ink` bar |
| Disliked / delete / error | `red` / `red-deep` | Disliked reaction, Delete draft confirmation, MCP errors |
| Posted / MCP info | `blue` / `blue-deep` | Posted to X status, thread source references, MCP transport info |
| Human edited / rewrite | `purple` / `purple-deep` | Your Edit saved beside agent original, diff highlights |
| Unrated / muted | `sand` + `ink/70` | Unrated inbox items, quiet panel borders, secondary copy |

## Guardrails

- Zero Tailwind neutral/gray classes (`gray-*`, `slate-*`, `zinc-*`, `stone-*`, `neutral-*`, `text-black`, `bg-white`).
- Hard-offset ink shadows only (`shadow-offset-sm`, `shadow-offset`, `shadow-offset-lg`), zero blurred shadows (except modal backdrop `backdrop-blur-[2px]`).
- No coloured vertical stripe on list rows or cards when a badge or dot already indicates state.
- Compact, figures-first triage workspace: slim clickable figure strip at top, list high in viewport, exact local timestamps, URL-synced filters.
- Fonts: `Source Serif 4` (brand wordmark + display headlines only), `Fira Sans` (all UI and body), `Fira Mono` (IDs, thread links, character counts, JSON/MCP payloads, tabular counts).
