import { legacyRaids } from './legacy-raids.js';

export const raidId = 'droid-destruction';
export const mechanicsUrl = 'https://forums.ea.com/blog/swgoh-game-info-hub-en/droid-destruction---raid-mechanics-and-encounter-overview/13861194';
export const maxAttempts = 5;
export const tiers = [
  [1, 0, 300000], [12, 0, 450000], [13, 2, 600000], [13, 4, 900000],
  [13, 6, 1200000], [13, 8, 1800000], [13, 9, 2700000], [13, 10, 3600000],
].map(([gear, relic, cap], tier) => ({ tier, stars: 4, gear, relic, cap }));

// The leader is always the first slot. Alternatives follow the hero conditions in the cited encounter overview.
export const archetypes = [
  { id: 'mando', name: 'Mandalorian and Grogu', notes: 'New Republic allies bring Yoda & Chewie into the faction and enable team assists into the Detonator core.',
    slots: [['GLMANDOGROGU'], ['GOPHERANTS'], ['RANGERZEB'], ['MARAJADESKYWALKER'], ['YODACHEWBACCA']] },
  { id: 'carson', name: 'Carson Teva and Rotta', notes: 'Carson leads three New Republic allies with Rotta. Pair them with R5-D4 for the raid-specific cooldown interaction.',
    slots: [['CARSONTEVA'], ['BISHOP'], ['R5D4'], ['ADELPHIRANGER', 'RANGERZEB', 'GOPHERANTS'], ['RACCOON']] },
  { id: 'sith', name: 'Darth Jar Jar Sith', notes: 'Three Sith allies let Darth Jar Jar bring Inquisitor Barriss into the faction and unlock the encounter-specific Purge interaction.',
    slots: [['DARTHJARJAR'], ['THERONIN'], ['YODADSV'], ['VADERDUELSEND'], ['INQUISITORBARRISS']] },
  { id: 'cassian', name: 'Cassian Undercover Rebels', notes: 'Four Rebel allies enable Cassian’s raid leadership, with additional benefits for the Luke variants.',
    slots: [['CASSIANUNDERCOVER'], ['KLEYA'], ['VEL'], ['CINTA'], ['LUKESTARKILLER', 'STORMTROOPERLUKE']] },
  { id: 'luke', name: 'Stormtrooper Luke Rebels', notes: 'Four Rebel allies enable extra damage from Stealthed attackers. Starkiller receives an additional raid bonus.',
    slots: [['STORMTROOPERLUKE'], ['LUKESTARKILLER'], ['KLEYA'], ['VEL'], ['CINTA', 'CASSIANUNDERCOVER']] },
  { id: 'ig90', name: 'IG-90 Bounty Hunters', notes: 'Three other Bounty Hunters plus a Mercenary unlock the raid cross-faction bonus and recovery effects.',
    slots: [['IG90'], ['ASAJJDARKDISCIPLE'], ['4LOM'], ['ZUCKUSS'], ['JAXXON', 'B1MERCDROID']] },
  { id: 'isb', name: 'Partagaz ISB and Empire', notes: 'Two ISB allies with two Imperial Troopers, or one Trooper and Maul, activate Partagaz’s shared faction tags.',
    slots: [['MAJORPARTAGAZ'], ['KXSECURITYDROID'], ['DEDRAMEERO'], ['REMNANTSNOWCOMMANDER', 'STORMTROOPERCONCEPT'], ['STORMTROOPERCONCEPT', 'MAULHATEFUELED', 'REMNANTSNOWCOMMANDER']] },
];
const eraGated = new Set(['ADELPHIRANGER', 'B1MERCDROID']);
const historicalTiers = tiers.map((tier, index) => ({
  ...tier, stars: 5, relic: [0, 0, 1, 3, 5, 7, 8, 9][index],
}));
const cloneRun = 'https://www.swgoh.tv/video/44174-2-man-tarkinscorch-and-3-man-appocx-2dct-strategies-for-72m-in-order-66-raid';
const order66 = [
  { id: 'tarkin-clones', name: 'Tarkin and Dark Side Clones', notes: 'The raid rewards applying Order 66 with turn meter and offense for Tarkin and the clones.',
    slots: [['GRANDMOFFTARKIN'], ['APPO'], ['OPERATIVE'], ['DISGUISEDCLONETROOPER'], ['SCORCH']] },
  { id: 'tarkin-duo', name: 'Tarkin and Scorch', notes: 'An undersized option documented in a player run. It preserves three clones for another attempt.',
    guide: cloneRun, slots: [['GRANDMOFFTARKIN'], ['SCORCH']] },
  { id: 'clone-trio', name: 'Dark Side Clone trio', notes: 'A published undersized approach using Appo, CX-2, and Disguised Clone Trooper. Check the guide for lead and execution.',
    guide: cloneRun, slots: [['APPO', 'OPERATIVE'], ['OPERATIVE', 'APPO'], ['DISGUISEDCLONETROOPER']] },
  { id: 'vanguard', name: 'Mace Windu Jedi Vanguard', notes: 'Jedi Master Mace Windu grants different encounter bonuses to attackers, supports, healers, and tanks.',
    slots: [['JEDIMASTERMACEWINDU'], ['VANGUARDTEMPLEGUARD'], ['DEPABILLABA'], ['JOCASTANU', 'AAYLASECURA'], ['AAYLASECURA', 'SHAAKTI']] },
  { id: 'beq', name: 'Kelleran Beq Jedi Vanguard', notes: 'Kelleran gains speed at full health. Vanguard allies build offense through buffs.',
    slots: [['KELLERANBEQ'], ['SHAAKTI', 'AAYLASECURA'], ['KITFISTO'], ['PLOKOON'], ['LUMINARAUNDULI', 'BARRISSOFFEE']] },
  { id: 'batch', name: 'Omega’s Bad Batch', notes: 'The Mercenary-era squad benefits from the raid’s Stealth mechanics.',
    slots: [['OMEGAS3'], ['BATCHERS3'], ['HUNTERS3'], ['WRECKERS3'], ['CROSSHAIRS3']] },
  { id: 'hondo', name: 'Pirate King Hondo', notes: 'Profit interacts with the raid’s Pirate modifier to cleanse debuffs and add damage.',
    slots: [['GLHONDO'], ['CAPTAINSILVO'], ['SM33'], ['VANE', 'BRUTUS'], ['BRUTUS', 'ITHANO']] },
  { id: 'maz', name: 'Maz Kanata Pirates', notes: 'An alternative Pirate leadership to preserve characters for a separate Hondo attempt.',
    slots: [['MAZKANATA'], ['ITHANO'], ['QUIGGOLD'], ['KIX'], ['BRUTUS', 'VANE']] },
];
const naboo = [
  { id: 'gungans', name: 'Boss Nass Gungans', notes: 'The Gungan encounter modifier strengthens the squad’s Shield Generator.',
    slots: [['BOSSNASS'], ['JARJARBINKS'], ['CAPTAINTARPALS'], ['BOOMADIER'], ['GUNGANPHALANX']] },
  { id: 'amidala', name: 'Queen Amidala Galactic Republic', notes: 'Amidala’s core pairs Master Qui-Gon and Padawan Obi-Wan with Galactic Republic support.',
    slots: [['QUEENAMIDALA'], ['MASTERQUIGON'], ['PADAWANOBIWAN'], ['R2D2_LEGENDARY', 'GRANDMASTERYODA'], ['SHAAKTI', 'MACEWINDU']] },
  { id: 'separatists', name: 'Separatists and Sith', notes: 'The raid shares Darth Sidious’s leader bonus with Separatists. Maul benefits from the encounter’s Sith modifier.',
    slots: [['B2SUPERBATTLEDROID', 'MAUL'], ['DARTHSIDIOUS'], ['MAUL', 'B2SUPERBATTLEDROID'], ['MAGNAGUARD', 'DROIDEKA'], ['STAP', 'NUTEGUNRAY', 'DROIDEKA']] },
  { id: 'republic', name: 'Kelleran Beq Galactic Republic', notes: 'A separate Republic Jedi lineup that can preserve Amidala’s core for another attempt.',
    slots: [['KELLERANBEQ'], ['MACEWINDU', 'KITFISTO'], ['GRANDMASTERYODA', 'AAYLASECURA'], ['KIADIMUNDI', 'KITFISTO'], ['SHAAKTI', 'PLOKOON']] },
  { id: 'healers', name: 'Luminara Galactic Republic', notes: 'Healer leadership activates a raid modifier for Jedi with Heal Over Time.',
    slots: [['LUMINARAUNDULI'], ['KITFISTO'], ['JEDIKNIGHTCONSULAR'], ['PLOKOON', 'AAYLASECURA'], ['SHAAKTI', 'GRANDMASTERYODA']] },
];

export const raidDefinitions = [
  { id: raidId, name: 'Droid Destruction', tag: 'raid_droiddestruction_allowed', tiers, archetypes, mechanicsUrl, eraGated,
    guide: 'https://swgoh.gg/raids/droiddestruction/' },
  { id: 'order-66', name: 'Execute Order 66', tag: 'raid_order66_allowed', tiers: historicalTiers, archetypes: order66, archived: true,
    mechanicsUrl: 'https://forums.ea.com/blog/swgoh-game-info-hub-en/order-66/12250038',
    guide: 'https://swgoh.gg/raids/order66/DIFF01/modifiers/' },
  { id: 'battle-for-naboo', name: 'Battle for Naboo', tag: 'raid_naboo_allowed', tiers: historicalTiers, archetypes: naboo, archived: true,
    mechanicsUrl: 'https://swgoh.gg/news/new-battle-for-naboo-raid-information/',
    guide: 'https://swgoh.gg/raids/naboo/NABOO/modifiers/' },
  ...legacyRaids,
];

function requirements(unit, tier) {
  if (!unit) return ['Unlock character'];
  const relic = unit.relic == null ? null : Math.max(0, unit.relic - 2);
  const gaps = [];
  if (!(unit.stars >= tier.stars)) gaps.push(`${tier.stars} stars required`);
  if (!(unit.gear >= tier.gear)) gaps.push(`Gear ${tier.gear} required`);
  if (tier.relic && !(relic >= tier.relic)) gaps.push(`Relic ${tier.relic} required`);
  return gaps;
}

function variants(team) {
  return team.slots.reduce((lineups, slot) => lineups.flatMap(lineup =>
    slot.filter(id => !lineup.includes(id)).map(id => [...lineup, id])), [[]]);
}

function lineupKey(lineup) {
  return [lineup[0], ...lineup.slice(1).sort()].join('|');
}

export function evaluateRaid(roster, {
  raid = raidDefinitions[0], includeEraUnits = false, runs = [], observedPatch = '', raidTagsById,
} = {}) {
  const byId = new Map(roster.filter(unit => typeof unit.id === 'string')
    .map(unit => [unit.id.split(':')[0], unit]));
  const observations = new Map();
  for (const run of runs) {
    if (run.raidId !== raid.id || (observedPatch && run.patch !== observedPatch)) continue;
    const key = lineupKey(run.team.map(unit => unit.unitId));
    if (!observations.has(key)) observations.set(key, []);
    observations.get(key).push(run);
  }
  const curatedLineups = new Set(raid.archetypes.flatMap(team => variants(team).map(lineupKey)));
  const groups = raid.archetypes.map(evaluateGroup);
  if (raidTagsById) {
    const additional = [];
    for (const [key, matched] of observations) {
      if (curatedLineups.has(key)) continue;
      const lineup = matched[0].team.map(unit => unit.unitId);
      if (lineup.length > (raid.maxSquadSize ?? 5) || !lineup.every(id => raidTagsById.get(id)?.includes(raid.tag))) continue;
      const group = evaluateGroup({
        id: `observed-${key}`,
        name: `Observed lineup · ${matched[0].team[0].unitName || lineup[0]}`,
        notes: 'This exact composition comes from imported run evidence.',
        slots: lineup.map(id => [id]),
      });
      if (group.variants[0].bestRun) additional.push(group);
    }
    additional.sort(compareGroups);
    groups.push(...additional.slice(0, 6));
  }
  groups.sort(compareGroups);
  return { groups, ...bestRaidPlan(groups, raid.maxAttempts ?? maxAttempts) };

  function evaluateGroup(team) {
    const lineups = [...new Map(variants(team).map(lineup => [lineupKey(lineup), lineup])).values()];
    return { ...team, variants: lineups.map(lineup => {
      const gapsAt = tier => lineup.flatMap(id => {
        const tags = raidTagsById?.get(id);
        let gaps = requirements(byId.get(id), tier);
        if (tags && !tags.includes(raid.tag)) gaps = ['Raid tag missing from game data'];
        else if (!includeEraUnits && raid.eraGated?.has(id)) gaps = ['Confirm the raid tag in game'];
        return gaps.map(label => ({ id, label }));
      });
      const highest = raid.tiers.findLast(tier => !gapsAt(tier).length) ?? null;
      const next = highest ? raid.tiers[highest.tier + 1] : raid.tiers[0];
      const candidateRuns = observations.get(lineupKey(lineup)) ?? [];
      const applicable = candidateRuns.filter(run => highest && run.tier <= highest.tier &&
        raid.tiers[run.tier] && run.score <= raid.tiers[run.tier].cap);
      const bestRun = applicable.reduce((best, run) => !best || run.score > best.score ? run : best, null);
      const owned = lineup.filter(id => byId.has(id)).length;
      return { lineup, highest, next, gaps: next ? gapsAt(next) : [], owned, bestRun, observedRuns: applicable.length };
    }).sort((a, b) => (b.highest?.cap ?? 0) - (a.highest?.cap ?? 0) ||
      (b.bestRun?.score ?? 0) - (a.bestRun?.score ?? 0) || b.owned - a.owned || a.gaps.length - b.gaps.length) };
  }
}

function compareGroups(a, b) {
  return (b.variants[0].highest?.cap ?? 0) - (a.variants[0].highest?.cap ?? 0) ||
    (b.variants[0].bestRun?.score ?? 0) - (a.variants[0].bestRun?.score ?? 0) || b.variants[0].owned - a.variants[0].owned;
}

function bestRaidPlan(groups, attemptLimit) {
  const used = new Set();
  const plan = [];
  let best = { attempts: [], ceiling: 0, observedTotal: 0 };
  let nodes = 0;
  const limit = 50_000;
  function select(index, ceiling, observedTotal) {
    if (nodes++ >= limit) return;
    if (ceiling > best.ceiling || (ceiling === best.ceiling && observedTotal > best.observedTotal)) {
      best = { attempts: [...plan], ceiling, observedTotal };
    }
    if (index === groups.length || plan.length === attemptLimit) return;
    const upper = groups.slice(index, index + attemptLimit - plan.length)
      .reduce((total, group) => total + (group.variants[0].highest?.cap ?? 0), ceiling);
    if (upper < best.ceiling) return;
    const group = groups[index];
    for (const item of group.variants) {
      if (!item.highest || item.lineup.some(id => used.has(id))) continue;
      for (const id of item.lineup) used.add(id);
      plan.push({ ...item, name: group.name });
      select(index + 1, ceiling + item.highest.cap, observedTotal + (item.bestRun?.score ?? 0));
      plan.pop();
      for (const id of item.lineup) used.delete(id);
    }
    select(index + 1, ceiling, observedTotal);
  }
  select(0, 0, 0);
  return { ...best, complete: nodes < limit };
}
