export class AudioAnalyzer {
  /**
   * Analiza un AudioBuffer y genera una lista de notas { time, lane }
   * @param {AudioBuffer} audioBuffer
   * @param {number} sensitivity 1 (Baja), 2 (Media), 3 (Alta)
   */
  static generateBeatmap(audioBuffer, sensitivity = 2) {
    const channelData = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;

    const windowSize = 1024;
    const energies = [];

    for (let i = 0; i < channelData.length; i += windowSize) {
      let sum = 0;
      const end = Math.min(i + windowSize, channelData.length);
      for (let j = i; j < end; j++) {
        sum += channelData[j] * channelData[j];
      }
      energies.push(Math.sqrt(sum / (end - i)));
    }

    const config = {
      1: { multiplier: 1.55, minGap: 0.32 },
      2: { multiplier: 1.32, minGap: 0.19 },
      3: { multiplier: 1.15, minGap: 0.12 }
    }[sensitivity] || { multiplier: 1.32, minGap: 0.19 };

    const beatmap = [];
    const historySize = 43;
    let lastNoteTime = 1.5;
    let lastLane = -1;

    for (let i = historySize; i < energies.length; i++) {
      const currentEnergy = energies[i];
      if (currentEnergy < 0.02) continue;

      let localSum = 0;
      for (let k = i - historySize; k < i; k++) {
        localSum += energies[k];
      }
      const localAvg = localSum / historySize;

      const currentTime = (i * windowSize) / sampleRate;

      if (
        currentEnergy > localAvg * config.multiplier &&
        currentTime - lastNoteTime >= config.minGap &&
        currentTime < audioBuffer.duration - 1.5
      ) {
        let lane = Math.floor(Math.random() * 4);
        if (lane === lastLane) {
          lane = (lane + 1 + Math.floor(Math.random() * 3)) % 4;
        }

        beatmap.push({
          time: currentTime,
          lane: lane,
          hit: false,
          missed: false
        });

        lastNoteTime = currentTime;
        lastLane = lane;
      }
    }

    return beatmap;
  }
}
