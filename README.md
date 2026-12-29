# Hex trainer
<img width="1641" height="892" alt="image" src="https://github.com/user-attachments/assets/9986b933-9739-474d-ba5a-df3863e9857c" />

A web app that teaches you to master 11×11 Hex. Play it at **https://gouthamchoudary.github.io/hex-trainer/**

- **Play** five bots, from Beginner to Master, or both sides on a study board. The swap rule is optional.
- **Best spot** shows the top moves with a win chance for each and the reason behind it, highlighted on the board.
- **Coach** judges every move you make and explains what was better.
- **Learn** with 11 interactive lessons: bridges, edge templates, blocking, must-play areas, double threats, ladders, dead cells, forcing moves and openings.
- **Puzzles**: 143 positions where you can win by force, plus your own past mistakes.
- **Review** a finished game on a win-chance graph and track what costs you most.

It works on phones and laptops, and offline after the first visit.

**Install:** on Android or desktop Chrome/Edge, use Install app in the browser menu. On iPhone, use Share, then Add to Home Screen.

Progress is stored in your browser only. To carry it to another device, use *Move progress* on the Progress page.

## How the engine works

`engine.js` runs in a Web Worker, with no server.

1. **Connection search** finds links that hold even if the opponent moves first. When the app says "wins by force", it is proven.
2. **Monte Carlo tree search** estimates win chances everywhere else. The percentages are estimates, scaled against self-play games.
3. **Explanations** are built from what the first two find: bridges, edge templates, threats, blocks, ladders and dead cells.

## Development

Plain HTML, CSS and JavaScript, with no build step.

```
python -m http.server 8765
node tools/test-engine.js     # checks proofs against brute force on 4x4
node tools/test-lessons.js    # checks every provable lesson claim
```

After changing the list of files, raise the cache name in `sw.js`.
