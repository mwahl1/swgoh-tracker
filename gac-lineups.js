const lineups = [
  {
    name: 'Leia Organa Rebels',
    source: 'https://forums.ea.com/discussions/swgoh-strategy-and-tips-en/kit-reveal---captain-drogan/3537556/replies/3537558',
    why: 'Galactic Legend Leia leads Captain Drogan and R2-D2. Drogan and R2-D2 both help spread Burning.',
    slots: [['GLLEIA'], ['CAPTAINDROGAN'], ['R2D2_LEGENDARY'], ['ADMIRALRADDUS', 'OLDBENKENOBI'], ['JYNERSO']],
  },
  {
    name: 'Jabba’s Hutt Cartel',
    source: 'https://forums.ea.com/discussions/swgoh-strategy-and-tips-en/kit-reveal-krrsantan/3661530/replies/3661543',
    why: 'Krrsantan protects Jabba and his Hutt Cartel allies by drawing attacks.',
    slots: [['JABBATHEHUTT'], ['KRRSANTAN'], ['BOUSHH'], ['UNDERCOVERLANDO'], ['HUMANTHUG', 'BOBAFETT']],
  },
  {
    name: 'Commander Luke Rebels',
    source: 'https://forums.ea.com/discussions/swgoh-general-discussion-en/friday-wrap-up-fun-fact---67/3645178',
    why: 'Rebels that attack together and protect key allies.',
    slots: [['COMMANDERLUKESKYWALKER'], ['HANSOLO'], ['CHEWBACCALEGENDARY'], ['C3POLEGENDARY'], ['C3POCHEWBACCA', 'R2D2_LEGENDARY']],
  },
  {
    name: 'Hera and Captain Rex',
    source: 'https://swgoh.gg/news/kit-reveal-captain-rex/',
    why: 'Hera leads Phoenix allies, and Captain Rex helps them attack together.',
    slots: [['HERASYNDULLAS3'], ['CAPTAINREX'], ['CHOPPERS3', 'KANANJARRUSS3'], ['KANANJARRUSS3', 'ZEBS3'], ['SABINEWRENS3', 'ZEBS3']],
  },
  {
    name: 'Iden’s Imperial Troopers',
    source: 'https://forums.ea.com/discussions/swgoh-strategy-and-tips-en/kit-reveal-iden-versio/4592648',
    why: 'Iden leads Imperial Troopers without another leader on the team.',
    slots: [['IDENVERSIOEMPIRE'], ['SNOWTROOPER', 'DEATHTROOPER'], ['SHORETROOPER', 'STORMTROOPER'],
      ['DEATHTROOPER', 'MAGMATROOPER'], ['STORMTROOPER', 'MAGMATROOPER']],
  },
  {
    name: 'Enoch’s Imperial Remnant',
    source: 'https://forums.ea.com/blog/swgoh-game-info-hub-en/captain-enoch---question-and-answers/4955656',
    why: 'Enoch, Night Trooper and Death Trooper share the Imperial Remnant bonuses.',
    slots: [['CAPTAINENOCH'], ['NIGHTTROOPER'], ['DEATHTROOPERPERIDEA'], ['STORMTROOPER'], ['SCOUTTROOPER_V3']],
  },
];

export function grandArenaReferences(mode) {
  if (mode !== 'gac3' && mode !== 'gac5') return [];
  return lineups.map(lineup => ({
    ...lineup, reference: true, gates: { stars: 1, gear: 1, relic: 0 },
    slots: lineup.slots.slice(0, mode === 'gac3' ? 3 : 5),
  }));
}
