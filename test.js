// Kör: node test.js
const assert = require('node:assert');
const html = require('node:fs').readFileSync(__dirname + '/index.html', 'utf8');
const logic = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const g = new Function(logic + '; return { WORDS, newState, newGame, current, startTurn, answer, endTurn, saveTurn, toggleEnd, rankTeams, rankPlayers };')();

const all = Object.values(g.WORDS).flat();
assert.equal(new Set(all).size, all.length, 'dubblett i ordlistan');
assert(all.every(w => w && w === w.trim()));
assert(!/[\u2013\u2014]/.test(html), 'långt tankstreck i sidan');

// Validering
const s = g.newState();
assert.match(g.newGame(s), /minst två spelare/);
s.draft = [{ name: 'Röd', players: 'Anna\n Bo \n\n' }, { name: ' ', players: 'Cia, Dan\nEva' }];
s.cats = [];
assert.match(g.newGame(s), /kategori/);
s.cats = ['Djur'];
assert.equal(g.newGame(s), null);
assert.equal(s.teams[1].name, 'Lag 2');
assert.equal(s.teams[1].players.length, 3);

const play = correct => {
  const name = g.current(s).player.name;
  g.startTurn(s, 0);
  for (let i = 0; i < correct; i++) { s.seen = true; g.answer(s, true); }
  g.endTurn(s);
  g.saveTurn(s);
  return name;
};

// Lagen turas om, och spelarna turas om inom laget
assert.deepEqual([3, 1, 2, 5, 0, 2].map(play), ['Anna', 'Cia', 'Bo', 'Dan', 'Anna', 'Eva']);
assert.deepEqual(g.rankTeams(s), [{ name: 'Lag 2', pts: 8 }, { name: 'Röd', pts: 5 }]);
assert.deepEqual(g.rankPlayers(s).map(p => p.name), ['Dan', 'Bo', 'Eva', 'Anna', 'Cia']); // Anna: 3 p på 2 turer

// Osett ord ger inga poäng och går tillbaka i högen, sett ord hamnar i listan
const before = s.used.length;
g.startTurn(s, 0);
g.answer(s, true);
g.endTurn(s);
assert.equal(s.log.length, 0);
assert.equal(s.used.length, before);
g.startTurn(s, 0);
s.seen = true;
g.endTurn(s);
assert.deepEqual(s.log, [{ w: s.word.w, ok: false }]);
g.saveTurn(s);

// Avsluta mitt i en runda väntar in sista laget
g.toggleEnd(s);
assert.equal(s.phase, 'ready');
play(1);
assert.equal(s.phase, 'final');

// Inga upprepningar förrän alla ord i kategorin är använda, och aldrig samma ord två gånger i rad
s.used = [];
g.startTurn(s, 0);
const seen = [];
for (let i = 0; i < 80; i++) { seen.push(s.word.w); s.seen = true; g.answer(s, true); }
assert.equal(new Set(seen.slice(0, 40)).size, 40);
assert.equal(new Set(seen.slice(40)).size, 40);
assert(seen.every((w, i) => w !== seen[i + 1]));

console.log('Alla tester OK,', all.length, 'ord');
