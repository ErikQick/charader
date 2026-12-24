// Kör: node test.js
const assert = require('node:assert');
const html = require('node:fs').readFileSync(__dirname + '/index.html', 'utf8');
const logic = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const g = new Function(logic + '; return { SECRETS, ICONS, newCrew, secretCard, passOn, WORDS, QUESTIONS, SONGS, PROMPTS, VIRUS, GAMES, nextSong, splitLyrics, dots, addLyrics, importLyrics, ownSongs, ask, newDeck, newState, newGame, current, startTurn, answer, endTurn, saveTurn, toggleEnd, abort, facingUp, rankTeams, rankPlayers };')();

const all = Object.values(g.WORDS).flat();
assert.equal(new Set(all).size, all.length, 'dubblett i ordlistan');
assert(all.every(w => w && w === w.trim()));
for (const [c, words] of Object.entries(g.WORDS)) assert(words.length >= 80, c + ' har bara ' + words.length);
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

// Avbryt mitt i en tur: poängen från tidigare turer finns kvar, den påbörjade räknas inte
const [turn, ranking, usedBefore] = [s.turn, g.rankTeams(s), s.used.length];
g.startTurn(s, 0);
s.seen = true;
g.answer(s, true);
g.abort(s);
assert.equal(s.phase, 'final');
assert.equal(s.turn, turn);
assert.deepEqual(g.rankTeams(s), ranking);
assert.equal(s.used.length, usedBefore + 1); // det sedda ordet är förbrukat, det osedda inte
const fresh = { ...g.newState(), draft: s.draft };
g.newGame(fresh);
g.startTurn(fresh, 0);
g.abort(fresh);
assert.equal(fresh.phase, 'setup');

// Inga upprepningar förrän alla ord i kategorin är använda, och aldrig samma ord två gånger i rad
s.used = [];
g.startTurn(s, 0);
const seen = [];
const size = g.WORDS.Djur.length;
for (let i = 0; i < size * 2; i++) { seen.push(s.word.w); s.seen = true; g.answer(s, true); }
assert.equal(new Set(seen.slice(0, size)).size, size);
assert.equal(new Set(seen.slice(size)).size, size);
assert(seen.every((w, i) => w !== seen[i + 1]));

// Tre varv: samma lappar i alla varv, missade kommer tillbaka, den som tömmer högen får spela vidare
const v = { ...g.newState(), game: 'varv', count: 20, draft: s.draft };
const reply = ok => { v.seen = true; g.answer(v, ok); };
const clear = () => { while (v.pile.length) reply(true); };
g.newGame(v);
const slips = v.words.map(x => x.w).sort();
assert.equal(new Set(slips).size, 20);
g.startTurn(v, 0);
const skipped = v.word.w;
reply(false);
assert.equal(v.pile.at(-1).w, skipped); // överhoppad lapp hamnar sist
reply(true);
reply(true);
g.endTurn(v, 60000);
assert.equal(v.left, 0);
v.log[2].ok = false; // rättning i listan: lappen ska tillbaka
g.saveTurn(v);
assert.equal(v.pile.length, 19);
assert.equal(v.turn, 1);
assert.equal(v.carry, 0);

// Avbruten tur lägger tillbaka lapparna
g.startTurn(v, 0);
reply(true);
g.abort(v);
assert.equal(v.phase, 'final');
assert.equal(v.pile.length, 19);
v.phase = 'ready';

// Cia tömmer högen med 40 sekunder kvar och fortsätter i varv två
g.startTurn(v, 0);
clear();
g.endTurn(v, 20000);
g.saveTurn(v);
assert.deepEqual([v.round, v.turn, v.carry, v.pile.length], [1, 1, 40000, 20]);
assert.deepEqual(v.pile.map(x => x.w).sort(), slips);
g.startTurn(v, 0);
assert.equal(v.endsAt, 40000);
clear();
g.endTurn(v, 38000); // under fem sekunder kvar: nästa lag tar över
g.saveTurn(v);
assert.deepEqual([v.round, v.turn, v.carry], [2, 2, 0]);
assert.deepEqual(v.teams[1].players[0], { name: 'Cia', pts: 39, turns: 1 }); // två delar, men en tur
g.startTurn(v, 0);
clear();
g.endTurn(v, 1000);
g.saveTurn(v);
assert.equal(v.phase, 'final');
assert.equal(g.rankTeams(v).reduce((sum, x) => sum + x.pts, 0), 60); // 20 lappar, tre varv

// Heads Up: nedräkningen ligger före speltiden
const h = { ...g.newState(), game: 'headsup', draft: s.draft };
g.newGame(h);
g.startTurn(h, 0);
assert.equal(h.endsAt, 65000);

// Lutning, liggande åt båda hållen och stående: rakt fram är nära 0, taket 1, golvet -1
for (const [beta, gamma, want] of [[90, 0, 0], [0, 90, 0], [0, -90, 0], [0, 0, 1], [180, 0, -1], [0, 30, .87], [180, -30, -.87]])
  assert(Math.abs(g.facingUp(beta, gamma) - want) < .01, [beta, gamma].join());

// Listorna
assert.equal(g.QUESTIONS.length, 224);
for (const list of [g.PROMPTS, g.VIRUS, ...Object.values(g.SONGS).map(l => l.map(x => x.w))]) {
  assert(list.every(x => x && x === x.trim()));
  assert.equal(new Set(list).size, list.length);
}
assert(Object.values(g.SONGS).flat().every(x => x.w && x.artist));
assert(g.VIRUS.every(v => v.split('|').length === 2));
assert(Object.values(g.GAMES).every(x => x.rules.length && x.about));

// 200 frågor
const f = g.newState();
assert.deepEqual([0, 225, 1.5, NaN, 224, 1, 224].map(n => g.ask(f, n)), ['ogiltig', 'ogiltig', 'ogiltig', 'ogiltig', 'ny', 'ny', 'tagen']);
assert.equal(f.last, 1);

// Sjung vidare: lagen turas om, rätt språk, ingen låt två gånger
const l = { ...g.newState(), lang: 'Svenska' };
const sung = g.SONGS.Svenska.map(() => { g.nextSong(l); return [l.song.w, l.singer]; });
assert.equal(new Set(sung.map(x => x[0])).size, g.SONGS.Svenska.length);
assert(sung.every(([w, singer], i) => singer === i % 2 && g.SONGS.Svenska.some(x => x.w === w)));

// Egna refränger: halva visas, resten göms
assert.deepEqual(g.splitLyrics('rad ett\n\n rad två \nrad tre\n'), ['rad ett\nrad två', 'rad tre']);
assert.deepEqual(g.splitLyrics('ett två tre fyra'), ['ett två', 'tre fyra']);
assert.equal(g.dots('rad två\ntre'), '••• •••\n•••');
const o = { ...g.newState(), lang: 'Egna texter' };
assert.match(g.addLyrics(o, ' ', 'ett två'), /titel/);
assert.match(g.addLyrics(o, 'Test', 'ett'), /två ord/);
assert.equal(g.addLyrics(o, 'dancing queen', 'ett två'), null);
assert.deepEqual(o.lyrics, [{ w: 'Dancing Queen', artist: 'ABBA', parts: ['ett', 'två'] }]);
g.addLyrics(o, 'Dancing Queen', 'tre fyra'); // ersätter
assert.deepEqual(o.lyrics.map(x => x.parts), [['tre', 'fyra']]);
o.shown = true;
for (let i = 0; i < 3; i++) { g.nextSong(o); assert.equal(o.song.w, 'Dancing Queen'); } // en enda låt ska inte krascha
assert.equal(o.shown, false);
g.addLyrics(o, 'Vår egen låt', 'ett två');
const turns = [1, 2, 3, 4].map(() => { g.nextSong(o); return o.song.w; });
assert(turns.every((w, i) => w !== turns[i + 1]));

// Hel lista: artisten ärvs, tomrum och citattecken tas bort, ofullständiga låtar rapporteras
const im = g.newState();
assert.deepEqual(g.importLyrics(im, 'ABBA\r\nwaterloo\r\n\r\nBörjan: "ett"\r\nUtelämnad: "två, ______"\r\nSvar: tre\r\nEgen låt\nUtelämnad: “fyra ____”\nSvar: fem\nNågon\nHalv\nBörjan: "sex"\nSist'), { count: 2, skipped: ['Halv', 'Sist'] });
assert.deepEqual(im.lyrics, [{ w: 'Waterloo', artist: 'ABBA', parts: ['två,', 'tre'] }, { w: 'Egen låt', artist: 'ABBA', parts: ['fyra', 'fem'] }]);
assert.deepEqual(g.importLyrics(im, ''), { count: 0, skipped: [] });
// Artist och titel på samma rad, snedstreck blir radbrytning, och en låt som kompletteras senare i listan räknas inte som ofullständig
assert.deepEqual(g.importLyrics(im, 'A – Låt\nBörjan: x\nB\nLåt\nUtelämnad: "ett / två / ______"\nSvar: tre'), { count: 1, skipped: [] });
assert.deepEqual(im.lyrics.at(-1), { w: 'Låt', artist: 'B', parts: ['ett\ntvå', 'tre'] });

// latar.txt: rader med # hoppas över, och båda källorna spelas utan dubbletter
const both = { ...g.newState(), lang: 'Egna texter' }, found = { lyrics: [] };
assert.deepEqual(g.importLyrics(found, '# Artist\n# Titel\nVi\nEtt\nUtelämnad: a\nSvar: b\n\nTvå\nUtelämnad: c\nSvar: d'), { count: 2, skipped: [] });
both.file = found.lyrics;
g.addLyrics(both, 'ett', 'min egen');
assert.deepEqual(g.ownSongs(both).map(x => x.w + ' ' + x.parts[1]), ['Två d', 'ett egen']);
assert.deepEqual([1, 2].map(() => { g.nextSong(both); return both.song.w; }).sort(), ['Två', 'ett']);
assert.equal(g.importLyrics({ lyrics: [] }, require('node:fs').readFileSync(__dirname + '/latar.txt', 'utf8')).skipped.length, 0);

// Impostor
assert.equal(Object.keys(g.SECRETS).length, 25);
for (const [c, list] of Object.entries(g.SECRETS)) {
  assert(list.length >= 60, c + ' har bara ' + list.length);
  assert.equal(new Set(list.map(x => x.w.toLowerCase())).size, list.length, 'dubblett i ' + c);
  for (const x of list) assert(x.w && x.hint && x.w.trim() === x.w && !x.hint.includes('|') && !x.w.toLowerCase().split(' ').includes(x.hint.toLowerCase()), c + ': ' + x.w);
}
assert.equal(new Set(g.ICONS).size, g.ICONS.length);
const crew = n => ({ ...g.newState(), names: Array.from({ length: n }, (_, i) => 'P' + i).join('\n') });
assert.match(g.newCrew(crew(2)), /minst tre/);
assert.match(g.newCrew(crew(25)), /Högst 24/);
assert.match(g.newCrew({ ...crew(4), impCount: 2 }), /högst 1/);
assert.match(g.newCrew({ ...crew(5), impCount: 3 }), /högst 2/);
assert.match(g.newCrew({ ...crew(5), impCats: [] }), /kategori/);
const caught = new Set(), first = new Set();
for (let i = 0; i < 300; i++) {
  const c = { ...crew(7), impCount: 3, impCats: ['Länder'] };
  assert.equal(g.newCrew(c), null);
  assert.equal(c.crew.filter(p => p.imp).length, 3);
  assert.equal(c.secret.c, 'Länder');
  c.crew.forEach((p, j) => p.imp && caught.add(j));
  first.add(c.starter);
}
assert.equal(caught.size, 7); // alla kan bli bedragare
assert.equal(first.size, 7);  // och alla kan börja
const imp = crew(3);
g.newCrew(imp);
imp.crew.forEach((p, i) => {
  assert.equal(imp.phase, 'lobby');
  Object.assign(imp, { who: i, seen: false, phase: 'secret' });
  g.passOn(imp); // utan att ha tittat händer inget
  assert(!p.done && imp.phase === 'secret');
  imp.seen = true;
  const card = g.secretCard(imp);
  assert.equal(card.w, p.imp ? 'Bedragare' : imp.secret.w);
  if (p.imp) {
    assert(card.c.endsWith(imp.secret.hint));
    const help = (impHint, impSeesCat) => g.secretCard({ ...imp, impHint, impSeesCat }).c;
    assert.equal(help('Ja', 'Nej'), 'Ledtråd: ' + imp.secret.hint);
    assert.equal(help('Nej', 'Ja'), 'Kategori: ' + imp.secret.c);
    assert.equal(help('Ja', 'Ja'), 'Kategori: ' + imp.secret.c + '. Ledtråd: ' + imp.secret.hint);
    assert.match(help('Nej', 'Nej'), /inget ord/);
  }
  g.passOn(imp);
});
assert.equal(imp.phase, 'starts');

// Picolo
const p = g.newState();
assert.match(g.newDeck(p), /minst två namn/);
for (let i = 0; i < 300; i++) {
  p.names = i % 2 ? 'Anna\nBo' : 'Anna\nBo\nCia\nDan\nEva';
  assert.equal(g.newDeck(p), null);
  assert.equal(p.deck.length, 34);
  assert(p.deck.every(c => c.text && !/[{}|]|undefined/.test(c.text)));
  // Varje regel börjar innan den slutar, och alla tar slut
  let active = 0;
  for (const c of p.deck) { if (c.kind === 'Regel') active++; if (c.kind === 'Regeln är slut') active--; assert(active >= 0); }
  assert.equal(active, 0);
}

console.log('Alla tester OK,', all.length, 'ord');
