let audio: AudioContext
export function chime() {
  if (!window.AudioContext) return
  audio ||= new AudioContext()
  const osc = audio.createOscillator(),
    vol = audio.createGain()
  osc.frequency.value = 740
  vol.gain.value = 0.07
  vol.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.22)
  osc.connect(vol).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + 0.23)
}
