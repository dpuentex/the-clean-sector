import { readIBTMetadata } from "./ibtReader";
import type { TelemetryChannel } from "./ibtReader";

export const TRACE_STEPS = 1000;
export type TraceSample = {
  time: number; speed: number | null; throttle: number | null; brake: number | null;
  gear: number | null; rpm: number | null; lat: number | null; lon: number | null;
};
export type TraceLap = { id: string; lap: number; session: number|null; duration: number; pit: boolean|null; samples: TraceSample[] };
export type TraceRecording = { laps: TraceLap[]; channels: string[]; omitted: number };
type Raw = TraceSample & {p:number};

export async function readTraceRecording(file: File, onProgress: (p:number)=>void): Promise<TraceRecording> {
  const m=await readIBTMetadata(file);
  if(m.reportedRecordCount!==m.recordCount || (file.size-m.dataOffset)%m.recordSize!==0)throw new Error("Recording is incomplete. Use a closed .ibt file.");
  const find=(name:string)=>m.channels.find(c=>c.name===name&&c.count===1);
  const time=find("SessionTime"),completed=find("LapCompleted"),dist=find("LapDistPct"),session=find("SessionNum"),pit=find("OnPitRoad");
  const speed=find("Speed"),throttle=find("Throttle"),brake=find("Brake"),gear=find("Gear"),rpm=find("RPM"),lat=find("Lat"),lon=find("Lon");
  if(!time||!completed||!dist)throw new Error("SessionTime, LapCompleted and LapDistPct are required.");
  const signalNames=[speed,throttle,brake,gear,rpm,lat,lon].flatMap(c=>c?[c.name]:[]);
  const read=(v:DataView,base:number,c:TelemetryChannel|undefined):number|null=>{
    if(!c)return null;const i=base+c.offset;
    let x:number;
    switch(c.type){case 0:x=v.getInt8(i);break;case 1:x=v.getUint8(i);break;case 2:x=v.getInt32(i,true);break;case 3:x=v.getUint32(i,true);break;case 4:x=v.getFloat32(i,true);break;case 5:x=v.getFloat64(i,true);break;default:return null;}
    return Number.isFinite(x)?x:null;
  };
  const within=(v:number|null,a:number,b:number)=>v!==null&&v>=a&&v<=b?v:null;
  const blend=(a:number|null,b:number|null,f:number)=>a===null||b===null?null:a+(b-a)*f;
  const result:TraceLap[]=[];
  let previousCount:number|null=null,previousTime:number|null=null,previousSession:number|null=null;
  let start:number|null=null,last:Raw|null=null,points:TraceSample[]=[],pitSeen=false,omitted=0;
  function invalidate(){start=null;last=null;points=[];pitSeen=false;}
  function sample(a:Raw,b:Raw,p:number):TraceSample {
    const f=b.p>a.p?Math.max(0,Math.min(1,(p-a.p)/(b.p-a.p))):0;
    return {time:a.time+(b.time-a.time)*f,speed:blend(a.speed,b.speed,f),throttle:blend(a.throttle,b.throttle,f),brake:blend(a.brake,b.brake,f),
      gear:f<.5?a.gear:b.gear,rpm:blend(a.rpm,b.rpm,f),lat:blend(a.lat,b.lat,f),lon:blend(a.lon,b.lon,f)};
  }
  function advance(raw:Raw){
    if(!last||start===null)return;
    if(raw.p-last.p>.08){invalidate();return;}
    if(raw.p>last.p){
      while(points.length<=TRACE_STEPS&&points.length/TRACE_STEPS<=raw.p){
        const p=points.length/TRACE_STEPS;
        if(p>=last.p)points.push(sample(last,raw,p));else break;
      }
    }
    last=raw;
  }
  const chunkBytes=8*1024*1024;
  if(m.recordSize>chunkBytes)throw new Error("Unsupported record size.");
  const per=Math.max(1,Math.floor(chunkBytes/m.recordSize));
  for(let row=0;row<m.recordCount;row+=per){
    const n=Math.min(per,m.recordCount-row);
    const base=m.dataOffset+row*m.recordSize;
    const v=new DataView(await file.slice(base,base+n*m.recordSize).arrayBuffer());
    for(let i=0;i<n;i++){
      const offset=i*m.recordSize;
      const t=read(v,offset,time),c=read(v,offset,completed),p=read(v,offset,dist),s=read(v,offset,session);
      if(t===null||c===null||!Number.isInteger(c)||p===null||p<-.03||p>1.03){
        invalidate();previousCount=null;previousTime=null;previousSession=null;continue;
      }
      const broken=previousTime!==null&&(t<previousTime||t-previousTime>.5)||
        previousSession!==null&&s!==previousSession||previousCount!==null&&(c<previousCount||c>previousCount+1);
      if(broken){invalidate();previousCount=null;}
      const crossing=previousCount!==null&&c===previousCount+1;
      const rLat=within(read(v,offset,lat),-90,90),rLon=within(read(v,offset,lon),-180,180);
      const gps=lat?.unit.toLowerCase()==="deg"&&lon?.unit.toLowerCase()==="deg"&&rLat!==null&&rLon!==null&&(rLat!==0||rLon!==0);
      const sp=within(read(v,offset,speed),0,200);
      const raw:Raw={p:Math.max(0,Math.min(1,p)),time:start===null?0:t-start,speed:speed?.unit.toLowerCase()==="m/s"&&sp!==null?sp*3.6:null,
        throttle:within(read(v,offset,throttle),0,1),brake:within(read(v,offset,brake),0,1),gear:within(read(v,offset,gear),-1,20),rpm:within(read(v,offset,rpm),0,30000),lat:gps?rLat:null,lon:gps?rLon:null};
      const inPit=pit?read(v,offset,pit)!==0:false;
      if(crossing){
        if(start!==null&&c>0&&last&&last.p>=.97&&raw.p<=.03&&t>start){
          advance({...raw,p:1,time:t-start});
          if(points.length===TRACE_STEPS+1&&start!==null){
            const elapsed=t-start;
            result.push({id:String(row+i),lap:c,session:s,duration:elapsed,pit:pit?pitSeen||inPit:null,samples:points});
          }else omitted++;
        }else if(start!==null)omitted++;
        // A valid start/finish crossing must occur near the distance wrap.
        const validStart=raw.p<=.03&&(last===null||last.p>=.97||last.p===1);
        invalidate();
        if(validStart){start=t;pitSeen=inPit;const first={...raw,p:0,time:0};points=[sample(first,first,0)];last=first;}
      }else if(start!==null){
        if(inPit)pitSeen=true;
        advance(raw);
      }
      previousCount=c;previousTime=t;previousSession=s;
    }
    onProgress(Math.round((row+n)/m.recordCount*100));
  }
  return {laps:result,channels:signalNames,omitted};
}
