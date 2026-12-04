import {transcribeNevisa} from './nevisa.ts';
import type {APIs} from './api.ts';
import type {AIEnv} from './ai-intake.ts';
import {downloadBaleFile,encodeBase64} from './attachments.ts';

export interface VoiceFile {file_id:string;file_size?:number;duration?:number}
const MAX_BYTES=1024*1024;

export async function transcribeVoice(api:APIs,env:AIEnv,file:VoiceFile,event:string):Promise<{text:string}|{error:'too_large'|'transcript_too_long'|'unavailable'}>{
 // Bale Voice does not document duration units; enforce size while downloading.
 if(typeof file.file_id!=='string'||!file.file_id)return {error:'unavailable'};
 const audio=await downloadBaleFile(api,file.file_id,MAX_BYTES,6000);
 if(typeof audio==='string')return {error:audio==='too_large'?'too_large':'unavailable'};
 if(!audio.length)return {error:'unavailable'};
 if(env.NEVISA_ASR_ENABLED==='true'&&env.NEVISA_API_KEY){
  const text=await transcribeNevisa(env.DB,event,env.NEVISA_API_KEY,audio,env.NEVISA_ASR_ENGINE);
  if(text)return text.length>2800?{error:'transcript_too_long'}:{text};
 }
 return env.AI?transcribeBytes(env.AI,audio):{error:'unavailable'};
}

export async function transcribeBytes(ai:NonNullable<AIEnv['AI']>,audio:Uint8Array,baseline=false):Promise<{text:string}|{error:'too_large'|'transcript_too_long'|'unavailable'}>{
 if(!audio.length||audio.length>MAX_BYTES)return {error:audio.length?'too_large':'unavailable'};
 const options=baseline?{beam_size:1}:{
  beam_size:5,
  condition_on_previous_text:false,
  initial_prompt:'گزارش کاربر دربارهٔ برنامهٔ قرآن مبارک. واژگان محصول: مصحف، آیه، سوره، ترجمه، تفسیر، جست‌وجوی پیشرفته، ریشه و بن‌واژه.'
 };
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([
   ai.run('@cf/openai/whisper-large-v3-turbo',{audio:encodeBase64(audio),language:'fa',task:'transcribe',vad_filter:true,...options}),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('voice_timeout')),12000);})
  ]) as {text?:unknown};
  if(typeof result.text!=='string'||!result.text.trim())return {error:'unavailable'};
  const text=result.text.trim();
  return text.length>2800?{error:'transcript_too_long'}:{text};
 }catch{return {error:'unavailable'};}
 finally{clearTimeout(timer);}
}

export async function probeNova(ai:NonNullable<AIEnv['AI']>,audio:Uint8Array){
 const packet=new Blob([new Uint8Array(audio)],{type:'audio/mpeg'});
 const result=await ai.run('@cf/deepgram/nova-3',{
  audio:{body:packet.stream(),contentType:packet.type},language:'fa',punctuate:true
 }) as {results?:{channels?:{alternatives?:{transcript?:string}[]}[]}};
 const text=result.results?.channels?.[0]?.alternatives?.[0]?.transcript;
 return text?.trim()?{text}:{error:'unavailable'};
}
