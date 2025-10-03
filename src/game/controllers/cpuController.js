const ACTIONS = ['approach', 'retreat', 'idle', 'attackLight', 'attackHeavy', 'jumpIn', 'special'];

export class CpuController {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.cooldown = 0;
    this.currentAction = 'idle';
    this.firePunch = false;
    this.fireKick = false;
    this.fireSpecial = false;
    this.blockTimer = 0;
  }

  read({ fighter, opponent, delta }) {
    this.cooldown -= delta;
    this.blockTimer = Math.max(0, this.blockTimer - delta);

    const distance = Math.abs(opponent.position.x - fighter.position.x);
    const shouldBlock = opponent.isAttacking() && distance < 140;
    if (shouldBlock && this.blockTimer <= 0) {
      this.blockTimer = 400 + this.rng() * 600;
      this.currentAction = 'block';
    }

    if (this.cooldown <= 0 && this.blockTimer <= 0) {
      this.currentAction = this.#pickAction({ fighter, opponent, distance });
      this.cooldown = 350 + this.rng() * 400;
    }

    let moveX = 0;
    let jump = false;
    let crouch = false;
    let blockHeld = false;
    let punch = false;
    let kick = false;
    let triggerSpecial = false;

    switch (this.currentAction) {
      case 'approach':
        moveX = fighter.facingLeft ? -1 : 1;
        break;
      case 'retreat':
        moveX = fighter.facingLeft ? 1 : -1;
        break;
      case 'jumpIn':
        moveX = fighter.facingLeft ? -1 : 1;
        jump = true;
        break;
      case 'attackLight':
        if (!fighter.isBusy()) {
          this.firePunch = true;
        }
        this.currentAction = 'idle';
        break;
      case 'attackHeavy':
        if (!fighter.isBusy()) {
          this.fireKick = true;
        }
        this.currentAction = 'idle';
        break;
      case 'special':
        if (!fighter.isBusy()) {
          this.fireSpecial = true;
        }
        this.currentAction = 'idle';
        break;
      case 'block':
        blockHeld = true;
        if (this.blockTimer <= 0) {
          this.currentAction = 'idle';
        }
        break;
      default:
        break;
    }

    if (this.firePunch) {
      punch = true;
      this.firePunch = false;
    }

    if (this.fireKick) {
      kick = true;
      this.fireKick = false;
    }

    if (this.fireSpecial) {
      triggerSpecial = true;
      this.fireSpecial = false;
    }

    const directional = {
      left: moveX < 0,
      right: moveX > 0,
      up: jump,
      down: crouch,
      forward: moveX > 0 && !fighter.facingLeft ? true : moveX < 0 && fighter.facingLeft,
      back: moveX < 0 && !fighter.facingLeft ? true : moveX > 0 && fighter.facingLeft,
    };

    if (this.blockTimer > 0) {
      blockHeld = true;
    }

    return { moveX, jump, crouch, blockHeld, punch, kick, triggerSpecial, directional };
  }

  #pickAction({ fighter, opponent, distance }) {
    if (fighter.health < 25 && opponent.health > fighter.health) {
      return this.rng() > 0.4 ? 'retreat' : 'attackHeavy';
    }

    if (distance > 240) {
      return 'approach';
    }

    if (distance < 120 && this.rng() > 0.6) {
      return 'retreat';
    }

    const aggressiveness = fighter.health > opponent.health ? 0.7 : 0.5;
    if (this.rng() < aggressiveness) {
      return this.rng() > 0.5 ? 'attackLight' : 'attackHeavy';
    }

    if (this.rng() > 0.8) {
      return 'special';
    }

    if (this.rng() > 0.5) {
      return 'jumpIn';
    }

    return ACTIONS[Math.floor(this.rng() * ACTIONS.length)];
  }
}
