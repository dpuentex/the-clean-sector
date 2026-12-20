import { supabase } from "../supabase";
import type { TraceRecording, TraceSample } from "./traceReader";
import type { TraceMessage } from "./trace.worker";

const LIMIT = 25 * 1024 * 1024;
const pathFor = (owner: string, id: string) => owner + "/" + id + "/trace-v1.json.gz";
const quantize = (n: number | null, scale: number) => n === null ? null : Math.round(n * scale) / scale;
export function processTrace(file: File, progress: (p: number) => void): Promise<TraceRecording> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<TraceMessage>) => {
      const msg = e.data;
      if (msg.type === "progress") progress(msg.progress);
      else { worker.terminate(); if (msg.type === "complete") resolve(msg.data); else reject(new Error(msg.message)); }
    };
    worker.onerror = () => { worker.terminate(); reject(new Error("Unable to process traces.")); };
    worker.postMessage(file);
  });
}
export async function storeTrace(owner: string, id: string, recording: TraceRecording) {
  if (!recording.laps.length) throw new Error("No continuous complete laps available.");
  const data = { version: 1, ...recording, laps: recording.laps.map(l => ({ ...l, samples: l.samples.map(s => [
    quantize(s.time,1000), quantize(s.speed,10), quantize(s.throttle,1000), quantize(s.brake,1000),
    s.gear, quantize(s.rpm,1), quantize(s.lat,1e7), quantize(s.lon,1e7)
  ]) })) };
  const gz = await new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
  if (gz.size > LIMIT) throw new Error("Processed traces exceed 25 MB; the lap summary is still saved.");
  const result = await supabase.storage.from("telemetry-traces").upload(pathFor(owner,id), gz, { contentType: "application/gzip", upsert: false });
  if (result.error) throw result.error;
}
export async function loadTrace(owner: string, id: string): Promise<TraceRecording> {
  const result = await supabase.storage.from("telemetry-traces").download(pathFor(owner,id));
  if (result.error) throw result.error;
  const reader = result.data.stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const decoder = new TextDecoder(); let json = "", size = 0;
  while (true) {
    const {value,done} = await reader.read(); if(done)break;
    size += value.byteLength; if(size > 200*1024*1024) { await reader.cancel(); throw new Error("Trace data is too large."); }
    json += decoder.decode(value,{stream:true});
  }
  json += decoder.decode();
  const parsed = JSON.parse(json);
  if(parsed.version !== 1 || !Array.isArray(parsed.laps) || parsed.laps.length > 1500 || !Array.isArray(parsed.channels)) throw new Error("Unsupported trace file.");
  const laps = parsed.laps.map((l: {id: string; lap: number; session: number | null; pit: boolean | null; duration: number; samples: unknown[]}) => {
    if(typeof l.id !== "string" || !Number.isFinite(l.duration) || l.duration<=0 || !Number.isInteger(l.lap) || !Array.isArray(l.samples) || l.samples.length !== 1001) throw new Error("Invalid trace lap.");
    let last = -1;
    const samples: TraceSample[] = l.samples.map((s: unknown) => {
      if(!Array.isArray(s)||s.length!==8||typeof s[0]!=="number"||s.some(n=>n!==null&&(typeof n!=="number"||!Number.isFinite(n)))||s[0]<last)throw new Error("Invalid trace sample.");
      last=s[0];
      return {time:s[0],speed:s[1],throttle:s[2],brake:s[3],gear:s[4],rpm:s[5],lat:s[6],lon:s[7]};
    });
    return {id:l.id,lap:l.lap,session:l.session,pit:l.pit,duration:l.duration,samples};
  });
  return {laps,channels:parsed.channels,omitted:parsed.omitted};
}
