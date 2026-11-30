import type {APIs} from './api.ts';
import type {AIEnv} from './ai-intake.ts';
import {downloadBaleFile,encodeBase64} from './attachments.ts';

export interface VoiceFile {file_id:string;file_size?:number;duration?:number}
const MAX_BYTES=1024*1024;
const MAX_SECONDS=90;

export async function transcribeVoice(api:APIs,ai:NonNullable<AIEnv['AI']>,file:VoiceFile):Promise<{text:string}|{error:'too_long'|'unavailable'}>{
 if((file.duration??0)>MAX_SECONDS||(file.file_size??0)>MAX_BYTES)return {error:'too_long'};
 if(typeof file.file_id!=='string'||!file.file_id)return {error:'unavailable'};
 const audio=await downloadBaleFile(api,file.file_id,MAX_BYTES,6000);
 if(typeof audio==='string')return {error:audio==='too_large'?'too_long':'unavailable'};
 if(!audio.length)return {error:'unavailable'};
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([
   ai.run('@cf/openai/whisper-large-v3-turbo',{audio:encodeBase64(audio),language:'fa',task:'transcribe',beam_size:1,vad_filter:true}),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('voice_timeout')),10000);})
  ]) as {text?:unknown};
  if(typeof result.text!=='string'||!result.text.trim())return {error:'unavailable'};
  const text=result.text.trim();
  return text.length>2800?{error:'too_long'}:{text};
 }catch{return {error:'unavailable'};}
 finally{clearTimeout(timer);}
}
