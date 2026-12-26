export class AudioAnalyzer {
  static generateBeatmap(audioBuffer, difficulty = 'normal') {
    const sampleRate = audioBuffer.sampleRate;
    const channelData = this._getMonoMix(audioBuffer);

    const frameSize = 1024;
    const hopSize = 512;
    const frameDuration = hopSize / sampleRate;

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

    const contextWindow = 28;
    const onsets = [];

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

      lowAvg = count > 0 ? lowAvg / count : 1e-4;
      midAvg = count > 0 ? midAvg / count : 1e-4;
      highAvg = count > 0 ? highAvg / count : 1e-4;

      const lowScore = curr.low > lowAvg * 1.1 ? lowFlux / (lowAvg + 1e-5) : 0;
      const midScore = curr.mid > midAvg * 1.12 ? midFlux / (midAvg + 1e-5) : 0;
      const highScore = curr.high > highAvg * 1.15 ? highFlux / (highAvg + 1e-5) : 0;

      const totalScore = lowScore * 1.25 + midScore * 1.15 + highScore * 0.95;

      let sustainFrames = 0;
      const baseEnergy = curr.low + curr.mid * 0.8;
      if (baseEnergy > 0.03) {
        for (let k = i + 1; k < Math.min(frames.length, i + 75); k++) {
          const nextE = frames[k].low + frames[k].mid * 0.8;
          if (nextE >= baseEnergy * 0.58) {
            sustainFrames++;
          } else {
            break;
          }
        }
      }

      const sustainDuration = sustainFrames * frameDuration;

      if (curr.time >= 1.2 && curr.time <= audioBuffer.duration - 1.5) {
        onsets.push({
          time: curr.time,
          low: curr.low,
          lowScore,
          midScore,
          highScore,
          totalScore,
          sustainDuration,
          frameEnergy: curr.low + curr.mid + curr.high
        });
      }
    }

    const preset = this._getDifficultyPreset(difficulty);
    return this._buildNotesFromOnsets(onsets, preset, audioBuffer.duration);
  }

  static _getMonoMix(audioBuffer) {
    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    if (numChannels === 1) return audioBuffer.getChannelData(0);

    const mono = new Float32Array(length);
    for (let c = 0; c < numChannels; c++) {
      const ch = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += ch[i] / numChannels;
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
    const rmsMid = Math.max(
      0,
      Math.sqrt(Math.max(0, rmsTotal * rmsTotal - rmsLow * rmsLow - rmsHigh * rmsHigh))
    );

    return { low: rmsLow, mid: rmsMid, high: rmsHigh };
  }

  static _getDifficultyPreset(difficulty) {
    const presets = {
      easy: {
        minGap: 0.34,
        maxGapFill: 1.35,
        threshold: 1.25,
        minHold: 0.48,
        holdChance: 0.22,
        allowChords: false
      },
      normal: {
        minGap: 0.21,
        maxGapFill: 0.95,
        threshold: 0.82,
        minHold: 0.38,
        holdChance: 0.30,
        allowChords: false
      },
      hard: {
        minGap: 0.14,
        maxGapFill: 0.68,
        threshold: 0.56,
        minHold: 0.32,
        holdChance: 0.35,
        allowChords: true
      },
      expert: {
        minGap: 0.095,
        maxGapFill: 0.48,
        threshold: 0.36,
        minHold: 0.28,
        holdChance: 0.38,
        allowChords: true
      }
    };
    return presets[difficulty] || presets.normal;
  }

  static _buildNotesFromOnsets(onsets, preset, duration) {
    const beatmap = [];
    let lastNoteTime = -Infinity;
    let lastEndTime = -Infinity;
    let lastLane = -1;
    let prevLane = -1;
    let direction = 1;

    for (const onset of onsets) {
      const gapFromLast = onset.time - lastNoteTime;
      const isGapFill =
        onset.frameEnergy > 0.035 &&
        gapFromLast >= preset.maxGapFill &&
        onset.time - lastEndTime >= preset.minGap * 1.4;

      if (onset.totalScore < preset.threshold && !isGapFill) continue;
      if (gapFromLast < preset.minGap) continue;
      if (onset.time < lastEndTime + 0.06) continue;

      const lane = this._pickLaneForOnset(onset, lastLane, prevLane, direction);
      if (lane === 3) direction = -1;
      if (lane === 0) direction = 1;

      const canMakeHold =
        !isGapFill &&
        onset.sustainDuration >= preset.minHold &&
        Math.random() < preset.holdChance;

      const holdDuration = canMakeHold
        ? Math.min(2.2, Math.max(preset.minHold, onset.sustainDuration * 0.7))
        : 0;

      beatmap.push({
        time: onset.time,
        duration: holdDuration,
        lane,
        hit: false,
        holdActive: false,
        holdCompleted: false,
        missed: false
      });

      if (
        !canMakeHold &&
        preset.allowChords &&
        onset.totalScore > preset.threshold * 2.35 &&
        gapFromLast > preset.minGap * 1.4
      ) {
        const secondLane = this._pickSecondaryLane(lane);
        if (secondLane !== -1) {
          beatmap.push({
            time: onset.time,
            duration: 0,
            lane: secondLane,
            hit: false,
            holdActive: false,
            holdCompleted: false,
            missed: false
          });
        }
      }

      prevLane = lastLane;
      lastLane = lane;
      lastNoteTime = onset.time;
      lastEndTime = Math.min(duration - 0.8, onset.time + holdDuration);
    }

    return beatmap.sort((a, b) => a.time - b.time);
  }

  static _pickLaneForOnset(onset, lastLane, prevLane, direction) {
    const { lowScore, midScore, highScore } = onset;
    let pool;
    if (lowScore >= midScore && lowScore >= highScore) pool = [0, 1];
    else if (midScore >= highScore) pool = [1, 2];
    else pool = highScore > 0.15 ? [2, 3] : [0, 1, 2, 3];

    let chosen = pool[Math.floor(Math.random() * pool.length)];
    if (chosen === lastLane) {
      const next = (lastLane + direction + 4) % 4;
      chosen = next !== prevLane ? next : (lastLane + 1) % 4;
    }
    return chosen;
  }

  static _pickSecondaryLane(primaryLane) {
    const neighbors = [primaryLane - 1, primaryLane + 1].filter((l) => l >= 0 && l <= 3);
    if (!neighbors.length) return -1;
    return neighbors[Math.floor(Math.random() * neighbors.length)];
  }
}
