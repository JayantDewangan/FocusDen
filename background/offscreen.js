// A simple synthesizer for a pleasant notification chime
function playChime() {
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  
  // Create a nice double chime
  playTone(audioCtx, 523.25, 0); // C5
  playTone(audioCtx, 659.25, 0.15); // E5
  playTone(audioCtx, 783.99, 0.3); // G5
  
  setTimeout(() => {
    audioCtx.close();
  }, 2000);
}

function playTone(audioCtx, freq, delay) {
  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
  
  // Envelope
  gainNode.gain.setValueAtTime(0, audioCtx.currentTime + delay);
  gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + delay + 0.05);
  gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + delay + 1);
  
  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  
  osc.start(audioCtx.currentTime + delay);
  osc.stop(audioCtx.currentTime + delay + 1.5);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'PLAY_SOUND') {
    playChime();
  }
});
