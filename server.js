import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const comlink = process.env.COMLINK_URL || 'http://localhost:3200';
const port = Number(process.env.PORT || 3300);
const assets = {
  '/': ['index.html', 'text/html'],
  '/dashboard.js': ['dashboard.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
};

function modStat(entry) {
  if (!entry?.stat) return null;
  return { statId: entry.stat.unitStatId, value: entry.stat.statValueDecimal, rolls: entry.statRolls };
}

function reply(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method !== 'GET') return reply(response, 405, { error: 'Method not allowed.' });

  if (url.pathname === '/api/player') {
    const allyCode = url.searchParams.get('allyCode') || '';
    if (!/^[1-9]{9}$/.test(allyCode)) return reply(response, 400, { error: 'Enter nine digits from 1 to 9.' });
    try {
      const upstream = await fetch(new URL('/player', comlink), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: { allyCode } }),
        signal: AbortSignal.timeout(15000),
      });
      if (upstream.status === 404) return reply(response, 404, { error: 'Comlink could not find this player.' });
      if (!upstream.ok) return reply(response, 502, { error: `Comlink returned HTTP ${upstream.status}.` });
      const player = await upstream.json();
      if (String(player?.allyCode) !== allyCode) return reply(response, 502, { error: 'Comlink did not return a matching player.' });
      const roster = Array.isArray(player.rosterUnit) ? player.rosterUnit.map(unit => ({
        id: unit.definitionId,
        level: unit.currentLevel,
        stars: unit.currentRarity,
        gear: unit.currentTier,
        relic: unit.relic?.currentTier,
        mods: Array.isArray(unit.equippedStatMod) ? unit.equippedStatMod.length : null,
        equippedMods: Array.isArray(unit.equippedStatMod) ? unit.equippedStatMod.map(mod => ({
          definitionId: mod.definitionId,
          level: mod.level,
          tier: mod.tier,
          primary: modStat(mod.primaryStat),
          secondaries: Array.isArray(mod.secondaryStat) ? mod.secondaryStat.map(modStat) : null,
        })) : null,
      })) : null;
      const mods = roster?.every(unit => unit.mods !== null)
        ? roster.reduce((total, unit) => total + unit.mods, 0)
        : null;
      return reply(response, 200, {
        name: player.name, guild: player.guildName, level: player.level,
        allyCode, roster, mods, source: new URL(comlink).origin,
        datacrons: Array.isArray(player.datacron) ? player.datacron.length : null,
      });
    } catch (error) {
      console.error('Comlink lookup failed:', error.message);
      return reply(response, 502, { error: 'Could not load the player from Comlink. Check the service and retry.' });
    }
  }

  if (!Object.hasOwn(assets, url.pathname)) return reply(response, 404, { error: 'Page not found.' });
  const [file, type] = assets[url.pathname];
  try {
    const content = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
    response.end(content);
  } catch {
    reply(response, 500, { error: 'Could not load the dashboard asset.' });
  }
}).listen(port, '127.0.0.1', () => console.log(`SWGOH Tracker: http://127.0.0.1:${port}`));
