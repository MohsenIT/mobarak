import {Rejected,Uncertain} from './api.ts';
import {effect} from './effects.ts';
import type {Database} from './db.ts';

const ORIGIN='https://persianspeech.com';
const MAX_RESPONSE_BYTES=64*1024;
type Engine='nevisa-file'|'nevisa-fusion'|'nevisa-live';

function audioFormat(bytes:Uint8Array):{extension:string;type:string}|undefined{
 const head=new TextDecoder().decode(bytes.subarray(0,12));
 if(head.startsWith('OggS'))return {extension:'ogg',type:'audio/ogg'};
 if(head.startsWith('RIFF')&&head.endsWith('WAVE'))return {extension:'wav',type:'audio/wav'};
 if(head.startsWith('ID3')||bytes[0]===255&&(bytes[1]&224)===224)return {extension:'mp3',type:'audio/mpeg'};
 if(head.slice(4,8)==='ftyp')return {extension:'m4a',type:'audio/mp4'};
 return undefined;
}

async function request(path:string,key:string,signal:AbortSignal,body?:FormData):Promise<unknown>{
 const response=await fetch(ORIGIN+path,{
  method:body?'POST':'GET',headers:{'X-API-Key':key},body,signal,redirect:'manual'
 });
 if(!response.ok){await response.body?.cancel();throw new Rejected('nevisa_http_'+response.status);}
 const reader=response.body?.getReader();
 if(!reader)throw new Uncertain('nevisa_empty_response');
 let output='',size=0;
 const decoder=new TextDecoder();
 while(true){
  const next=await reader.read();
  if(next.done)break;
  size+=next.value.length;
  if(size>MAX_RESPONSE_BYTES){await reader.cancel();throw new Uncertain('nevisa_large_response');}
  output+=decoder.decode(next.value,{stream:true});
 }
 return JSON.parse(output+decoder.decode());
}

export async function transcribeNevisa(db:Database,event:string,key:string,audio:Uint8Array,engine:Engine='nevisa-file',timeoutMs=16000):Promise<string|undefined>{
 const format=audioFormat(audio);
 if(!format)return undefined;
 const signal=AbortSignal.timeout(timeoutMs);
 try{
  // Upload can consume credit. A replay polls the same job; ambiguous uploads are never repeated.
  const jobKey=await effect(db,'nevisa-upload:'+event,async()=>{
   const form=new FormData();
   form.append('audio',new Blob([new Uint8Array(audio)],{type:format.type}),'report.'+format.extension);
   form.append('language','fa');
   form.append('engine',engine);
   const result=await request('/api/jobs/upload/',key,signal,form) as {created?:{job_key?:unknown}[]};
   const job=result?.created?.[0]?.job_key;
   if(typeof job!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(job))throw new Uncertain('nevisa_no_job_key');
   return job;
  });
  const path='/api/jobs/'+encodeURIComponent(jobKey)+'/';
  while(!signal.aborted){
   const job=await request(path,key,signal) as {status?:string;result_text?:unknown};
   if(job?.status==='completed')return typeof job.result_text==='string'?job.result_text.trim()||undefined:undefined;
   if(['failed','canceled','paused'].includes(job?.status??''))return undefined;
   if(typeof job?.status!=='string')return undefined;
   await new Promise<void>(resolve=>setTimeout(resolve,1200));
  }
 }catch{/* Current Whisper path handles provider failure. */}
 return undefined;
}
