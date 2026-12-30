import assert from 'node:assert/strict';
const settings={INQUIRY_ALLOWED_ORIGINS:'https://example.test',SUPABASE_URL:'https://db.example.test',SUPABASE_SERVICE_ROLE_KEY:'fake',TURNSTILE_SECRET_KEY:'fake',INQUIRY_RATE_SECRET:'fake-secret',RESEND_API_KEY:'fake',INQUIRY_FROM_EMAIL:'Smart Mind Tutors <support@example.test>',INQUIRY_ADMIN_EMAIL:'chukwukaegbuiwe@gmail.com'};
let handler, mode='success', calls=[];
globalThis.Deno={env:{get:k=>settings[k]},serve:fn=>{handler=fn}};
globalThis.fetch=async (url,opts)=>{
 calls.push({url,opts});
 if(url.includes('siteverify'))return Response.json({success:mode!=='captcha',hostname:'example.test'});
 if(url.includes('/rpc/submit_inquiry')){
  if(mode==='rate')return Response.json({message:'rate_limit'},{status:400});
  return Response.json([{inquiry_id:'test-id',is_new:mode!=='duplicate',confirmation_status:'sent'}]);
 }
 if(url.includes('resend.com')){let body=JSON.parse(opts.body);return mode==='mail-fail'&&body.to[0]==='parent@example.test'?Response.json({error:'test'},{status:400}):Response.json({id:'mail'});}
 if(url.includes('/inquiries?'))return new Response(null,{status:204});
 throw Error('Unexpected network request: '+url);
};
await import('./supabase/functions/submit-inquiry/index.ts');
const payload={name:'Fictional Guardian',email:'parent@example.test',phone:'+1234567890',country:'Test country',age:'7-11',curriculum:'British',program:'stem',stem:'Coding',format:'Online — group',message:'Fictional learning goals',consent:true,website:'',turnstileToken:'test-token',requestId:'8d31d302-7869-4cc4-859c-7ef62233b672'};
const req=(data,origin='https://example.test')=>new Request('https://db.example.test/functions/v1/submit-inquiry',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','cf-connecting-ip':'192.0.2.1'},body:JSON.stringify(data)});
async function run(m,data=payload,origin='https://example.test'){mode=m;calls=[];let r=await handler(req(data,origin));return {r,b:await r.json().catch(()=>null),calls:[...calls]};}
let t=await run('success');assert.equal(t.r.status,200);assert.equal(t.b.emailStatus,'sent');assert.equal(t.calls.filter(c=>c.url.includes('resend.com')).length,2);
let admin=t.calls.find(c=>c.url.includes('resend.com')&&JSON.parse(c.opts.body).to[0]===settings.INQUIRY_ADMIN_EMAIL);assert.ok(admin);assert.ok(JSON.parse(admin.opts.body).text.includes('Coding'));
let db=t.calls.find(c=>c.url.includes('/rpc/'));assert.ok(JSON.parse(db.opts.body).p_ip_hash.length===64);assert.equal(JSON.parse(db.opts.body).p_stem_interest,'Coding');
t=await run('mail-fail');assert.equal(t.r.status,200);assert.equal(t.b.emailStatus,'failed');assert.equal(JSON.parse(t.calls.find(c=>c.url.includes('/inquiries?')).opts.body).parent_email_status,'failed');
t=await run('duplicate');assert.equal(t.r.status,200);assert.equal(t.calls.filter(c=>c.url.includes('resend.com')).length,0);
t=await run('captcha');assert.equal(t.r.status,400);assert.equal(t.calls.length,1);
t=await run('rate');assert.equal(t.r.status,429);assert.equal(t.calls.filter(c=>c.url.includes('resend.com')).length,0);
t=await run('success',{...payload,consent:false});assert.equal(t.r.status,400);assert.equal(t.calls.length,0);
t=await run('success',{...payload,program:'x'});assert.equal(t.r.status,400);assert.equal(t.calls.length,0);
t=await run('success',payload,'https://untrusted.test');assert.equal(t.r.status,403);assert.equal(t.calls.length,0);
console.log('PASS: success, correct admin recipient, email failure, duplicate, CAPTCHA refusal, rate limit, consent/validation, origin rejection. External calls mocked.');
