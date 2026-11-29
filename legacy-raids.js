// Comlink /data: GUILD → RAIDS → KRAYTDRAGON and ROTJ. The mission
// definitions report a 5-star baseline, a 300,000-point base cap, and these
// seven difficulty modifiers. Gear X describes base difficulty, not an
// entry gate. The mission minimum is Gear I.
const tiers = [
  [1, 0, 1], [12, 0, 1.5], [13, 1, 2], [13, 3, 3],
  [13, 5, 4], [13, 7, 6], [13, 8, 9],
].map(([gear, relic, multiplier], tier) => ({ tier, stars: 5, gear, relic, cap: 300_000 * multiplier }));

// These are planning archetypes built from eligible roster IDs. The notes
// describe documented encounter interactions without projecting run scores.
const krayt = [
  { id: 'krayt-jabba', name: 'Jabba Hutt Cartel',
    notes: 'Hutt Cartel damage detonates explosive bundles for bonus damage. Plan detonations around the dragon’s bonus Protection.',
    slots: [['JABBATHEHUTT'], ['BOUSHH'], ['KRRSANTAN'], ['UNDERCOVERLANDO'], ['HUMANTHUG', 'BOBAFETT']] },
  { id: 'krayt-maul', name: 'Maul Mandalorians',
    notes: 'Mandalorian damage can avoid feeding the dragon turn meter through its faction modifier. Bring debuffs for the Defiance window.',
    slots: [['MAULS7'], ['CANDEROUSORDO'], ['ARMORER'], ['BOKATAN'], ['GARSAXON', 'SABINEWRENS3']] },
  { id: 'krayt-beskar', name: 'Beskar Armor Mandalorian',
    notes: 'The raid hero reduces the cooldowns of Fire Ballista and Replant Explosives. This lineup centers on those granted abilities.',
    slots: [['THEMANDALORIANBESKARARMOR'], ['JANGOFETT'], ['IMPERIALSUPERCOMMANDO'], ['GARSAXON', 'ARMORER'], ['BOKATAN', 'SABINEWRENS3']] },
  { id: 'krayt-tuskens', name: 'Tusken Chieftain',
    notes: 'Damage Over Time builds Momentum for the Tusken modifier. Ballista damage also benefits from Momentum.',
    slots: [['TUSKENCHIEFTAIN'], ['TUSKENHUNTRESS'], ['TUSKENRAIDER'], ['TUSKENSHAMAN'], ['URORRURRR']] },
  { id: 'krayt-revan', name: 'Jedi Knight Revan Old Republic',
    notes: 'Old Republic allies build stacking damage when Damage Over Time is inflicted. Use Mission and Zaalbar as the Damage Over Time core.',
    slots: [['JEDIKNIGHTREVAN'], ['BASTILASHAN'], ['JOLEEBINDO'], ['MISSIONVAO'], ['ZAALBAR']] },
  { id: 'krayt-carth', name: 'Carth Old Republic',
    notes: 'An alternate Old Republic core with Damage Over Time. It shares candidates with Revan’s lineup.',
    slots: [['CARTHONASI'], ['MISSIONVAO'], ['ZAALBAR'], ['CANDEROUSORDO'], ['JUHANI', 'T3_M4']] },
  { id: 'krayt-jawas', name: 'Chief Nebit Jawas',
    notes: 'Use the Jawa faction modifier and the dragon’s explosive bundles to plan bursts while keeping the squad alive.',
    slots: [['CHIEFNEBIT'], ['JAWA'], ['JAWAENGINEER'], ['JAWASCAVENGER'], ['DATHCHA']] },
];

const speeders = [
  { id: 'speeders-leia', name: 'Leia and Drogan',
    notes: 'Rebel Basics repair allied Damage stacks. Use Leia’s raid-granted action and choose a third rider around the granted skills you need.',
    slots: [['GLLEIA'], ['CAPTAINDROGAN'], ['CAPTAINREX', 'C3POLEGENDARY']] },
  { id: 'speeders-han', name: 'Han, Chewbacca, and Luke',
    notes: 'This Rebel trio uses the repair modifier. Jedi Knight Luke receives the Rebel tag for this encounter.',
    slots: [['HANSOLO'], ['CHEWBACCALEGENDARY'], ['JEDIKNIGHTLUKE', 'ADMINISTRATORLANDO']] },
  { id: 'speeders-ackbar', name: 'Ackbar Rebel riders',
    notes: 'An alternate Rebel repair trio that keeps Leia, Drogan, Han, and Chewbacca available for other attempts.',
    slots: [['ADMIRALACKBAR'], ['WEDGEANTILLES', 'ADMINISTRATORLANDO'], ['HERASYNDULLAS3', 'C3POLEGENDARY']] },
  { id: 'speeders-veers', name: 'Veers Imperial Troopers',
    notes: 'The Imperial modifier converts allied Evasion stacks into extra Damage on Basic attacks.',
    slots: [['VEERS'], ['ADMIRALPIETT'], ['RANGETROOPER', 'COLONELSTARCK']] },
  { id: 'speeders-iden', name: 'Iden Imperial Troopers',
    notes: 'A separate Imperial trio. Time Basic attacks around Evasion stacks and use the raid’s granted abilities.',
    slots: [['IDENVERSIOEMPIRE'], ['DEATHTROOPER', 'MAGMATROOPER'], ['STORMTROOPER', 'SHORETROOPER']] },
  { id: 'speeders-gideon', name: 'Gideon Imperial riders',
    notes: 'A third Imperial trio for using the raid’s Evasion-to-Damage interaction without borrowing Veers or Piett.',
    slots: [['MOFFGIDEONS1'], ['SCOUTTROOPER_V3'], ['SHORETROOPER', 'STORMTROOPER']] },
  { id: 'speeders-chirpa', name: 'Chirpa Ewoks',
    notes: 'Ewok Basics deal extra Timber based on allied Jam. Timber defeats generate more Jam for Ewok allies.',
    slots: [['CHIEFCHIRPA'], ['PRINCESSKNEESAA'], ['WICKET', 'EWOKSCOUT']] },
  { id: 'speeders-teebo', name: 'Teebo Ewoks',
    notes: 'An independent Timber trio. Preserve Jam to deal extra Timber or influence the difficulty of subsequent waves.',
    slots: [['TEEBO'], ['LOGRAY'], ['PAPLOO', 'EWOKELDER']] },
];

export const legacyRaids = [
  {
    id: 'krayt-dragon-hunt', name: 'Krayt Dragon Hunt', tag: 'raid_krayt_dragon_allowed',
    archived: true, maxAttempts: 5, maxSquadSize: 5, tiers, archetypes: krayt,
    mechanicsUrl: 'https://swgoh.gg/news/road-ahead-april-2023/',
    guide: 'https://swgoh.gg/raids/kraytdragon/DIFF01/modifiers/',
    releaseUrl: 'https://swgoh.gg/news/title-update-532023/',
    attemptRulesUrl: 'https://swgoh.gg/news/title-update-6282023/',
  },
  {
    id: 'speeder-bike-pursuit', name: 'Speeder Bike Pursuit', tag: 'raid_speeder_bike_allowed',
    archived: true, maxAttempts: 8, maxSquadSize: 3, tiers, archetypes: speeders,
    mechanicsUrl: 'https://swgoh.gg/news/new-raid-news-speeder-bike-pursuit/',
    guide: 'https://swgoh.gg/raids/speederbike/SPEEDERBIKE/',
    releaseUrl: 'https://swgoh.gg/news/update-1115/',
    attemptRulesUrl: 'https://swgoh.gg/news/speeder-bike-pursuit-qa/',
  },
];
