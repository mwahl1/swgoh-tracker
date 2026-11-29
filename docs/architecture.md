# SWGOH Tracker architecture

The current Node server serves a local dashboard and translates a read-only Comlink player lookup into profile, roster and equipped-mod data. The browser talks to the tracker backend. Provider credentials belong on the backend. The existing player lookup stays usable when optional intelligence providers are unavailable.

## Data flow

1. The Comlink adapter reads player snapshots and versioned game definitions. Join keys come from game definitions. Resolve roster definition suffixes centrally and keep original identifiers for diagnostics.
2. A dedicated SWGOH.GG adapter handles only approved datasets. Validate each dataset against its own schema. Key caches by dataset, canonical query, mode, season and format where applicable. Coalesce identical refreshes. Honor Retry-After and use the approved request budget. Keep the last valid snapshot for display with its age and mark unavailable data when no snapshot exists.
3. Normalize provider records into versioned snapshots with source, observed window, fetched time, upstream update time when supplied, scope, relevant game version and coverage. Keep locally imported inventory distinct from observed equipped mods. Track import time and mod ownership.
4. Generate contextual character profiles from normalized evidence. Keep frequency, sample size, observed stat distributions and recommendations distinct. Explicit user objectives override team and mode profiles, which override general profiles. A profile with missing evidence can still show the character, role and available game definitions. Use comparable windows for change detection and keep an audit trail for profile updates.
5. The ranking, optimizer, team, raid and farming engines consume the same owned roster, inventory snapshot and evidence. Keep those engines independent of the network and browser. Persist user locks, priorities, saved plans and loadouts with the snapshot versions used to produce them.

## Planner contract

An optimization request includes target characters in priority order, a candidate inventory, optional character or mod locks, slot and set constraints, required primaries, role-specific weights, and optional turn-order constraints. Define a move budget and make incomplete inventory visible in the result.

Require unique mod-instance IDs. Assign at most one owner per mod and one mod per slot within a plan. Model gear and mod restrictions from verified game rules. For squad speed tuning, distinguish static speed from encounter-specific effects such as starting turn meter or unique abilities. Report infeasible constraints, search bounds and an optimality gap where the solver can measure it.

Return current and proposed assignments, original owners, ordered changes, stat deltas with assumptions, and a reversible loadout tied to the originating snapshot. Preview the impact on donor characters. Validate snapshot drift before planning a restore. Export an ordered checklist and versioned JSON for manual use.

## Scoring and team selection

Keep separate scores for speed, offense, defense, roll efficiency, upgrade potential and account fit. Publish score components and missing inputs. Use calibrated outcomes only when roll and resource mechanics support the estimate. Team readiness should show ownership, ability and progression requirements and explain each deduction. Multi-team selection treats character reuse as an explicit constraint that depends on the mode. Separate observed competitive performance from computed readiness.

## Account capabilities

The planner works with equipped snapshots or a supported user-provided import. Private inventory access and game writes require a documented integration and scoped consent. An eventual adapter needs capabilities that distinguish read inventory, move mods, manage squads and other operations. Applying a saved plan depends on fresh preconditions, a preview, confirmation, and reconciliation of partial changes. Until supported, a saved loadout is a planning artifact and the export guides manual changes in game.

Player data stays local by default. Public competitive datasets can be refreshed independently. Joining a competitive dataset with an account happens in Tracker without sending inventory or ally codes to an outside provider for an unrelated lookup.
