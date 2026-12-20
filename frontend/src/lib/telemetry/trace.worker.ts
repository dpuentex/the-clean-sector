import { readTraceRecording } from "./traceReader";
import type { TraceRecording } from "./traceReader";

export type TraceMessage = {type:"progress";progress:number}|{type:"complete";data:TraceRecording}|{type:"error";message:string};
const worker=self as unknown as {onmessage:((event:MessageEvent<File>)=>void)|null;postMessage:(message:TraceMessage)=>void};
worker.onmessage=async event=>{
  try {
    const data=await readTraceRecording(event.data,progress=>worker.postMessage({type:"progress",progress}));
    worker.postMessage({type:"complete",data});
  }catch(e){worker.postMessage({type:"error",message:e instanceof Error?e.message:"Unable to read raw traces."});}
};
