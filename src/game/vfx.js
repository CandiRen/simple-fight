export class VfxSystem {
  constructor() {
    this.effects = [];
  }

  spawnHitSpark({ x, y, blocked = false, strength = 10, facingLeft = false }) {
    const life = blocked ? 220 : 260;
    this.effects.push({
      type: 'spark',
      x,
      y,
      blocked,
      strength,
      facingLeft,
      life,
      elapsed: 0,
    });
  }

  update(delta) {
    if (!this.effects.length) return;
    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i];
      effect.elapsed += delta;
      if (effect.elapsed >= effect.life) {
        this.effects.splice(i, 1);
      }
    }
  }

  render(ctx) {
    if (!this.effects.length) return;
    this.effects.forEach((effect) => {
      if (effect.type === 'spark') {
        this.#renderSpark(ctx, effect);
      }
    });
  }

  clear() {
    this.effects.length = 0;
  }

  #renderSpark(ctx, effect) {
    const progress = clamp(effect.elapsed / effect.life, 0, 1);
    const alpha = 1 - progress;
    const size = (effect.blocked ? 14 : 18) + effect.strength * 0.4 + progress * 18;
    const rayCount = effect.blocked ? 4 : 6;

    ctx.save();
    ctx.translate(effect.x, effect.y);
    ctx.globalAlpha = alpha;

    const fillBase = effect.blocked ? 'rgba(130,180,255' : 'rgba(255,190,120';
    const strokeBase = effect.blocked ? 'rgba(90,140,255' : 'rgba(255,130,60';

    ctx.lineWidth = effect.blocked ? 2 : 2.6;
    for (let i = 0; i < rayCount; i += 1) {
      const angle = (Math.PI * 2 * i) / rayCount + progress * (effect.blocked ? 0.8 : 1.2);
      const len = size * (0.6 + Math.sin(progress * Math.PI) * 0.35);
      ctx.strokeStyle = `${strokeBase},${0.55 + progress * 0.3})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
      ctx.stroke();
    }

    ctx.fillStyle = `${fillBase},${0.6 + progress * 0.2})`;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `${fillBase},${0.35})`;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
