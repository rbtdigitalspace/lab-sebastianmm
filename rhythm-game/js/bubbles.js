export class BubbleSystem {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.bubbles = [];
    this.mouse = { x: -1000, y: -1000, vx: 0, vy: 0, lastX: 0, lastY: 0 };
    this.color = '#38bdf8';
    this.isRunning = true;

    this.resize();
    this.initBubbles(55);
    this.bindEvents();
    this.loop();
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  initBubbles(count) {
    this.bubbles = [];
    for (let i = 0; i < count; i++) {
      this.bubbles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        radius: 8 + Math.random() * 26,
        vx: (Math.random() - 0.5) * 0.6,
        vy: -0.3 - Math.random() * 0.6,
        baseVx: (Math.random() - 0.5) * 0.4,
        baseVy: -0.2 - Math.random() * 0.5,
        alpha: 0.1 + Math.random() * 0.25
      });
    }
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('mousemove', (e) => {
      this.mouse.vx = e.clientX - this.mouse.lastX;
      this.mouse.vy = e.clientY - this.mouse.lastY;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.lastX = e.clientX;
      this.mouse.lastY = e.clientY;
    });

    window.addEventListener('mouseleave', () => {
      this.mouse.x = -1000;
      this.mouse.y = -1000;
    });
  }

  setColor(hex) {
    this.color = hex;
  }

  setActive(active) {
    this.isRunning = active;
    this.canvas.style.opacity = active ? '1' : '0';
  }

  loop() {
    if (this.isRunning) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      for (const b of this.bubbles) {
        const dx = b.x - this.mouse.x;
        const dy = b.y - this.mouse.y;
        const dist = Math.hypot(dx, dy);
        const interactionRadius = 150;

        if (dist < interactionRadius && dist > 0) {
          const force = 1 - dist / interactionRadius;
          b.vx += (dx / dist) * force * 0.8 + this.mouse.vx * force * 0.04;
          b.vy += (dy / dist) * force * 0.8 + this.mouse.vy * force * 0.04;
        }

        b.vx += (b.baseVx - b.vx) * 0.04;
        b.vy += (b.baseVy - b.vy) * 0.04;

        b.x += b.vx;
        b.y += b.vy;

        if (b.y + b.radius < 0) b.y = this.canvas.height + b.radius;
        if (b.y - b.radius > this.canvas.height) b.y = -b.radius;
        if (b.x + b.radius < 0) b.x = this.canvas.width + b.radius;
        if (b.x - b.radius > this.canvas.width) b.x = -b.radius;

        this.ctx.beginPath();
        this.ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        this.ctx.fillStyle = this.hexToRgba(this.color, b.alpha);
        this.ctx.fill();

        this.ctx.strokeStyle = this.hexToRgba(this.color, b.alpha + 0.15);
        this.ctx.lineWidth = 1.2;
        this.ctx.stroke();
      }

      this.mouse.vx *= 0.85;
      this.mouse.vy *= 0.85;
    }

    requestAnimationFrame(() => this.loop());
  }

  hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
