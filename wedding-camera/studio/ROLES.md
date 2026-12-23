# Roles

The business is run by the owner with agents that work like staff. Each agent has a skill
file (`.claude/skills/<name>/SKILL.md`) that defines its job, a workspace under `studio/`,
and the same `studio/POLICY.md`. Agents run on demand from the owner's PC (`/<name> …` in
Claude Code) or as cloud sessions started by a Routine, which needs no device.

| Role | Status | Skill | Workspace | Runs | Owns |
|---|---|---|---|---|---|
| Owner | — | — | everything | — | all decisions with cost, price, brand, public exposure or client contact; signs off every deliverable before it leaves the building |
| Engineering | active (Claude Code sessions) | `new-event` and ad-hoc | `app/`, `functions/`, `ops/`, rules, docs | on demand | product, Event Kit, deploys; the only role that touches Google Cloud |
| Marketing | active | `marketing` | `studio/marketing/` | on demand (PC or Routine) | packaging, positioning, brand identity (name open), channel strategy, pitch book and video, landing page, lead-reply drafts, feature ideas for the premium bracket |
| Customer Success | to be designed | — | `studio/cs/` | daily (planned) | intake, call briefs, quotes and deposit instructions, event setup requests, T-minus and post-event reminders; see the deferred notes below |
| Operations | to be discussed | — | — | — | event-day runbook, kit logistics, retention and retire scheduling |
| Finance | to be discussed | — | — | — | invoicing, cost per project, budget alerts, monthly summary |
| Support | to be discussed | — | — | — | guest and client questions during and after events |

## Deferred design notes (organisation brainstorm)
- **Customer Success (daily):** validate intake against `ops/brief.schema.json`; write a call brief
  (who, date, venue, package fit, open questions, suggested questions, red flags, proposed quote);
  draft the quote and deposit instructions (no payment processing until a provider is approved);
  prepare `brief.json` once the deposit is marked paid and raise a "ready for `/new-event`" item;
  T-14/T-7/T-1/+1/+7/retire reminders; pipeline stages. First run against the friend's event as
  the sample. Prerequisite decisions: payment provider; unattended Event Kit path (service account).
- Decide for each candidate role whether it is an agent, a checklist, or stays with the owner.
