export class RhythmGame {
  constructor(canvasId, onFinishCallback) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.onFinish = onFinishCallback;

    this.audioCtx = null;
    this.sourceNode = null;
    this.audioBuffer = null;
    this.beatmap = [];

    this.isPlaying = false;
    this.startTime = 0;

    // Estadísticas
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.stats = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.feedback = { text: '', color: '#fff', alpha: 0 };

    // Estado visual de teclas presionadas
    this.keyPressed = [false, false, false, false];

    // Teclas configurables por carril: 0=Izq, 1=Abajo, 2=Arriba, 3=Der
    this.laneKeys = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'];

    // Configuración personalizable por defecto
    this.settings = {
      scrollSpeed: 700,
      arrowShape: 'arrow',
      laneColors: ['#ff4d6d', '#00b4d8', '#06d6a0', '#ffd166']
    };

    this.resize();
    this.bindEvents();
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = this.canvas.parentElement.clientHeight || window.innerHeight - 70;
  }

  updateSettings(newSettings) {
    Object.assign(this.settings, newSettings);
  }

  setLaneKey(lane, code) {
    if (lane < 0 || lane > 3 || !code) return;

    const existingLane = this.laneKeys.indexOf(code);
    if (existingLane !== -1 && existingLane !== lane) {
      this.laneKeys[existingLane] = this.laneKeys[lane];
    }

    this.laneKeys[lane] = code;
    return [...this.laneKeys];
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('keydown', (e) => {
      if (!this.isPlaying || e.repeat) return;
      const lane = this.laneKeys.indexOf(e.code);
      if (lane !== -1) {
        this.keyPressed[lane] = true;
        this.handleHit(lane);
      }
    });

    window.addEventListener('keyup', (e) => {
      const lane = this.laneKeys.indexOf(e.code);
      if (lane !== -1) {
        this.keyPressed[lane] = false;
      }
    });
  }

  start(audioCtx, audioBuffer, beatmap) {
    this.resize();
    this.audioCtx = audioCtx;
    this.audioBuffer = audioBuffer;
    this.beatmap = beatmap.map(n => ({ ...n, hit: false, missed: false }));

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.stats = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.feedback.alpha = 0;

    this.sourceNode = this.audioCtx.createBufferSource();
    this.sourceNode.buffer = this.audioBuffer;
    this.sourceNode.connect(this.audioCtx.destination);

    this.sourceNode.onended = () => {
      if (this.isPlaying) {
        this.stop(true);
      }
    };

    this.startTime = this.audioCtx.currentTime + 0.1;
    this.sourceNode.start(this.startTime);
    this.isPlaying = true;

    this.updateHUD();
    requestAnimationFrame(() => this.loop());
  }

  stop(completed = false) {
    this.isPlaying = false;
    if (this.sourceNode) {
      try { this.sourceNode.stop(); } catch (_) {}
      this.sourceNode.disconnect();
    }
    if (completed && this.onFinish) {
      this.onFinish({
        score: this.score,
        maxCombo: this.maxCombo,
        accuracy: this.calculateAccuracy(),
        stats: this.stats
      });
    }
  }

  handleHit(lane) {
    const songTime = this.audioCtx.currentTime - this.startTime;

    let targetNote = null;
    let minDiff = Infinity;

    for (const note of this.beatmap) {
      if (note.lane === lane && !note.hit && !note.missed) {
        const diff = Math.abs(note.time - songTime);
        if (diff < minDiff) {
          minDiff = diff;
          targetNote = note;
        }
        if (note.time > songTime + 0.2) break;
      }
    }

    if (targetNote && minDiff <= 0.16) {
      targetNote.hit = true;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      if (minDiff <= 0.05) {
        this.score += 300 + this.combo * 5;
        this.stats.perfect++;
        this.showFeedback('PERFECT', '#38bdf8');
      } else if (minDiff <= 0.10) {
        this.score += 150 + this.combo * 2;
        this.stats.great++;
        this.showFeedback('GREAT', '#06d6a0');
      } else {
        this.score += 50;
        this.stats.good++;
        this.showFeedback('GOOD', '#ffd166');
      }
      this.updateHUD();
    }
  }

  showFeedback(text, color) {
    this.feedback = { text, color, alpha: 1 };
  }

  calculateAccuracy() {
    const total = this.stats.perfect + this.stats.great + this.stats.good + this.stats.miss;
    if (total === 0) return 100;
    const weighted = this.stats.perfect * 1 + this.stats.great * 0.7 + this.stats.good * 0.4;
    return Math.round((weighted / total) * 100);
  }

  updateHUD() {
    document.getElementById('hud-score').textContent = this.score.toLocaleString();
    document.getElementById('hud-combo').textContent = `${this.combo}x`;
    document.getElementById('hud-acc').textContent = `${this.calculateAccuracy()}%`;
  }

  loop() {
    if (!this.isPlaying) return;

    const songTime = this.audioCtx.currentTime - this.startTime;
    const { width, height } = this.canvas;
    this.ctx.clearRect(0, 0, width, height);

    const laneWidth = Math.min(110, width / 5);
    const totalTrackWidth = laneWidth * 4;
    const startX = (width - totalTrackWidth) / 2;
    const receptorY = height - 110;

    // 1. Pista y carriles
    this.ctx.fillStyle = 'rgba(10, 15, 28, 0.75)';
    this.ctx.fillRect(startX, 0, totalTrackWidth, height);

    for (let i = 0; i < 4; i++) {
      const lx = startX + i * laneWidth;

      if (this.keyPressed[i]) {
        const grad = this.ctx.createLinearGradient(0, receptorY - 180, 0, receptorY + 40);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(1, this.settings.laneColors[i] + '55');
        this.ctx.fillStyle = grad;
        this.ctx.fillRect(lx, receptorY - 180, laneWidth, 220);
      }

      this.ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      this.ctx.strokeRect(lx, 0, laneWidth, height);

      this.drawNoteShape(
        lx + laneWidth / 2,
        receptorY,
        laneWidth * 0.36,
        i,
        this.settings.laneColors[i],
        true,
        this.keyPressed[i]
      );
    }

    // 2. Notas que caen
    for (const note of this.beatmap) {
      if (note.hit || note.missed) continue;

      if (songTime - note.time > 0.16) {
        note.missed = true;
        this.combo = 0;
        this.stats.miss++;
        this.showFeedback('MISS', '#ef4444');
        this.updateHUD();
        continue;
      }

      const timeDiff = note.time - songTime;
      const y = receptorY - timeDiff * this.settings.scrollSpeed;

      if (y >= -50 && y <= height + 50) {
        const cx = startX + note.lane * laneWidth + laneWidth / 2;
        this.drawNoteShape(
          cx,
          y,
          laneWidth * 0.36,
          note.lane,
          this.settings.laneColors[note.lane],
          false,
          false
        );
      }
    }

    // 3. Feedback de precisión
    if (this.feedback.alpha > 0) {
      this.ctx.save();
      this.ctx.globalAlpha = this.feedback.alpha;
      this.ctx.font = '800 28px Segoe UI, sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.fillStyle = this.feedback.color;
      this.ctx.fillText(this.feedback.text, width / 2, receptorY - 110);
      this.ctx.restore();
      this.feedback.alpha -= 0.03;
    }

    requestAnimationFrame(() => this.loop());
  }

  drawNoteShape(x, y, size, lane, color, isReceptor, isPressed) {
    this.ctx.save();
    this.ctx.translate(x, y);
    if (isPressed) this.ctx.scale(0.9, 0.9);

    const shape = this.settings.arrowShape;

    if (shape === 'circle') {
      this.ctx.beginPath();
      this.ctx.arc(0, 0, size, 0, Math.PI * 2);
      if (isReceptor) {
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = 4;
        this.ctx.stroke();
      } else {
        this.ctx.fillStyle = color;
        this.ctx.fill();
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = 2.5;
        this.ctx.stroke();
      }
    } else if (shape === 'bar') {
      const w = size * 2.1;
      const h = size * 0.65;
      this.ctx.beginPath();
      this.ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      if (isReceptor) {
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = 3;
        this.ctx.stroke();
      } else {
        this.ctx.fillStyle = color;
        this.ctx.fill();
      }
    } else {
      const rotations = [Math.PI, Math.PI / 2, -Math.PI / 2, 0];
      this.ctx.rotate(rotations[lane]);

      this.ctx.beginPath();
      this.ctx.moveTo(size, 0);
      this.ctx.lineTo(-size * 0.2, -size * 0.85);
      this.ctx.lineTo(-size * 0.2, -size * 0.35);
      this.ctx.lineTo(-size, -size * 0.35);
      this.ctx.lineTo(-size, size * 0.35);
      this.ctx.lineTo(-size * 0.2, size * 0.35);
      this.ctx.lineTo(-size * 0.2, size * 0.85);
      this.ctx.closePath();

      if (isReceptor) {
        this.ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        this.ctx.lineWidth = 3;
        this.ctx.stroke();
      } else {
        this.ctx.fillStyle = color;
        this.ctx.fill();
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }
}
