/* Lessons. Each step: t = text (HTML), N = board size, r/b = Red and Blue stones, hi = highlighted cells.
   task.tap: cells that count as right (check: 'win' or 'dead' is verified by tools/test-lessons.js).
   task.play: play it out against the engine; `first` is the side that moves first. You are always `me`. */
const LESSONS = [
{ id: 'goal', tag: 'route', name: 'The goal', sub: 'Join your two edges. There are no draws.', steps: [
  { t: 'Red joins the two <b>red</b> edges. Blue joins the two <b>blue</b> edges. You take turns placing one stone anywhere empty. Stones never move and are never captured. The first unbroken chain wins.', N: 5, r: 'c1,c2,b3,b4,a5', b: 'a2,a3,d2,d1,c4', hi: 'c1,c2,b3,b4,a5' },
  { t: 'You are Red. One stone finishes the chain. Place it.', N: 5, me: 1, r: 'c1,c2,b3,b4', b: 'a2,a3,d2,d1', task: { tap: 'a5,b5', check: 'win', yes: 'Either cell works, because both touch b4 and the edge.', no: 'That doesn\'t touch both your chain and the bottom edge.' } },
  { t: 'Someone always wins. The only way to shut Red out completely is an unbroken Blue wall, and that wall is itself Blue\'s winning chain. So <b>blocking and connecting are the same job</b>. This one idea drives the whole game.', N: 5, b: 'a4,b3,c3,d2,e2', r: 'c1,d1,b2,c4,b5', hi: 'a4,b3,c3,d2,e2' }
]},
{ id: 'bridge', tag: 'bridge', name: 'The bridge', sub: 'The fastest move that can\'t be cut.', steps: [
  { t: 'These red stones don\'t touch, but they are as good as joined. Two empty cells sit between them. If Blue takes one, Red takes the other. This is a <b>bridge</b>, and it covers twice the ground of a touching move.', N: 7, r: 'd3,c5', hi: 'd4,c4' },
  { t: 'Blue just broke in at c4. Save the link.', N: 7, me: 1, r: 'd3,c5', b: 'c4', last: 'c4', task: { tap: 'd4', yes: 'The two stones are joined for good. Make this reply automatic.', no: 'That leaves the gap at d4, and Blue will take it.' } },
  { t: 'Every stone has six bridge cells around it. Tap any cell that makes a bridge with d4.', N: 7, me: 1, r: 'd4', task: { tap: 'e2,f3,e5,c6,b5,c3', yes: 'Two shared empty cells, so it can\'t be cut.', no: 'Count the empty cells that touch both stones. A bridge has exactly two.' } },
  { t: 'A chain made only of bridges is already won. Blue moves first here. Each time Blue breaks a bridge, take its other half.', N: 7, me: 1, r: 'd2,c4,b6', task: { play: 1, first: 2, yes: 'You never had to think ahead. That is what a finished bridge chain feels like.' } }
]},
{ id: 'edge', tag: 'edge', name: 'Edge templates', sub: 'Know when a stone has already reached the edge.', steps: [
  { t: 'A stone on the <b>second row</b> is already connected. Two cells lead down and Blue can only take one. It is a bridge to the edge.', N: 7, r: 'd6', hi: 'c7,d7' },
  { t: 'A stone on the <b>third row</b> is connected if this whole area is empty. Players call it the ziggurat. It works mirrored too. Learn this shape by heart: it comes up in nearly every game.', N: 7, r: 'd5', hi: 'c5,b6,c6,d6,a7,b7,c7,d7' },
  { t: 'Prove it. Blue moves first and you still get down.', N: 7, me: 1, r: 'd1,d2,d3,d4,d5', task: { play: 1, first: 2, yes: 'If Blue plays in front, step sideways to a second-row stone with two ways down.' } },
  { t: 'A lone <b>fourth-row</b> stone can also reach the edge, but it needs far more open space, around seven cells wide at the edge. On the <b>fifth row</b> and beyond, assume it is not connected unless other stones help. If Blue has a stone nearby, don\'t trust it: count.', N: 11, r: 'f8', hi: 'c11,d11,e11,f11,g11,b11,h11' }
]},
{ id: 'block', tag: 'block', name: 'Blocking', sub: 'Block from a distance, not by touching.', steps: [
  { t: 'Beginners block by touching. Blue played d4 right under d3, and Red simply steps around to c4. Blue gained nothing and Red is one row closer.', N: 7, r: 'd1,d2,d3', b: 'd4', hi: 'c4,e3' },
  { t: 'A good block stands <b>two or more rows ahead</b> of the stone, where it meets every route at once. Whichever way Red turns, the blocker is already there and Blue gains stones along the way.', N: 11, r: 'f3', b: 'e6', hi: 'e5,f4,f5,e4,g4,d5' },
  { t: 'Before blocking, ask three things. Which way does my opponent want to go? Does my block also help <b>my own</b> chain? If they step around it, do I gain a useful stone? The best block is usually a stone you wanted anyway.', N: 11, r: 'f3,h5', b: 'e6,c7', hi: 'e6,c7' }
]},
{ id: 'must', tag: 'must', name: 'The must-play area', sub: 'Shrink the board to the few moves that matter.', steps: [
  { t: 'When the opponent has a way to connect by force, you must play <b>inside</b> that connection. Anywhere else loses at once. If they have several ways, you must play where <b>all of them overlap</b>. That overlap is the must-play area.', N: 7, me: 2, r: 'e1,e2,d5', b: 'c4,b5', hi: 'e3,d4,e4,d3' },
  { t: 'You are Blue. Red\'s e2 is joined to the top and d5 to the bottom, so the gap between them is the whole game. Find the move that holds.', N: 7, me: 2, r: 'e1,e2,d5', b: 'c4,b5', task: { tap: 'e3', check: 'win', yes: 'Every link between e2 and d5 needs this spot, and it joins toward your right edge as well.', no: 'Red still gets through. Look for the cell every Red route shares.' } },
  { t: 'In a real game the <b>Their threat</b> button lights up what your opponent is threatening. Try to picture it yourself first, then check. Strong players do this every single move.', N: 7, me: 2, r: 'e1,e2,d5', b: 'c4,b5,e3', hi: 'e3' }
]},
{ id: 'double', tag: 'win', name: 'Double threats', sub: 'Two ways to win can\'t both be stopped.', steps: [
  { t: 'Every safe connection works for one reason: it has <b>two separate answers</b>. The bridge is the smallest case. A winning move usually creates two threats that share no cell.', N: 7, r: 'd2,c4,b6', b: 'd5,e4', hi: 'c3,d3,b5,c5,a7,b7,d1,e1' },
  { t: 'You are Red. One move joins everything from top to bottom, with every gap having two answers.', N: 7, me: 1, r: 'd2,c4,f5', b: 'd5,f3,f4', task: { tap: 'b6', check: 'win', yes: 'b6 bridges to c4 and has two ways to the edge. Nothing is left for Blue to cut.', no: 'Blue can still cut that. Look for a bridge from c4 toward the bottom.' } },
  { t: 'Now a tighter one. Blue has stones on both sides of c3. Where do you go?', N: 6, me: 1, r: 'c3', b: 'b4,d3', task: { tap: 'c4', check: 'win', yes: 'Sometimes the plain touching move is right. From row 3 the edge template takes over.', no: 'Blue closes the door at c4 after that.' } },
  { t: 'Play it out. Blue moves next.', N: 6, me: 1, r: 'c3,c4', b: 'b4,d3', task: { play: 1, first: 2, yes: 'Two threats, one Blue move. That is how Hex games are won.' } }
]},
{ id: 'ladder', tag: 'ladder', name: 'Ladders and escapes', sub: 'Win the race along the edge before it starts.', steps: [
  { t: 'Red wants to reach the bottom, but Blue answers underneath each time. The two chains run along the edge side by side. That is a <b>ladder</b>. With nothing ahead, Red loses here whatever Red plays, because the ladder runs into Blue\'s edge.', N: 7, r: 'b1,b2,b3,b4,b5,b6', b: 'a7,b7,d5,e5,f5,g5,c4', hi: 'c6,d6,e6,f6,g6' },
  { t: 'Add one red stone at f6 and everything flips. It is already joined to the edge, so it is a <b>ladder escape</b>. Start the ladder.', N: 7, me: 1, r: 'b1,b2,b3,b4,b5,b6,f6', b: 'a7,b7,d5,e5,f5,g5,c4', task: { tap: 'c6', check: 'win', yes: 'Now every step forces Blue, and you run into your friend at f6.', no: 'Too slow. Blue cuts in front of the ladder.' } },
  { t: 'Run it. Blue answers underneath, and you keep going.', N: 7, me: 1, r: 'b1,b2,b3,b4,b5,b6,c6,f6', b: 'a7,b7,d5,e5,f5,g5,c4', task: { play: 1, first: 2, yes: 'Before starting a ladder, look ahead for an escape. Before letting one start, remove it.' } },
  { t: 'You can often <b>make</b> an escape for free. Play a stone near the edge that also threatens something else. Blue answers the threat, and your escape is in place. This is called a ladder escape fork, and it decides many strong games.', N: 7, r: 'b1,b2,b3,b4,b5,b6,f6', b: 'a7,b7', hi: 'f6' }
]},
{ id: 'dead', tag: 'dead', name: 'Dead cells', sub: 'Stop wasting moves.', steps: [
  { t: 'Some empty cells can never matter. Whoever owns them, no winning path could need them. Playing there is the same as passing. Tap a <b>dead</b> cell.', N: 7, me: 1, r: 'b1,b2,b3,b4,b5,b6', b: 'a7,b7', task: { tap: 'a1,a2,a3,a4,a5,a6', check: 'dead', yes: 'Blue can\'t get anywhere from there, and Red doesn\'t need it.', no: 'That cell could still be part of somebody\'s path.' } },
  { t: 'Related idea: the two empty cells inside your own bridge are already yours in practice. You don\'t need to fill them. Filling one before Blue breaks in gives away a whole move, which is the most common beginner leak.', N: 7, r: 'd2,c4,b6', b: 'e4,d5', hi: 'c3,d3,b5,c5' },
  { t: 'So never add a stone to a link that is already safe. Spend the move where the game is still open. The <b>Dead cells</b> button in a game shows which cells to ignore.', N: 7, r: 'd2,c4', b: 'e4,d5', hi: 'b6' }
]},
{ id: 'tempo', tag: 'tempo', name: 'Forcing moves', sub: 'Get a useful stone for free.', steps: [
  { t: 'Break into a bridge and the opponent must answer. You get a stone and it is still your turn. Blue has a bridge from c4 to d5. Break into it.', N: 7, me: 1, b: 'c4,d5', task: { tap: 'd4,c5', yes: 'Blue has to take the other cell. Your stone stays, and you move again.', no: 'Find one of the two empty cells that touch both blue stones.' } },
  { t: 'Forcing moves are not free gifts, though. Each one also strengthens the opponent\'s link and uses up a threat you might need later. Play one <b>only when the new stone does a job</b>, such as a ladder escape or part of your own bridge.', N: 7, r: 'd4', b: 'c4,d5,c5', hi: 'd4' },
  { t: 'There are two halves you can break. Pick the side where your stone will be useful. If you don\'t know yet, wait. The threat isn\'t going anywhere.', N: 7, b: 'c4,d5', hi: 'd4,c5' }
]},
{ id: 'open', tag: 'centre', name: 'Openings and the swap', sub: 'Why nobody opens in the centre.', steps: [
  { t: 'Moving first is such a big advantage that serious games use the <b>swap rule</b>. After the first stone, the second player may take it over. So open with a stone that is neither strong nor weak.', N: 11, r: 'f6', hi: 'f6' },
  { t: 'The highlighted cells are treated as fairly balanced openings on 11×11. If your opponent opens near the centre, swap. If they open on a1 or b1, or on most of their own edge rows, don\'t.', N: 11, hi: 'a3,a4,a5,a6,a7,a8,a10,a11,c2,c10,k9,k8,k7,k6,k5,k4,k2,k1,i10,i2' },
  { t: 'After the opening, take the <b>centre</b>, then the space in front of the opponent\'s best stone. The four corners aren\'t equal. The two wide corners, a11 and k1, touch more of the board and are worth more than the sharp ones, a1 and k11.', N: 11, r: 'a10', b: 'f6', hi: 'f6,a11,k1' }
]},
{ id: 'think', tag: 'both', name: 'How strong players think', sub: 'A checklist for every move.', steps: [
  { t: '<b>1. Am I being threatened?</b> Find their fastest connection. If it can\'t be stopped later, stop it now.<br><b>2. Where is my weakest link?</b> A chain is worth only as much as its worst gap. Don\'t polish the strong part.<br><b>3. Can one stone do both?</b> The best moves shorten your route and lengthen theirs.', N: 11, r: 'f3,e8', b: 'c6,h5', hi: 'e5,f5,e6' },
  { t: '<b>4. Compare before you play.</b> Pick two or three candidates and imagine the reply to each.<br><b>5. Don\'t rush the edge.</b> Fight for the middle first. Edge templates finish the job later.<br><b>6. Behind? Complicate.</b> Block from further away and leave more things open. <b>Ahead? Simplify</b> and choose the line with two answers to everything.', N: 11, r: 'f3,e8,e6', b: 'c6,h5', hi: 'e6' },
  { t: '<b>How to use this trainer.</b> Decide on your move first. Then press Hint if you\'re stuck, and Best spot only to check yourself. Review every loss, find the <b>one</b> move that cost the most, and replay it from the Puzzles page until it feels obvious.', N: 11, r: 'f3,e8,e6,g1', b: 'c6,h5', hi: '' }
]}
];
if (typeof module !== 'undefined') module.exports = LESSONS;
