export class BubbleSystem {
  constructor(canvasId, color = '#ff66c4') {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.color = color;
    this.active = true;
    this.bubbles = [];

    this.resize();
    this.initBubbles();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame(() => this.loop());
  }

  resize() {
    this.canvas.width = window.innerWidth || 800;
    this.canvas.height = window.innerHeight || 600;
  }

  initBubbles() {
    const count = Math.min(28, Math.max(12, Math.floor(this.canvas.width / 55)));
    this.bubbles = Array.from({ length: count }, () => ({
      x: Math.random() * this.canvas.width,
      y: Math.random() * this.canvas.height,
      r: 10 + Math.random() * 28,
      vy: 0.35 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.4,
      alpha: 0.1 + Math.random() * 0.22
    }));
  }

  setColor(hex) {
    this.color = hex || '#ff66c4';
  }

  setActive(isActive) {
    this.active = isActive;
    this.canvas.style.opacity = isActive ? '1' : '0';
  }

  loop() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.active) {
      for (const b of this.bubbles) {
        b.y -= b.vy;
        b.x += b.vx;
        if (b.y + b.r < 0) {
          b.y = this.canvas.height + b.r;
          b.x = Math.random() * this.canvas.width;
        }
        this.ctx.save();
        this.ctx.globalAlpha = b.alpha;
        this.ctx.fillStyle = this.color;
        this.ctx.beginPath();
        this.ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      }
    }
    requestAnimationFrame(() => this.loop());
  }
}
