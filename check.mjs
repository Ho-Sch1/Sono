// node check.mjs -- the worker's DSP against known answers, plus a parse check of the page's scripts.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('./Sono.html', import.meta.url), 'utf8');
const block = (id) => html.match(new RegExp(`<script[^>]*id="${id}"[^>]*>([\\s\\S]*?)</script>`))[1];
new vm.Script(html.match(/<script>\s*'use strict';([\s\S]*?)<\/script>/)[1]);   // the page: parse only

const ctx = { self: { postMessage() {} } };   // new Function, not vm: vm's contextified globals make Math 5x slower
const { spectrum, spectrogram, wave } = new Function('self', block('worker') + ';return { spectrum, spectrogram, wave };')(ctx.self);
const msg = (op, a) => ctx.self.onmessage({ data: { id: 0, op, a } });

const fs = 48000, n = 4096, f0 = fs / n * 85;   // exactly on bin 85: no scalloping
const L = new Float32Array(fs).map((_, i) => Math.sin(2 * Math.PI * f0 * i / fs));
msg('set', { fs, chans: [L, L.map((v) => -v)] });
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };

const s = spectrum({ t0: 0.5, t1: 0.5, n, ch: 0 });
const pk = s.indexOf(Math.max(...s));
ok(pk === 85 && Math.abs(s[85]) < 0.05, `full-scale sine: bin ${pk}, ${s[85]} dB`);
ok(Math.abs(spectrum({ t0: 0.1, t1: 0.9, n, ch: 0 })[85]) < 0.05, 'averaged sine level');
ok(Math.max(...spectrum({ t0: 0.5, t1: 0.5, n, ch: 2 })) < -100, 'L + R of opposite signals is not silent');

// smoothing: a sine's power is spread over the band, the total stays; pink: white noise tilts +3 dB/oct, 0 dB at 1 kHz
const sm = spectrum({ t0: 0.1, t1: 0.9, n, ch: 0, smooth: 3 }), band = (k) => Math.round(k * 2 ** (1 / 6)) - Math.max(1, Math.round(k / 2 ** (1 / 6))) + 1;
ok(Math.abs(10 * Math.log10(sm.slice(80, 91).reduce((x, d, i) => Math.max(x, 10 ** (d / 10) * band(80 + i)), 0)) - 0) < 3, 'smoothed sine total level');
ok(sm[85] < -3 && sm[60] < sm[85] && sm[300] < -60, `smoothed sine shape ${sm[85]} ${sm[60]} ${sm[300]}`);
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
msg('set', { fs, chans: [new Float32Array(10 * fs).map(rnd)] });
const wn = spectrum({ t0: 0, t1: 10, n, ch: 0, smooth: 3 }), pn = spectrum({ t0: 0, t1: 10, n, ch: 0, smooth: 3, pink: true });
const at = (x, f) => x[Math.round(f * n / fs)];
ok(Math.abs(at(wn, 8000) - at(wn, 500)) < 1, `white noise smoothed not flat: ${at(wn, 500)} ${at(wn, 8000)}`);
ok(Math.abs(at(pn, 8000) - at(pn, 500) - 12.04) < 1 && Math.abs(at(pn, 1000) - at(wn, 1000)) < 0.1, `pink tilt ${at(pn, 8000) - at(pn, 500)} dB over 4 oct`);
msg('set', { fs, chans: [L, L.map((v) => -v)] });

const freqs = 200, times = 10, fAt = (u) => 20 * Math.pow(1000, u / freqs);   // image: rows = time, columns = frequency
const img = spectrogram({ i0: 0, rowS: 1 / times, times, freqs, fmin: 20, fmax: 20000, log: true, n, ch: 0 }).bytes;
const row = Array.from({ length: freqs }, (_, j) => img[5 * freqs + j]), j = row.indexOf(Math.max(...row));
ok(Math.abs(Math.log2(fAt(j + 0.5) / f0)) < 0.05 && row[j] > 250, `spectrogram peak at ${fAt(j + 0.5)} Hz, byte ${row[j]}`);

const w = wave({ t0: 0, t1: 1, cols: 10, ch: 0 });
ok(w[0] < -0.99 && w[1] > 0.99, `waveform min/max ${w[0]} ${w[1]}`);

msg('set', { fs, chans: [new Float32Array(0)] });
msg('append', { chans: [L.slice(0, 1000), L.slice(0, 1000)] });   // the first chunk sets the channel count
msg('append', { chans: [L.slice(1000), L.slice(1000)] });
ok(Math.abs(spectrum({ t0: 0.5, t1: 0.5, n, ch: 1 })[85]) < 0.05, 'appended stereo take');

const L3 = new Float32Array(3 * fs).map((_, i) => Math.sin(2 * Math.PI * f0 * i / fs));   // 3 s: every row below is complete
msg('set', { fs, chans: [L3, L3.map((v) => -v)] });   // a new take: the row cache starts afresh
const big = { i0: 0, rowS: 1 / 600, times: 600, freqs: 1500, fmin: 20, fmax: 20000, log: true, n, ch: 0 };
const a1 = spectrogram(big), a2 = spectrogram({ ...big, i0: 50 });   // panned by 50 rows: 550 come from the cache
ok(a2.bytes.subarray(0, 550 * 1500).every((v, i) => v === a1.bytes[50 * 1500 + i]), 'a cached row differs from a fresh one');
const step = Math.ceil(n / 8 / fs * 600);   // rowS 1/600 s, FFT 4096: every 7th row computed, the rest blended
// rows already seen are not fresh; the new rows are (the first few may come from a grid row the last view had already made)
ok(a2.fresh.subarray(0, 550 - step).every((f) => !f) && a2.fresh.subarray(550 + step).every((f) => f), 'fresh rows after a pan: only the new ones');
const mid = (i) => a1.bytes.subarray(i * 1500, (i + 1) * 1500);
ok(mid(3).every((v, j) => v >= Math.min(mid(0)[j], mid(step)[j]) && v <= Math.max(mid(0)[j], mid(step)[j])), 'a blended row lies outside its two neighbours');
let t = performance.now();
spectrogram({ i0: 0, rowS: 1 / 600, times: 600, freqs: 1500, fmin: 20, fmax: 20000, log: true, n, ch: 0 });
const full = performance.now() - t; t = performance.now();
spectrogram({ ...big, i0: 60 });
console.log(`ok -- spectrogram 1500 x 600 at FFT ${n}: ${full.toFixed(0)} ms from the cache, panned 10 rows ${(performance.now() - t).toFixed(1)} ms`);

// adaptive window: a sine keeps its frequency and level, a click at 5 kHz stays short (n/64 there), a cached pan matches
const xa = new Float32Array(3 * fs).map((_, i) => (i < fs ? Math.sin(2 * Math.PI * 1000 * i / fs) : 0)); xa[1.5 * fs] = 1;
msg('set', { fs, chans: [xa] });
const ad = { i0: 0, rowS: 0.01, times: 300, freqs: 400, fmin: 20, fmax: 20000, log: true, n: 16384, ch: 0, adapt: true }, fA = (u) => 20 * Math.pow(1000, u / 400);
const ai = spectrogram(ad).bytes, ar = Array.from({ length: 400 }, (_, j) => ai[50 * 400 + j]), aj = ar.indexOf(Math.max(...ar));
ok(Math.abs(Math.log2(fA(aj + 0.5) / 1000)) < 0.05 && ar[aj] > 248, `adaptive sine at ${fA(aj + 0.5)} Hz, byte ${ar[aj]}`);
const c5k = Math.round(400 * Math.log(250) / Math.log(1000)), lit = Array.from({ length: 300 }, (_, i) => ai[i * 400 + c5k]).filter((b, i) => i > 120 && b > 85).length;
ok(lit <= 4, `adaptive click at 5 kHz spans ${lit} rows of 10 ms`);
const ap = spectrogram({ ...ad, i0: 30 }).bytes;
ok(ap.subarray(0, 270 * 400).every((v, i) => v === ai[30 * 400 + i]), 'adaptive: a cached row differs from a fresh one');
