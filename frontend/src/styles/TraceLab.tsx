import { useEffect, useMemo, useRef, useState } from "react";
import type {
  TraceLap,
  TraceRecording,
  TraceSample,
} from "../lib/telemetry/traceReader";
import type { TraceMessage } from "../lib/telemetry/trace.worker";
import { TRACE_STEPS } from "../lib/telemetry/traceReader";
import "../styles/trace-lab.css";

const A = "#b49aff",
  B = "#f4f4f5";
type Channel = "speed" | "throttle" | "brake" | "gear" | "rpm" | "delta";
type Plot = { key: Channel; label: string; unit: string };
const COLORS: Record<Channel, string> = {
  speed: "#60cde8",
  throttle: "#63d99a",
  brake: "#f16b72",
  gear: "#d4d4d8",
  rpm: "#f0be68",
  delta: "#b49aff",
};
const PLOTS: Plot[] = [
  { key: "speed", label: "SPEED", unit: "km/h" },
  { key: "throttle", label: "THROTTLE", unit: "%" },
  { key: "brake", label: "BRAKE", unit: "%" },
  { key: "gear", label: "GEAR", unit: "" },
  { key: "rpm", label: "RPM", unit: "rpm" },
  { key: "delta", label: "TIME DELTA · B − A", unit: "s" },
];
function lapTime(t: number) {
  const ms = Math.round(t * 1000);
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}
function format(v: number | null, key: Channel) {
  if (v === null || !Number.isFinite(v)) return "—";
  if (key === "throttle" || key === "brake") return Math.round(v * 100) + "%";
  if (key === "delta") return (v > 0 ? "+" : "") + v.toFixed(3) + " s";
  if (key === "speed") return v.toFixed(1) + " km/h";
  if (key === "rpm") return Math.round(v).toLocaleString() + " rpm";
  return v === -1 ? "R" : v === 0 ? "N" : String(Math.round(v));
}
function value(
  lap: TraceLap | undefined,
  i: number,
  key: Channel,
  ref?: TraceLap,
): number | null {
  if (!lap) return null;
  if (key === "delta")
    return ref ? lap.samples[i].time - ref.samples[i].time : null;
  return lap.samples[i][key];
}
function useCanvas(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    };
    resize();
    const obs = new ResizeObserver(resize);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || size.w < 40 || size.h < 40) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const pw = Math.round(size.w * dpr),
      ph = Math.round(size.h * dpr);
    if (el.width !== pw || el.height !== ph) {
      el.width = pw;
      el.height = ph;
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    draw(ctx, size.w, size.h);
  }, [draw, size]);
  return ref;
}
function pathPoint(s: TraceSample, origin: TraceSample) {
  if (
    s.lat === null ||
    s.lon === null ||
    origin.lat === null ||
    origin.lon === null
  )
    return null;
  // Local equirectangular projection, equal distances are equal pixels.
  const dx =
    (((s.lon - origin.lon + 540) % 360) - 180) *
    Math.cos((origin.lat * Math.PI) / 180) *
    111320;
  const dy = (s.lat - origin.lat) * 111320;
  return { x: dx, y: dy };
}
function TrackMap({
  a,
  b,
  index,
  onIndex,
}: {
  a: TraceLap;
  b?: TraceLap;
  index: number;
  onIndex: (i: number) => void;
}) {
  const origin = a.samples.find((s) => s.lat !== null && s.lon !== null);
  const paths = useMemo(() => {
    if (!origin) return null;
    const first = a.samples.map((s) => pathPoint(s, origin));
    const second = b?.samples.map((s) => pathPoint(s, origin));
    const coords = first.filter(
      (p): p is { x: number; y: number } => p !== null,
    );
    if (coords.length < TRACE_STEPS * 0.95) return null;
    const xs = coords.map((p) => p.x),
      ys = coords.map((p) => p.y);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    if (
      Math.max(maxX - minX, maxY - minY) < 10 ||
      Math.max(maxX - minX, maxY - minY) > 50000
    )
      return null;
    return { first, second, minX, maxX, minY, maxY };
  }, [a, b, origin]);
  const lastProject = useRef<
    ((x: number, y: number) => { x: number; y: number }) | null
  >(null);
  const canvas = useCanvas((ctx, w, h) => {
    if (!paths) {
      ctx.fillStyle = "#a8a5b2";
      ctx.font = "13px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("No usable GPS outline in this lap", w / 2, h / 2);
      lastProject.current = null;
      return;
    }
    const { first, second, minX, maxX, minY, maxY } = paths;
    const pad = 36,
      scale = Math.min(
        (w - pad * 2) / Math.max(1, maxX - minX),
        (h - pad * 2) / Math.max(1, maxY - minY),
      );
    const project = (x: number, y: number) => ({
      x: w / 2 + (x - (minX + maxX) / 2) * scale,
      y: h / 2 - (y - (minY + maxY) / 2) * scale,
    });
    lastProject.current = project;
    const line = (coords: typeof first, color: string, width: number) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      let active = false;
      for (const p of coords) {
        if (!p) {
          active = false;
          continue;
        }
        const q = project(p.x, p.y);
        if (active) ctx.lineTo(q.x, q.y);
        else ctx.moveTo(q.x, q.y);
        active = true;
      }
      ctx.stroke();
    };
    // Outline, neutral road surface and distance-progress ribbon.
    line(first, "#55565f", 15);
    line(first, "#232429", 11);
    line(first, "#8b8c95", 1);
    if (second) {
      ctx.globalAlpha = 0.8;
      ctx.setLineDash([4, 5]);
      line(second, B, 1.5);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    line(first.slice(0, index + 1), A, 4);
    const start = first[0],
      next = first.find(
        (p, i) =>
          i > 0 && p && start && Math.hypot(p.x - start.x, p.y - start.y) > 1,
      );
    if (start && next) {
      const p = project(start.x, start.y),
        q = project(next.x, next.y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (row + col) % 2 ? "#17171b" : "#fff";
          ctx.fillRect(col * 3 - 3, row * 3 - 6, 3, 3);
        }
      ctx.restore();
      ctx.font = "bold 10px system-ui";
      ctx.fillStyle = "#f5f5f5";
      ctx.textAlign = "center";
      ctx.fillText("S/F", p.x, p.y - 14);
    }
    const dots = [
      { p: second?.[index], color: B, lap: "B" },
      { p: first[index], color: A, lap: "A" },
    ];
    for (const { p, color, lap } of dots) {
      if (!p) continue;
      const q = project(p.x, p.y);
      const other = lap === "B" ? first[index] : second?.[index];
      if (lap === "B" && other) {
        const o = project(other.x, other.y);
        if (Math.hypot(o.x - q.x, o.y - q.y) < 17) {
          ctx.beginPath();
          ctx.arc(q.x, q.y, 12, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          continue;
        }
      }
      ctx.beginPath();
      ctx.arc(q.x, q.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = "#101012";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = "bold 9px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText(lap, q.x, q.y + 0.5);
    }
  });
  return (
    <div className="tcs-trace-map">
      <div className="tcs-trace-map-head">
        <strong>CIRCUIT VIEW</strong>
        <span>↑ N</span>
      </div>
      <canvas
        ref={canvas}
        aria-label="Recorded GPS route; click near the route to inspect lap progress"
        onPointerDown={(e) => {
          const el = canvas.current,
            project = lastProject.current;
          if (!el || !paths || !project) return;
          const r = el.getBoundingClientRect();
          let best = Infinity,
            bestI = index;
          paths.first.forEach((p, i) => {
            if (!p) return;
            const q = project(p.x, p.y),
              d =
                (q.x - e.clientX + r.left) ** 2 +
                (q.y - e.clientY + r.top) ** 2;
            if (d < best) {
              best = d;
              bestI = i;
            }
          });
          if (best < 1600) onIndex(bestI);
        }}
      />
      <div className="tcs-trace-map-caption">
        {paths
          ? "Recorded GPS · purple = completed distance · click route to inspect"
          : "GPS position unavailable · use distance cursor below"}
      </div>
    </div>
  );
}
function TracePlot({
  plot,
  a,
  b,
  index,
  onIndex,
}: {
  plot: Plot;
  a: TraceLap;
  b?: TraceLap;
  index: number;
  onIndex: (i: number) => void;
}) {
  const lines = useMemo(() => {
    if (plot.key === "delta")
      return b
        ? [
            {
              color: COLORS.delta,
              comparison: false,
              values: b.samples.map((_, i) => value(b, i, plot.key, a)),
            },
          ]
        : [];
    return [b, a].flatMap((l, i) =>
      l
        ? [
            {
              color: COLORS[plot.key],
              comparison: i === 0,
              values: l.samples.map((_, j) => value(l, j, plot.key)),
            },
          ]
        : [],
    );
  }, [a, b, plot.key]);
  const range = useMemo(() => {
    const vs = lines.flatMap((l) =>
      l.values.filter((v): v is number => v !== null && Number.isFinite(v)),
    );
    if (!vs.length) return null;
    if (plot.key === "brake" || plot.key === "throttle")
      return { min: 0, max: 1 };
    if (plot.key === "gear")
      return { min: Math.min(-1, ...vs), max: Math.max(1, ...vs) };
    if (plot.key === "delta") {
      const max = Math.max(0.05, ...vs.map(Math.abs));
      return { min: -max, max };
    }
    const min = Math.min(...vs),
      max = Math.max(...vs),
      pad = Math.max(1, (max - min) * 0.06);
    return { min: Math.max(0, min - pad), max: max + pad };
  }, [lines, plot.key]);
  const left = 54,
    right = 20;
  const canvas = useCanvas((ctx, w, h) => {
    if (!range) {
      ctx.fillStyle = "#9d98a9";
      ctx.textAlign = "center";
      ctx.font = "12px system-ui";
      ctx.fillText(
        plot.key === "delta"
          ? "Select lap B to show time delta"
          : "Channel unavailable",
        w / 2,
        h / 2,
      );
      return;
    }
    const top = 10,
      bottom = 22,
      pw = w - left - right,
      ph = h - top - bottom;
    const x = (i: number) => left + (i / TRACE_STEPS) * pw,
      y = (v: number) => top + ((range.max - v) / (range.max - range.min)) * ph;
    ctx.font = "10px system-ui";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let i = 0; i <= 2; i++) {
      const val = range.min + ((range.max - range.min) * i) / 2,
        yy = y(val);
      ctx.beginPath();
      ctx.strokeStyle = "#2c2d32";
      ctx.moveTo(left, yy);
      ctx.lineTo(w - right, yy);
      ctx.stroke();
      ctx.fillStyle = "#a8a5b2";
      ctx.fillText(
        plot.key === "brake" || plot.key === "throttle"
          ? Math.round(val * 100) + "%"
          : plot.key === "delta"
            ? val.toFixed(2)
            : Math.round(val).toString(),
        left - 7,
        yy,
      );
    }
    ctx.textAlign = "center";
    for (let i = 0; i <= 4; i++) {
      const xx = x((i * TRACE_STEPS) / 4);
      ctx.strokeStyle = "#25262b";
      ctx.beginPath();
      ctx.moveTo(xx, top);
      ctx.lineTo(xx, h - bottom);
      ctx.stroke();
      ctx.fillStyle = "#9c99a5";
      ctx.fillText(i * 25 + "%", xx, h - 9);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 1, top - 1, pw + 2, ph + 2);
    ctx.clip();
    for (const line of lines) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.comparison ? 1.6 : 2;
      ctx.globalAlpha = line.comparison ? 0.62 : 1;
      ctx.setLineDash(line.comparison ? [5, 4] : []);
      ctx.beginPath();
      let prev: number | null = null;
      line.values.forEach((v, i) => {
        if (v === null) {
          prev = null;
          return;
        }
        if (prev === null) ctx.moveTo(x(i), y(v));
        else {
          if (plot.key === "gear") ctx.lineTo(x(i), y(prev));
          ctx.lineTo(x(i), y(v));
        }
        prev = v;
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const v = line.values[index];
      if (v !== null) {
        ctx.fillStyle = line.comparison ? "#151518" : line.color;
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x(index), y(v), line.comparison ? 4 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.strokeStyle = "#d4d0e2";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x(index), top);
    ctx.lineTo(x(index), h - bottom);
    ctx.stroke();
    ctx.restore();
  });
  const move = (clientX: number) => {
    const el = canvas.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    onIndex(
      Math.max(
        0,
        Math.min(
          TRACE_STEPS,
          Math.round(
            ((clientX - r.left - left) / Math.max(1, r.width - left - right)) *
              TRACE_STEPS,
          ),
        ),
      ),
    );
  };
  const va = value(a, index, plot.key),
    vb = value(b, index, plot.key, a);
  return (
    <div className="tcs-trace-plot">
      <div className="tcs-trace-plot-head">
        <h4 style={{ color: COLORS[plot.key] }}>
          <i style={{ background: COLORS[plot.key] }} />
          {plot.label}
          <small>{plot.unit}</small>
        </h4>
        <div>
          {plot.key === "delta" ? (
            <span style={{ color: COLORS.delta }}>{format(vb, plot.key)}</span>
          ) : (
            <>
              <span style={{ color: COLORS[plot.key] }}>
                <i className="tcs-trace-solid" /> A {format(va, plot.key)}
              </span>
              {b && (
                <span style={{ color: COLORS[plot.key] }}>
                  <i className="tcs-trace-dashed" /> B {format(vb, plot.key)}
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label={plot.label + " by lap progress. Use arrow keys to inspect."}
        onPointerDown={(e) => move(e.clientX)}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") move(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            onIndex(
              Math.max(
                0,
                Math.min(TRACE_STEPS, index + (e.key === "ArrowLeft" ? -5 : 5)),
              ),
            );
          }
        }}
      />
    </div>
  );
}
function label(l: TraceLap) {
  return (
    (l.session !== null ? "Session " + l.session + " · " : "") +
    "Lap " +
    l.lap +
    " · " +
    lapTime(l.duration) +
    (l.pit === true ? " · Pit" : l.pit === null ? " · Pit unknown" : "")
  );
}
export function TraceViewer({
  data,
  comparisonData,
}: {
  data: TraceRecording;
  comparisonData?: TraceRecording;
}) {
  const laps = data.laps;
  const preferred = useMemo(
    () =>
      [...laps.filter((l) => l.pit === false)].sort(
        (a, b) => a.duration - b.duration,
      )[0] ?? laps[0],
    [laps],
  );
  const [aId, setAId] = useState(preferred?.id ?? "");
  const [bId, setBId] = useState("");
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(4);
  const a = laps.find((l) => l.id === aId) ?? preferred;
  const comparisonLaps = comparisonData?.laps ?? laps;
  const b = comparisonLaps.find(
    (l) => l.id === bId && (!!comparisonData || l.id !== a?.id),
  );
  const elapsedRef = useRef(0);
  useEffect(() => {
    if (!playing || !a) return;
    let frame = 0,
      previous: number | null = null;
    function tick(now: number) {
      if (previous !== null)
        elapsedRef.current += Math.min(0.2, (now - previous) / 1000) * rate;
      previous = now;
      if (!a) return;
      const t = Math.min(a.duration, elapsedRef.current);
      let low = 0,
        high = TRACE_STEPS;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (a.samples[mid].time < t) low = mid + 1;
        else high = mid;
      }
      setIndex(low);
      if (t >= a.duration) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, rate, a]);
  if (!a)
    return (
      <div className="tcs-trace-empty">
        No continuous complete laps with usable distance data. Try a recording
        containing at least two start/finish crossings.
      </div>
    );
  const sample = a.samples[index];
  const inspect = (i: number) => {
    setPlaying(false);
    setIndex(i);
    elapsedRef.current = a.samples[i].time;
  };
  const toggle = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    const next = index >= TRACE_STEPS ? 0 : index;
    setIndex(next);
    elapsedRef.current = a.samples[next].time;
    setPlaying(true);
  };
  return (
    <>
      <div className="tcs-trace-selects">
        <label>
          <span>LAP A · REFERENCE</span>
          <select
            value={a.id}
            onChange={(e) => {
              setPlaying(false);
              setIndex(0);
              setAId(e.target.value);
              setBId("");
            }}
          >
            {laps.map((l) => (
              <option key={l.id} value={l.id}>
                {label(l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>LAP B · COMPARISON</span>
          <select
            value={b?.id ?? ""}
            onChange={(e) => {
              setPlaying(false);
              setBId(e.target.value);
            }}
          >
            <option value="">Select another lap</option>
            {comparisonLaps
              .filter((l) => !!comparisonData || l.id !== a.id)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {label(l)}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="tcs-trace-stage">
        <TrackMap a={a} b={b} index={index} onIndex={inspect} />
        <div className="tcs-trace-live">
          <div className="tcs-trace-live-title">
            <span>LAP A · AT CURSOR</span>
            <strong>{(index / 10).toFixed(1)}%</strong>
          </div>
          <div className="tcs-trace-speed" style={{ color: COLORS.speed }}>
            <strong>
              {sample.speed === null ? "—" : Math.round(sample.speed)}
            </strong>
            <span>KM/H</span>
          </div>
          <div className="tcs-trace-live-grid">
            <div>
              <span>GEAR</span>
              <b style={{ color: COLORS.gear }}>
                {format(sample.gear, "gear")}
              </b>
            </div>
            <div>
              <span>RPM</span>
              <b style={{ color: COLORS.rpm }}>
                {sample.rpm === null
                  ? "—"
                  : Math.round(sample.rpm).toLocaleString()}
              </b>
            </div>
            <div>
              <span>ELAPSED</span>
              <b>{lapTime(sample.time)}</b>
            </div>
            <div>
              <span>B − A DELTA</span>
              <b style={{ color: COLORS.delta }}>
                {format(value(b, index, "delta", a), "delta")}
              </b>
            </div>
          </div>
          {(["throttle", "brake"] as const).map((key) => (
            <div className="tcs-trace-pedal" key={key}>
              <div>
                <span>{key.toUpperCase()}</span>
                <b style={{ color: COLORS[key] }}>{format(sample[key], key)}</b>
              </div>
              <div className="tcs-trace-meter">
                <i
                  style={{
                    width: (sample[key] ?? 0) * 100 + "%",
                    background: COLORS[key],
                  }}
                />
              </div>
            </div>
          ))}
          <div className="tcs-trace-legend">
            <span>
              <i style={{ background: A }} />
              Lap A
            </span>
            {b && (
              <span>
                <i style={{ background: B }} />
                Lap B (white ring if overlapping)
              </span>
            )}
            <span>
              <i style={{ background: "#fff" }} />
              Start/finish
            </span>
          </div>
        </div>
      </div>
      <div className="tcs-trace-controls">
        <button type="button" onClick={toggle}>
          {playing ? "PAUSE" : "PLAY LAP"}
        </button>
        <button type="button" onClick={() => inspect(0)}>
          RESET
        </button>
        <select
          aria-label="Playback rate"
          value={rate}
          onChange={(e) => setRate(Number(e.target.value))}
        >
          {[1, 2, 4, 8].map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <input
          type="range"
          aria-label="Lap distance cursor"
          min={0}
          max={TRACE_STEPS}
          value={index}
          onChange={(e) => inspect(Number(e.target.value))}
        />
        <strong>{(index / 10).toFixed(1)}%</strong>
      </div>
      <p className="tcs-trace-note">
        Playback follows lap A’s recorded elapsed time; lap B is shown at the
        same recorded lap-distance percentage, not its simultaneous race
        position. Hover a graph or scrub to synchronize every channel.
      </p>
      <div className="tcs-trace-channel-header">
        <strong>DRIVER CHANNELS</strong>
        <span>
          <i className="tcs-trace-solid" /> Reference A{" "}
          {b && (
            <>
              {" "}
              · <i className="tcs-trace-dashed" /> Comparison B
            </>
          )}
        </span>
      </div>
      <div className="tcs-trace-plots">
        {PLOTS.map((plot) => (
          <TracePlot
            key={plot.key}
            plot={plot}
            a={a}
            b={b}
            index={index}
            onIndex={inspect}
          />
        ))}
      </div>
      <p className="tcs-trace-note">
        Distance-resampled traces (0.1% intervals). Timing uses recorded
        start/finish crossings, not official reported lap time. Positive delta
        means lap B is slower at that distance. Compare like-for-like laps; pit
        and unknown-status laps are marked.
      </p>
    </>
  );
}

export default function TraceLab({ file }: { file: File }) {
  const [started, setStarted] = useState(false);
  const [recording, setRecording] = useState<TraceRecording | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!started) return;
    const worker = new Worker(
      new URL("../lib/telemetry/trace.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (e: MessageEvent<TraceMessage>) => {
      const msg = e.data;
      if (msg.type === "progress") setProgress(msg.progress);
      if (msg.type === "complete") {
        setRecording(msg.data);
        worker.terminate();
      }
      if (msg.type === "error") {
        setError(msg.message);
        worker.terminate();
      }
    };
    worker.onerror = () => {
      setError("Trace worker could not run. Try reloading the file.");
      worker.terminate();
    };
    worker.postMessage(file);
    return () => worker.terminate();
  }, [started, file]);
  return (
    <section className="tcs-trace-lab" aria-label="Raw telemetry trace lab">
      <header className="tcs-trace-header">
        <div>
          <h2>TRACE LAB.</h2>
          <p>
            {recording
              ? recording.laps.length +
                " continuous complete laps · " +
                recording.omitted +
                " boundary candidates skipped"
              : "Raw IBT analysis · track position and driver inputs"}
          </p>
        </div>
        {!started && (
          <button type="button" onClick={() => setStarted(true)}>
            ANALYZE RAW TRACES ↗
          </button>
        )}
      </header>
      {!started && (
        <p className="tcs-trace-note">
          Generate a recorded track outline, compare two laps within this file
          and replay the lap-distance cursor. Your raw file remains local; no
          database writes.
        </p>
      )}
      {started && !recording && !error && (
        <div className="tcs-trace-loading">
          <span role="status">Reading recording · {progress}%</span>
          <progress max={100} value={progress} />
        </div>
      )}
      {error && (
        <p className="tcs-trace-error" role="alert">
          {error}
        </p>
      )}
      {recording && <TraceViewer data={recording} />}
    </section>
  );
}
