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

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.stats = { perfect: 0, genial: 0, good: 0, bad: 0, miss: 0 };
    this.feedback = { text: '', color: '#fff', alpha: 0 };

    this.keyPressed = [false, false, false, false];
    this.laneKeys = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'];
    this.activePointers = new Map();

    this.skinImages = {
      notes: [null, null, null, null],
      receptors: [null, null, null, null]
    };

    this.settings = {
      scrollSpeed: 700,
      scrollDirection: 'down',
      arrowShape: 'arrow',
      laneColors: ['#ff4d6d', '#00b4d8', '#06d6a0', '#ffd166']
    };

    this.resize();
    this.bindEvents();
  }

  setCustomSkin(skinData) {
    const loadImg = (src) =>
      new Promise((resolve) => {
        if (!src) return resolve(null);
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    if (!skinData) {
      this.skinImages = { notes: [null, null, null, null], receptors: [null, null, null, null] };
      return Promise.resolve();
    }

    const noteSrcs = skinData.notes || [null, null, null, null];
    const recSrcs = skinData.receptors || noteSrcs;

    return Promise.all([
      Promise.all(noteSrcs.map(loadImg)),
      Promise.all(recSrcs.map(loadImg))
    ]).then(([notes, receptors]) => {
      this.skinImages = { notes, receptors };
    });
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth || 800;
    const parentHeight = this.canvas.parentElement ? this.canvas.parentElement.clientHeight : 0;
    const height = parentHeight > 90 ? parentHeight : Math.max(320, (window.innerHeight || 600) - 64);

    this.viewWidth = width;
    this.viewHeight = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

  setLaneKeys(keys) {
    if (!Array.isArray(keys) || keys.length !== 4) return [...this.laneKeys];
    this.laneKeys = keys.map((code, i) => code || this.laneKeys[i]);
    return [...this.laneKeys];
  }

  _getTrackMetrics(width) {
    const laneWidth = Math.min(115, width / 4.2);
    const totalTrackWidth = laneWidth * 4;
    const startX = (width - totalTrackWidth) / 2;
    return { laneWidth, totalTrackWidth, startX };
  }

  _getReceptorY(height) {
    const isLandscapePhone = widthMatchesLandscapePhone(height);
    if (this.settings.scrollDirection === 'up') {
      return isLandscapePhone ? 68 : 96;
    }
    return height - (isLandscapePhone ? 74 : 120);
  }

  _laneFromClientX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const { laneWidth, startX } = this._getTrackMetrics(rect.width);
    const lane = Math.floor((x - startX) / laneWidth);
    return lane >= 0 && lane < 4 ? lane : -1;
  }

  _syncPointerLanes() {
    const pressedByTouch = [false, false, false, false];
    for (const lane of this.activePointers.values()) {
      pressedByTouch[lane] = true;
    }
    for (let i = 0; i < 4; i++) {
      this.keyPressed[i] = pressedByTouch[i];
    }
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
        this.handleRelease(lane);
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.isPlaying) return;
      e.preventDefault();
      this.canvas.setPointerCapture?.(e.pointerId);
      const lane = this._laneFromClientX(e.clientX);
      if (lane === -1) return;
      this.activePointers.set(e.pointerId, lane);
      this._syncPointerLanes();
      this.handleHit(lane);
    });

    const releasePointer = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const prevLane = this.activePointers.get(e.pointerId);
      this.activePointers.delete(e.pointerId);
      this._syncPointerLanes();
      if (!this.keyPressed[prevLane]) {
        this.handleRelease(prevLane);
      }
    };

    this.canvas.addEventListener('pointerup', releasePointer);
    this.canvas.addEventListener('pointercancel', releasePointer);
    this.canvas.addEventListener('lostpointercapture', releasePointer);
  }

  start(audioCtx, audioBuffer, beatmap) {
    this.resize();
    this.activePointers.clear();
    this.keyPressed = [false, false, false, false];
    this.audioCtx = audioCtx;
    this.audioBuffer = audioBuffer;
    this.beatmap = beatmap.map((n) => ({
      ...n,
      duration: n.duration || 0,
      hit: false,
      holdActive: false,
      holdCompleted: false,
      missed: false
    }));

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.stats = { perfect: 0, genial: 0, good: 0, bad: 0, miss: 0 };
    this.feedback = { text: 'LISTO', color: '#ff66c4', alpha: 0.7 };

    this.sourceNode = this.audioCtx.createBufferSource();
    this.sourceNode.buffer = this.audioBuffer;
    this.sourceNode.connect(this.audioCtx.destination);
    this.sourceNode.onended = () => {
      if (this.isPlaying) this.stop(true);
    };

    this.startTime = this.audioCtx.currentTime + 0.1;
    this.sourceNode.start(this.startTime);
    this.isPlaying = true;

    this.updateHUD();
    requestAnimationFrame(() => this.loop());
  }

  stop(completed = false) {
    this.isPlaying = false;
    this.activePointers.clear();
    this.keyPressed = [false, false, false, false];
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
      if (note.lane === lane && !note.hit && !note.holdActive && !note.missed) {
        const diff = Math.abs(note.time - songTime);
        if (diff < minDiff) {
          minDiff = diff;
          targetNote = note;
        }
        if (note.time > songTime + 0.25) break;
      }
    }

    if (!targetNote || minDiff > 0.19) return;

    const isHold = targetNote.duration > 0.05;
    if (isHold) targetNote.holdActive = true;
    else targetNote.hit = true;

    if (minDiff <= 0.05) {
      this.combo++;
      this.score += 300 + this.combo * 5;
      this.stats.perfect++;
      this.showFeedback('PERFECT', '#38bdf8');
    } else if (minDiff <= 0.09) {
      this.combo++;
      this.score += 220 + this.combo * 4;
      this.stats.genial++;
      this.showFeedback('GENIAL', '#ff66c4');
    } else if (minDiff <= 0.135) {
      this.combo++;
      this.score += 120 + this.combo * 2;
      this.stats.good++;
      this.showFeedback('GOOD', '#06d6a0');
    } else {
      this.combo = 0;
      this.score += 25;
      this.stats.bad++;
      this.showFeedback('BAD', '#f59e0b');
    }

    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.updateHUD();
  }

  handleRelease(lane) {
    const songTime = this.audioCtx.currentTime - this.startTime;

    for (const note of this.beatmap) {
      if (note.lane === lane && note.holdActive && !note.holdCompleted) {
        const endTime = note.time + note.duration;
        if (songTime >= endTime - 0.14) {
          note.holdActive = false;
          note.holdCompleted = true;
          note.hit = true;
          this.combo++;
          if (this.combo > this.maxCombo) this.maxCombo = this.combo;
          this.score += 200 + this.combo * 3;
          this.stats.genial++;
          this.showFeedback('GENIAL', '#ff66c4');
        } else {
          note.holdActive = false;
          note.missed = true;
          this.combo = 0;
          this.stats.bad++;
          this.showFeedback('BAD', '#f59e0b');
        }
        this.updateHUD();
      }
    }
  }

  showFeedback(text, color) {
    this.feedback = { text, color, alpha: 1 };
  }

  calculateAccuracy() {
    const total = this.stats.perfect + this.stats.genial + this.stats.good + this.stats.bad + this.stats.miss;
    if (!total) return 100;
    const weighted = this.stats.perfect * 1 + this.stats.genial * 0.88 + this.stats.good * 0.65 + this.stats.bad * 0.25;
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
    const width = this.viewWidth;
    const height = this.viewHeight;
    const dirSign = this.settings.scrollDirection === 'up' ? -1 : 1;

    this.ctx.clearRect(0, 0, width, height);

    const { laneWidth, totalTrackWidth, startX } = this._getTrackMetrics(width);
    const receptorY = this._getReceptorY(height);

    this.ctx.fillStyle = 'rgba(10, 15, 28, 0.75)';
    this.ctx.fillRect(startX, 0, totalTrackWidth, height);

    for (let i = 0; i < 4; i++) {
      const lx = startX + i * laneWidth;

      if (this.keyPressed[i]) {
        const grad = this.ctx.createLinearGradient(0, receptorY - dirSign * 180, 0, receptorY + dirSign * 40);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(1, `${this.settings.laneColors[i]}55`);
        this.ctx.fillStyle = grad;
        const top = Math.min(receptorY - dirSign * 180, receptorY + dirSign * 40);
        this.ctx.fillRect(lx, top, laneWidth, 220);
      }

      this.ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      this.ctx.strokeRect(lx, 0, laneWidth, height);

      this.drawNoteShape(lx + laneWidth / 2, receptorY, laneWidth * 0.36, i, this.settings.laneColors[i], true, this.keyPressed[i]);
    }

    for (const note of this.beatmap) {
      if (note.missed || note.holdCompleted) continue;

      const isHold = note.duration > 0.05;
      const endTime = note.time + note.duration;

      if (note.holdActive && songTime >= endTime) {
        note.holdActive = false;
        note.holdCompleted = true;
        note.hit = true;
        this.combo++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.score += 200 + this.combo * 3;
        this.stats.genial++;
        this.showFeedback('GENIAL', '#ff66c4');
        this.updateHUD();
        continue;
      }

      if (note.holdActive && !this.keyPressed[note.lane]) {
        note.holdActive = false;
        note.missed = true;
        this.combo = 0;
        this.stats.bad++;
        this.showFeedback('BAD', '#f59e0b');
        this.updateHUD();
        continue;
      }

      if (!note.hit && !note.holdActive && songTime - note.time > 0.19) {
        note.missed = true;
        this.combo = 0;
        this.stats.miss++;
        this.showFeedback('MISS', '#ef4444');
        this.updateHUD();
        continue;
      }

      if (note.hit && !isHold) continue;

      const cx = startX + note.lane * laneWidth + laneWidth / 2;
      const headY = note.holdActive
        ? receptorY
        : receptorY - dirSign * (note.time - songTime) * this.settings.scrollSpeed;

      if (isHold) {
        const tailTimeRemaining = Math.max(0, endTime - Math.max(songTime, note.time));
        const bodyHeight = tailTimeRemaining * this.settings.scrollSpeed;
        const bodyWidth = laneWidth * 0.34;
        const color = this.settings.laneColors[note.lane];
        const bodyTop = dirSign === 1 ? headY - bodyHeight : headY;

        this.ctx.save();
        this.ctx.fillStyle = note.holdActive ? `${color}cc` : `${color}77`;
        this.ctx.beginPath();
        this.ctx.roundRect(cx - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight, 10);
        this.ctx.fill();
        this.ctx.restore();
      }

      if (headY >= -60 && headY <= height + 60) {
        this.drawNoteShape(cx, headY, laneWidth * 0.36, note.lane, this.settings.laneColors[note.lane], false, note.holdActive);
      }
    }

    this.drawSideFeedbackBox(startX + totalTrackWidth, height);

    if (this.feedback.alpha > 0.02) {
      this.feedback.alpha = Math.max(0.25, this.feedback.alpha - 0.015);
    }

    requestAnimationFrame(() => this.loop());
  }

  drawSideFeedbackBox(trackRightX, height) {
    const boxW = Math.min(210, this.viewWidth - trackRightX - 24);
    if (boxW < 95) return;

    const boxX = trackRightX + 18;
    const boxY = Math.max(24, height * 0.34);
    const boxH = 168;

    this.ctx.save();
    this.ctx.fillStyle = 'rgba(16, 12, 28, 0.78)';
    this.ctx.strokeStyle = 'rgba(255, 102, 196, 0.38)';
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.roundRect(boxX, boxY, boxW, boxH, 14);
    this.ctx.fill();
    this.ctx.stroke();

    // Juicio actual
    this.ctx.globalAlpha = Math.max(0.35, this.feedback.alpha);
    this.ctx.font = '900 22px Segoe UI, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillStyle = this.feedback.color || '#ff66c4';
    this.ctx.fillText(this.feedback.text || '—', boxX + boxW / 2, boxY + 38);

    // Contadores visibles (Perfect, Genial/Great, Good, Bad, Miss)
    this.ctx.globalAlpha = 0.95;
    this.ctx.font = '700 12px Segoe UI, sans-serif';
    this.ctx.textAlign = 'left';
    const rows = [
      ['PERFECT', this.stats.perfect, '#38bdf8'],
      ['GENIAL', this.stats.genial, '#ff66c4'],
      ['GOOD', this.stats.good, '#06d6a0'],
      ['BAD', this.stats.bad, '#f59e0b'],
      ['MISS', this.stats.miss, '#ef4444']
    ];

    rows.forEach(([label, val, col], idx) => {
      const ry = boxY + 64 + idx * 19;
      this.ctx.fillStyle = col;
      this.ctx.fillText(label, boxX + 14, ry);
      this.ctx.textAlign = 'right';
      this.ctx.fillStyle = '#f8fafc';
      this.ctx.fillText(String(val), boxX + boxW - 14, ry);
      this.ctx.textAlign = 'left';
    });

    this.ctx.restore();
  }

  drawNoteShape(x, y, size, lane, color, isReceptor, isPressed) {
    const customImg = isReceptor ? this.skinImages.receptors[lane] : this.skinImages.notes[lane];
    if (customImg && (this.settings.arrowShape === 'custom' || isReceptor)) {
      this.ctx.save();
      this.ctx.translate(x, y);
      if (isPressed) this.ctx.scale(0.92, 0.92);
      const d = size * 2.05;
      this.ctx.globalAlpha = isReceptor && !isPressed ? 0.65 : 1;
      this.ctx.drawImage(customImg, -d / 2, -d / 2, d, d);
      this.ctx.restore();
      return;
    }

    this.ctx.save();
    this.ctx.translate(x, y);
    if (isPressed) this.ctx.scale(0.92, 0.92);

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

function widthMatchesLandscapePhone(height) {
  return window.matchMedia('(orientation: landscape)').matches && height <= 460;
}
