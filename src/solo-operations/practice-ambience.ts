import { gameAudioOutput } from '../share/audio-bus';
/** Quiet synthetic wind and distant city hum, owned by the local practice session. */
export function startPracticeAmbience(ctx: AudioContext): () => void {
  const output=ctx.createGain(); output.gain.setValueAtTime(0,ctx.currentTime);
  output.gain.linearRampToValueAtTime(.085,ctx.currentTime+1.5); output.connect(gameAudioOutput(ctx));
  const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate), samples=buffer.getChannelData(0);
  let seed=1967;for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=(seed/4294967296)*2-1;}
  const noise=ctx.createBufferSource();noise.buffer=buffer;noise.loop=true;
  const low=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=280;noise.connect(low).connect(output);noise.start();
  const hum=ctx.createOscillator(),humGain=ctx.createGain();hum.type='sine';hum.frequency.value=58;humGain.gain.value=.11;hum.connect(humGain).connect(output);hum.start();
  let stopped=false;
  return ()=>{if(stopped)return;stopped=true;const now=ctx.currentTime;output.gain.cancelScheduledValues(now);output.gain.setValueAtTime(output.gain.value,now);output.gain.linearRampToValueAtTime(0,now+.12);noise.stop(now+.14);hum.stop(now+.14);noise.onended=()=>{noise.disconnect();low.disconnect();hum.disconnect();humGain.disconnect();output.disconnect();};};
}
