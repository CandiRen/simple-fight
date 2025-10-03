import { Arena } from './arena.js';
import { Fighter } from './fighter.js';
import { UI } from './ui.js';
import { InputManager } from '../engine/input.js';
import { PlayerController } from './controllers/playerController.js';
import { CpuController } from './controllers/cpuController.js';
import { SoundBank } from './assets.js';
import { VfxSystem } from './vfx.js';

const ROUND_TIME = 60000;

export class Game {
  constructor({ canvas, ctx }) {
    this.canvas = canvas;
    this.ctx = ctx;

    this.arena = new Arena({ width: canvas.width, height: canvas.height });
    this.ui = new UI({ width: canvas.width, height: canvas.height });
    this.sound = new SoundBank();
    this.vfx = new VfxSystem();

    this.input = new InputManager();
    this.playerController = new PlayerController(this.input);
    this.cpuController = new CpuController();

    const bounds = this.arena.getBounds();
    this.fighters = [
      new Fighter({ name: 'Akira', color: '#2d6cdf', position: { x: bounds.left + 140, y: bounds.floor }, facingLeft: false }),
      new Fighter({ name: 'Blaze', color: '#d43c58', position: { x: bounds.right - 140, y: bounds.floor }, facingLeft: true }),
    ];
    this.fighters.forEach((fighter) => {
      fighter.roundsWon = 0;
    });

    this.roundNumber = 1;
    this.roundTimer = ROUND_TIME;
    this.roundState = 'intro';
    this.overlayMessage = `Round ${this.roundNumber}`;
    this.overlayTimer = 1400;
    this.roundHistory = [];
    this.matchWinner = null;

    this.debug = false;

    window.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && this.roundState === 'matchEnd') {
        this.#restartMatch();
      }
      if (event.code === 'Space') {
        this.sound.toggle(true);
      }
      if (event.code === 'Backquote') {
        this.debug = !this.debug;
      }
    });
  }

  update(delta) {
    this.arena.update(delta);
    this.vfx.update(delta);
    this.#updateFacing();

    const passiveIntent = this.#neutralIntent();

    switch (this.roundState) {
      case 'intro':
        this.#updatePassive(delta, passiveIntent);
        this.overlayTimer -= delta;
        if (this.overlayTimer <= 0) {
          this.overlayMessage = 'FIGHT!';
          this.overlayTimer = 700;
          this.roundState = 'ready';
        }
        break;
      case 'ready':
        this.#updatePassive(delta, passiveIntent);
        this.overlayTimer -= delta;
        if (this.overlayTimer <= 0) {
          this.roundState = 'fight';
          this.overlayMessage = null;
        }
        break;
      case 'fight':
        this.roundTimer = Math.max(0, this.roundTimer - delta);
        this.#updateFighters(delta);
        this.#preventOverlap();
        this.#resolveHits();
        if (this.roundTimer === 0) {
          this.#handleTimeout();
        }
        break;
      case 'ko':
        this.#updatePassive(delta, passiveIntent);
        this.overlayTimer -= delta;
        if (this.overlayTimer <= 0) {
          this.#advanceRound();
        }
        break;
      case 'between':
        this.#updatePassive(delta, passiveIntent);
        this.overlayTimer -= delta;
        if (this.overlayTimer <= 0) {
          this.#startRound();
        }
        break;
      case 'matchEnd':
        this.#updatePassive(delta, passiveIntent);
        break;
      default:
        break;
    }

    this.input.frameReset();
  }

  #updateFighters(delta) {
    const [p1, p2] = this.fighters;
    const playerIntent = this.playerController.read({ fighter: p1, opponent: p2 });
    const cpuIntent = this.cpuController.read({ fighter: p2, opponent: p1, delta });

    p1.update(delta, playerIntent, { arena: this.arena, opponent: p2 });
    p2.update(delta, cpuIntent, { arena: this.arena, opponent: p1 });
  }

  #resolveHits() {
    const [attacker, defender] = this.fighters;
    this.#checkCollision(attacker, defender);
    this.#checkCollision(defender, attacker);

    const alive = this.fighters.filter((f) => f.isAlive());
    if (alive.length !== 2) {
      const winner = this.fighters.find((f) => f.isAlive());
      const loser = this.fighters.find((f) => !f.isAlive());
      if (winner) {
        winner.markVictory();
      }
      this.roundState = 'ko';
      this.overlayMessage = 'KO!';
      this.overlayTimer = 2200;
      this.roundWinner = winner ?? null;
      this.roundLoser = loser ?? null;
      this.sound.play('ko');
      this.#recordRound('KO', winner?.name ?? 'Double KO');
    }
  }

  #checkCollision(attacker, defender) {
    const attack = attacker.currentAttack;
    if (!attack || attack.registered) return;
    const hitboxes = attacker.activeHitboxes();
    if (!hitboxes.length) return;

    const hurtbox = defender.hurtbox;
    const fromLeft = attacker.position.x < defender.position.x;

    const blocked = defender.blocking && defender.isAlive();

    for (const hb of hitboxes) {
      const overlap = rectIntersection(hurtbox, hb);
      if (!overlap) {
        continue;
      }
      const result = defender.takeHit({ attack, fromLeft, blocked });
      attack.registered = true;
      this.sound.play(result.blocked ? 'block' : 'hit');
      const contactPoint = {
        x: overlap.x + overlap.width / 2,
        y: overlap.y + overlap.height / 2,
      };
      this.vfx.spawnHitSpark({
        x: contactPoint.x,
        y: contactPoint.y,
        blocked: result.blocked,
        strength: attack.damage,
        facingLeft: attacker.facingLeft,
      });
      break;
    }
  }

  #handleTimeout() {
    const [p1, p2] = this.fighters;
    const winner = p1.health === p2.health ? null : (p1.health > p2.health ? p1 : p2);
    if (winner) {
      winner.markVictory();
    }
    this.roundState = 'ko';
    this.overlayMessage = winner ? 'Time Up' : 'Draw';
    this.overlayTimer = 2200;
    this.roundWinner = winner;
    this.roundLoser = winner ? (winner === p1 ? p2 : p1) : null;
    this.#recordRound('TIME', winner ? winner.name : 'Draw');
    this.sound.play('ko');
  }

  #recordRound(condition, winnerName) {
    const label = `R${this.roundNumber}: ${winnerName} (${condition})`;
    this.roundHistory.push(label);
  }

  #advanceRound() {
    if (this.roundWinner) {
      this.roundWinner.roundsWon = (this.roundWinner.roundsWon ?? 0) + 1;
    }
    if (this.roundLoser && !this.roundLoser.isAlive()) {
      this.roundLoser.state = 'defeat';
    }

    const winner = this.roundWinner;
    if (winner && winner.roundsWon >= 2) {
      this.matchWinner = winner;
      this.roundState = 'matchEnd';
      this.overlayMessage = `${winner.name} Wins!`;
      return;
    }

    this.roundNumber += 1;
    this.roundState = 'between';
    this.overlayMessage = `Round ${this.roundNumber}`;
    this.overlayTimer = 1500;
  }

  #startRound() {
    const bounds = this.arena.getBounds();
    this.vfx.clear();
    this.fighters[0].resetForRound(bounds.left + 140, bounds.floor);
    this.fighters[1].resetForRound(bounds.right - 140, bounds.floor);
    this.fighters[0].setFacingLeft(false);
    this.fighters[1].setFacingLeft(true);
    this.roundTimer = ROUND_TIME;
    this.roundState = 'intro';
    this.overlayMessage = `Round ${this.roundNumber}`;
    this.overlayTimer = 1400;
    this.roundWinner = null;
    this.roundLoser = null;
  }

  #restartMatch() {
    this.matchWinner = null;
    this.roundNumber = 1;
    this.roundHistory = [];
    this.vfx.clear();
    this.fighters.forEach((fighter) => {
      fighter.roundsWon = 0;
      fighter.health = fighter.maxHealth;
      fighter.state = 'intro';
      fighter.stateTime = 0;
      fighter.velocity.x = 0;
      fighter.velocity.y = 0;
    });
    this.#startRound();
  }

  render() {
    this.arena.render(this.ctx);
    this.fighters.forEach((fighter) => fighter.render(this.ctx, { debug: this.debug }));
    this.vfx.render(this.ctx);

    this.ui.render(this.ctx, {
      players: this.fighters.map((fighter) => ({
        name: fighter.name,
        health: fighter.health,
        maxHealth: fighter.maxHealth,
        roundsWon: fighter.roundsWon ?? 0,
      })),
      timer: this.roundTimer,
      round: {
        number: this.roundNumber,
        state: this.roundState,
        prompt: this.roundState === 'matchEnd' ? 'Tekan Enter untuk bermain lagi' : null,
      },
      overlayMessage: this.overlayMessage,
      roundHistory: this.roundHistory,
    });
  }

  #updateFacing() {
    const [leftFighter, rightFighter] = [...this.fighters].sort((a, b) => a.position.x - b.position.x);
    leftFighter.setFacingLeft(false);
    rightFighter.setFacingLeft(true);
  }

  #neutralIntent() {
    return {
      moveX: 0,
      jump: false,
      crouch: false,
      blockHeld: false,
      punch: false,
      kick: false,
      triggerSpecial: false,
      directional: { left: false, right: false, up: false, down: false, forward: false, back: false },
    };
  }

  #updatePassive(delta, intent) {
    const [p1, p2] = this.fighters;
    p1.update(delta, intent, { arena: this.arena, opponent: p2 });
    p2.update(delta, intent, { arena: this.arena, opponent: p1 });
  }

  #preventOverlap() {
    const [p1, p2] = this.fighters;
    const a = p1.hurtbox;
    const b = p2.hurtbox;
    if (!rectOverlap(a, b)) return;

    const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    if (overlapX > 0) {
      const push = overlapX / 2;
      if (p1.position.x <= p2.position.x) {
        p1.position.x -= push;
        p2.position.x += push;
      } else {
        p1.position.x += push;
        p2.position.x -= push;
      }
    }

    const bounds = this.arena.getBounds();
    const halfW1 = p1.width / 2;
    const halfW2 = p2.width / 2;
    p1.position.x = Math.min(Math.max(p1.position.x, bounds.left + halfW1), bounds.right - halfW1);
    p2.position.x = Math.min(Math.max(p2.position.x, bounds.left + halfW2), bounds.right - halfW2);
  }
}

function rectOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function rectIntersection(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) {
    return null;
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}
