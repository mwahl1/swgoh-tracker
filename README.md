# SWGOH Tracker

Run `npm start` with Node.js 22 and open http://127.0.0.1:3300. The dashboard automatically looks up ally code `578459869`. Use the ally code field to load another player or refresh the snapshot.

The dashboard sends each lookup to the running Comlink service at `http://localhost:3200`. Set `COMLINK_URL` to use another Comlink address or `PORT` to change the dashboard port. The dashboard runs directly on the host.

Filter the roster by name or unit ID and expand a unit's equipped mods to inspect mod definition IDs, levels, tier IDs, primary and secondary stats, and reported roll counts. The dashboard displays raw Comlink stat IDs and values. Unequipped inventory is outside the player snapshot. The load time shows when the dashboard received the lookup, and the underlying game snapshot may be older. Missing fields display as unavailable.

Use **Export player snapshot** to save the loaded roster and equipped mods as versioned JSON. The file includes the lookup time, source, and mod instance IDs nested under their owners.

## Available tools

- **Character builds** shows Comlink's in-game guidance, ability levels, Zeta and Omicron progress, and changes between game versions seen by this browser. A compatible imported profile can be selected as the objective for one character.
- **Mod inventory** validates a Tracker snapshot and a user-provided unequipped supplement. Save it in the browser to make the imported mods available in the character and roster optimizers.
- **Mod report card** compares equipped mods by class of stat, with per-stat breakdowns and filters.
- **Find better mods** scores a six-slot loadout against game guidance or a selected imported objective, lists donor impacts, and can calculate current and proposed character-sheet stats with a local SWGoH Stats service.
- **Roster remod** allocates mods once across priority-ordered targets, protects locked characters, previews donor vacancies, and exports ordered manual apply and restore checklists.
- **Saved remods** stores named plans in this browser. Resume a checklist from the last confirmed move or reverse just the confirmed moves.
- **Loadout planner** arranges manual swaps or transfers, saves plans locally, and exports apply and restore instructions.
- **Raid teams** compares supported current and archived raids. It checks ownership, game-data raid tags, and eligibility tiers, then builds a high-ceiling plan without reusing characters. It separates score caps from personal and imported run scores and can rank single-character investments by ceiling gain. Archived raid launch availability is checked in game.
- **Squad planner** evaluates saved templates against the roster, including optional ability-level requirements, and chooses non-overlapping squads.
- **Evidence library** opens user-provided authorized raid runs or mod observations with source and observation context. Send raid runs to Raid Teams in the same browser tab to compare actual scores alongside tier caps.
- **Farming priorities** shows single-character investments that would complete the most saved team templates.
- **Speed tuning** searches a single reciprocal swap and projects the squad's sheet Speed order from the current values you enter.
- **Account audit** flags open slots, incomplete sets, underleveled mods, and low secondary Speed against an optional goal.
- **Mod upgrade advisor** ranks equipped mods by fit with their owner's game guidance and shows level costs and verified next-step slicing recipes.
- **Fleet planner** builds saved formations from owned ships and checks crew progression against your targets.
- **Account progression** captures comparable roster snapshots in the browser and tracks known changes to gear, relics, stars, level, and mod coverage.
- **Grand Arena** shows Comlink's live rating, reported division ID, and latest reported season points, with links to squad and fleet planning.
- **Datacrons** shows the owned snapshot with set and affix filters, lock and focus status, and localized descriptions where available.

These tools use equipped inventory and versioned Comlink metadata. SWGOH.GG competitive data requires approved access. Private inventory and in-game account changes require a supported integration.

Run `npm test` to check the core planning rules against local fixtures.

Character-sheet previews use [SWGoH Stats](https://github.com/swgoh-utils/swgoh-stats) at `http://localhost:3223` by default. Set `STATS_URL` to a different loopback origin if needed. The preview rechecks the equipped snapshot and requires exact live Comlink mod values. Planning remains available for imported unequipped mods.

## Product development

- [Architecture](docs/architecture.md)
- [Feature benchmark and matrix](docs/hotutils-benchmark.md)
- [Data sources and access](docs/data-sources.md)
- [Roadmap and development backlog](docs/roadmap.md)
