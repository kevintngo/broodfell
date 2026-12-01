// Runs the ambience beds through speech-to-text: a bed should come back with no words in it.
import fs from 'node:fs';
const key = process.env.ELEVENLABS_API_KEY;
for (const n of ['amb_ash', 'amb_fungal', 'amb_crystal', 'amb_hive', 'amb_frost']) {
  const fd = new FormData(); fd.append('model_id', 'scribe_v1'); fd.append('file', new Blob([fs.readFileSync(`gen/audio/${n}.mp3`)], { type: 'audio/mpeg' }), n + '.mp3');
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: fd });
  const j = await r.json().catch(() => ({})); console.log(n, r.status, JSON.stringify((j.text || j.detail || '').toString().slice(0, 120)));
}
