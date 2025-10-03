export class UI {
  constructor({ width, height }) {
    this.width = width;
    this.height = height;
  }

  render(ctx, state) {
    const { players, timer, round, overlayMessage, roundHistory } = state;

    ctx.save();
    ctx.font = '20px "Segoe UI"';
    ctx.textBaseline = 'top';

    // Health bars
    players.forEach((player, index) => {
      const barWidth = 320;
      const barHeight = 18;
      const x = index === 0 ? 40 : this.width - 40 - barWidth;
      const y = 20;
      const ratio = Math.max(player.health, 0) / player.maxHealth;
      ctx.fillStyle = 'rgba(12, 18, 38, 0.6)';
      ctx.fillRect(x - 2, y - 2, barWidth + 4, barHeight + 4);
      ctx.fillStyle = 'rgba(32, 48, 86, 0.9)';
      ctx.fillRect(x, y, barWidth, barHeight);
      ctx.fillStyle = 'rgba(220, 56, 96, 0.85)';
      ctx.fillRect(x, y, barWidth * ratio, barHeight);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.strokeRect(x, y, barWidth, barHeight);

      // Player name
      ctx.fillStyle = '#d7defa';
      ctx.textAlign = index === 0 ? 'left' : 'right';
      ctx.fillText(player.name, index === 0 ? x : x + barWidth, y - 24);

      // Round pips
      for (let i = 0; i < 3; i++) {
        const pipX = index === 0 ? x + i * 18 : x + barWidth - i * 18;
        const pipY = y + barHeight + 8;
        const filled = i < player.roundsWon;
        ctx.fillStyle = filled ? '#f7d354' : 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.arc(pipX, pipY, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Center timer
    ctx.fillStyle = '#f9f5ff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px "Segoe UI"';
    ctx.fillText(Math.ceil(timer / 1000), this.width / 2, 16);

    // Round indicator text
    if (overlayMessage) {
      ctx.font = 'bold 48px "Segoe UI"';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(overlayMessage, this.width / 2, this.height / 2 - 80);
    }

    if (roundHistory?.length) {
      ctx.font = '16px "Segoe UI"';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      const historyText = roundHistory.join('  •  ');
      ctx.fillText(historyText, this.width / 2, this.height - 32);
    }

    if (round?.prompt) {
      ctx.font = '20px "Segoe UI"';
      ctx.fillStyle = 'rgba(200, 210, 255, 0.8)';
      ctx.fillText(round.prompt, this.width / 2, this.height - 60);
    }

    ctx.restore();
  }
}
