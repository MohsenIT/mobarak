import {transcribeVoice,type VoiceFile} from './voice.ts';
import {effect} from './effects.ts';
import {Rejected,Retryable,Uncertain} from './api.ts';
import type {Bridge} from './bridge.ts';
import {execute,one,rows} from './db.ts';
import {analyze} from './ai-intake.ts';
import {ui,rules,redact,githubDraft,areaNames,compactPreview,type Report} from './intake-domain.ts';
import {faq} from './knowledge.ts';
import {attachImage,attachmentLinks,type Photo} from './attachments.ts';
interface Button {text:string;callback_data?:string;url?:string;}
export interface IntakeMessage {message_id:number;chat:{id:number;type:string};from?:{id:number;is_bot?:boolean};text?:string;caption?:string;photo?:Photo[];document?:{file_id:string;mime_type?:string;file_size?:number};voice?:VoiceFile;audio?:VoiceFile;}
export interface IntakeUpdate {update_id:number;message?:IntakeMessage;edited_message?:IntakeMessage;callback_query?:{id:string;from:{id:number};data?:string;message?:IntakeMessage};}
export interface Conversation {id:string;user_id:number;chat_id:number;state:string;revision:number;context:string;report_json:string;question:string|null;options_json:string;questions:number;question_limit:number;draft_id:string|null;issue_number:number|null;ignore_duplicate:number;candidates_json:string;expires_at:number;}
interface Match {number:number;title:string;url:string;post:number|null;score:number;}
const active="('collecting','clarifying','help','preview','editing_title','editing_body','editing_other','editing_full','publishing')";
const time=()=>Math.floor(Date.now()/1000);
export class Intake {
 bridge:Bridge;
 constructor(bridge:Bridge){this.bridge=bridge;}
 get db(){return this.bridge.env.DB;}
 callback(c:Conversation,action:string,arg?:string):string{return `i:${action}:${c.id}:${c.revision}${arg?':'+arg:''}`;}
 button(c:Conversation,text:string,action:string,arg?:string):Button{return {text,callback_data:this.callback(c,action,arg)};}
 async say(key:string,chat:number,text:string,buttons?:Button[][]){return this.bridge.say('intake:'+key,chat,text,buttons);}
 async load(id:string):Promise<Conversation>{return (await one<Conversation>(this.db,'SELECT * FROM conversations WHERE id=?',id))!;}
 async current(user:number):Promise<Conversation|undefined>{return one(this.db,`SELECT * FROM conversations WHERE user_id=? AND state IN ${active} AND expires_at>? ORDER BY updated_at DESC,rowid DESC LIMIT 1`,user,time());}
 async start(user:number,chat:number,event:number):Promise<Conversation|undefined>{
  const n=await one<{n:number}>(this.db,'SELECT COUNT(*) AS n FROM conversations WHERE user_id=? AND created_at>?',user,time()-86400);
  if((n?.n??0)>=20){await this.say('limit:'+event,chat,ui.limit);return;}
  const existing=await this.current(user);if(existing?.state==='publishing'){await this.say('busy:'+event,chat,ui.busy);return;}
  if(existing)await this.clearDraftButtons(existing);
  await execute(this.db,`UPDATE conversations SET state='suspended',revision=revision+1 WHERE user_id=? AND state IN ${active}`,user);
  await execute(this.db,'INSERT OR IGNORE INTO intake_users(user_id) VALUES (?)',user);
  const id='c'+event.toString(36);await execute(this.db,'INSERT OR IGNORE INTO conversations(id,user_id,chat_id,expires_at) VALUES (?,?,?,?)',id,user,chat,time()+86400);
  return this.load(id);
 }
 async update(c:Conversation,state:string,context=c.context,report?:Report):Promise<Conversation>{
  await execute(this.db,'UPDATE conversations SET state=?,context=?,report_json=?,revision=revision+1,updated_at=unixepoch() WHERE id=? AND revision=?',state,context,report?JSON.stringify(report):c.report_json,c.id,c.revision);
  return this.load(c.id);
 }
 menu():Button[][]{return [[{text:ui.mine,callback_data:'menu:mine'},{text:ui.about,callback_data:'menu:start'}]];}
 async mine(user:number,chat:number,key:string,filter?:'open'|'closed',page=0):Promise<void>{
  const related=`FROM issues i WHERE i.reporter_chat_id=? OR EXISTS(SELECT 1 FROM subscriptions s WHERE s.issue_number=i.number AND s.user_id=?) OR EXISTS(SELECT 1 FROM participants p WHERE p.issue_number=i.number AND p.user_id=?)`;
  const counts=await rows<{state:string;n:number}>(this.db,`SELECT state,count(*) n ${related} GROUP BY state`,chat,user,user);
  const open=counts.find(x=>x.state==='open')?.n??0;
  const closed=counts.find(x=>x.state==='closed')?.n??0;
  if(!open&&!closed){await this.say(key,chat,ui.no_reports,this.menu());return;}
  const state=filter??(open?'open':'closed');
  const reports=await rows<{number:number;title:string;state_reason:string|null;url:string}>(this.db,
   `SELECT number,title,state_reason,url FROM (SELECT i.* ${related}) WHERE state=? ORDER BY updated_at DESC,number DESC LIMIT 8 OFFSET ?`,chat,user,user,state,page*8);
  const buttons:Button[][]=reports.map(r=>[{text:'#'+r.number,url:r.url}]);
  buttons.push([{text:state==='open'?`⚪ بسته‌ها (${closed})`:`🟢 بازها (${open})`,callback_data:state==='open'?'menu:closed:0':'menu:open:0'}]);
  const nav:Button[]=[];
  if(page>0)nav.push({text:'◀ قبلی',callback_data:`menu:${state}:${page-1}`});
  if((page+1)*8<(state==='open'?open:closed))nav.push({text:'▶ بعدی',callback_data:`menu:${state}:${page+1}`});
  if(nav.length)buttons.push(nav);
  await this.say(key,chat,`📋 پیگیری‌های من\n${open} باز · ${closed} بسته‌شده\n\n`+reports.map(r=>`${state==='open'?'🟢 باز':r.state_reason==='completed'?'✅ انجام‌شده':'⚪ بسته‌شده'} #${r.number} — ${r.title.slice(0,120)}`).join('\n'),buttons);
 }
 async clearButtons(chat:number,message:number|undefined){
  if(message)await this.bridge.api.bale('editMessageReplyMarkup',{chat_id:chat,message_id:message,reply_markup:{inline_keyboard:[]}},false).catch(()=>undefined);
 }
 async clearDraftButtons(c:Conversation,keepEffectId?:string){
  if(!c.draft_id)return;
  const prefix='intake:review:'+c.id+':';
  const recent=await one<{message_id:number}>(this.db,
   `SELECT json_extract(result_json,'$.message_id') message_id FROM effects
    WHERE substr(id,1,?)=? AND state='done' AND id<>? ORDER BY updated_at DESC,rowid DESC LIMIT 1`,prefix.length,prefix,keepEffectId??'');
  await this.clearButtons(c.chat_id,recent?.message_id);
 }
 async showEditor(c:Conversation,key:string){
  await this.say(key,c.chat_id,ui.edit_prompt,[
   [this.button(c,ui.title,'title'),this.button(c,ui.body,'body')],
   [this.button(c,ui.back,'back')]
  ]);
 }
 async welcome(user:number,chat:number,key:string,c?:Conversation){
   const returning=!!await one(this.db,'SELECT user_id FROM intake_users WHERE user_id=?',user);
   await execute(this.db,'INSERT OR IGNORE INTO intake_users(user_id) VALUES (?)',user);
   await effect(this.db,'intake:welcome:'+key,()=>this.bridge.api.bale('sendMessage',{
    chat_id:chat,text:returning?ui.returning:ui.welcome,
    reply_markup:{keyboard:[[{text:ui.mine},{text:ui.about}]],resize_keyboard:true,one_time_keyboard:false}
   }));
   if(c&&await this.hasReportInput(c))await this.say(key+':resume',chat,ui.unfinished,[[this.button(c,ui.resume,'resume')]]);
 }
 answerLabel(option:string):string{
  const icons:Record<string,string>={[ui.search_none]:'🔍',[ui.search_wrong]:'⚠️',[ui.search_error]:'❗',[ui.free]:'✍️',موبایل:'📱',دسکتاپ:'💻','مطمئن نیستم':'🤷'};
  return /^\p{Extended_Pictographic}/u.test(option)?option:(icons[option]??'✅')+' '+option;
 }
 async markAnswer(c:Conversation,message:IntakeMessage|undefined,option:string):Promise<void>{
  if(!message?.message_id)return;
  const question=(message.text??c.question??ui.generic_question).trim();
  const choice=/^\p{Extended_Pictographic}/u.test(option)?option:'✅ '+option;
  await this.bridge.api.bale('editMessageText',{
   chat_id:c.chat_id,message_id:message.message_id,text:question+'\n\nانتخابت: '+choice,
   reply_markup:{inline_keyboard:[]}
  },false).catch(()=>undefined);
 }
 async hasReportInput(c:Conversation):Promise<boolean>{
  return !!c.context.trim()||!!await one(this.db,'SELECT id FROM intake_attachments WHERE conversation_id=? LIMIT 1',c.id);
 }
 async collectingButtons(c:Conversation){
  if(!await this.hasReportInput(c))return undefined;
  return [[this.button(c,ui.done,'ready'),this.button(c,ui.cancel,'cancel')]];
 }
 async show(c:Conversation,key:string):Promise<void>{
  if(c.state==='clarifying'&&c.draft_id){await this.preview(c,key);return;}
  if(c.state==='clarifying'){const options=JSON.parse(c.options_json) as string[];await this.say(key,c.chat_id,c.question??ui.generic_question,[...options.slice(0,4).map((v,i)=>[this.button(c,this.answerLabel(v),'answer',String(i))]),[this.button(c,ui.without,'ready'),this.button(c,ui.cancel,'cancel')]]);return;}
  if(c.state==='help'){await this.say(key,c.chat_id,(c.question??ui.no_help)+'\n\n'+ui.help_check,[[this.button(c,ui.solved,'solved'),this.button(c,ui.unresolved,'unresolved')]]);return;}
  if(c.state==='editing_full'){await this.showEditor(c,key);return;}
  if(c.state.startsWith('editing_')){
   const report=JSON.parse(c.report_json) as Report;
   const field=c.state==='editing_title'?report.title:c.state==='editing_body'?report.summary:'';
   const prompt=c.state==='editing_title'?ui.edit_title:c.state==='editing_body'?ui.edit_body:ui.edit_other;
   await this.say(key,c.chat_id,field?'متن فعلی:\n'+field+'\n\n────────\n'+prompt:prompt,[[this.button(c,ui.back,'back')]]);
   return;
  }
  if(c.state==='publishing'){await this.say(key,c.chat_id,ui.busy);return;}
  if(c.state==='preview'){await this.preview(c,key);return;}
  await this.say(key,c.chat_id,ui.send,await this.collectingButtons(c));
 }
 async progress(chat:number,key:string,text:string){
  return this.say('progress:'+key,chat,text).catch(()=>undefined);
 }
 async finishProgress(chat:number,messageId:number|undefined){
  if(messageId)await this.bridge.api.bale('deleteMessage',{chat_id:chat,message_id:messageId},false).catch(()=>undefined);
 }
 async hasQueuedInput(user:number,event:number):Promise<boolean>{
  if(!Number.isSafeInteger(event)||event<1)return false;
  return !!await one(this.db,`SELECT id FROM events
   WHERE source='bale' AND state IN ('pending','processing')
   AND json_extract(payload_json,'$.update_id')>?
   AND json_extract(payload_json,'$.message.chat.type')='private'
   AND json_extract(payload_json,'$.message.from.id')=?
   AND (json_type(payload_json,'$.message.photo') IS NOT NULL
    OR json_type(payload_json,'$.message.voice') IS NOT NULL
    OR json_type(payload_json,'$.message.audio') IS NOT NULL
    OR trim(coalesce(json_extract(payload_json,'$.message.text'),'')) NOT IN ('','📋 پیگیری‌ها','❔ راهنما','🏠 شروع')
      AND substr(trim(json_extract(payload_json,'$.message.text')),1,1)<>'/')
   LIMIT 1`,event,user);
 }
 async evaluate(c:Conversation,key:string,force=false,voiceProgress?:number,fromVoice=false):Promise<void>{
    const answer=faq(c.context);
  if(this.bridge.env.INTAKE_SUPPORT_ENABLED==='true'&&!fromVoice&&(answer||rules(c.context).intent==='question')&&!force&&c.questions===0){c=await this.update(c,'help');await execute(this.db,'UPDATE conversations SET question=? WHERE id=?',answer??ui.no_help,c.id);await this.show(await this.load(c.id),key);return;}
  const progress=voiceProgress??(this.bridge.env.AI_ENABLED==='true'?(await this.progress(c.chat_id,key,'⏳ دارم گزارشت رو بررسی می‌کنم. چند لحظه صبر کن…'))?.message_id:undefined);
  try{
   const report=await analyze(this.bridge.env,c.id,key,c.context);
   if(await this.hasQueuedInput(c.user_id,Number(key)))return;
   if(!report.follow_up_question&&report.intent==='bug'&&report.area==='reader'&&!report.environment.platform&&/درگ|پیمایش|اسکرول/.test(c.context))report.follow_up_question='این مشکل روی موبایل پیش میاد یا دسکتاپ؟';
   if(!report.summary.trim()){report.summary='تصویر ارسال شده؛ شرح مشکل هنوز مشخص نشده است.';report.needs_human_review=true;report.missing_critical_info=['شرح مشکل در تصویر'];if(c.questions<c.question_limit){force=false;report.needs_clarification=true;report.next_question='عکس رسید؛ کدوم قسمت تصویر مشکل داره یا انتظار داشتی چه اتفاقی بیفته؟';}}
   if(force)report.follow_up_question=null;
   if(!force&&report.needs_clarification&&report.next_question&&c.questions<c.question_limit){
    c=await this.update(c,'clarifying',c.context,report);
    await execute(this.db,'UPDATE conversations SET questions=questions+1,question=?,options_json=? WHERE id=?',report.next_question,JSON.stringify(report.suggested_buttons.slice(0,4)),c.id);
    await this.prepare(await this.load(c.id),key);return;
   }
   c=await this.update(c,'preview',c.context,report);await this.prepare(c,key);
  }finally{if(!voiceProgress)await this.finishProgress(c.chat_id,progress);}
 }
 async prepare(c:Conversation,key:string):Promise<void>{
  const report=JSON.parse(c.report_json) as Report;
  const candidates=c.ignore_duplicate||c.state==='clarifying'?[]:(await this.bridge.candidates(report.title+' '+report.summary)).items.filter(v=>v.score>=0.45).slice(0,1);
  const draft=githubDraft(report,c.id,c.context,await attachmentLinks(this.db,c.id,this.bridge.env.PUBLIC_BASE_URL??''));
  const draftId='di'+c.id+'r'+c.revision;
  await execute(this.db,`INSERT OR IGNORE INTO drafts(id,user_id,chat_id,body,title,category,candidates_json,expires_at,report_json) VALUES (?,?,?,?,?,?,?,?,?)`,draftId,c.user_id,c.chat_id,draft.body,draft.title,draft.category,JSON.stringify(candidates),c.expires_at,JSON.stringify({type:draft.type,labels:draft.labels,conversation:c.id}));
  await execute(this.db,'UPDATE conversations SET draft_id=?,candidates_json=? WHERE id=?',draftId,JSON.stringify(candidates),c.id);
  await this.preview(await this.load(c.id),key);
 }
 async preview(c:Conversation,key:string):Promise<void>{
  await this.clearDraftButtons(c,'intake:review:'+c.id+':'+key+':confirm');
  const report=JSON.parse(c.report_json) as Report;
  const draft=await one<{title:string;body:string}>(this.db,'SELECT title,body FROM drafts WHERE id=?',c.draft_id);
  if(!draft){await this.say(key,c.chat_id,ui.expired,this.menu());return;}
  const links=await attachmentLinks(this.db,c.id,this.bridge.env.PUBLIC_BASE_URL??'');
  const match=(JSON.parse(c.candidates_json) as Match[])[0];
  const summary=compactPreview(report,links.length);
  const actions=[[this.button(c,ui.approve,'publish')],[this.button(c,ui.edit,'edit'),this.button(c,ui.cancel,'cancel')]];
  let buttons:Button[][];
  if(match&&!c.ignore_duplicate){
   const url=match.url;
   buttons=[[this.button(c,ui.same,'duplicate',String(match.number)),this.button(c,ui.different,'different')],[{text:ui.view,url}],[this.button(c,ui.cancel,'cancel')]];
   await this.say('review:'+c.id+':'+key+':confirm',c.chat_id,summary+'\n\n'+ui.similar+`\n#${match.number} — ${match.title}\n\n`+'────────\n'+ui.preview_notice,buttons);return;
  }
  buttons=actions;
  if(c.state==='clarifying')for(const [i,label] of (JSON.parse(c.options_json) as string[]).entries())buttons.push([this.button(c,this.answerLabel(label),'answer',String(i))]);
  if(report.follow_up_question&&c.questions<c.question_limit)buttons.splice(1,0,[this.button(c,'💬 تکمیل','enrich')]);
  if(links.length)buttons.push([this.button(c,ui.remove_media,'remove_media')]);
  if(report.needs_clarification&&c.questions>=2&&c.question_limit===2)buttons.push([this.button(c,ui.more,'more')]);
  await this.say('review:'+c.id+':'+key+':confirm',c.chat_id,summary+'\n\n'+(c.state==='clarifying'?(c.question??ui.generic_question)+' اگه نمی‌دونی، همین گزارش رو ثبت کن.\n\n':'')+'────────\n'+ui.preview_notice+(report.privacy_flags.length?'\n'+ui.redacted:''),buttons);
 }
 async publish(c:Conversation,event:number):Promise<void>{
  await execute(this.db,"UPDATE conversations SET state='publishing' WHERE id=? AND state IN ('preview','clarifying') AND revision=?",c.id,c.revision);
  const fresh=await this.load(c.id);if(fresh.state!=='publishing')return;
  if(!fresh.draft_id){await this.update(fresh,'collecting');return;}
  await execute(this.db,'UPDATE intake_attachments SET published=1 WHERE conversation_id=?',c.id);
  const progress=await this.progress(c.chat_id,'submit:'+event,'⏳ دارم ثبت می‌کنم…');
  try{
   await this.bridge.callback({update_id:event,callback_query:{id:'intake-publish-'+event,from:{id:c.user_id},data:'approve:'+c.draft_id,message:{message_id:0,chat:{id:c.chat_id,type:'private'}}}});
  }catch(error){
   if(!(error instanceof Rejected)&&!(error instanceof Uncertain))throw error;
   if(error instanceof Rejected)await execute(this.db,'UPDATE intake_attachments SET published=0 WHERE conversation_id=?',c.id);
   await this.update(fresh,error instanceof Uncertain?'publish_unknown':'publish_failed');
   await this.say('submit-error:'+event,c.chat_id,error instanceof Uncertain
    ?'هنوز نتونستم ثبت گزارش رو تأیید کنم. برای جلوگیری از ثبت دوباره، تیم باید بررسیش کنه. می‌تونی گزارش تازه‌ای بفرستی.'
    :'گزارش ثبت نشد. پیش‌نویس برای بررسی محفوظ است و می‌تونی گزارش تازه‌ای بفرستی.',this.menu());
   return;
  }finally{await this.finishProgress(c.chat_id,progress?.message_id);}

  const result=await one<{state:string;issue_number:number|null}>(this.db,'SELECT state,issue_number FROM drafts WHERE id=?',c.draft_id);
  if(result?.state==='created'&&result.issue_number){
   await execute(this.db,"UPDATE conversations SET state='published',issue_number=?,revision=revision+1 WHERE id=?",result.issue_number,c.id);
   await execute(this.db,'INSERT OR IGNORE INTO subscriptions(user_id,chat_id,issue_number) VALUES (?,?,?)',c.user_id,c.chat_id,result.issue_number);
  }
 }
 async handle(update:IntakeUpdate):Promise<boolean>{
  const q=update.callback_query,m=update.message??update.edited_message;const user=q?.from.id??m?.from?.id,chat=q?.message?.chat??m?.chat;
  if(!user||chat?.type!=='private')return false;
  const won=await execute(this.db,`INSERT INTO conversation_locks(user_id,event_id,lease_until) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET event_id=excluded.event_id,lease_until=excluded.lease_until WHERE conversation_locks.lease_until<? OR conversation_locks.event_id=excluded.event_id`,user,update.update_id,time()+180,time());
  if(!won)throw new Retryable('intake_user_busy',5);
  try{return await this.handleUnlocked(update);}finally{await execute(this.db,'DELETE FROM conversation_locks WHERE user_id=? AND event_id=?',user,update.update_id);}
 }
 async handleUnlocked(update:IntakeUpdate):Promise<boolean>{
  const q=update.callback_query,m=update.message??update.edited_message;const user=q?.from.id??m?.from?.id,chat=q?.message?.chat??m?.chat;
  if(!user||!chat||chat.type!=='private')return false;
  if(await one(this.db,'SELECT user_id FROM blocked_users WHERE user_id=?',user))return true;
  const key=String(update.update_id);
  if(q){
   if(!q.data?.startsWith('i:')&&!q.data?.startsWith('menu:')&&!q.data?.startsWith('feedback:'))return false;
   await this.bridge.api.bale('answerCallbackQuery',{callback_query_id:q.id},false).catch(()=>undefined);
   if(q.data.startsWith('menu:')){
    const [,action,offset]=q.data.split(':');
    if(action==='open'||action==='closed'){await this.clearButtons(chat.id,q.message?.message_id);await this.mine(user,chat.id,key,action,Math.min(500,Math.max(0,Number(offset)||0)));}
    else if(action==='mine')await this.mine(user,chat.id,key);else if(action==='start'||action==='about')await this.welcome(user,chat.id,key,await this.current(user));
    else if(action==='new'){const c=await this.start(user,chat.id,update.update_id);if(c)await this.show(c,key);}
    return true;
   }
   if(q.data.startsWith('feedback:')){
    const [,action,num]=q.data.split(':');const n=Number(num);
    if(!Number.isSafeInteger(n)||n<1||!['fixed','publish-fixed','persists'].includes(action))return true;
    if(!await one(this.db,'SELECT number FROM issues WHERE number=? AND reporter_chat_id=?',n,chat.id)){
     await this.say(key,chat.id,'این گزینه برای گزارش‌دهندهٔ اصلی است.');return true;
    }
    if(action==='persists')await this.say(key,chat.id,`بگو مشکل چطور ادامه دارد. دستور زیر را همراه توضیح بفرست. پس از تأیید، توضیح منتشر می‌شود و اگر گزارش به‌عنوان انجام‌شده بسته شده باشد، دوباره باز می‌شود.\n\n/still ${n} توضیح`);
    else if(action==='fixed')await this.say(key,chat.id,'تأییدت بدون نام در GitHub ثبت می‌شود.',[[{text:'ثبت عمومی',callback_data:'feedback:publish-fixed:'+n}]]);
    else await this.bridge.publishFixed(n,user,chat.id);
    return true;
   }
   const [,action,id,revision,arg]=q.data.split(':');let c=await one<Conversation>(this.db,'SELECT * FROM conversations WHERE id=? AND user_id=? AND chat_id=?',id,user,chat.id);
   if(!c||c.expires_at<time()){await this.say(key,chat.id,ui.expired,this.menu());return true;}
   if(['published','publish_failed','publish_unknown'].includes(c.state))return true;
   if(c.state==='publishing'&&action==='publish'){await this.publish(c,update.update_id);return true;}
   if(c.revision!==Number(revision)||((c.state==='cancelled'&&action!=='restore')||['resolved','publishing'].includes(c.state))){await this.say(key,chat.id,ui.stale);return true;}
   if(action==='restore'&&c.state==='cancelled'&&!await this.current(user)){
    await this.clearButtons(chat.id,q.message?.message_id);
    c=await this.update(c,c.draft_id?'preview':'collecting');
    if(c.draft_id)await this.prepare(c,key);else await this.show(c,key);return true;
   }
   if(action==='cancel'){
    await this.clearButtons(chat.id,q.message?.message_id);
    c=await this.update(c,'cancelled');
    await this.say(key,chat.id,'گزارش کنار گذاشته شد.',[[this.button(c,'↩ بازگردانی','restore')]]);return true;
   }
   if(action==='resume'){await this.show(c,key);return true;}
   if(action==='publish'&&['preview','clarifying'].includes(c.state)&&c.draft_id){
    if(await this.hasQueuedInput(user,update.update_id)){await this.say(key,chat.id,'پیام تازه‌ات رسید. پیش‌نویس بعدی رو بررسی کن.');return true;}
    await this.clearButtons(chat.id,q.message?.message_id);await this.publish(c,update.update_id);return true;}
   if(action==='options'&&c.state==='preview'){await this.say(key,chat.id,'می‌تونی عکس یا جزئیات اضافه کنی؛ ثبت با همین اطلاعات هم ممکنه.',[[this.button(c,ui.attach,'attach')],[this.button(c,ui.details,'details')],[this.button(c,ui.back,'back')]]);return true;}
   if(action==='enrich'&&c.state==='preview'){const report=JSON.parse(c.report_json) as Report;if(!report.follow_up_question||c.questions>=c.question_limit)return true;c=await this.update(c,'clarifying');const options=/موبایل|دسکتاپ/.test(report.follow_up_question)?['موبایل','دسکتاپ','مطمئن نیستم']:[];await execute(this.db,'UPDATE conversations SET question=?,questions=questions+1,options_json=? WHERE id=?',report.follow_up_question,JSON.stringify(options),c.id);await this.show(await this.load(c.id),key);return true;}
   if(action==='details'&&c.state==='preview'){
    const draft=await one<{title:string;body:string}>(this.db,'SELECT title,body FROM drafts WHERE id=?',c.draft_id);
    if(draft){const text=draft.title+'\n\n'+draft.body;for(let i=0;i<text.length;i+=2800)await this.say(key+':'+i,c.chat_id,text.slice(i,i+2800));}
    return true;
   }
   if(action==='edit'&&['preview','clarifying'].includes(c.state)){
    await this.clearButtons(chat.id,q.message?.message_id);
    c=await this.update(c,'editing_full');await this.showEditor(c,key);return true;
   }
   if(['title','body','other'].includes(action)&&['preview','editing_full'].includes(c.state)){await this.clearButtons(chat.id,q.message?.message_id);c=await this.update(c,'editing_'+action);await this.show(c,key);return true;}
   if(action==='back'&&(c.state.startsWith('editing_')||c.state==='preview')){await this.clearButtons(chat.id,q.message?.message_id);c=await this.update(c,'preview');await this.prepare(c,key);return true;}
   if(action==='solved'&&c.state==='help'){await this.update(c,'resolved');await this.say(key,chat.id,ui.resolved,this.menu());return true;}
   if(action==='unresolved'&&c.state==='help'){const r=rules(c.context);r.intent='bug';r.needs_clarification=true;r.next_question=ui.generic_question;c=await this.update(c,'clarifying',c.context,r);await execute(this.db,'UPDATE conversations SET question=?,questions=questions+1 WHERE id=?',ui.generic_question,c.id);await this.show(await this.load(c.id),key);return true;}
   if(action==='answer'&&c.state==='clarifying'){
    const option=(JSON.parse(c.options_json) as string[])[Number(arg)];if(!option)return true;
    if(option===ui.free){
     await this.markAnswer(c,q.message,this.answerLabel(option));
     c=await this.update(c,'clarifying');
     await this.say(key,chat.id,ui.free_prompt,[[this.button(c,ui.without,'ready')]]);return true;
    }
    await this.markAnswer(c,q.message,this.answerLabel(option));
    c=await this.update(c,'collecting',c.context+'\n'+option);await this.evaluate(c,key,true);return true;
   }
   if(action==='ready'&&['collecting','clarifying'].includes(c.state)){if(!await this.hasReportInput(c)){await this.show(c,key);return true;}await this.evaluate(c,key,c.state==='clarifying');return true;}
   if(action==='more'&&c.state==='preview'&&c.question_limit===2){await execute(this.db,'UPDATE conversations SET question_limit=3 WHERE id=?',c.id);await this.evaluate(await this.load(c.id),key);return true;}
   if(action==='attach'&&['preview','collecting'].includes(c.state)){c=await this.update(c,'collecting');await this.say(key,chat.id,ui.media_prompt,[[this.button(c,ui.done,'ready')]]);return true;}
   if(action==='remove_media'&&['preview','collecting'].includes(c.state)){await execute(this.db,'DELETE FROM intake_attachments WHERE conversation_id=? AND published=0',c.id);c=await this.update(c,'preview');await this.prepare(c,key);return true;}
   if(action==='different'&&c.state==='preview'){await execute(this.db,'UPDATE conversations SET ignore_duplicate=1 WHERE id=?',c.id);c=await this.update(c,'preview');await this.prepare(c,key);return true;}
   if(action==='duplicate'&&c.state==='preview'){
    const match=(JSON.parse(c.candidates_json) as Match[]).find(v=>v.number===Number(arg));if(!match)return true;
    const issue=await this.bridge.syncIssue(await this.bridge.issue(match.number),'duplicate:'+c.id);
    // The consent button authorizes publishing the cleaned report as a comment.
    await this.bridge.createBaleComment('duplicate:'+c.id+':'+c.revision,issue,(JSON.parse(c.report_json) as Report).summary,user);
    await this.clearButtons(chat.id,q.message?.message_id);
    await execute(this.db,'INSERT OR IGNORE INTO subscriptions(user_id,chat_id,issue_number) VALUES (?,?,?)',user,chat.id,match.number);
    await execute(this.db,"UPDATE conversations SET state='published',issue_number=?,revision=revision+1 WHERE id=? AND revision=?",match.number,c.id,c.revision);
    await this.say(key,chat.id,ui.duplicate+`\n#${match.number}\n${match.post?this.bridge.postLink(match.post):match.url}`,this.menu());return true;
   }
   await this.say(key,chat.id,ui.stale);return true;
  }
  if(!m)return false;
  let text=m.text??m.caption??'';
  if(text===ui.about||text==='❔ راهنما')text='/start';
  if(/^\/(start|help|new|my|continue|done|cancel|privacy|forget)(\s|$)/.test(text)){
   const command=text.split(/\s/)[0];let c=await this.current(user);
   if(command==='/help'){await this.say(key,chat.id,ui.quick_help,this.menu());return true;}
   if(command==='/my'){await this.mine(user,chat.id,key);return true;}
   if(command==='/privacy'){await this.say(key,chat.id,ui.privacy,this.menu());return true;}
   if(command==='/forget'){
    await execute(this.db,'DELETE FROM intake_attachments WHERE published=0 AND conversation_id IN (SELECT id FROM conversations WHERE user_id=?)',user);
    await execute(this.db,'DELETE FROM intake_inputs WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id=?)',user);
    await execute(this.db,'UPDATE ai_usage SET result_json=NULL WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id=?)',user);
    await execute(this.db,"UPDATE conversations SET state='cancelled',context='',report_json='{}',question=NULL,options_json='[]',revision=revision+1 WHERE user_id=?",user);
    await execute(this.db,'DELETE FROM subscriptions WHERE user_id=?',user);
    // Let the existing handler remove old drafts and reporter linkage too.
    return false;
   }
   if(command==='/cancel'){if(c)await this.update(c,'cancelled');return false;}
   if(command==='/continue'){
    if(c){await this.show(c,key);return true;}
    c=await one<Conversation>(this.db,`SELECT * FROM conversations WHERE user_id=? AND chat_id=? AND state IN ('collecting','preview','clarifying','editing_full','suspended') AND (context<>'' OR EXISTS(SELECT 1 FROM intake_attachments a WHERE a.conversation_id=conversations.id)) ORDER BY updated_at DESC,rowid DESC LIMIT 1`,user,chat.id);
    if(!c){await this.say(key,chat.id,ui.send,this.menu());return true;}
    await execute(this.db,'UPDATE conversations SET expires_at=? WHERE id=?',time()+86400,c.id);
    c=await this.update(c,c.draft_id?'preview':'collecting');
    if(c.draft_id)await this.prepare(await this.load(c.id),key);else await this.show(c,key);
    return true;
   }
   if(command==='/done'){if(c&&['collecting','clarifying'].includes(c.state)&&await this.hasReportInput(c))await this.evaluate(c,key,c.state==='clarifying');else if(c)await this.show(c,key);else await this.say(key,chat.id,ui.send);return true;}
   if(command==='/new'){c=await this.start(user,chat.id,update.update_id);if(c)await this.show(c,key);return true;}
   await this.welcome(user,chat.id,key,c);
   return true;
  }
  if(text===ui.mine){await this.mine(user,chat.id,key);return true;}
  
  if(text.startsWith('/'))return false;
  const previous=await one<{conversation_id:string;force_ready:number;kind:string}>(this.db,'SELECT conversation_id,force_ready,kind FROM intake_inputs WHERE event_id=?',key);
  if(previous){const saved=await this.load(previous.conversation_id);if(previous.kind!=='photo'&&saved.state==='collecting'&&saved.context)await this.evaluate(saved,key,!!previous.force_ready);else if(saved.state==='preview')await this.prepare(saved,key);else await this.show(saved,key);return true;}
  let c=await this.current(user);
  if(c?.state==='publishing')throw new Retryable('publishing_input_queued',10);
  if(!c)c=await this.start(user,chat.id,update.update_id);if(!c)return true;
  if(update.edited_message){await this.say(key,chat.id,ui.edit_prompt,[[this.button(c,ui.edit,'edit')]]);return true;}
  if((m.document&&!['image/png','image/jpeg','image/webp'].includes(m.document.mime_type??'')&&!m.voice&&!m.audio)){await this.say(key,chat.id,ui.unsupported);return true;}
  const voice=m.voice??m.audio;
  let voiceProgress:number|undefined;
  if(voice){
   const ai=this.bridge.env.AI;
   if(!ai&&!(this.bridge.env.NEVISA_ASR_ENABLED==='true'&&this.bridge.env.NEVISA_API_KEY)){await this.say(key,chat.id,'فعلاً تبدیل پیام صوتی در دسترس نیست. لطفاً متن گزارش رو بفرست.');return true;}
   voiceProgress=(await this.progress(chat.id,key,'⏳ پیام صوتی رسید. دارم متنش رو آماده می‌کنم…'))?.message_id;
  }
  try{
   if(voice){
    const result=await transcribeVoice(this.bridge.api,this.bridge.env,voice,key);
    if('error' in result){
     await this.say(key,chat.id,result.error==='too_large'?'حجم پیام صوتی بیشتر از ۱ مگابایته. لطفاً پیام کوتاه‌تری بفرست.':result.error==='transcript_too_long'?'متن پیام صوتی برای یک گزارش طولانیه. لطفاً کوتاه‌ترش کن.':'نتونستم پیام صوتی رو به متن تبدیل کنم. دوباره بفرست یا توضیحت رو بنویس.');
     return true;
    }
    text=[result.text,text].filter(Boolean).join('\n');
    const transcript=redact(text).text;
    const combined=[c.context,transcript].filter(Boolean).join('\n');
    if(combined.length>7000){await this.say(key,chat.id,ui.long);return true;}
    const cleaned=await analyze({...this.bridge.env,AI_TIMEOUT_MS:'10000'},c.id,key,combined);
    const analysis=await one<{state:string}>(this.db,'SELECT state FROM ai_usage WHERE id=?','ai:'+key);
    if(!['done','done_qwen','done_mistral'].includes(analysis?.state??'')){
     // Recover the transcript privately. No public draft or publish button is created.
     await this.say(key,chat.id,ui.audio_review+'\n\n'+transcript);
     return true;
    }
    text=c.state==='editing_title'?cleaned.title:cleaned.summary;

   }
   if(text.length>2800||c.context.length+text.length>7000){await this.say(key,chat.id,ui.long);return true;}
   if(!voice&&(m.photo?.length||m.document)){
    const photos=m.photo??(m.document?[m.document]:[]);const result=await attachImage(this.db,this.bridge.api,c.id,key,photos);
    if(result==='saved'||text.trim()){
     await this.clearDraftButtons(c);
     await execute(this.db,'UPDATE conversations SET expires_at=? WHERE id=?',time()+86400,c.id);
     await execute(this.db,"INSERT OR IGNORE INTO intake_inputs(event_id,conversation_id,text,kind) VALUES (?,?,?,'append')",key,c.id,redact(text).text);
     c=await this.load(c.id);
     if(result!=='saved')await this.say(key+':photo-error',chat.id,result==='limit'?ui.media_limit:result==='too_large'?ui.media_large:ui.media_error);
     await this.evaluate(c,key);return true;
    }
    await this.say(key,chat.id,result==='limit'?ui.media_limit:result==='too_large'?ui.media_large:ui.media_error);
    return true;
   }
   if(!text.trim()){await this.say(key,chat.id,ui.unsupported);return true;}
   await this.clearDraftButtons(c);
   const clean=redact(text);
   await execute(this.db,'UPDATE conversations SET expires_at=? WHERE id=?',time()+86400,c.id);
   const replace=clean.text.match(/^(?:عبارت|کلمه)?\s*«([^»]+)»\s*(?:رو|را)?\s*(?:با|به)\s*«([^»]+)»\s*(?:عوض کن|تغییر بده|جایگزین کن)[.!؟]?$/u);
   if(replace&&['preview','clarifying','editing_full'].includes(c.state)){
    const [,before,after]=replace;
    const report=JSON.parse(c.report_json) as Report;
    if(!report.title.includes(before)&&!report.summary.includes(before)){
     await this.say(key,chat.id,'این عبارت رو در عنوان یا شرح پیدا نکردم. متن دقیقش رو بفرست.');
     await this.preview(c,key);return true;
    }
    const change=(value:string)=>value.replaceAll(before,()=>after);
    const revised={...report,title:change(report.title),summary:change(report.summary),current_behavior:change(report.current_behavior),expected_behavior:change(report.expected_behavior),reproduction_steps:report.reproduction_steps.map(change)};
    c=await this.update(c,'preview',change(c.context),revised);
    await this.prepare(c,key);return true;
   }
   if(c.state==='editing_full'){await this.showEditor(c,key);return true;}
   if(c.state.startsWith('editing_')){
    const kind=c.state==='editing_title'?'title':c.state==='editing_body'?'body':'append';
    await execute(this.db,'INSERT OR IGNORE INTO intake_inputs(event_id,conversation_id,force_ready,text,kind) VALUES (?,?,?,?,?)',key,c.id,1,kind==='title'?clean.text.slice(0,120):clean.text,kind);
    c=await this.load(c.id);
    if(kind==='append')await this.evaluate(c,key,true,voiceProgress,!!voice);else await this.prepare(c,key);return true;
   }
   const wasQuestion=c.state==='clarifying';
   await execute(this.db,'INSERT OR IGNORE INTO intake_inputs(event_id,conversation_id,force_ready,text) VALUES (?,?,?,?)',key,c.id,wasQuestion?1:0,clean.text);
   c=await this.load(c.id);await this.evaluate(c,key,voice?false:wasQuestion,voiceProgress,!!voice);return true;
  }finally{if(voice)await this.finishProgress(chat.id,voiceProgress);}
 }
}
