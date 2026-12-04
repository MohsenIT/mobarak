import {transcribeNevisa} from '../src/nevisa.ts';
// Local only. No public messages, real credentials or paid model calls.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Bridge,drain,type BridgeEnv} from '../src/bridge.ts';
import {Intake,type IntakeUpdate,type Conversation} from '../src/intake.ts';
import type {Database} from '../src/db.ts';
import {analyze} from '../src/ai-intake.ts';
import {rules} from '../src/intake-domain.ts';
import {mediaResponse,attachImage,visionImages} from '../src/attachments.ts';
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ready")}}',d1Databases:{DB:'intake-test'}}));
const originalFetch=globalThis.fetch;
try{
 const db=await mf.getD1Database('DB');for(const file of ['0001_phase_zero.sql','0002_bridge.sql','0003_transport.sql','0004_intake.sql','0005_comment_replies.sql'])await db.exec((await readFile('migrations/'+file,'utf8')).replaceAll('\n',' '));
 let queries=0;const realDB=db as unknown as Database;const countedDB:Database={prepare(sql:string){queries++;return realDB.prepare(sql);}};
 const env:BridgeEnv={DB:countedDB,BALE_TOKEN:'test',GITHUB_TOKEN:'test',GITHUB_REPO:'example/project',BALE_CHANNEL_ID:'100',BALE_GROUP_ID:'200',BALE_CHANNEL_USERNAME:'channel',BALE_BOT_ID:'99',BALE_WEBHOOK_SECRET:'b',GITHUB_WEBHOOK_SECRET:'g',ADMIN_SECRET:'a',BRIDGE_ENABLED:'true',INTAKE_ENABLED:'true',PUBLIC_BASE_URL:'https://bridge.test',GITHUB_GOVERNANCE_READY:'true'};
 const sent:{method:string;data:Record<string,unknown>}[]=[];let sequence=100,issues=0,paid=0;let denyCreate=false;let aiBad=false;let aiBalance=false;let aiVagueImage=false;let comments=0;let photoBytes=new Uint8Array([255,216,255,1,2,3]);let photoPath='photos/test.jpg';
 const issue={id:50,number:42,title:'',body:'',state:'open',html_url:'https://github.com/example/project/issues/42',labels:[],updated_at:'2026-11-11T12:00:00Z'};
 let nevisaUploads=0,nevisaPolls=0;
 const modelFetch=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.origin!=='https://persianspeech.com')return modelFetch(input,init);
  assert.equal(new Headers(init?.headers).get('X-API-Key'),'nevisa-test-key');
  assert.equal(init?.redirect,'manual');
  if(url.pathname==='/api/jobs/upload/'){
   nevisaUploads++;
   assert.ok(init?.body instanceof FormData);
   assert.equal(init.body.get('language'),'fa');
   assert.equal(init.body.get('engine'),'nevisa-file');
   assert.equal((init.body.get('audio') as File).name,'report.ogg');
   return Response.json({created:[{job_key:'job-test'}],errors:[]});
  }
  assert.equal(url.pathname,'/api/jobs/job-test/');
  nevisaPolls++;
  return Response.json(nevisaPolls===1?{status:'processing'}:{status:'completed',result_text:'متن نمونه'});
 };
 const audioFixture=new TextEncoder().encode('OggS-test-data');
 assert.equal(await transcribeNevisa(env.DB,'sample-audio','nevisa-test-key',audioFixture),'متن نمونه');
 assert.equal(await transcribeNevisa(env.DB,'sample-audio','nevisa-test-key',audioFixture),'متن نمونه');
 assert.equal(nevisaUploads,1,'provider upload must not consume credit twice on replay');
 globalThis.fetch=modelFetch;
 globalThis.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=new URL(String(input));const data=typeof init?.body==='string'?JSON.parse(init.body):{};
  if(url.hostname==='model.test'||url.hostname==='coarena.ai'){assert.equal(init?.redirect,'manual');paid++;if(aiBalance)return Response.json({error:{code:'insufficient_balance'}},{status:429});if(aiBad)return new Response('bad',{status:503});return Response.json({choices:[{message:{content:JSON.stringify({...rules('وقتی پنل تحلیل بسته می‌شود موقعیت مطالعه به ابتدای صفحه می‌رود.'),environment:{browser:'imaginary'},...(aiVagueImage?{needs_clarification:true,next_question:'کدام قسمت تصویر مشکل دارد؟',missing_critical_info:['شرح مشکل']}: {})})}}],usage:{prompt_tokens:120,completion_tokens:80}});}
  if(url.pathname.startsWith('/file/'))return new Response(photoBytes,{headers:{'Content-Type':'image/jpeg'}});
  if(url.hostname==='tapi.bale.ai'){const method=url.pathname.split('/').at(-1)!;sent.push({method,data});return Response.json({ok:true,result:method==='sendMessage'?{message_id:sequence++}:method==='getFile'?{file_path:photoPath,file_size:photoBytes.length}:true});}
  if(url.pathname==='/search/issues')return Response.json({items:issues?[issue]:[]});
  if(url.pathname.endsWith('/issues')&&init?.method==='POST'){if(denyCreate)return Response.json({}, {status:422});issues++;Object.assign(issue,data);assert.equal(data.type,'Bug');return Response.json(issue);}
  if(url.pathname.endsWith('/comments')&&init?.method==='POST'){comments++;return Response.json({id:900+comments,body:data.body,html_url:'https://github.com/example/project/issues/42#issuecomment-901',user:{login:'bridge'}});}
  if(url.pathname.endsWith('/issues/42'))return Response.json(issue);
  throw Error('Unexpected synthetic route '+url.pathname);
 };
 const bridge=new Bridge(env),intake=new Intake(bridge);let event=0;
 async function message(text:string,user=1,extra:Record<string,unknown>={}){const u={update_id:++event,message:{message_id:event,from:{id:user},chat:{id:user,type:'private'},text,...extra}};queries=0;await bridge.onBale(u);assert.ok(queries<=40,'private message D1 query budget: '+queries);return u;}
 async function current(user=1){return await db.prepare('SELECT * FROM conversations WHERE user_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 1').bind(user).first<Conversation>();}
 async function click(action:string,user=1,arg?:string,c?:Conversation){c??=await current(user);const u:IntakeUpdate={update_id:++event,callback_query:{id:'q'+event,from:{id:user},message:{message_id:1,chat:{id:user,type:'private'}},data:`i:${action}:${c!.id}:${c!.revision}${arg?':'+arg:''}`}};queries=0;await intake.handle(u);assert.ok(queries<=40,'callback D1 query budget: '+queries);return u;}
 const first=await message('وقتی توی موبایل روی واژه می‌زنم و پنل تحلیل رو می‌بندم، جای مطالعه‌ام گم می‌شه.');
 let c=(await current())!;assert.equal(c.state,'preview');assert.equal(c.questions,0);assert.equal(issues,0);
 await bridge.onBale(first);assert.equal((await current())!.context.split('وقتی').length,2,'replayed user input must not append twice');
 await click('publish',2,undefined,c);assert.equal(issues,0,'another user cannot approve');
 const approve=await click('publish');await intake.handle(approve);assert.equal(issues,1);assert.equal((await current())!.state,'published');
 assert.ok(sent.filter(s=>s.method==='sendMessage'&&s.data.chat_id===1&&s.data.reply_markup).every(s=>((s.data.reply_markup as {inline_keyboard:unknown[][]}).inline_keyboard).every(row=>row.length<=2)),'buttons must have at most two columns');
 assert.equal(sent.filter(s=>s.method==='sendMessage'&&s.data.chat_id===100).length,1,'one channel post');

 const post=sent.find(s=>s.data.chat_id===100)!;
 await bridge.onBale({update_id:++event,message:{message_id:500,from:{id:99,is_bot:true,username:'channel'},chat:{id:200,type:'group'},text:String(post.data.text)}});
 await bridge.onBale({update_id:++event,message:{message_id:501,message_thread_id:500,from:{id:4,is_bot:false},chat:{id:200,type:'group'},text:'ممنون'}});assert.equal(comments,0);
 await bridge.onBale({update_id:++event,message:{message_id:502,message_thread_id:500,from:{id:4,is_bot:false},chat:{id:200,type:'group'},text:'در مرورگر فایرفاکس هم همین خطا رخ می‌دهد و تلفن 09123456789 است.'}});assert.equal(comments,1);
 await message(first.message.text,3);await click('duplicate',3,'42');assert.equal(issues,1);assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE user_id=3 AND issue_number=42').first<{n:number}>())!.n,1);
 assert.equal(comments,2,'consented duplicate adds one comment, not an issue');
 Object.assign(issue,{labels:['bug','area:reader'],updated_at:'2026-11-11T12:01:00Z'});await bridge.onGitHub({repository:{full_name:'example/project'},issue},'issues','minor-label');
 assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind='status'").first<{n:number}>())!.n,0,'minor technical labels do not notify');
 Object.assign(issue,{state:'closed',state_reason:'completed',updated_at:'2026-11-11T12:02:00Z'});await bridge.onGitHub({repository:{full_name:'example/project'},issue},'issues','closed');
 for(let n=0;n<6;n++)await drain(env);
 assert.ok(sent.some(s=>s.data.chat_id===3&&String(s.data.text).includes('بسته‌شده')));assert.equal(sent.some(s=>s.data.chat_id===4),false,'group participation alone cannot trigger private messages');
 await message('/new');await message('جستجو خرابه.');c=(await current())!;assert.equal(c.state,'clarifying');assert.equal(c.questions,1);
 await click('answer',1,'1');assert.ok(sent.some(s=>s.method==='editMessageText'&&s.data.message_id===1&&String(s.data.text).includes('انتخابت: ⚠️ نتیجه اشتباهه')));c=(await current())!;assert.equal(c.state,'preview');assert.equal(c.questions,1);
 const old={...c};await click('details');assert.ok(sent.some(s=>String(s.data.text).includes('### Summary')));await click('edit');assert.equal((await current())!.state,'editing_full');await click('title');await message('عنوان اصلاح‌شده');c=(await current())!;assert.equal(JSON.parse(c.report_json).title,'عنوان اصلاح‌شده');assert.ok(c.context.includes('جستجو'));assert.equal(JSON.parse(c.report_json).summary,JSON.parse(old.report_json).summary);await click('edit');await click('body');await click('back');assert.equal(JSON.parse((await current())!.report_json).summary,JSON.parse(old.report_json).summary);
 await click('publish',1,undefined,old);assert.equal(issues,1,'stale button cannot publish');
 env.INTAKE_SUPPORT_ENABLED='true';await message('/new');await message('چطور ترجمه رو عوض کنم؟');assert.equal((await current())!.state,'help');await click('solved');assert.equal((await current())!.state,'resolved');assert.equal(issues,1);delete env.INTAKE_SUPPORT_ENABLED;
 await message('/new');await message('ترجمه آیه ۱۴ سوره طه یه مشکلی داره.');c=(await current())!;assert.equal(c.state,'clarifying');await message('بخشی از جمله نمایش داده نمی‌شود و با منبع چاپی فرق دارد.');c=(await current())!;assert.equal(c.state,'preview');assert.equal(JSON.parse(c.report_json).needs_human_review,true);
 await message('/new');await message('جستجو خرابه.');c=(await current())!;await db.prepare('UPDATE conversations SET questions=2 WHERE id=?').bind(c.id).run();await intake.evaluate(await intake.load(c.id),'cap');assert.equal((await current())!.state,'preview');assert.equal((await current())!.questions,2);
 await message('/new');await message('موقع بستن پنل تحلیل به جای قبلی مطالعه برنمی‌گردم. ایمیل a@example.com و تلفن 09123456789');c=(await current())!;assert.equal(c.context.includes('example.com'),false);assert.equal(c.report_json.includes('091234'),false);
 await message('/start');assert.ok(sent.some(s=>String(s.data.text).includes('نیمه‌تمام')));await message('/continue');assert.equal((await current())!.id,c.id);
 await message('',1,{photo:[{file_id:'test-photo',file_size:6,width:100,height:100}]});c=(await current())!;assert.ok(['preview','clarifying'].includes(c.state));
 const media=await db.prepare('SELECT id,published FROM intake_attachments WHERE conversation_id=?').bind(c.id).first<{id:string;published:number}>();assert.ok(media);assert.equal((await mediaResponse(env.DB,media.id)).status,404);
 await db.prepare('UPDATE intake_attachments SET published=1 WHERE id=?').bind(media.id).run();assert.equal((await mediaResponse(env.DB,media.id)).status,200);
 const big=new Uint8Array(700*1024);big.set([255,216,255]);photoBytes=big;photoPath='photos/test+file=.jpg';
 assert.equal(await attachImage(env.DB,bridge.api,c.id,'larger-image',[{file_id:'large',file_size:big.length,width:900,height:1200}]),'saved','a normal image above 512 KiB must be accepted');
 photoPath='https://evil.test/file.jpg';assert.equal(await attachImage(env.DB,bridge.api,c.id,'wrong-host',[{file_id:'bad'}]),'download_error');
 photoPath='https://tapi.bale.ai/file/bottest/photos/test.jpg';assert.equal(await attachImage(env.DB,bridge.api,c.id,'absolute-path',[{file_id:'absolute'}]),'saved');
 const visual=await visionImages(env.DB,c.id);assert.equal(visual.length,2);assert.equal(visual[0].mime,'image/jpeg');assert.ok(visual[0].base64.length>700000);
 photoBytes=new Uint8Array([255,216,255,1,2,3]);photoPath='photos/test.jpg';
 await message('/new');await message('رفتن به سوره بعد با درگ کار نمی‌کنه ولی سوره قبل کار می‌کنه.');c=(await current())!;assert.equal(c.state,'preview');assert.equal(c.questions,0);assert.ok(JSON.parse(c.report_json).follow_up_question);await click('enrich');assert.equal((await current())!.state,'clarifying');await click('ready');assert.equal((await current())!.state,'preview','optional implementation detail must never block submission');
 await message('',1,{voice:{file_id:'voice'}});assert.ok(String(sent.at(-1)!.data.text).includes('تبدیل پیام صوتی'));
 await message('/new',8);
 assert.equal(sent.at(-1)!.data.reply_markup,undefined,'empty report prompt needs no buttons');
 await click('ready',8);
 await message('/done',8);
 assert.equal((await current(8))!.state,'collecting','empty reports cannot enter analysis through old buttons or /done');
 const savedFlags={AI_ENABLED:env.AI_ENABLED,AI_API_TOKEN:env.AI_API_TOKEN,AI_ENDPOINT:env.AI_ENDPOINT,AI_MODEL:env.AI_MODEL,AI_VISION_ENABLED:env.AI_VISION_ENABLED,AI_INPUT_TOMAN_PER_MILLION:env.AI_INPUT_TOMAN_PER_MILLION,AI_OUTPUT_TOMAN_PER_MILLION:env.AI_OUTPUT_TOMAN_PER_MILLION,AI_REPORT_BUDGET_TOMAN:env.AI_REPORT_BUDGET_TOMAN};
 Object.assign(env,{AI_ENABLED:'true',AI_API_TOKEN:'mock',AI_ENDPOINT:'https://model.test/v1/chat/completions',AI_MODEL:'mock',AI_INPUT_TOMAN_PER_MILLION:'800',AI_OUTPUT_TOMAN_PER_MILLION:'4600',AI_REPORT_BUDGET_TOMAN:'100'});
 let transcriptions=0;
 env.AI={run:async(model,input)=>{
  assert.equal(model,'@cf/openai/whisper-large-v3-turbo');
  assert.equal(input.language,'fa');
  assert.equal(input.beam_size,5);
  assert.equal(input.condition_on_previous_text,false);
  assert.ok(sent.some(s=>s.data.chat_id===7&&String(s.data.text).startsWith('⏳ پیام صوتی رسید')));
  transcriptions++;
  return {text:'پنل تخلیل بسته میسه جای مطالعه اول میره'};
 }};
 const voiceUpdate=await message('',7,{voice:{file_id:'voice',duration:1000}});
 assert.equal((await current(7))!.state,'preview');
 assert.match((await current(7))!.context,/موقعیت مطالعه/);
 assert.equal(issues,1,'voice still requires approval before publication');
 assert.ok(sent.some(s=>s.method==='deleteMessage'&&s.data.chat_id===7));
 await bridge.onBale(voiceUpdate);
 assert.equal(transcriptions,1,'duplicate voice does not transcribe again');
 await message('',7,{voice:{file_id:'second-voice',duration:15000}});
 assert.equal(transcriptions,2,'undocumented Bale duration must not reject short downloads');
 aiBad=true;
 await message('',9,{voice:{file_id:'garbled'}});
 assert.equal((await current(9))!.state,'collecting');
 assert.equal((await current(9))!.context,'','raw transcription is never offered for approval');
  const audioRecovery=sent.find(s=>s.data.chat_id===9&&String(s.data.text).includes('جاهای اشتباه رو درست کن'));
 assert.ok(audioRecovery);
 assert.match(String(audioRecovery.data.text),/پنل تخلیل/);
 assert.equal(audioRecovery.data.reply_markup,undefined,'private transcription cannot be published directly');
 await message('وقتی پنل تحلیل بسته می‌شود جای مطالعه به ابتدای صفحه می‌رود.',9);
 assert.equal((await current(9))!.state,'preview','corrected text continues the same report when AI is unavailable');
 aiBad=false;
 delete env.AI;
 // Photo-only intake must reach the model when the user finishes, without a caption form.

 Object.assign(env,{AI_ENABLED:'true',AI_API_TOKEN:'mock',AI_ENDPOINT:'https://model.test/v1/chat/completions',AI_MODEL:'mock',AI_VISION_ENABLED:'true',AI_INPUT_TOMAN_PER_MILLION:'800',AI_OUTPUT_TOMAN_PER_MILLION:'4600',AI_REPORT_BUDGET_TOMAN:'100'});
 await message('',5,{photo:[{file_id:'photo-only',file_size:6,width:100,height:100}]});assert.equal((await current(5))!.context,'');assert.ok(paid>0,'photo is analyzed immediately');assert.equal((await current(5))!.state,'preview');aiVagueImage=true;await message('',6,{photo:[{file_id:'ambiguous-photo',file_size:6,width:100,height:100}]});assert.equal((await current(6))!.state,'clarifying','finishing uploads is not consent to skip a core ambiguity');await click('ready',6);assert.equal((await current(6))!.state,'preview','explicit skip still continues with known information');aiVagueImage=false;Object.assign(env,savedFlags);paid=0;
 const aiEnv={...env,AI_ENABLED:'true',AI_API_TOKEN:'mock',AI_ENDPOINT:'https://model.test/v1/chat/completions',AI_MODEL:'mock-small',AI_INPUT_TOMAN_PER_MILLION:'800',AI_OUTPUT_TOMAN_PER_MILLION:'4600',AI_REPORT_BUDGET_TOMAN:'100'};
 const r=await analyze(aiEnv,c.id,'ai-first',c.context);assert.equal(r.environment.browser,undefined);await analyze(aiEnv,c.id,'ai-first',c.context);assert.equal(paid,1,'replayed event must not pay again');
 aiBad=true;await analyze(aiEnv,c.id,'ai-failure',c.context);assert.equal(paid,2);await analyze(aiEnv,c.id,'ai-third',c.context);await analyze(aiEnv,c.id,'ai-fourth',c.context);assert.equal(paid,3,'normal report capped at three calls');
 await analyze({...aiEnv,AI_REPORT_BUDGET_TOMAN:'0'},c.id,'no-budget',c.context);assert.equal(paid,3);
 await db.prepare('UPDATE conversations SET ai_calls=0,reserved_cost=0 WHERE id=?').bind(c.id).run();aiBalance=true;await analyze(aiEnv,c.id,'empty-balance',c.context);const rejected=await db.prepare("SELECT state,estimated_cost FROM ai_usage WHERE id='ai:empty-balance'").first<{state:string;estimated_cost:number}>();assert.equal(rejected!.state,'rejected_balance');assert.equal(rejected!.estimated_cost,0);
 await db.prepare('UPDATE conversations SET ai_calls=0,reserved_cost=0 WHERE id=?').bind(c.id).run();aiBad=false;aiBalance=false;
 const freeEnv={...aiEnv,AI_FREE_ONLY:'true',AI_ENDPOINT:'https://coarena.ai/api/v1/chat/completions',AI_REPORT_BUDGET_TOMAN:'0',AI_INPUT_TOMAN_PER_MILLION:'0',AI_OUTPUT_TOMAN_PER_MILLION:'0'};
 const beforeFree=paid;await analyze({...freeEnv,AI_ENDPOINT:'https://model.test/v1/chat/completions'},c.id,'free-wrong-host',c.context);assert.equal(paid,beforeFree);
 await analyze(freeEnv,c.id,'free-allowed',c.context);assert.equal(paid,beforeFree+1);
 const freeUsage=await db.prepare("SELECT estimated_cost,state FROM ai_usage WHERE id='ai:free-allowed'").first<{estimated_cost:number;state:string}>();assert.equal(freeUsage!.estimated_cost,0);assert.equal(freeUsage!.state,'done');
 let qwenCalls=0;
 const withQwen={...freeEnv,AI:{run:async(model:string)=>{
  assert.equal(model,'@cf/qwen/qwen3.8-27b');qwenCalls++;
  return {response:JSON.stringify({title:'عنوان از مدل پشتیبان',summary:'شرح کوتاه گزارش',intent:'bug',area:'reader'})};
 }}};
 await analyze(withQwen,c.id,'primary-with-standby',c.context);
 assert.equal(qwenCalls,0);
 aiBad=true;
 assert.equal((await analyze(withQwen,c.id,'standby-on-error',c.context)).title,'عنوان از مدل پشتیبان');
 await analyze(withQwen,c.id,'standby-on-error',c.context);
 assert.equal(qwenCalls,1);
 await db.prepare("INSERT INTO conversations(id,user_id,chat_id,expires_at) VALUES ('standby-test',0,0,unixepoch()+60)").run();
 const standby=await analyze({...freeEnv,AI:{run:async model=>{
  if(model.includes('qwen'))throw Error('qwen_unavailable');
  assert.match(model,/mistral-small/);
  return {response:JSON.stringify({title:'عنوان پشتیبان میسترال',summary:'شرح خوانا',intent:'bug',area:'reader'})};
 }}},'standby-test','standby-mistral',c.context);
 assert.equal(standby.title,'عنوان پشتیبان میسترال');
 aiBad=false;
 await message('در نمایش قرآن بعد از بستن پنل، صفحه به ابتدای سوره برمی‌گردد.',10);
 let partial=(await current(10))!;
 if(JSON.parse(partial.candidates_json).length){await click('different',10);partial=(await current(10))!;}
 await click('cancel',10);assert.equal((await current(10))!.state,'cancelled');
 const cancelled=await db.prepare("SELECT * FROM conversations WHERE id=?").bind(partial.id).first<Conversation>();
 await click('restore',10,undefined,cancelled!);
 assert.equal(JSON.parse((await current(10))!.report_json).summary,JSON.parse(partial.report_json).summary);
 denyCreate=true;
 await click('publish',10);assert.equal((await current(10))!.state,'publish_failed','definite failure releases active conversation');
 denyCreate=false;
 await message('کاش موقع خواندن می‌شد آیه را نشان‌گذاری کرد.',10);
 assert.notEqual((await current(10))!.id,partial.id);
 const queued={update_id:event+2,message:{message_id:event+2,text:'جزئیات بعدی',from:{id:11},chat:{id:11,type:'private'}}};
 await db.prepare("INSERT INTO events(id,source,kind,payload_json) VALUES ('bale:test-queued','bale','update',?)").bind(JSON.stringify(queued)).run();
 await message('در صفحهٔ قرآن دکمهٔ تحلیل باز نمی‌شود.',11);
 assert.equal((await current(11))!.state,'collecting','known newer input suppresses earlier preview');
 await db.prepare("DELETE FROM events WHERE id='bale:test-queued'").run();
 await bridge.onBale(queued);
 assert.match((await current(11))!.context,/جزئیات بعدی/);
 await message('/my');assert.ok(sent.some(s=>String(s.data.text).includes('#42')));
 await message('/forget');assert.equal((await current())!.context,'');assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE user_id=1').first<{n:number}>())!.n,0);
 console.log('PASS: zero-question report, one-question clarification, cap, consent, ownership, replay, correction, FAQ, content review, resume, privacy, image publication gate, AI fallback and budget, subscriptions and forget');
}finally{globalThis.fetch=originalFetch;await mf.dispose();}
