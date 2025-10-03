const GRAVITY = 0.0022; // px / ms^2
const GROUND_FRICTION = 0.88;
const AIR_FRICTION = 0.97;
const MAX_WALK_SPEED = 0.32;
const JUMP_VELOCITY = 0.92;

const ATTACKS = {
  light: {
    name: 'light jab',
    startup: 110,
    active: 140,
    recovery: 180,
    damage: 10,
    hitStun: 260,
    blockStun: 140,
    knockdown: false,
    knockback: { x: 0.35, y: -0.55 },
    hitboxes: [
      { x: 38, y: -80, width: 60, height: 30 },
    ],
  },
  heavy: {
    name: 'heavy kick',
    startup: 180,
    active: 160,
    recovery: 260,
    damage: 16,
    hitStun: 360,
    blockStun: 200,
    knockdown: true,
    knockdownTime: 900,
    knockback: { x: 0.48, y: -0.78 },
    hitboxes: [
      { x: 44, y: -70, width: 74, height: 36 },
    ],
  },
  special: {
    name: 'dragon upper',
    startup: 160,
    active: 200,
    recovery: 360,
    damage: 22,
    hitStun: 480,
    blockStun: 240,
    knockdown: true,
    knockdownTime: 1100,
    knockback: { x: 0.62, y: -1.05 },
    hitboxes: [
      { x: 36, y: -110, width: 70, height: 60 },
    ],
  },
};

export class Fighter {
  constructor({ name, color, position, facingLeft = false }) {
    this.name = name;
    this.color = color;
    this.position = { ...position }; // bottom-center position
    this.velocity = { x: 0, y: 0 };
    this.width = 70;
    this.height = 150;
    this.facingLeft = facingLeft;
    this.maxHealth = 100;
    this.health = this.maxHealth;
    this.state = 'intro';
    this.stateTime = 0;
    this.stunTimer = 0;
    this.blocking = false;
    this.crouching = false;
    this.grounded = true;
    this.currentAttack = null;
    this.lastHitId = null;
    this.knockdownTimer = 0;
    this.introDuration = 1200;
    this.debug = false;
  }

  get hurtbox() {
    const bottom = this.position.y;
    const width = this.width * (this.crouching ? 0.9 : 1);
    const height = this.crouching ? this.height * 0.6 : this.height;
    const x = this.position.x - width / 2;
    const y = bottom - height;
    return { x, y, width, height };
  }

  isBusy() {
    return ['attack', 'hitstun', 'blockstun', 'knockdown', 'victory', 'defeat', 'intro'].includes(this.state);
  }

  isAttacking() {
    if (this.state !== 'attack' || !this.currentAttack) return false;
    const { elapsed, startup, active } = this.currentAttack;
    return elapsed >= startup && elapsed <= startup + active;
  }

  isAlive() {
    return this.health > 0;
  }

  setFacingLeft(flag) {
    this.facingLeft = !!flag;
  }

  resetForRound(spawnX, floorY) {
    this.position.x = spawnX;
    this.position.y = floorY;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.health = this.maxHealth;
    this.state = 'intro';
    this.stateTime = 0;
    this.stunTimer = 0;
    this.blocking = false;
    this.crouching = false;
    this.grounded = true;
    this.currentAttack = null;
    this.knockdownTimer = 0;
  }

  update(delta, intent, context) {
    this.stateTime += delta;

    if (this.state === 'victory' || this.state === 'defeat') {
      this.#applyPhysics(delta, context);
      return;
    }

    if (this.state === 'intro') {
      if (this.stateTime >= this.introDuration) {
        this.state = 'idle';
        this.stateTime = 0;
      }
      this.#applyPhysics(delta, context);
      return;
    }

    if (this.state === 'hitstun' || this.state === 'blockstun') {
      this.stunTimer -= delta;
      if (this.stunTimer <= 0) {
        this.state = 'idle';
        this.blocking = intent.blockHeld && this.grounded;
        this.crouching = false;
        this.stunTimer = 0;
      }
      this.#applyPhysics(delta, context);
      return;
    }

    if (this.state === 'knockdown') {
      this.knockdownTimer -= delta;
      if (this.knockdownTimer <= 0) {
        this.state = 'idle';
        this.knockdownTimer = 0;
        this.grounded = true;
        this.velocity.x = 0;
        this.velocity.y = 0;
      }
      this.#applyPhysics(delta, context);
      return;
    }

    if (this.state === 'attack' && this.currentAttack) {
      this.#updateAttack(delta, intent, context);
      this.#applyPhysics(delta, context);
      return;
    }

    this.#handleNeutralIntent(intent, delta);
    this.#applyPhysics(delta, context);
  }

  #handleNeutralIntent(intent, delta) {
    this.blocking = false;
    this.crouching = false;

    if (!this.grounded) {
      // Limited air control
      this.velocity.x += intent.moveX * 0.0015 * delta;
      this.velocity.x = Math.max(Math.min(this.velocity.x, MAX_WALK_SPEED), -MAX_WALK_SPEED);
      if (intent.blockHeld && this.state !== 'air') {
        this.blocking = true;
      }
      this.state = 'air';
      return;
    }

    if (intent.blockHeld) {
      this.state = 'block';
      this.blocking = true;
      this.velocity.x *= 0.5;
      return;
    }

    if (intent.crouch) {
      this.state = 'crouch';
      this.crouching = true;
      this.velocity.x *= 0.5;
      if (intent.triggerSpecial && this.canAttack()) {
        this.#startAttack('special');
      }
      return;
    }

    if (intent.jump) {
      this.grounded = false;
      this.velocity.y = -JUMP_VELOCITY;
      this.state = 'air';
      return;
    }

    if (intent.triggerSpecial && this.canAttack()) {
      this.#startAttack('special');
      return;
    }

    if (intent.punch && this.canAttack()) {
      this.#startAttack('light');
      return;
    }

    if (intent.kick && this.canAttack()) {
      this.#startAttack('heavy');
      return;
    }

    if (intent.moveX !== 0) {
      this.state = 'walk';
      const desired = intent.moveX * MAX_WALK_SPEED;
      const accel = 0.0042 * delta;
      const deltaV = desired - this.velocity.x;
      const applied = Math.max(Math.min(deltaV, accel), -accel);
      this.velocity.x += applied;
    } else {
      this.state = 'idle';
      this.velocity.x *= GROUND_FRICTION;
      if (Math.abs(this.velocity.x) < 0.01) this.velocity.x = 0;
    }
  }

  canAttack() {
    return this.state !== 'attack' && this.state !== 'hitstun' && this.state !== 'knockdown' && this.state !== 'defeat' && this.state !== 'blockstun' && this.grounded;
  }

  #startAttack(type) {
    const definition = ATTACKS[type];
    if (!definition) return;
    this.state = 'attack';
    this.stateTime = 0;
    this.currentAttack = {
      ...definition,
      elapsed: 0,
      hasConnected: false,
      registered: false,
    };
    this.velocity.x *= 0.4;
  }

  #updateAttack(delta, intent, context) {
    const attack = this.currentAttack;
    if (!attack) return;
    attack.elapsed += delta;

    if (attack.elapsed >= attack.startup + attack.active + attack.recovery) {
      this.state = 'idle';
      this.currentAttack = null;
      return;
    }

    // allow buffering block after attack
    if (attack.elapsed > attack.startup + attack.active && intent.blockHeld) {
      this.blocking = true;
    }

    // Slight forward drift for heavy/special
    if (attack.elapsed < attack.startup && !this.facingLeft) {
      this.velocity.x += 0.0008 * delta;
    }
    if (attack.elapsed < attack.startup && this.facingLeft) {
      this.velocity.x -= 0.0008 * delta;
    }
  }

  activeHitboxes() {
    if (!this.currentAttack) return [];
    const { elapsed, startup, active, hitboxes } = this.currentAttack;
    if (elapsed < startup || elapsed > startup + active) {
      return [];
    }

    return hitboxes.map((box) => {
      const direction = this.facingLeft ? -1 : 1;
      const x = this.position.x + box.x * direction - (this.facingLeft ? box.width : 0);
      const y = this.position.y + box.y - box.height;
      return {
        ...box,
        x,
        y,
      };
    });
  }

  takeHit({ attack, fromLeft, blocked }) {
    if (this.state === 'defeat') return { damage: 0, blocked: true };

    const damage = blocked ? Math.ceil(attack.damage * 0.4) : attack.damage;
    this.health = Math.max(0, this.health - damage);
    this.blocking = false;

    if (blocked) {
      this.state = 'blockstun';
      this.blocking = true;
      this.stunTimer = attack.blockStun;
      return { damage, blocked: true };
    }

    if (!attack.knockdown) {
      this.state = 'hitstun';
      this.stunTimer = attack.hitStun;
    } else {
      this.state = 'knockdown';
      this.knockdownTimer = attack.knockdownTime ?? 900;
      this.grounded = false;
    }

    this.velocity.x = (fromLeft ? 1 : -1) * attack.knockback.x;
    this.velocity.y = attack.knockback.y;

    if (this.health <= 0) {
      this.state = 'defeat';
      this.velocity.x = 0;
      this.velocity.y = 0;
    }

    return { damage, blocked: false };
  }

  markVictory() {
    this.state = 'victory';
    this.stateTime = 0;
    this.velocity.x = 0;
    this.velocity.y = 0;
  }

  #applyPhysics(delta, context) {
    const { arena } = context;

    this.velocity.y += GRAVITY * delta;
    if (this.grounded && this.velocity.y > 0) {
      this.velocity.y = 0;
    }

    this.position.x += this.velocity.x * delta;
    this.position.y += this.velocity.y * delta;

    const bounds = arena.getBounds();
    const halfWidth = this.width / 2;
    if (this.position.x - halfWidth < bounds.left) {
      this.position.x = bounds.left + halfWidth;
      this.velocity.x = 0;
    }
    if (this.position.x + halfWidth > bounds.right) {
      this.position.x = bounds.right - halfWidth;
      this.velocity.x = 0;
    }

    if (this.position.y >= bounds.floor) {
      if (!this.grounded) {
        this.grounded = true;
        if (this.state === 'air') {
          this.state = 'idle';
        }
      }
      this.position.y = bounds.floor;
      this.velocity.y = 0;
    } else {
      this.grounded = false;
    }

    this.velocity.x *= this.grounded ? GROUND_FRICTION : AIR_FRICTION;
    if (Math.abs(this.velocity.x) < 0.01) this.velocity.x = 0;
  }

  render(ctx, { debug = false } = {}) {
    const hurtbox = this.hurtbox;
    const palette = getPalette(this.color);

    ctx.save();
    ctx.translate(this.position.x, this.position.y);
    ctx.scale(this.facingLeft ? -1 : 1, 1);

    const bodyHeight = this.crouching ? this.height * 0.7 : this.height;
    const bodyTop = -bodyHeight;
    const shoulderY = bodyTop + bodyHeight * 0.32;
    const hipY = bodyTop + bodyHeight * 0.68;
    const walkCycle = Math.sin(this.stateTime / 130);

    let frontArmAngle = -0.2;
    let backArmAngle = 0.28;
    let frontLegAngle = 0.12;
    let backLegAngle = -0.08;

    if (this.state === 'walk') {
      frontArmAngle -= walkCycle * 0.6;
      backArmAngle += walkCycle * 0.6;
      frontLegAngle -= walkCycle * 0.35;
      backLegAngle += walkCycle * 0.35;
    }

    if (!this.grounded) {
      frontLegAngle = 0.25;
      backLegAngle = -0.15;
      frontArmAngle = -0.45;
      backArmAngle = 0.22;
    }

    if (this.crouching) {
      frontLegAngle = 0.7;
      backLegAngle = -0.65;
      frontArmAngle = 0.35;
      backArmAngle = -0.35;
    }

    if (this.state === 'block' || this.state === 'blockstun') {
      frontArmAngle = 0.65;
      backArmAngle = -0.65;
    }

    if (this.state === 'hitstun') {
      frontArmAngle = -0.85;
      backArmAngle = -0.4;
      frontLegAngle = -0.1;
      backLegAngle = -0.4;
    }

    if (this.state === 'knockdown' || this.state === 'defeat') {
      frontArmAngle = -1.2;
      backArmAngle = -0.9;
      frontLegAngle = -0.6;
      backLegAngle = -0.8;
    }

    if (this.state === 'attack' && this.currentAttack) {
      const attackName = this.currentAttack.name;
      if (attackName === 'light jab') {
        frontArmAngle = -1.05;
        backArmAngle = 0.45;
      } else if (attackName === 'heavy kick') {
        frontLegAngle = -1.1;
        backLegAngle = 0.2;
        frontArmAngle = -0.2;
        backArmAngle = 0.55;
      } else if (attackName === 'dragon upper') {
        frontArmAngle = -1.4;
        backArmAngle = -0.2;
      }
    }

    const drawLimb = (opts) => {
      const { x, y, length, thickness, angle, color, endColor } = opts;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.fillRect(0, -thickness / 2, length, thickness);
      ctx.fillStyle = endColor ?? color;
      ctx.beginPath();
      ctx.ellipse(length, 0, thickness * 0.65, thickness * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const limbLengthArm = bodyHeight * 0.48;
    const limbLengthLeg = bodyHeight * 0.55;
    const armThickness = 14;
    const legThickness = 18;

    // Back leg
    drawLimb({
      x: -18,
      y: hipY,
      length: limbLengthLeg,
      thickness: legThickness,
      angle: backLegAngle,
      color: palette.shadow,
      endColor: palette.boot,
    });

    // Front leg
    drawLimb({
      x: 18,
      y: hipY,
      length: limbLengthLeg,
      thickness: legThickness,
      angle: frontLegAngle,
      color: palette.mid,
      endColor: palette.boot,
    });

    // Torso
    ctx.fillStyle = palette.main;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(-this.width / 2, bodyTop, this.width, bodyHeight, 18);
      ctx.fill();
    } else {
      ctx.fillRect(-this.width / 2, bodyTop, this.width, bodyHeight);
    }

    // Belt/accent
    ctx.fillStyle = palette.accent;
    ctx.fillRect(-this.width / 2, hipY - 8, this.width, 12);

    // Back arm
    drawLimb({
      x: -this.width / 2 + 24,
      y: shoulderY,
      length: limbLengthArm,
      thickness: armThickness,
      angle: backArmAngle,
      color: palette.shadow,
      endColor: palette.glove,
    });

    // Front arm
    drawLimb({
      x: this.width / 2 - 24,
      y: shoulderY,
      length: limbLengthArm,
      thickness: armThickness,
      angle: frontArmAngle,
      color: palette.mid,
      endColor: palette.glove,
    });

    // Head
    const headY = bodyTop + 34;
    ctx.fillStyle = '#f5d1a5';
    ctx.beginPath();
    ctx.arc(0, headY, 22, 0, Math.PI * 2);
    ctx.fill();

    // Simple band / eyes
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(-16, headY - 6, 32, 8);
    ctx.fillStyle = '#d9f1ff';
    ctx.fillRect(-10, headY - 3, 8, 3);
    ctx.fillRect(2, headY - 3, 8, 3);

    if (this.state === 'attack' && this.currentAttack?.name === 'dragon upper' && this.isAttacking()) {
      ctx.save();
      ctx.translate(this.width / 2 + 12, shoulderY - 24);
      ctx.rotate(-Math.PI / 3);
      const gradient = ctx.createLinearGradient(0, 0, 120, 0);
      gradient.addColorStop(0, 'rgba(255,180,80,0.0)');
      gradient.addColorStop(0.4, 'rgba(255,220,120,0.65)');
      gradient.addColorStop(1, 'rgba(255,255,255,0.85)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(120, -6);
      ctx.lineTo(120, 6);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // State overlay text
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.font = '16px "Segoe UI"';
    ctx.textAlign = 'center';
    ctx.fillText(this.state.toUpperCase(), 0, bodyTop - 16);

    ctx.restore();

    if (debug) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.strokeRect(hurtbox.x, hurtbox.y, hurtbox.width, hurtbox.height);
      const hitboxes = this.activeHitboxes();
      ctx.strokeStyle = 'rgba(255,0,0,0.7)';
      hitboxes.forEach((hb) => ctx.strokeRect(hb.x, hb.y, hb.width, hb.height));
      ctx.restore();
    }
  }
}

function getPalette(hex) {
  return {
    main: hex,
    mid: shade(hex, -0.08),
    shadow: shade(hex, -0.22),
    accent: shade(hex, 0.18),
    glove: '#f4f0d8',
    boot: '#1c2438',
  };
}

function shade(hex, delta) {
  const normalized = hex.replace('#', '');
  const num = parseInt(normalized, 16);
  let r = (num >> 16) & 0xff;
  let g = (num >> 8) & 0xff;
  let b = num & 0xff;

  const adjust = (channel) => {
    const result = Math.round(channel + channel * delta);
    return Math.max(0, Math.min(255, result));
  };

  r = adjust(r);
  g = adjust(g);
  b = adjust(b);

  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
