import { Game } from './game/game.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const game = new Game({ canvas, ctx });

let lastTime = performance.now();

function loop(now) {
  const delta = Math.min(now - lastTime, 32);
  lastTime = now;

  game.update(delta);
  game.render();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
