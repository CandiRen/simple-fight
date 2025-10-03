export class Arena {
  constructor({ width, height }) {
    this.width = width;
    this.height = height;
    this.bounds = {
      left: 80,
      right: width - 80,
      floor: height - 100,
    };
    this.vfxTimer = 0;
  }

  getBounds() {
    return this.bounds;
  }

  reset() {
    this.vfxTimer = 0;
  }

  update(delta) {
    this.vfxTimer += delta;
  }

  render(ctx) {
    ctx.save();

    // Background gradient sky
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height);
    gradient.addColorStop(0, '#18223a');
    gradient.addColorStop(1, '#050810');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, this.height);

    // Crowd lights shimmer
    for (let i = 0; i < 6; i++) {
      const phase = (this.vfxTimer * 0.002 + i) % 1;
      const alpha = 0.08 + Math.sin(phase * Math.PI * 2) * 0.04;
      ctx.fillStyle = `rgba(100, 140, 255, ${alpha.toFixed(3)})`;
      const cx = (i + 1) * (this.width / 7);
      ctx.beginPath();
      ctx.ellipse(cx, 90, 70, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floor
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, this.bounds.floor, this.width, this.height - this.bounds.floor);

    // Stage markings
    ctx.strokeStyle = 'rgba(90, 120, 220, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(this.width / 2, this.bounds.floor + 6, 180, Math.PI, 2 * Math.PI);
    ctx.stroke();

    // Ropes / rails
    ctx.strokeStyle = 'rgba(160, 36, 48, 0.4)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(40, this.bounds.floor - 64);
    ctx.lineTo(this.width - 40, this.bounds.floor - 64);
    ctx.moveTo(40, this.bounds.floor - 40);
    ctx.lineTo(this.width - 40, this.bounds.floor - 40);
    ctx.stroke();

    ctx.restore();
  }
}
