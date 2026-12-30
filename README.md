# VideoEdit

Multi-track desktop video editor for Windows, built with Tauri 2 (Rust) and React + TypeScript.
The layout follows the page model of professional editors: **Media → Edit → (Color) → (Audio) → Deliver**.

## Screenshots

| Edit | Color |
|---|---|
| ![Edit page: library, viewer, inspector and timeline](docs/screenshots/edit.png) | ![Color page: scopes, wheels, curves and looks](docs/screenshots/color.png) |

| Audio | Deliver |
|---|---|
| ![Audio page: timeline, mixer, loudness meter and equaliser](docs/screenshots/audio.png) | ![Deliver page: render settings, output preview and queue](docs/screenshots/deliver.png) |

## Getting the source

The code shared with the sibling app lives in a second repository, which has to sit next to this one:

```sh
git clone https://github.com/krzysztof-zapior/edit-shared.git
git clone https://github.com/krzysztof-zapior/video_edit.git
cd video_edit
npm install
```

## Ready-made builds

The Windows installer and the Linux Flatpak bundle of every version are on the
[Releases](https://github.com/krzysztof-zapior/video_edit/releases) page. Run the installer on Windows,
or on Linux:

```sh
flatpak install --user VideoEdit.flatpak
flatpak run io.github.krzysztof_zapior.video_edit
```

The Flatpak brings its own FFmpeg; on Windows FFmpeg has to be on `PATH` (see Requirements).

## Running without npm

Build once and use the result like any Windows program:

```powershell
npm run tauri build
```

- `src-tauri\target\release\videoedit.exe` — run it directly, or
- `src-tauri\target\release\bundle\nsis\VideoEdit_<version>_x64-setup.exe` — installer with a Start-menu entry.

At run time only FFmpeg/FFprobe on `PATH` and WebView2 (built into Windows 11) are needed; Node, npm and Rust
are only for building.

## Requirements

- Node.js 20+ and npm
- Rust (stable, MSVC toolchain) and Visual Studio Build Tools
- FFmpeg and FFprobe on `PATH` (or set `VIDEOEDIT_FFMPEG` / `VIDEOEDIT_FFPROBE` to their full paths)

## Commands

```sh
npm install
npm run tauri dev      # run the app with hot reload
npm run tauri build    # build an installer (src-tauri/target/release/bundle)
npm test               # timeline logic unit tests (vitest)
npm run typecheck
cd src-tauri && cargo test   # Rust tests, including a real FFmpeg encode
```

## Architecture

| Part | Where | Role |
|---|---|---|
| Project model | `src/model` | Plain JSON (`types.ts`); pure edit operations in `ops.ts` (insert/overwrite, move, trim, split, ripple delete, snapping) |
| State | `src/store/editor.ts` | Zustand store; undo/redo snapshots of tracks + clips; drags collapse into one undo step |
| Compositor | `src/engine/compositor.ts` | Draws one frame at time *t*. **Shared by preview and export**, so the render matches what you see |
| Frame index | `src-tauri/src/video_index.rs`, `src/engine/videoIndex.ts` | FFprobe lists every video packet once (time, offset, size, keyframe, rotation); packets are then read straight from the original file — MP4, MOV and MKV, no copies |
| Frame decoding | `src/engine/frameSource.ts` | Per clip: WebCodecs `VideoDecoder` on the GPU, decoding ahead of the playhead; `frameAt(t)` gives the exact frame; seeks restart from the previous keyframe; 12 frames behind kept as canvas copies (instant step back); reverse playback decodes 1.5 s stretches into small copies |
| Preview | `src/engine/player.ts`, `src/engine/audioScheduler.ts` | Audio is decoded by FFmpeg in 5 s chunks and scheduled sample-accurately in Web Audio; its clock is the master clock and the compositor draws the exact decoded frame for that time. `<video>` elements remain the fallback for files the GPU decoder rejects |
| Export | `src/engine/exporter.ts` | Same frame sources as the preview (a frame is used only once certain), renders each output frame, a shader packs it to yuv420p (BT.709, TV range) and it streams to Rust; RGBA + FFmpeg conversion for sizes not divisible by 8×4 |
| Frame transport | `src-tauri/src/frame_server.rs` | Loopback WebSocket with a per-run token (Tauri IPC is ~70 MB/s, too slow for multi-MB frames) |
| Encoding | `src-tauri/src/export.rs` | FFmpeg reads frames from stdin, encodes (NVENC/QSV/AMF/x264/x265) and mixes audio directly from the source files |
| Media | `src-tauri/src/media.rs` | ffprobe, thumbnails, encoder detection, "optimized media" transcodes for codecs WebView2 can't decode (e.g. ProRes) |
| i18n | `src/i18n` | `i18next`; add a language by dropping `locales/<code>.json` and listing it in `index.ts` |

Speed on the development laptop (RTX 3050): preview frames always match the audio clock (measured: 0 frames off by
more than one frame); export 26–35 fps for 1080p and 1080×1920 (it was 5–10 fps when frames came from seeking
`<video>` elements), with every decoded frame pixel-identical to the old path.

Project files are saved as `.vproj` (JSON). Caches (thumbnails, frame indexes, optimized media) live in
`%LOCALAPPDATA%\io.github.krzysztof_zapior.video_edit`.

## Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Play / pause |
| J / K / L | Shuttle reverse / stop / forward (press J or L again for 2×, 4×, 8×); hold K + J/L to step frames |
| ← / → (Shift: 1 s) | Previous / next frame |
| ↑ / ↓ | Previous / next edit point |
| Home / End | Timeline start / end |
| I / O, Shift+I / Shift+O | Mark in / out, go to in / out |
| Alt+I / Alt+O / Alt+X | Clear in / out / both |
| X | Mark the clip under the playhead |
| A / T / B | Selection / trim edit / blade tool |
| Ctrl+B or Ctrl+K | Split at playhead (selected clips, or all unlocked tracks) |
| Del / Shift+Del | Delete / ripple delete (nothing selected: the In–Out range on all tracks) |
| Y / Shift+Y | Select everything after / before the playhead |
| Ctrl+X / C / V | Cut / copy / paste at playhead |
| , / . (Shift: 5 frames) | Nudge selection one frame left / right |
| D | Enable / disable selected clips |
| Ctrl+D | Duplicate the selection right after itself |
| M | Add a note at the playhead (on the clip there, or a timeline marker) |
| F2 / double-click | Clip name, colour and notes |
| Hold Alt | Peek at notes above clips |
| Space over a pool item | Audition it without touching the timeline |
| Ctrl+Alt+L | Link / unlink selected clips |
| F9 / F10 | Insert / overwrite the selected pool clip at the playhead |
| F11 | Replace the clip under the playhead with the selected pool clip (keeps place, length, look) |
| F12 / Shift+F12 | Place on top (first free track above) / append at the end |
| N | Toggle snapping |
| Ctrl+wheel, + / −, Shift+Z | Zoom timeline / zoom to fit |
| Ctrl+Z, Ctrl+Shift+Z | Undo / redo |
| Ctrl+Alt+G | Save the frame at the playhead as PNG / JPG |
| Shift+R | Freeze frame at the playhead (2 s, pushing the rest along) |
| P / Esc | Full-screen viewer on / off |
| Ctrl+N / O / S / Shift+S / I | New / open / save / save as / import |

### Timeline tools

- **Push aside** (timeline bar, on by default): placed, pasted or moved clips split the clip their start
  lands in and push it, everything joined to it and linked partners later on that track; off = overwrite.
  The chain button on a track header makes that track move along too.
- **Selection (A):** drag to move (dropping overwrites, or pushes aside), drag edges to trim, drag on empty space for a marquee selection.
- **Trim edit (T):** drag an edge to *ripple* (later clips follow), grab exactly on a cut between two clips to *roll*
  the edit point, drag the middle of a clip to *slip* its source.
- **Blade (B):** click to cut.
- Alt+click or Alt+drag acts on one clip of a linked video/audio pair.
- Ctrl while dropping from the Media Pool performs an insert edit (everything after the drop point moves right).
- Right-click clips or empty track space for more actions (copy/paste, link, disable, delete gap…).

### Animation

- **Keyframes:** every Transform property (zoom, position, rotation, opacity) and audio volume has a ◆ button in
  the Inspector. Once a property has keyframes, changing it at the playhead adds or updates a keyframe; ‹ › jump
  between them, and *Interpolation* sets the easing (linear, ease in/out, hold). Keyframes are stored in source
  time, so trimming or splitting a clip keeps them on the same frames of footage. Yellow diamonds on a clip jump the
  playhead to that keyframe.
- **Fades:** drag the small white handles in a clip's top corners, or set *Fade in/out* in the Inspector. On video
  tracks they fade opacity; on audio tracks volume, with an equal-power curve.
- **Clip motion:** slide in/out from any side, or zoom in/out; measured from the clip edges, so they follow trims.
- **Ken Burns:** zoom/pan presets stretched over the whole clip (re-stretched on trim), editable start/end pose and
  easing. Set *Scaling → Fill* to crop photos to the frame first.
- **Viewer:** with a video clip selected, drag its box to move (Shift: one axis) or a corner to scale.

All of this is evaluated by one module (`src/model/animation.ts`) for preview and export; animated audio is
exported through an FFmpeg `volume` expression that is unit-tested against the preview curve.

### Format, transitions and titles

- **Format** (viewer header): 16:9, 16:9 4K, 9:16 vertical (Shorts/Reels/TikTok), 1:1, 4:5. The timeline, the
  preview and the render all follow it. Switching to a vertical/square shape offers to make existing clips *fill*
  the frame, and new clips fill it by default.
- **Transitions** (Library → Transitions): drag onto a cut, double-click, or press Ctrl+T at the cut nearest the
  playhead. 15 GPU transitions (dissolve, dips, wipes, push, slide, zoom, circle, clock, blur, pixelate). Linked
  audio gets a constant-power crossfade. Edit or remove them in the Inspector or by right-clicking the block.
- **Titles** (Library → Titles): title, lower third, subtitle, Shorts caption, typewriter, rolling credits. The
  Inspector sets text, font, size, weight, italic, alignment, centring in frame, colour + opacity, outline, shadow,
  background box (or none), spacing, and in/out animations (fade, typewriter, letter by letter, word by word, lines,
  blur, pop). Titles also take every Transform/Fade/Intro/Ken Burns option of other clips.
- **Text+** (Library → Titles → Text+, or *Convert to Text+* on any title): the Inspector's text
  field shows each letter's look as you type. Its bar (installed typefaces, size in px, B/I/U, colour,
  clear) styles the selection, or the letters typed next; Ctrl+B/I/U toggle as in a word processor. Add a **glow** (colour, radius,
  strength) that can start after the text appears, build up gradually and pulse.

### Shapes and freehand drawing

- **Shapes** (Library → Shapes): frame, circle, underline, highlighter, arrow, curved arrow, rectangular and round
  spotlight (everything outside a soft-edged window dimmed). They draw themselves on along their outline (from the
  start, the end or the middle), and erase or fade out. Drag the box in the viewer to move, corners resize
  (Shift: proportions), the knob rotates; lines and arrows flip horizontally / vertically and bow with *Curve*.
- **Draw over the whole clip** (`stretch`, on for new shapes): drawing on lasts the clip up to its exit; off,
  the shape is drawn in `animDuration` and then stays, free to be animated with Transform keyframes.
- **Area (polygon)** (Shapes → Area, drawn over the viewer as in slideEdit): corners as fractions of the box
  (`points`), straight or smooth (Catmull-Rom through the corners); outline drawn on in corner order, fill coming in
  as it closes. The engine (`areaPoints`) is the same as slideEdit's, plus flips.
- **Freehand drawing** (*✎ Draw* above the viewer, or Shapes → Freehand drawing): playback stops and you draw
  over the frame with a **pen** (even line), **pencil** (thinner when fast, follows tablet pen pressure) or
  **marker** (wide, translucent), in any colour, opacity and width, optionally with an **arrow head**. Several
  strokes make one drawing; Ctrl+Z undoes a stroke, Enter places it at the playhead on a free track above V1,
  Esc cancels.
- The drawing keeps the recorded movement (x, y, time and pen pressure per point, relative to its box) and plays
  back **as drawn** – your pace and pauses, with breaks between strokes shortened to 0.35 s – or at an **even**
  pace along its length. *Drawing time* stretches the whole playback, *Smoothing* evens out hand jitter (moving
  average plus corner cutting, applied at render time so it can be changed later), and the box corners resize it.
- An arrow head sits on the end of the last stroke; the line stops 65 % of the head length short of the end
  (never more than half the stroke), so it never covers the sharp tip. The same rule applies to arrow shapes.
- Strokes are drawn opaque on a layer that is then laid on with the colour's opacity, so overlapping parts of a
  translucent marker don't get darker. Code: `src/engine/sketch.ts` (render), `src/model/shapes.ts` (clip),
  `src/components/SketchOverlay.tsx` (drawing).

### Import from VideoPad

**Open project** (Ctrl+O) also accepts VideoPad `.vpj` files and turns them into a new, unsaved VideoEdit
project: output size and frame rate, tracks (volume, pan, mute), clip placement and trims, captions (as Text+
when they mix colours or sizes, with background/outline/shadow), transitions (as dissolves) and fades, clip
volumes, fade points and amplify, fade-ins, pan & zoom (as Ken Burns) and scale/rotation. Captions are
sized to fit the frame; top/bottom ones sit in the title-safe area, a box with opacity 0 is left off. Missing
source files show as offline. Crop, flip, shift, colour effects, speed changes and counter titles are not
carried over. Nothing is ever written back to the `.vpj`.

### Deliver

Presets for YouTube 4K/1080p, Shorts/Reels/TikTok (1080×1920, warns over 3 minutes), Instagram 4:5 and square;
any landscape/portrait/square resolution; quality levels including *Maximum* or a target bitrate; H.264/HEVC on
NVENC, Quick Sync, AMF or x264/x265. Rendering to a shape different from the timeline reframes it (fit, fill with a
crop position, or fit over a blurred copy); the Edit viewer's *Output* switch previews exactly that frame.

Rendering runs on a WebGL2 compositor shared with the preview; frames are read back asynchronously through pixel
buffers and streamed to FFmpeg.

### Notes and labels

- **Clip names and colours:** a clip's timeline name is independent of its file (`sound123123.mp3` can read
  *about the compass*); the file name stays in the tooltip and Inspector. Eight label colours tint clips.
- **Notes (M):** a vertical line with a title above the clip, at a moment or over a span (in/out marks set the
  span). Notes are stored in source time, so they move, trim and split with the footage. The *Notes* toggle shows
  them permanently; holding Alt shows them briefly. Timeline markers (M with no clip under the playhead) sit on
  the ruler.
- **Notes in files:** on the Media page, describe a file, tag it, colour it and place notes at the source
  player's position; those notes appear on every clip that uses that moment.
- **Library → Notes:** every note with search (accent-insensitive) across titles, texts, clip/file names,
  descriptions and tags; click to jump, double-click to edit.
- Audio files show their waveform in the library and on timeline clips.

### Color page

- **Primaries:** Lift (shadows), Gamma (midtones), Gain (highlights) and Offset wheels; drag the puck towards a
  colour (Shift for fine moves), set the master level below each wheel, double-click to reset.
- **Adjustments:** exposure, contrast with pivot, saturation, temperature and tint.
- **Curves:** master (Y) and R/G/B with monotone interpolation (no overshoot).
- **LUTs:** load any 3D `.cube` file (camera log-to-Rec.709 or a creative look) with a strength slider.
- **Scopes** of the graded frame: waveform, RGB parade, vectorscope (with 75 % targets and skin-tone line),
  histogram.
- Compare graded / before-after split / original; copy and paste grades, apply a grade to all clips of the same
  file, reset.

Grades run in the WebGL layer shader, so the preview and the render are identical. The order is exposure → white
balance → lift/gain → gamma → offset → contrast → saturation → curves → LUT; `applyGrade` in
`src/model/grade.ts` is the CPU reference the shader follows.

### Audio page

- **Mixer:** a channel per audio track with live L/R peak meters (with hold), fader (double-click: 0 dB), pan
  (double-click: centre), mute and solo, plus a master channel.
- **Per-track processing:** high-pass, low shelf, mid bell and high shelf EQ with a live response curve, and a
  compressor with gain-reduction meter.
- **Normalize** (clip context menu or Inspector): sets clip gain so the loudest peak reaches -1 dBFS.
- Track rows can be resized by dragging the bottom edge of their header.
- **On the Edit page** too: the right panel has *Inspector | Mixer* tabs, and an audio clip's Inspector shows
  its volume, **pan**, fades and its track's volume, pan, mute and solo.
- Preview audio is decoded by FFmpeg ahead of the playhead (5 s chunks) and scheduled sample-accurately, so
  clips join without gaps; the picture follows the audio clock. Clip edges get 4–5 ms fades (preview and
  export) so cuts do not click.

Preview runs through Web Audio (clip gain → track bus → master); the export builds the same chain in FFmpeg
(`highpass`/`lowshelf`/`equalizer`/`highshelf` with matching RBJ shapes, `acompressor`, a `pan` matrix equal to
StereoPannerNode). A unit test checks the FFmpeg EQ against the Web Audio filter maths.

### Remove silence, noise reduction, ducking

All three work from per-file loudness readings: `audio_levels` decodes a file once (mono, 16 kHz) and
returns the RMS level of every 20 ms (`src/engine/levels.ts` keeps them for the session). From those,
`src/model/speech.ts` finds the background level, a threshold a third of the way from background to voice,
quiet stretches and speech.

- **Remove silence…** (clip context menu, audio Inspector): pauses of at least *Shortest pause* below the
  threshold, less *Keep next to words* on the speech side, rounded inwards to whole frames. *Cut and close up*
  splits the clip and its linked partners at both ends of each pause (pairs stay linked), removes the middle and
  closes up those tracks (plus tracks set to move together); *Only split* just cuts. With several clips
  selected a stretch is cut only where every one of them is quiet. One undo step (`src/model/silence.ts`).
- **Noise reduction** (per clip: light / medium / strong): `highpass=f=70,afftdn=nr=10|18|28:nf=<background+10>`.
  The noise floor is fixed, not tracked, so stretches filtered separately are identical: the preview decodes
  each 5 s chunk through the filter with a 1 s pre-roll that is then dropped, and the render does the same per
  clip, so they match sample for sample (the high-pass leaves a difference below -85 dB). Measured on a test
  voice with white noise: pauses -50 → -78 dB (strong), speech unchanged.
- **Ducking** (per track: depth, and under every other / one chosen audio track): speech on the voice tracks,
  joined across pauses shorter than 0.8 s, gives trapezoid dips (0.2 s lead-in, 0.6 s recovery). The preview
  multiplies the track's level by it each frame; the render adds the same curve to the clip's FFmpeg volume
  expression (`src/model/duck.ts`, unit-tested against each other). Long filter graphs are passed to FFmpeg
  through `-filter_complex_script`.
- **Speed and pitch:** clips at another speed are decoded for the preview already stretched with `atempo`
  (as in the render), so the pitch stays; stretched chunks don't line up sample for sample, so neighbours
  overlap by 15 ms and cross-fade.
- **Pitch** (per clip, ±12 semitones, optional *keep voice character*): the length stays. Preview and render use
  the same stretch: FFmpeg's `rubberband` filter (tempo and pitch in one, `formant=preserved` when asked), or,
  where FFmpeg lacks it, `asetrate` + `atempo` (formants then always move).

### Freeze frame, reverse, speed ramps

`src/model/retime.ts`. Where a clip's frame comes from is `clipSourceAt(clip, t)` (the compositor's
`sourceTime`), so the preview, the render, the frame decoders and still frames all follow it.

- **Freeze frame** (Shift+R): a copy of the clip with `hold` (the source second shown) inserted at the playhead
  with the Insert placement: the clip and its linked sound split there and move later; other tracks stay.
- **Reverse**: `reverse_media` renders the clip's stretch backwards into the cache (`reversed`), in one-second
  pieces (FFmpeg's `reverse`/`areverse` buffer a whole input), sound as PCM until the final join, pieces joined
  last to first; the clip and its linked partners switch to the copy, same length on the timeline.
- **Speed ramps**: presets of speed points over the clip (speed up, slow down, slow-mo / fast in the middle,
  fast–slow–fast). The clip's `speed` holds the ramp's average, so its length, trims and source span work as
  for a constant speed; `clipSourceAt` integrates the profile, scaled to that average. Linked sound is switched
  off (`rampMuted`) because it can't follow.

### Effects and full-screen viewer

- **Effects** (Library → Effects, dropped on a clip): moments that start where they are dropped (stored in clip
  time, like keyframes) – punch-in (zoom in and hold, or bounce), camera shake (deterministic wobble dying away),
  flash – and looks over the whole clip – vignette, film grain (eight fixed noise frames picked by time, so every
  render is the same), blur (the clip drawn alone, blurred, then laid on). `src/model/effects.ts` has the maths,
  the compositor draws them, so preview and render match.
- **Full screen** (P, or the button above the viewer): the viewer fills the screen with the picture alone (the
  docked one makes the app window full screen; an undocked one fills its window). P, Esc or double-click leaves.

### Crop and censor

- **Crop** (Transform): fractions cut from each shown edge; the layer shader keeps only that part of the
  texture (one-pixel soft edge), the edges turned with phone footage stored sideways (`cropRect`).
- **Censor shapes** (Blur region / Pixelate region): when one is on screen the layers are drawn into a texture
  first; at the censor the frame so far is copied small and blurred (or into blocks), then drawn back only
  inside its rect/ellipse window with a soft edge (`REGION` shader). Its box moves, scales, rotates and
  keyframes like any shape.

### Voiceover

**Record** above the timeline (or R) records the microphone onto the active audio track from the playhead while the
project plays: count-in, live waveform, R / Space / Esc to end. A take never covers existing clips (it moves to a free
or new track) and may run past the end of the project. Files are 24-bit WAV in `recordings` next to the project.

- `src-tauri/src/recorder.rs` captures through PulseAudio / PipeWire (libpulse, opened at run time) or WASAPI (`cpal`)
  and cleans the sound with RNNoise (`nnnoiseless`), the default noise suppression of OBS, with its delay taken out.
- The file is lined up by the capture time of its first sample against the playback clock (`src/engine/recorder.ts`).
  Self-test: `"uiOnly": "edit", "record": { "at": 3, "seconds": 8, "device": "…" }` reports where the take landed.

### Save frame

The camera icon under the viewer (Ctrl+Alt+G) renders the frame at the playhead at full size with the export's
compositor and exact frame decoding (`src/engine/still.ts`) and saves it as PNG or JPEG.

### Render queue, presets, mono

- Add jobs with **+** on a preset card or **Add to queue**, then **Render queue**: e.g. YouTube 1080p and Shorts in one
  go (file names get the preset as a suffix). Jobs render one after another from the current timeline.
- **Save current settings as preset** keeps your own presets (stored per computer).
- Audio **Channels**: stereo, *mono on both channels* (the same mix left and right) or a single mono channel.

### Help

F1 (or **?** in the top bar) opens tutorials, how-tos (linking/unlinking audio, tracks, titles, animation, notes,
colour, audio, export), a large-project/performance guide and the full keyboard reference, in English and Polish.
It opens automatically on first run.

### Text wrapping

Titles and Text+ have a **Wrap text** switch with a box width (% of the frame); lines break at spaces
and Text+ styling stays on its letters. Pasted text is wrapped from the start.

**Rolling credits (scroll up)** moves a title from fully below the frame to fully above it at one even
speed over the whole clip, so lengthening the clip just slows the roll.

### Paste from the clipboard

Ctrl+V with an image or text in the Windows clipboard puts it at the playhead on the **active track**
(the one clicked last; its header is highlighted). Text becomes a simple title, wrapped (90 % of the frame) and fitted to the
frame. Images are saved to a `pasted` folder next to the project (or the app data folder while the
project is unsaved) and imported like any other file. Clips copied in the timeline still paste as before.

### Recent projects

The arrow next to **Open project** (or Ctrl+Shift+O) lists the last 12 projects opened or saved as `.vproj`,
newest first, with their folder and time; missing files are marked and can be removed. An imported VideoPad
project joins the list once it has been saved in our format (Ctrl+S).

### Autosave

Every 60 s by default (Settings → Autosave), unsaved work is copied to
`%APPDATA%\io.github.krzysztof_zapior.video_edit\autosave\recovery.json`. The copy is removed when the project is saved, opened,
replaced or closed on purpose; if VideoEdit crashes, it offers to restore it on the next start. Your `.vproj`
file is only ever written by an explicit save.

## Development self-test

In dev builds, setting `VIDEOEDIT_SELFTEST` to a JSON file runs an end-to-end check on startup
(import → timeline → export → probe) and writes `<file>.report.txt`:

```json
{ "files": ["C:\\media\\clip.mp4", "C:\\media\\music.mp3"], "output": "C:\\out.mp4", "encoder": "h264_nvenc" }
```

Add `"uiOnly": "edit"` to stop after building the timeline and keep the window open, `"vpj": "C:\\project.vpj"` to
import a VideoPad project instead of `files`, or
`"range": { "from": 3, "to": 6.5 }` to render only part of the timeline. Measurement options: `"playheadAt"` + `"playFor"`
(silent playback with audio/video timing statistics), `"webcodecs": true` (decoder probe: playback, seeks, stepping
back, reverse), `"legacyVideo"` / `"legacyReadback"` (export the old way, for comparison). Self-test runs keep their
own autosave folder.

## Roadmap

1. ✅ Foundation: pages, media pool, multi-track timeline, preview, MP4 export
2. ✅ Editing: ripple/roll/slip trims, insert edits, J/K/L, in/out range render, clipboard, autosave + recovery
3. ✅ Animation: keyframes, fades (video + audio), Ken Burns, intro/outro motion, viewer transform box
4. ✅ WebGL compositor, 15 transitions, animated titles, output formats/presets (Shorts), reframing
5. ✅ Notes: clip names/colours, notes on clips and files, timeline markers, searchable notes panel, waveforms
6. ✅ Color page: wheels, adjustments, curves, .cube LUTs, scopes, before/after, copy/paste grades
7. ✅ Audio page: mixer, meters, pan, solo, EQ, compressor, normalize, waveforms, resizable tracks
8. ✅ Deliver: render queue, custom presets, mono export; in-app help and tutorials
9. ✅ Frame-accurate engine: WebCodecs decoding from a packet index (no copies), exact frames by the audio clock,
   instant step back, smooth reverse, phone rotation, sample-accurate gapless audio; export 3–7× faster with GPU
   yuv420p conversion
10. ✅ Shorts tuning and three-point editing: push-aside placement and move-together tracks, F9–F12 edits,
    new track by dragging past the edge, clip speed, Text+ editor with font list and Ctrl+B/I/U, rolling credits,
    safe zones, loudness normalisation and LUFS meter, viewer rotation knob, Ken Burns with a turn, animated
    annotation shapes (frames, arrows, highlighter, spotlight), undockable viewer, freehand drawings (pen,
    pencil, marker) that play back the way they were drawn
11. ✅ Voiceover: microphone straight onto a track, with count-in and RNNoise noise suppression

### Planned

In this order:

1. **A real Short with the new features** – noise reduction, pitch, tablet-pen drawing, speed ramps and effects
   were verified by measurement only; real use comes before more features.
2. **SRT import / export**: subtitles made elsewhere (e.g. YouTube) become titles on the timeline.
3. **Motion tracking** for the blur / pixelate censor (follow a face).

Later: chroma key and blend modes, adjustment layer, stabilisation (FFmpeg vidstab), nested timelines and
several sequences, saved title / animation styles, auto-reframe 16:9 → 9:16, multicam, scene-cut detection,
sync by sound.

- **Linux build**: WebKitGTK instead of WebView2 – check WebCodecs there (fallback: `<video>` + GStreamer),
  replace hard-coded `\` in paths, list fonts with `fc-list`, VAAPI encoders for Intel/AMD, `with_related_view`
  for the undocked viewer window; build and test on the user's distribution.

## License

[MIT](LICENSE) © 2026 Krzysztof Zapior
