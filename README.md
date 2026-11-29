# SWGOH Tracker

Run `npm start` with Node.js 22 and open http://127.0.0.1:3300. The dashboard automatically looks up ally code `578459869`. Use the ally code field to load another player or refresh the snapshot.

The dashboard sends each lookup to the running Comlink service at `http://localhost:3200`. Set `COMLINK_URL` to use another Comlink address or `PORT` to change the dashboard port. The dashboard runs directly on the host.

Filter the roster by unit ID and expand a unit's equipped mods to inspect mod definition IDs, levels, tier IDs, primary and secondary stats, and reported roll counts. The dashboard displays raw Comlink stat IDs and values. Unequipped inventory is outside the player snapshot. The load time shows when the dashboard received the lookup, and the underlying game snapshot may be older. Missing fields display as unavailable.
