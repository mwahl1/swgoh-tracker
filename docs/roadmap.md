# Roadmap and development backlog

Each phase should ship a working flow with a clear data source, useful results with partial data, and a check using a real or authorized test account. The backlog describes the full acceptance criteria for each feature.

## Available in the local tracker

- Live player lookup, equipped snapshot export, and a cached mod definitions catalog.
- Character build browsing and cross-version change detection for in-game guidance.
- An equipped mod report with within-account percentile scoring.
- Single-character equipped-mod optimization using in-game guidance with current and proposed fit scores and donor impact.
- Priority-ordered roster remod with unique assignment, donor vacancies and proposal export.
- Validated local import of user-owned unequipped mods, plus character locks and ordered apply and restore checklists for roster remod.
- Saved remod library and a move runner that resumes locally and restores confirmed moves in reverse order.
- Raid-first lineup comparisons for Droid Destruction, Execute Order 66, Battle for Naboo, Krayt Dragon Hunt, and Speeder Bike Pursuit, with separate eligible caps and observed run evidence.
- SWGOH.GG portraits where available and original mod-slot symbols in roster and analysis views.
- Matchable authorized build profiles, roster ability progress, and current-versus-proposed sheet stats from an optional local calculator.
- Fleet formations with crew readiness, account progression captures, Grand Arena results reported by Comlink, and datacron inspection.
- Versioned Comlink next-step mod slicing and rarity recipes with material and credit costs.

## Progress against the original phases

| Phase | Working in Tracker | Remaining |
| --- | --- | --- |
| 0–1 | Live roster, player export, local inventory import, localized character and ship data, provenance and versioned caches | Approved SWGOH.GG endpoint contract and private inventory integration |
| 2 | In-game builds, observed contextual profiles, change tracking, ability progress, mod report and slicing quotes | Population-wide profiles, account material balances, calibrated roll probabilities and sale advice |
| 3 | Single-character and priority-ordered roster remods, locks, donor impact, stat previews, saved plans and reversible move runner | Global squad optimizer with simultaneous turn-order and battle-specific constraints |
| 4 | Squad availability and non-overlap, Grand Arena snapshots, fleet formations and crew readiness | Approved matchup, counter, composition and win-rate datasets |
| 5 | Supported raid lineups, tier gates, caps, personal scoring and run evidence, single-character ceiling upgrades | Broader observed strategy coverage and full combat outcome modeling |
| 6 | Local snapshots, mod and datacron inspection, saved manual plans | Authorized account writes, live private inventory, guild-wide operations |
- A saved loadout planner with manual move and restore checklists.
- User-defined team readiness and non-overlap planning with raid eligibility gates.
- Single-character farming priorities based on saved team readiness, single-swap squad Speed tuning, equipped-mod audit and a leveling shortlist.

## Remaining acceptance criteria

The roster and manual mod workflows are working locally. The largest open dependency is an approved competitive feed. Manually imported evidence can help individual decisions, but the roadmap's dynamic population-wide recommendations, counters, fleet rankings, and match statistics still need approved data. Full battle stat projections need a validated stat engine. The planner can use a user-owned inventory file today. Live private inventory and account actions still require a supported integration.

| Phase | Backlog | Acceptance criteria |
| --- | --- | --- |
| 0 | Player lookup, roster and equipped mod viewer | The default ally code loads through local Comlink. A player can filter units and expand real equipped mod records. |
| 1 | Provider and inventory foundation | Normalize unit, ability, faction and mod definitions against game versions. Preserve mod instance IDs, ownership, exact values and known coverage. Support versioned snapshot import/export. Check with live Comlink and fixtures for unavailable fields and stale data. |
| 1 | SWGOH.GG integration | Confirm acquisition, allowed retention and display terms per dataset. Verify one credentialed endpoint. Add a dedicated adapter with schema validation, coalesced caching, timestamps, rate-limit handling and last-good fallback. Exercise missing credentials, malformed data and provider outages. |
| 2 | Character meta profiles | Generate profiles for the full character catalog with separate general, GAC, TW, TB, raid, team and custom contexts. Show role, synergy, sets, slot primaries, secondary priorities, stat targets, alternatives and team evidence when available. Display mode, window, sample size and source. |
| 2 | Meta Change Detection | Compare like-for-like profile versions. Highlight material changes to sets, slot primaries, priorities and targets. Show sample sizes and identify changes in coverage or cohort. |
| 2 | Mod Report Card and Account Audit | Grade individual mods and complete loadouts across independent stat and fit dimensions. Expose scoring weights, missing inputs and evidence. Find unlocked or high-priority characters with identifiable loadout or progression gaps. Start with equipped-only coverage. |
| 2 | Mod Upgrade Advisor | Rank level, slice and calibration opportunities by verified costs, possible gains and account fit. Explain uncertainty and any assumptions about resource budgets. Add keep, relocate and potential sell review with protected mods excluded. |
| 3 | Find Better Mods and individual optimization | Compare candidate upgrades with currently equipped mods. Show current owners, donor impact, stat deltas and why an option was chosen. Respect locked mods and characters. |
| 3 | Meta Remod | Generate prioritized squad and full-roster plans from contextual profiles. Prevent double allocation, preserve locks and handle incomplete evidence within the relevant inventory scope. Save a named plan and move checklist with the original loadouts. |
| 3 | Speed Tuning | Accept squad order and minimum speed gaps. Calculate effective speed under documented assumptions. Return a verified assignment or explain the conflicting constraints. |
| 4 | Best Available Teams | Rank deployable squads and fleets from the actual account. Show missing characters, abilities, gear and relics, substitutions, mods and context-matched performance. Optimize a selected team using the same planner. |
| 4 | GAC and fleet analysis | Compare offense, defense, counters and fleet lineups by season, format, scope and sample size. Support several compatible teams without assigning a character twice where mode rules prohibit reuse. |
| 5 | Raid Mode | Ingest versioned eligibility, phases, modifiers, difficulty thresholds and scoring evidence. Rank achievable teams, optimize raid-specific builds and turn orders, preview moves, save the starting configuration and produce a restore checklist. |
| 5 | Smart Farming and account progression | Rank upgrades by new eligibility, expected readiness change or team unlocks against documented farming costs. Track progress against account snapshots and state which unavailable inputs affect the result. |
| 6 | Account and guild workflows | Support saved loadouts, quick-swap checklists, batch review, squads, datacron and inventory visibility. Add supported private inventory reads and writes only after provider approval. Validate a complete save, apply and restore round trip where permitted. |

Phase 1 and Phase 2 can proceed on documented Comlink metadata and local test data while access is clarified. Provider-dependent competitive features need approved datasets or independently derived evidence. In-game execution depends on a supported write integration. Manual planning and export remain usable in the meantime.
