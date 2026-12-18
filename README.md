# Sono

Record or load a signal and browse it as spectrogram, spectrum and waveform — an RTA and
sonogram that runs entirely in the browser. One self-contained HTML file: no install, no
dependencies, no server. [Download `Sono.html`](https://github.com/Ho-Sch1/Sono/releases/latest/download/Sono.html), open it in Safari, Firefox or Chrome.

![Sono: spectrogram, spectrum and overview of a song](screenshot.png)

Made for music analysis and loudspeaker work (knock tests on cabinet walls, rattles and
resonances found with a sweep).

## Features

- Record from the microphone (or open WAV and other audio files), save as 24-bit WAV.
- Spectrogram with frequency left to right, time running down; spectrum and waveform below
  on the same frequency axis; overview of the whole take on the left.
- Click = cursor, drag = range (averaged spectrum), double-click = fit. Trackpad: scroll to
  move, pinch to zoom. Keys: Space play, R record, F fit, Esc.
- FFT length, fixed or adaptive window, 1/3 … 1/24 octave smoothing, pink (+3 dB/oct)
  correction, export of the spectrum as FRD.
- Built-in generator: pink / white noise and log sweep, optionally recorded along (Rec + Gen).

`node check.mjs` checks the DSP against known answers.

## Status

Provided as is. I use it myself and share it in case it is useful to others — there is no
support, and issues may go unanswered.

## License

MIT, see [LICENSE](LICENSE). If you build on Sono, please keep the copyright notice and
mention where it came from — a link back is appreciated.

Holger Schibalsky (Knorke in the DIY audio forum). Developed together with Claude (Anthropic).
