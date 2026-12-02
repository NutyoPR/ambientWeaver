<script lang="ts">
  import { onDestroy } from "svelte";
  import Waveform from "$lib/Waveform.svelte";
  import { api } from "$lib/api";
  import { maxFadeMs } from "$lib/fade-drag";
  import MarkerLadder from "$lib/MarkerLadder.svelte";
  import { anchorOnTop, ownsTime } from "$lib/markers";
  import { meterWidth } from "$lib/meters";
  import { formatTime, parseSeek } from "$lib/time";
  import {
    FADE_CURVES,
    type FadeCurve,
    type MarkerKind,
    type MarkerRelation,
    type MarkerSpec,
    type TrackView,
  } from "$lib/types";

  type Props = {
    track: TrackView;
    /** True while a native file drag hovers this lane. */
    isDropTarget?: boolean;
    isDragging?: boolean;
    /** True while a lane drag hovers this lane: releasing here swaps the two. */
    isMoveTarget?: boolean;
    /** True while this lane is the one being dragged. */
    isMoveSource?: boolean;
    onChange: () => void;
    onError: (message: string) => void;
    onPickFile: (slot: number) => void;
    /** Begin dragging this lane by its grip. */
    onStartMove: (slot: number) => void;
    /** Lanes the window currently shows, for the handover target picker. */
    slots: number[];
  };

  let {
    track,
    isDropTarget = false,
    isDragging = false,
    isMoveTarget = false,
    isMoveSource = false,
    onChange,
    onError,
    onPickFile,
    onStartMove,
    slots,
  }: Props = $props();

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      onChange();
    } catch (err) {
      onError(String(err));
    }
  }

  /** Waveform envelope, fetched once per file: the 100 ms view poll stays small. */
  let peaks = $state<number[] | null>(null);
  const durationMs = $derived(Math.max(0, track.duration_s * 1000));

  $effect(() => {
    // `load_id` changes even when the same path is dropped on its own lane again, which `file`
    // alone cannot tell apart.
    const file = `${track.file ?? ""}#${track.load_id}`;
    if (!track.loaded || !track.file) {
      peaks = null;
      return;
    }
    let stale = false;
    void api
      .trackPeaks(track.slot)
      .then((data) => {
        if (!stale) peaks = data ?? null;
      })
      .catch(() => {
        if (!stale) peaks = null;
      });
    return () => {
      stale = true;
    };
  });

  /**
   * Fade values being edited. Both the sliders and the waveform write here, so the two controls and
   * the drawn dots move together instead of waiting up to 100 ms for the poll.
   */
  let fadeEcho = $state<{ fadeIn: number; fadeOut: number } | null>(null);
  const shownFadeIn = $derived(fadeEcho?.fadeIn ?? track.fade_in_ms);
  const shownFadeOut = $derived(fadeEcho?.fadeOut ?? track.fade_out_ms);

  // Drop the echo once the engine reports the same numbers.
  $effect(() => {
    const echo = fadeEcho;
    if (echo && track.fade_in_ms === echo.fadeIn && track.fade_out_ms === echo.fadeOut) {
      fadeEcho = null;
    }
  });

  /** Typed playhead field: mirrors the poll unless the user is editing it. */
  let seekText = $state("0:00");
  let editingSeek = $state(false);

  $effect(() => {
    const position = track.position_s;
    if (!editingSeek) seekText = formatTime(position);
  });

  function commitSeek(): void {
    const seconds = parseSeek(seekText, track.duration_s);
    if (seconds === null) {
      seekText = formatTime(track.position_s); // unreadable: leave the playhead alone
      return;
    }
    void api
      .setTrackPosition(track.slot, seconds)
      .then(() => onChange())
      .catch((err) => onError(String(err)));
  }

  /** Waveform click or drag: move the playhead without waiting for a round trip to redraw. */
  function seekTo(seconds: number): void {
    seekText = formatTime(seconds);
    void api
      .setTrackPosition(track.slot, seconds)
      .catch((err) => onError(String(err)));
  }

  /** Ghost of a node being dragged in from the ladder, and where it would land. */
  let previewMs = $state<number | null>(null);
  let laneEl = $state<HTMLElement | null>(null);

  /** The ladder dropped a row on the waveform: re-anchor that node there. */
  function placeOnTrack(kind: MarkerKind, ms: number): void {
    const markers = anchorOnTop(track.markers, kind, ms);
    if (markers === track.markers) {
      onError(ownsTime(track.markers, kind)
        ? "that time cannot be read"
        : "only the top node has a time; drag it to the top or set it with THEN/AND");
      return;
    }
    void api
      .setTrackMarkers(track.slot, markers)
      .then(() => onChange())
      .catch((err) => onError(String(err)));
  }

  /**
   * Dragging a marker line on the lane's own graph re-anchors its node.
   *
   * The duck has two lines and the second one is its length, not a position of its own.
   */
  function moveMarker(kind: string, ms: number): void {
    if (kind === "duck-in") {
      const index = track.markers.findIndex((marker) => marker.kind === "Duck");
      if (index < 0) return;
      const markers = track.markers.map((marker, at) =>
        at === index ? { ...marker, len_ms: Math.max(0, ms - track.duck_out_ms) } : marker,
      );
      void api
        .setTrackMarkers(track.slot, markers)
        .then(() => onChange())
        .catch((err) => onError(String(err)));
      return;
    }
    const map: Record<string, MarkerKind> = {
      handover: "Handover",
      muffle: "Muffle",
      thin: "Thin",
      "duck-out": "Duck",
      volume: "Volume",
      pause: "Pause",
      start: "Start",
      wait: "Wait",
    };
    const target = map[kind];
    if (target) placeOnTrack(target, ms);
  }

  /**
   * Fade times from the waveform handles.
   *
   * They are not followed by a refresh: a drag produces a value per pointer move and the poll
   * already brings the settled ones back.
   */
  function setFades(fadeInMs: number, fadeOutMs: number): void {
    fadeEcho = { fadeIn: fadeInMs, fadeOut: fadeOutMs };
    void api
      .setTrackFadeTimes(track.slot, fadeInMs, fadeOutMs)
      .catch((err) => onError(String(err)));
  }

  const curveLabel: Record<FadeCurve, string> = {
    Decibel: "decibel (−60 dB)",
    Exponential: "exponential",
    EqualPower: "equal-power",
    Linear: "linear",
    Custom: "custom (shape knob)",
  };
</script>

<section
  bind:this={laneEl}
  class="lane"
  class:empty={!track.loaded}
  class:silenced={track.silenced}
  class:drop={isDropTarget}
  class:dragging={isDragging}
  class:moveTarget={isMoveTarget}
  class:moveSource={isMoveSource}
  data-slot={track.slot}
>
  <header>
    <button
      class="grip"
      title="drag to swap this lane with another"
      aria-label={`swap lane ${track.slot + 1} with another lane`}
      onpointerdown={(event) => {
        // Keep the press from selecting text; the window takes over the drag from here.
        event.preventDefault();
        onStartMove(track.slot);
      }}>⠿</button
    >
    <strong>TRACK {track.slot + 1}</strong>
    {#if track.loaded}
      <span class="name" title={track.file ?? ""}>
        {track.label ?? "untitled"}
      </span>
      <span class="position">
        <input
          class="seek"
          aria-label="playhead position, min:ss"
          value={seekText}
          onfocus={() => (editingSeek = true)}
          oninput={(event) => (seekText = event.currentTarget.value)}
          onblur={() => {
            editingSeek = false;
            commitSeek();
          }}
          onkeydown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              editingSeek = false;
              seekText = formatTime(track.position_s);
              event.currentTarget.blur();
            }
          }}
        />
        / {formatTime(track.duration_s)}
      </span>
    {:else}
      <span class="hint">empty — drop an audio file here or double-click</span>
    {/if}
  </header>

  {#if track.loaded}
    <Waveform
      {track}
      {peaks}
      fadeInMs={shownFadeIn}
      fadeOutMs={shownFadeOut}
      onFadeChange={setFades}
      onSeek={seekTo}
      onMarker={moveMarker}
      onCommit={onChange}
      {previewMs}
    />
  {/if}


  <MarkerLadder
    {track}
    {slots}
    onChange={onChange}
    onError={onError}
    onPreview={(ms) => (previewMs = ms)}
    onPlace={placeOnTrack}
  />

  <div class="controls">
    <button
      class:on={track.playing}
      aria-label={track.playing ? "pause this track" : "play this track"}
      title={track.playing ? "pause this track" : "play this track"}
      disabled={!track.loaded}
      onclick={() => run(() => api.setTrackPlaying(track.slot, !track.playing))}
    >
      {track.playing ? "⏸" : "▶"}
    </button>

    <label>
      Gain {track.gain_db.toFixed(1)} dB
      <input
        type="range"
        min="-60"
        max="12"
        step="0.5"
        value={track.gain_db}
        disabled={!track.loaded}
        oninput={(event) =>
          run(() => api.setTrackGain(track.slot, Number(event.currentTarget.value)))}
      />
    </label>

    <label>
      Fade in {(shownFadeIn / 1000).toFixed(1)}s
      <input
        type="range"
        min="0"
        max={Math.round(maxFadeMs(durationMs, shownFadeOut))}
        step="100"
        value={shownFadeIn}
        disabled={!track.loaded}
        oninput={(event) => setFades(Number(event.currentTarget.value), shownFadeOut)}
      />
    </label>

    <label>
      Fade out {(shownFadeOut / 1000).toFixed(1)}s
      <input
        type="range"
        min="0"
        max={Math.round(maxFadeMs(durationMs, shownFadeIn))}
        step="100"
        value={shownFadeOut}
        disabled={!track.loaded}
        oninput={(event) => setFades(shownFadeIn, Number(event.currentTarget.value))}
      />
    </label>

    <label>
      Curve
      <select
        value={track.curve}
        disabled={!track.loaded}
        onchange={(event) =>
          run(() => api.setTrackCurve(track.slot, event.currentTarget.value as FadeCurve))}
      >
        {#each FADE_CURVES as curve (curve)}
          <option value={curve}>{curveLabel[curve]}</option>
        {/each}
      </select>
    </label>

    {#if track.curve === "Custom"}
      <label class="shape">
        shape {(track.curve_amount * 100).toFixed(0)}
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={track.curve_amount}
          disabled={!track.loaded}
          oninput={(event) =>
            run(() => api.setTrackCurveAmount(track.slot, Number(event.currentTarget.value)))}
        />
      </label>
    {/if}

    <button
      class:on={track.loop_enabled}
      disabled={!track.loaded}
      onclick={() => run(() => api.setTrackLoop(track.slot, !track.loop_enabled))}
    >
      🔁 Loop
    </button>
    <button
      class:on={track.silenced}
      disabled={!track.loaded}
      onclick={() => run(() => api.setTrackSilenced(track.slot, !track.silenced))}
    >
      🔇 Silence
    </button>
    <button disabled={!track.loaded} onclick={() => run(() => api.restart(track.slot))}>
      ⏮ Restart
    </button>
    {#if track.loaded}
      <button onclick={() => run(() => api.clearTrack(track.slot))}>✕ Clear</button>
    {:else}
      <button onclick={() => onPickFile(track.slot)}>📂 Choose file…</button>
    {/if}

    <div class="meter" title="track level">
      <span style={`width: ${meterWidth(track.meter)}`}></span>
    </div>
  </div>
</section>

<style>
  .lane {
    padding: 0.6rem 0.75rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    transition: border-color 120ms ease, background 120ms ease;
  }

  .lane.empty {
    opacity: 0.6;
  }

  /* The lane being dragged and the lane that would trade places with it: an outline for the source,
     a filled accent for the target, so it is obvious what will happen on release. */
  .lane.moveSource {
    border-style: dashed;
    border-color: var(--accent);
    opacity: 0.75;
  }

  .lane.moveTarget {
    border-color: var(--accent);
    background: var(--panel-raised);
  }

  /* Silence has to be visible at a glance, so the clip, its name and its level drain of colour.
     The controls keep their contrast: they are where the way back is. */
  .lane.silenced {
    border-color: var(--border-dim);
  }

  .lane.silenced .name,
  .lane.silenced .meter span,
  .lane.silenced :global(canvas) {
    filter: grayscale(1);
    opacity: 0.45;
  }

  .lane.dragging {
    border-style: dashed;
    border-color: var(--border-dashed);
    opacity: 1;
  }

  .lane.drop {
    border-color: var(--accent);
    background: var(--panel-raised);
    opacity: 1;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    font-size: 0.78rem;
    letter-spacing: 0.06em;
  }

  /* The lane grip: a quiet handle that only shows on hover, so the header stays a header. */
  .grip {
    margin: -0.2rem 0 0 -0.35rem;
    padding: 0.1rem 0.3rem;
    color: var(--text-faint);
    background: none;
    border: 1px solid transparent;
    border-radius: 4px;
    font-size: 0.95rem;
    line-height: 1;
    cursor: grab;
    touch-action: none;
  }

  .lane:hover .grip {
    color: var(--text-dim);
  }

  .grip:active {
    cursor: grabbing;
  }

  .name {
    color: var(--text);
    letter-spacing: 0;
  }

  .seek {
    width: 3.6rem;
    padding: 0.05rem 0.25rem;
    color: var(--text);
    background: var(--border);
    border: 1px solid var(--border-strong);
    border-radius: 4px;
    font: inherit;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .seek:focus {
    border-color: var(--accent);
    outline: none;
  }

  /* The time field stays out of the way until the lane is under the pointer or has focus, so the
     header reads as one line. It keeps its space, so nothing shifts when it appears. */
  .position {
    opacity: 0;
    transition: opacity 120ms ease;
  }

  .lane:hover .position,
  .lane:focus-within .position {
    opacity: 1;
  }

  .position,
  .hint {
    margin-left: auto;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }


  .controls {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-top: 0.5rem;
    font-size: 0.75rem;
  }

  label {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--text-muted);
  }

  input[type="range"] {
    width: 96px;
    accent-color: var(--accent);
  }

  select {
    padding: 0.15rem 0.3rem;
    color: var(--text);
    background: var(--border);
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    font-size: 0.75rem;
  }

  button {
    cursor: pointer;
    padding: 0.25rem 0.5rem;
    color: var(--text);
    background: var(--border);
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    font-size: 0.75rem;
  }

  button:hover:not(:disabled) {
    border-color: var(--accent);
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  button.on {
    border-color: var(--accent);
    background: var(--accent-bg);
  }

  .meter {
    flex: 1 1 80px;
    height: 6px;
    min-width: 60px;
    background: var(--border);
    border-radius: 3px;
    overflow: hidden;
  }

  .meter span {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, var(--meter-low), var(--meter-mid) 80%, var(--meter-high));
    transition: width 80ms linear;
  }
</style>
