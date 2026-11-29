# SWGOH Tracker

Run `npm start` with Node.js 22 and open http://127.0.0.1:3300. The dashboard automatically looks up ally code `578459869`. Use the ally code field to load another player or refresh the snapshot.

The dashboard sends each lookup to the running Comlink service at `http://localhost:3200`. Set `COMLINK_URL` to use another Comlink address or `PORT` to change the dashboard port. The dashboard runs directly on the host.

Filter the roster by name or unit ID and expand a unit's equipped mods to inspect mod definition IDs, levels, tier IDs, primary and secondary stats, and reported roll counts. The dashboard displays raw Comlink stat IDs and values. Unequipped inventory is outside the player snapshot. The load time shows when the dashboard received the lookup, and the underlying game snapshot may be older. Missing fields display as unavailable.

Use **Export player snapshot** to save the loaded roster and equipped mods as versioned JSON. The file includes the lookup time, source, and mod instance IDs nested under their owners.

## Available tools

- **Character builds** shows Comlink's in-game mod guidance by gear tier and tracks recommendation changes between game versions seen on the same browser.
- **Mod inventory** validates a Tracker snapshot and a user-provided unequipped supplement. Save it in the browser to make the imported mods available in the character and roster optimizers.
- **Mod report card** compares equipped mods by class of stat, with per-stat breakdowns and filters.
- **Find better mods** scores a proposed six-slot loadout against the selected character's in-game guidance and lists donor impacts.
- **Roster remod** allocates mods once across priority-ordered targets, protects locked characters, previews donor vacancies, and exports ordered manual apply and restore checklists.
- **Loadout planner** arranges manual swaps or transfers, saves plans locally, and exports apply and restore instructions.
- **Teams and raid readiness** evaluates saved templates against the roster, offers in-game squad suggestions, chooses non-overlapping squads, and checks published Droid Destruction tier requirements.
- **Farming priorities** shows single-character investments that would complete the most saved team templates.
- **Speed tuning** searches a single reciprocal swap and projects the squad's sheet Speed order from the current values you enter.
- **Account audit** flags open slots, incomplete sets, underleveled mods, and low secondary Speed against an optional goal.
- **Mod upgrade advisor** ranks equipped mods below level 15 by fit with the owner's in-game build and reports leveling milestones and available costs.

These tools use equipped inventory and versioned Comlink metadata. SWGOH.GG competitive data requires approved access. Private inventory and in-game account changes require a supported integration.

Run `npm test` to check the core planning rules against local fixtures.

## Product development

- [Architecture](docs/architecture.md)
- [Feature benchmark and matrix](docs/hotutils-benchmark.md)
- [Data sources and access](docs/data-sources.md)
- [Roadmap and development backlog](docs/roadmap.md)
