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
    this.poseAngles = this.#defaultPose();
    this.renderDelta = 16;
    this.motionTrails = [];
    this.trailTimer = 0;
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
    this.poseAngles = this.#defaultPose();
    this.renderDelta = 16;
    this.motionTrails = [];
    this.trailTimer = 0;
  }

  update(delta, intent, context) {
    this.renderDelta = delta;
    if (this.trailTimer > 0) {
      this.trailTimer = Math.max(0, this.trailTimer - delta);
    }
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
    const targets = this.#computePoseTargets();
    const dt = this.renderDelta ?? 16;
    const smoothing = clamp(1 - Math.exp(-dt / 110), 0.05, 0.45);

    this.#decayTrails(dt);

    ['frontArm', 'backArm', 'frontLeg', 'backLeg', 'spine'].forEach((key) => {
      const current = this.poseAngles[key] ?? targets[key];
      this.poseAngles[key] = lerpAngle(current, targets[key], smoothing);
    });

    ctx.save();
    ctx.translate(this.position.x, this.position.y);
    ctx.scale(this.facingLeft ? -1 : 1, 1);

    const bodyHeight = this.crouching ? this.height * 0.7 : this.height;
    const legLength = bodyHeight * 0.62;
    const armLength = bodyHeight * 0.48;
    const torsoLength = bodyHeight * 0.45;
    const hipY = -legLength + 6;

    const computeEnd = (start, angle, length) => ({
      x: start.x + Math.cos(angle) * length,
      y: start.y + Math.sin(angle) * length,
    });

    const hip = { x: 0, y: hipY };
    const spineAngle = -Math.PI / 2 + this.poseAngles.spine;
    const shoulder = computeEnd(hip, spineAngle, torsoLength);

    const backHip = { x: -12, y: hipY };
    const frontHip = { x: 12, y: hipY };
    const backShoulder = { x: shoulder.x - 10, y: shoulder.y };
    const frontShoulder = { x: shoulder.x + 10, y: shoulder.y };

    const backLegAngle = Math.PI / 2 + this.poseAngles.backLeg;
    const frontLegAngle = Math.PI / 2 + this.poseAngles.frontLeg;
    const backArmAngle = this.poseAngles.backArm;
    const frontArmAngle = this.poseAngles.frontArm;

    const backFoot = computeEnd(backHip, backLegAngle, legLength);
    const frontFoot = computeEnd(frontHip, frontLegAngle, legLength);
    const backHand = computeEnd(backShoulder, backArmAngle, armLength);
    const frontHand = computeEnd(frontShoulder, frontArmAngle, armLength);

    this.#maybeCreateTrails({ frontShoulder, frontHand, frontHip, frontFoot, palette });

    const drawSegment = (start, end, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    };

    const drawJoint = (point, radius, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    // Legs
    drawSegment(backHip, backFoot, 9, palette.shadow);
    drawSegment(frontHip, frontFoot, 11, palette.mid);
    drawJoint(backFoot, 4, palette.boot);
    drawJoint(frontFoot, 5, palette.boot);

    // Torso
    drawSegment(hip, shoulder, 10, palette.main);
    drawJoint(hip, 5, palette.accent);
    drawJoint(shoulder, 4, palette.accent);

    // Arms
    drawSegment(backShoulder, backHand, 7, palette.shadow);
    drawSegment(frontShoulder, frontHand, 8, palette.mid);
    drawJoint(backShoulder, 4, palette.accent);
    drawJoint(frontShoulder, 4, palette.accent);
    drawJoint(backHand, 4, palette.glove);
    drawJoint(frontHand, 4.5, palette.glove);

    // Head
    const headCenter = {
      x: shoulder.x,
      y: shoulder.y - torsoLength * 0.35,
    };
    const headRadius = bodyHeight * 0.11;
    ctx.fillStyle = '#f7d9b8';
    ctx.beginPath();
    ctx.arc(headCenter.x, headCenter.y, headRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(headCenter.x, headCenter.y + 2, headRadius * 0.65, Math.PI * 0.05, Math.PI - Math.PI * 0.05);
    ctx.stroke();

    if (this.state === 'attack' && this.currentAttack?.name === 'dragon upper' && this.isAttacking()) {
      ctx.save();
      ctx.translate(frontHand.x, frontHand.y);
      ctx.rotate(frontArmAngle - Math.PI / 8);
      const gradient = ctx.createLinearGradient(0, 0, 120, 0);
      gradient.addColorStop(0, 'rgba(255,180,80,0.0)');
      gradient.addColorStop(0.4, 'rgba(255,220,120,0.55)');
      gradient.addColorStop(1, 'rgba(255,255,255,0.8)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(120, -2);
      ctx.lineTo(120, 8);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    this.#renderTrails(ctx);

    // State overlay text
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.font = '16px "Segoe UI"';
    ctx.textAlign = 'center';
    ctx.fillText(this.state.toUpperCase(), 0, hipY - torsoLength - headRadius - 18);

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

  #decayTrails(delta) {
    if (!this.motionTrails.length) return;
    for (let i = this.motionTrails.length - 1; i >= 0; i -= 1) {
      const trail = this.motionTrails[i];
      trail.life -= delta;
      if (trail.life <= 0) {
        this.motionTrails.splice(i, 1);
      }
    }
  }

  #renderTrails(ctx) {
    if (!this.motionTrails.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.motionTrails.forEach((trail) => {
      const t = clamp(trail.life / trail.maxLife, 0, 1);
      ctx.strokeStyle = colorWithAlpha(trail.color, 0.2 + t * 0.5);
      ctx.lineWidth = 1 + trail.width * (0.3 + t * 0.7);
      ctx.lineCap = 'round';
      ctx.shadowColor = colorWithAlpha(trail.color, 0.35 * t);
      ctx.shadowBlur = 18 * t;
      ctx.beginPath();
      ctx.moveTo(trail.start.x, trail.start.y);
      ctx.lineTo(trail.end.x, trail.end.y);
      ctx.stroke();
    });
    ctx.restore();
  }

  #addTrailSegment({ start, end, width, color, life }) {
    if (this.trailTimer > 0) return;
    this.motionTrails.push({
      start: { ...start },
      end: { ...end },
      width,
      color,
      life,
      maxLife: life,
    });
    if (this.motionTrails.length > 18) {
      this.motionTrails.shift();
    }
    this.trailTimer = 35;
  }

  #maybeCreateTrails({ frontShoulder, frontHand, frontHip, frontFoot, palette }) {
    if (!this.currentAttack || !this.isAttacking()) return;
    const attack = this.currentAttack.name;
    if (attack === 'light jab') {
      this.#addTrailSegment({
        start: frontShoulder,
        end: frontHand,
        width: 6,
        color: palette.glove,
        life: 210,
      });
    } else if (attack === 'heavy kick') {
      this.#addTrailSegment({
        start: frontHip,
        end: frontFoot,
        width: 9,
        color: palette.boot,
        life: 250,
      });
    } else if (attack === 'dragon upper') {
      this.#addTrailSegment({
        start: frontShoulder,
        end: frontHand,
        width: 8,
        color: '#ffd27a',
        life: 300,
      });
    }
  }

  #computePoseTargets() {
    if (!this.poseAngles) {
      this.poseAngles = this.#defaultPose();
    }

    const cycle = Math.sin(this.stateTime / 140);
    const targets = {
      frontArm: -0.3,
      backArm: 0.45,
      frontLeg: 0.18,
      backLeg: -0.22,
      spine: -0.08,
    };

    if (this.state === 'walk') {
      targets.frontArm -= cycle * 0.75;
      targets.backArm += cycle * 0.65;
      targets.frontLeg -= cycle * 0.4;
      targets.backLeg += cycle * 0.4;
      targets.spine = -0.04 - cycle * 0.05;
    }

    if (!this.grounded) {
      targets.frontLeg = -0.15;
      targets.backLeg = -0.45;
      targets.frontArm = -0.6;
      targets.backArm = 0.15;
      targets.spine = -0.25;
    }

    if (this.crouching) {
      targets.frontLeg = 0.65;
      targets.backLeg = -0.6;
      targets.frontArm = 0.22;
      targets.backArm = -0.35;
      targets.spine = 0.25;
    }

    if (this.state === 'block' || this.state === 'blockstun') {
      targets.frontArm = 0.85;
      targets.backArm = -0.75;
      targets.spine = 0.12;
    }

    if (this.state === 'hitstun') {
      targets.frontArm = -1.0;
      targets.backArm = -0.3;
      targets.frontLeg = -0.35;
      targets.backLeg = -0.55;
      targets.spine = 0.28;
    }

    if (this.state === 'knockdown' || this.state === 'defeat') {
      targets.frontArm = -1.3;
      targets.backArm = -0.9;
      targets.frontLeg = -0.75;
      targets.backLeg = -0.85;
      targets.spine = 0.35;
    }

    if (this.state === 'victory') {
      targets.frontArm = -1.2;
      targets.backArm = -0.2;
      targets.frontLeg = 0.05;
      targets.backLeg = -0.32;
      targets.spine = -0.35;
    }

    if (this.state === 'attack' && this.currentAttack) {
      const attack = this.currentAttack.name;
      if (attack === 'light jab') {
        targets.frontArm = -1.55;
        targets.backArm = 0.55;
        targets.frontLeg = 0.05;
        targets.spine = -0.25;
      } else if (attack === 'heavy kick') {
        targets.frontLeg = -1.3;
        targets.backLeg = 0.3;
        targets.frontArm = -0.35;
        targets.backArm = 0.8;
        targets.spine = -0.45;
      } else if (attack === 'dragon upper') {
        targets.frontArm = -1.7;
        targets.backArm = -0.35;
        targets.frontLeg = -0.2;
        targets.backLeg = -0.55;
        targets.spine = -0.6;
      }
    }

    return targets;
  }

  #defaultPose() {
    return {
      frontArm: -0.3,
      backArm: 0.45,
      frontLeg: 0.18,
      backLeg: -0.22,
      spine: -0.08,
    };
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

function colorWithAlpha(hex, alpha) {
  const normalized = hex.replace('#', '');
  const value = normalized.length === 3
    ? parseInt(normalized.split('').map((c) => c + c).join(''), 16)
    : parseInt(normalized.padStart(6, '0'), 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function lerpAngle(current, target, alpha) {
  const twoPi = Math.PI * 2;
  let delta = (target - current) % twoPi;
  if (delta > Math.PI) {
    delta -= twoPi;
  } else if (delta < -Math.PI) {
    delta += twoPi;
  }
  return current + delta * clamp(alpha, 0, 1);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
