# Game data and integration access

Reviewed November 28, 2026. The tracker reads local Comlink player snapshots, mod definitions, and in-game build recommendations. The acquisition paths below describe what future features can use and what still depends on provider access.

## SWGOH.GG competitive intelligence

### Takeaway

SWGOH.GG publishes competitive evidence in a website intended for players. The Tracker has no approved developer access, published first-party API contract, or licensed data export for the competitive datasets below. Keep those datasets unavailable in the provider until the site grants access for this use.

### Cited findings

The [SWGOH.GG Terms of Service](https://swgoh.gg/terms/) restrict automated access and reuse of protected content. The [developer application page](https://swgoh.gg/settings/applications/) is the access inquiry route reported by the community. The page was inaccessible during this review, so submission and approval steps beyond signing in remain unverified. A third-party integrator reports using the `x-gg-bot-access` header and spacing requests at one per second. This is evidence of that integrator's setup and leaves our own auth, quota, and dataset permissions open. [Community access discussion](https://www.reddit.com/r/SWGalaxyOfHeroes/comments/1m45ogl) · [SWGOH Tools changelog](https://swgohtools.com/changelog)

| Dataset | Published evidence | Tracker acquisition path |
| --- | --- | --- |
| Unit identity, abilities, factions and roles | Character catalog and unit details. [Characters](https://swgoh.gg/characters/) | Load Comlink game definitions and localization. Confirm a supported GG route only if it adds coverage. |
| Character baseline stats | The calculator adjusts baseline stats for gear and relic. [Mod Calculator](https://swgoh.gg/tools/mod-calculator/) | Calculate with versioned Comlink definitions and a verified stat engine. |
| Mod sets, primaries by slot and secondary stats | Best Mods shows set combinations, variable primary slots, secondary focus and averages for a selected population of fully modded units. [Tech Best Mods](https://swgoh.gg/units/tech/best-mods/) | Approved GG API or export if available. Comlink in-game mod recommendations and user objectives can feed distinct profiles with their own source labels. |
| Target stats and top-player averages | The Best Mods sample reports average stats and average relic. [Tech Best Mods](https://swgoh.gg/units/tech/best-mods/) | Use licensed population samples if available. The Tracker can calculate current stats independently and use user-set targets. |
| Relic distribution | Relic counts are filterable by cohort. [Relic Player Data](https://swgoh.gg/characters/relic-player-data/) | Licensed population data, or report exact counts from an explicitly selected roster cohort and identify that sample. |
| Character usage, compositions, offensive and defensive rankings, win rates and counters | GAC Meta and Tier Lists report season, side and sample size. Tier Lists use the lower bound of observed win rates for first-attempt full-squad battles. [GAC hub](https://swgoh.gg/gac/) · [Tier lists](https://swgoh.gg/tier-list/) | Approved battle aggregates or consented logs with season, format, league, side and attempt filters. User-maintained squads can support readiness checks before aggregate data is available. |
| Fleet compositions and counters | GAC Ship Counters reports match counts and win percentages. The Executor unit meta page has offense and defense views. [Ship Counters](https://swgoh.gg/gac/ship-counters/) · [Executor meta](https://swgoh.gg/units/executor/meta/) | Approved aggregates or consented records. Support user-entered fleet templates with explicit starters, reinforcements and capital ship. |
| Datacron recommendations | GAC tier lists rank datacron sets by observed impact. Unit pages provide datacron views. [Tier lists](https://swgoh.gg/tier-list/) · [Tech unit data](https://swgoh.gg/units/tech/data/mods/) | Apply local definition and eligibility rules to the player's snapshot. Separate inferred synergy from published performance data. |
| Raid team evidence and game-mode statistics | SWGOH.GG publishes raid run summaries and game-mode tools including GAC and Territory Battles. [Raid guide](https://swgoh.gg/raids/droiddestruction/) · [Premium tools](https://swgoh.gg/premium/) | Use Capital Games announcements for rules, firsthand logs for independently derived results, and approved datasets for retained provider evidence. |

### Inferences

- A popular build shows what a particular cohort uses. Preserve cohort, game mode, season, source update time, retrieval time and denominator in the evidence model. Treat inferred objectives and user overrides as distinct from measured averages.
- Ask SWGOH.GG for endpoint specs and schemas for each dataset, permitted retention and transformations, attribution, redistribution and commercial use, quotas and retry guidance, and whether approved access covers authorized account reads or writes. Treat site subscriptions and the developer agreement as separate.
- A dedicated server-side provider should validate provider responses, cache by dataset and requested scope, coalesce concurrent reads, and honor documented quotas and `Retry-After`. A previously validated response can be served during a temporary outage within the provider's permitted retention, with its original timestamps and stale status. Missing access should surface as unavailable.

### Gaps

API base URL, current endpoint list, credential issuance, quotas, licensing and competitive dataset entitlements remain unverified. Link to the public pages for research while pursuing direct permission.

## Comlink and game-account access

### Takeaway

Comlink can support read-only enrichment today. Complete private inventory and direct game changes depend on a supported account integration with authorization for this application and the affected account.

### Cited findings

- The Comlink service documents read-only game APIs and exposes game data, player data and guild data. The existing Tracker uses `POST /player` with an ally-code payload and displays roster units, equipped mods and a datacron count. The same endpoint describes unit equipment, upgraded skills and mod instances. [Comlink README](https://github.com/swgoh-utils/swgoh-comlink/blob/main/README.md) · [Player Data wiki](https://github.com/swgoh-utils/swgoh-comlink/wiki/Player-Data)
- Read `latestGamedataVersion` from `/metadata` before requesting selected `/data` collections. Use the matching localization version for names and labels. With `includePveUnits:false`, `items:"33554432"` selects `statMod` and `statModSet` to resolve mod definitions, and `items:"134217728"` selects in-game mod recommendations. Unit, ability, stat progression, and raid definitions are also documented. [Game Data wiki](https://github.com/swgoh-utils/swgoh-comlink/wiki/Game-Data) · [Comlink Python documentation](https://github.com/swgoh-utils/comlink-python)
- Comlink's wiki calls out the need to calculate unit stats and Galactic Power. The companion SWGoH Stats engine and Comlink Python `StatCalc` are candidates for evaluation against known in-game examples. [Comlink wiki](https://github.com/swgoh-utils/swgoh-comlink/wiki) · [SWGoH Stats](https://github.com/swgoh-utils/swgoh-stats) · [Comlink Python documentation](https://github.com/swgoh-utils/comlink-python)
- SWGOH.GG offers account linking, inventory, squad management and in-game mod loadout operations in its own product. The service previews loadout conflicts, credit cost and storage warnings for batch application. This documents the end-user workflow. [SWGOH.GG premium](https://swgoh.gg/premium/) · [Site updates](https://swgoh.gg/news/site-updates/)
- The independent Mhanndalorian developer program describes approval and explicit account consent for authenticated reads including unequipped mods, gear, currencies and materials through `/inventory`, stored squads through `/squadpresets`, and active raid data through `/activeraid`. Its documentation warns that authenticated operations can interrupt the player's connection. [Developer program](https://mhanndalorianbot.work/api.html)
- The independent swgoh-api.dev advertises a documented developer API and user-scoped linked-account reads. Its claimed scope, underlying publisher permission, and suitability for this Tracker require separate verification. [Provider overview](https://swgoh-api.dev/) · [Provider takedown policy](https://swgoh-api.dev/takedown)

### Inferences

| Capability | Available path for the Tracker |
| --- | --- |
| Read equipped mods | Use Comlink and preserve immutable mod instance IDs and owner unit IDs within a snapshot. |
| Read unequipped mods and private gear or currency | Accept a validated user-owned inventory file or manual records. Treat full inventory as a separate verified coverage level. Evaluate approved read partners only when publisher permission and required scopes are established. |
| Rank, upgrade, slice, calibrate, or sell | Evaluate and preview operations from verified mechanics and known inventory. Make credit and material balances conditional on their availability and give players a manual checklist. |
| Save and restore loadouts | Keep versioned local snapshots with an original and proposed assignment. Export changes and reverse instructions with the snapshot identifier. |
| Move mods or apply batch account operations | Generate a validated movement plan and let the player carry it out. Direct execution depends on documented permission and an API that supports these operations. |
| Manage squads | Create internal squad templates and export names and assignments. Direct in-game operations have the same authorization dependency as mod moves. |

### Gaps

No verified integration is in place for private inventory or game writes. A user authorizing the Tracker to access an account and a provider advertising that capability are separate from publisher permission. Review the [EA User Agreement](https://www.ea.com/legal/user-agreement) and obtain the supported integration terms before enabling an external linked-account capability.

## Raid intelligence

### Takeaway

Droid Destruction launched November 12, 2026. Raid rules and eligibility can support a readiness view before an external strategy license is available. Team performance needs evidence tied to a patch and difficulty.

### Cited findings

- Capital Games announced the eligible era cohorts and a preliminary list of individual units, with raid modifiers for units that otherwise lack a shared tag or full team. An October clarification establishes a four-star minimum for the first tier. Tiers 1–7 use G12, R2, R4, R6, R8, R9 and R10 gates per the published tier table. Inspect the current raid tag and mode version for changes, including era unlock timing. [Initial raid announcement](https://forums.ea.com/blog/swgoh-game-info-hub-en/community-update---droid-destruction/13752337) · [Four-star clarification](https://forums.ea.com/blog/swgoh-game-info-hub-en/limited-time-additive-drops/13785785)
- Published per-attempt score caps run from 300,000 at Tier 0 to 3.6 million at Tier 7. The launch announcement sets the top personal reward at 18 million, and the observed strategy report lists five attempts. [Tier table](https://forums.ea.com/blog/swgoh-game-info-hub-en/community-update---droid-destruction/13752337) · [Reward update](https://forums.ea.com/blog/swgoh-game-info-hub-en/droid-destruction-update/13853363/) · [Launch confirmation](https://forums.ea.com/blog/swgoh-game-info-hub-en/droid-destruction---live/13868191) · [SWGOH.GG raid evidence](https://swgoh.gg/raids/droiddestruction/)
- The raid guide distinguishes observed runs and suggested builds. It links videos for examples including a GL New Republic squad and IG-90-led Bounty Hunters. The guide records tier-specific score results and enemy target order. Player reports about live modifiers remain provisional even where EA is investigating. [Raid team guide](https://swgoh.gg/raids/droiddestruction/) · [EA forum investigation](https://forums.ea.com/idea/swgoh-bug-reports-en/bug-droid-destruction-raid-%E2%80%93-new-rep-bonus-faction-is-not-working-as-intended/13891835/comments/13893967)

### Inferences

- Derive a tier eligibility and theoretical score ceiling from versioned rules and roster state. Show separately what the account has demonstrated in logged runs. Select up to five candidates subject to the mode's character reuse rules. Record game mode, patch, squad, difficulty, score, observed allied speed order, enemy targeting, mod build and run timestamp for each piece of strategy evidence.
- Save the current mod assignment before calculating a raid-specific plan. Include the planned changes, their source snapshot and a reverse plan. Keep combat assumptions visible in projected scoring.

### Gaps

A supported source of machine-readable run logs and licensed squad recommendations is unverified. Latest live modifier behavior needs patch-specific confirmation. Where a run establishes only enemy target order, leave allied speed thresholds unspecified.
