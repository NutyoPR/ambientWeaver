# Roadmap

Not promises — a ranked shortlist, kept so the design thinking does not have to be redone.

## Nodes not built yet

Ranked roughly by how well they fit the current design (per-lane, section-based, atomics only,
nothing allocated in the audio callback):

1. **Stereo width / mono-collapse** — mid/side scale, no filter state. "Crowd behind the players"
   versus "in the room".
2. **Tilt EQ** — one knob from distant/dark to close/bright; the two-way version of muffle and thin.
3. **Slow tremolo / swell** — a periodic gain section, so a static bed breathes.
4. **Delay / echo section** — a per-lane delay line, preallocated with the clip; pairs with muffle
   for tunnels.
5. **Per-lane saturation** — `tanh` drive, level-matched, for fire and crowds.
6. **Reverb send** — the biggest musical win and the biggest change: it needs the first real bus
   (lane → reverb → master), send atomics and buffer budgeting.
7. **Pitch drift (tape wow)** — modulate the playback step. Nearly free, but the linear resampler
   (marked `shortcut:` in the engine) should be replaced first.

## Deliberately out of scope

- **A per-lane gate.** Chatter risk, wants hysteresis, and belongs at a bus.
- **Per-lane look-ahead limiting.** The master stage already soft-knees at 0.8 and bends peaks
  instead of clipping them.

## Platform work

- Windows and macOS builds verified on real hardware (the CI workflow exists; only Linux has been
  exercised).
- Bundles built in a container of the oldest supported distro, so the AppImage stops requiring a
  2024-era webkit (see [`BUILDING.md`](BUILDING.md#glibc-and-the-oldest-base-that-can-build-this)).
