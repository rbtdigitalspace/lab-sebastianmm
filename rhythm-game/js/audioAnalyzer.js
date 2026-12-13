export class AudioAnalyzer {
  /**
   * Analiza el AudioBuffer en múltiples bandas de frecuencia y genera un beatmap
   * adaptado a la dificultad elegida ('easy' | 'normal' | 'hard' | 'expert').
   */
  static generateBeatmap(audioBuffer, difficulty = 'normal') {
    const sampleRate = audioBuffer.sampleRate;
    const channelData = this._getMonoMix(audioBuffer);

    const frameSize = 1024;
    const hopSize = 512;

    const frames = [];
    for (let start = 0; start + frameSize <= channelData.length; start += hopSize) {
      const slice = channelData.subarray(start, start + frameSize);
      const bands = this._computeBandEnergies(slice, sampleRate);
      frames.push({
        time: start / sampleRate,
        ...bands
      });
    }

    if (frames.length < 10) return [];

    const onsets = [];
    const contextWindow = 28;

    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1];
      const curr = frames[i];

      const lowFlux = Math.max(0, curr.low - prev.low);
      const midFlux = Math.max(0, curr.mid - prev.mid);
      const highFlux = Math.max(0, curr.high - prev.high);

      const from = Math.max(0, i - contextWindow);
      let lowAvg = 0;
      let midAvg = 0;
      let highAvg = 0;
      let count = 0;

      for (let j = from; j < i; j++) {
        lowAvg += frames[j].low;
        midAvg += frames[j].mid;
        highAvg += frames[j].high;
        count++;
      }

      lowAvg = count > 0 ? lowAvg / count : 0.0001;
      midAvg = count > 0 ? midAvg / count : 0.0001;
      highAvg = count > 0 ? highAvg / count : 0.0001;

      const lowScore = curr.low > lowAvg * 1.12 ? (lowFlux / (lowAvg + 1e-5)) : 0;
      const midScore = curr.mid > midAvg * 1.14 ? (midFlux / (midAvg + 1e-5)) : 0;
      const highScore = curr.high > highAvg * 1.18 ? (highFlux / (highAvg + 1e-5)) : 0;

      const totalScore = lowScore * 1.25 + midScore * 1.1 + highScore * 0.95;

      if (totalScore > 0.15 && curr.time >= 1.2 && curr.time <= audioBuffer.duration - 1.2) {
        onsets.push({
          time: curr.time,
          lowScore,
          midScore,
          highScore,
          totalScore
        });
      }
    }

    const preset = this._getDifficultyPreset(difficulty);
    return this._buildNotesFromOnsets(onsets, preset);
  }

  static _getMonoMix(audioBuffer) {
    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    if (numChannels === 1) {
      return audioBuffer.getChannelData(0);
    }

    const mono = new Float32Array(length);
    for (let c = 0; c < numChannels; c++) {
      const chData = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / numChannels;
      }
    }
    return mono;
  }

  static _computeBandEnergies(samples, sampleRate) {
    const alphaLow = Math.min(1, (2 * Math.PI * 160) / sampleRate);
    let lp = 0;
    let lowSumSq = 0;

    let highSumSq = 0;
    let prevSample = samples[0] || 0;

    let totalSumSq = 0;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      totalSumSq += s * s;

      lp += alphaLow * (s - lp);
      lowSumSq += lp * lp;

      const hp = s - prevSample;
      highSumSq += hp * hp;
      prevSample = s;
    }

    const rmsTotal = Math.sqrt(totalSumSq / samples.length);
    const rmsLow = Math.sqrt(lowSumSq / samples.length);
    const rmsHigh = Math.min(rmsTotal, Math.sqrt(highSumSq / samples.length) * 0.65);
    const rmsMid = Math.max(0, Math.sqrt(Math.max(0, rmsTotal * rmsTotal - rmsLow * rmsLow - rmsHigh * rmsHigh)));

    return {
      low: rmsLow,
      mid: rmsMid,
      high: rmsHigh
    };
  }

  static _getDifficultyPreset(difficulty) {
    const presets = {
      easy: {
        minGap: 0.34,
        threshold: 1.45,
        allowChords: false,
        maxChordSize: 1
      },
      normal: {
        minGap: 0.20,
        threshold: 0.95,
        allowChords: false,
        maxChordSize: 1
      },
      hard: {
        minGap: 0.13,
        threshold: 0.65,
        allowChords: true,
        maxChordSize: 2
      },
      expert: {
        minGap: 0.085,
        threshold: 0.42,
        allowChords: true,
        maxChordSize: 2
      }
    };

    return presets[difficulty] || presets.normal;
  }

  static _buildNotesFromOnsets(onsets, preset) {
    const beatmap = [];
    let lastNoteTime = -Infinity;
    let lastLane = -1;
    let prevLane = -1;
    let direction = 1;

    for (const onset of onsets) {
      if (onset.totalScore < preset.threshold) continue;
      if (onset.time - lastNoteTime < preset.minGap) continue;

      const lane = this._pickLaneForOnset(onset, lastLane, prevLane, direction);

      if (lane === 3) direction = -1;
      if (lane === 0) direction = 1;

      beatmap.push({
        time: onset.time,
        lane,
        hit: false,
        missed: false
      });

      if (
        preset.allowChords &&
        onset.totalScore > preset.threshold * 2.15 &&
        onset.time - lastNoteTime > preset.minGap * 1.35
      ) {
        const secondLane = this._pickSecondaryLane(lane);
        if (secondLane !== -1) {
          beatmap.push({
            time: onset.time,
            lane: secondLane,
            hit: false,
            missed: false
          });
        }
      }

      prevLane = lastLane;
      lastLane = lane;
      lastNoteTime = onset.time;
    }

    return beatmap;
  }

  static _pickLaneForOnset(onset, lastLane, prevLane, direction) {
    const { lowScore, midScore, highScore } = onset;

    let candidatePool;
    if (lowScore >= midScore && lowScore >= highScore) {
      candidatePool = [0, 1];
    } else if (midScore >= highScore) {
      candidatePool = [1, 2];
    } else {
      candidatePool = highScore > 0.2 ? [2, 3] : [0, 1, 2, 3];
    }

    let chosen = candidatePool[Math.floor(Math.random() * candidatePool.length)];

    if (chosen === lastLane) {
      const nextEscalated = (lastLane + direction + 4) % 4;
      if (nextEscalated !== prevLane) {
        chosen = nextEscalated;
      } else {
        chosen = (lastLane + 1) % 4;
      }
    }

    return chosen;
  }

  static _pickSecondaryLane(primaryLane) {
    const neighbors = [primaryLane - 1, primaryLane + 1].filter(l => l >= 0 && l <= 3);
    if (neighbors.length === 0) return -1;
    return neighbors[Math.floor(Math.random() * neighbors.length)];
  }
}
