(function () {
  "use strict";

  // Mixer math: the intermediate frequency is the difference between
  // the incoming signal and the local oscillator. The lock-in tone is
  // the IF we want, so the sweep should land on it.
  const SIGNAL_KHZ = 42.0;   // incoming whistle carrier
  const IF_KHZ = 4.5;        // target intermediate frequency (the lock-in tone)
  const LOCK_WINDOW = 0.25;  // how close counts as locked, in kHz

  const sweepEl = document.getElementById("sweep");
  const sweepVal = document.getElementById("sweepVal");
  const mixVal = document.getElementById("mixVal");
  const lockVal = document.getElementById("lockVal");
  const sweepBtn = document.getElementById("sweepBtn");
  const silenceBtn = document.getElementById("silenceBtn");
  const frame = document.querySelector(".frame");
  const stageLabel = document.getElementById("stageLabel");

  // Map slider 0..100 to local oscillator 38..46.5 kHz so the lock point
  // sits in the middle of the travel.
  function sliderToLO(v) {
    return 38 + (v / 100) * 8.5;
  }

  // LO value that puts the mixer output exactly on the IF.
  const LOCK_LO = SIGNAL_KHZ - IF_KHZ;

  let audioCtx = null;
  let osc = null;
  let gain = null;
  let running = false;
  let sweeping = false;
  let sweepRaf = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      gain = audioCtx.createGain();
      gain.gain.value = 0;
      gain.connect(audioCtx.destination);
      osc = audioCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = IF_KHZ * 1000;
      osc.connect(gain);
      osc.start();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  // Whistle tone follows the mixer output. Pitch = IF in audible range,
  // so the whistle is the difference tone, and it settles when locked.
  function mixFrequencyKHz(lo) {
    return Math.abs(SIGNAL_KHZ - lo);
  }

  function setMixerAudio(lo, instant) {
    if (!audioCtx) return;
    const ifKHz = mixFrequencyKHz(lo);
    // scale the IF down into an audible whistle band (about 300 Hz to 1.5 kHz)
    const audible = 300 + (ifKHz * 300);
    const t = audioCtx.currentTime;
    if (instant) {
      osc.frequency.setValueAtTime(audible, t);
    } else {
      osc.frequency.setTargetAtTime(audible, t, 0.03);
    }
  }

  function setVolume(on) {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(on ? 0.12 : 0, t, on ? 0.08 : 0.15);
  }

  function update(lo) {
    const ifKHz = mixFrequencyKHz(lo);
    const locked = Math.abs(ifKHz - IF_KHZ) <= LOCK_WINDOW;

    sweepVal.textContent = lo.toFixed(1) + " kHz";
    mixVal.textContent = ifKHz.toFixed(2) + " kHz";
    lockVal.textContent = locked ? "LOCKED" : "SEARCHING";
    lockVal.style.color = locked ? "#ff2bd6" : "#00f0ff";

    frame.classList.toggle("lit", locked);
    stageLabel.textContent = locked ? "LOCK-IN TONE" : (running ? "SWEEPING" : "STILL AIR");
    setMixerAudio(lo, false);
  }

  function setLO(lo) {
    const pct = ((lo - 38) / 8.5) * 100;
    sweepEl.value = Math.max(0, Math.min(100, pct));
    update(lo);
  }

  // Sweep the LO from one end to the other and settle on the lock point.
  function runSweep() {
    ensureAudio();
    running = true;
    sweeping = true;
    setVolume(true);
    const start = 38;
    const end = 46.5;
    const dur = 2400;
    const t0 = performance.now();

    cancelAnimationFrame(sweepRaf);
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const lo = start + (end - start) * eased;
      setLO(lo);
      if (p < 1) {
        sweepRaf = requestAnimationFrame(step);
      } else {
        // settle onto the lock point
        settleTo(LOCK_LO, 700);
      }
    }
    sweepRaf = requestAnimationFrame(step);
  }

  function settleTo(target, ms) {
    const from = parseFloat(sweepEl.value) / 100 * 8.5 + 38;
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / ms);
      const eased = p * p * (3 - 2 * p);
      setLO(from + (target - from) * eased);
      if (p < 1) {
        sweepRaf = requestAnimationFrame(step);
      } else {
        sweeping = false;
        running = false;
        stageLabel.textContent = "LOCK-IN TONE";
      }
    }
    sweepRaf = requestAnimationFrame(step);
  }

  function stillAir() {
    cancelAnimationFrame(sweepRaf);
    running = false;
    sweeping = false;
    if (audioCtx) setVolume(false);
    setLO(38);
    frame.classList.remove("lit");
    stageLabel.textContent = "STILL AIR";
  }

  sweepEl.addEventListener("input", function () {
    cancelAnimationFrame(sweepRaf);
    running = false;
    ensureAudio();
    setVolume(true);
    setLO(sliderToLO(parseFloat(sweepEl.value)));
  });

  sweepBtn.addEventListener("click", runSweep);
  silenceBtn.addEventListener("click", stillAir);

  // initial readout
  update(sliderToLO(0));
})();
