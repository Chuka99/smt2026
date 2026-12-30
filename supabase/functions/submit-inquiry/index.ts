// Public write-only endpoint. CAPTCHA and quotas protect the submission and email path.
const env = (name: string) => Deno.env.get(name) || "";
const programmes: Record<string,string> = {
  primary:"Primary school support",secondary:"Secondary school support",exam:"Exam preparation",
  subject:"Subject-focused tuition",stem:"STEM & Digital Innovation",pricing:"Programme pricing",
  educator:"Educator enquiry",other:"Other / not sure"
};
const curriculum = ["Nigerian","British","American","Canadian","Other / not sure"];
const ageGroups = ["7-11","12-14","15-18","other"];
const formats = ["Not sure yet","Online — one-to-one","Online — group","In person — one-to-one","In person — group"];
const stemAreas = ["Coding","Design","Artificial Intelligence (AI)","Games Development","VR & AR","Mobile App Development"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function canonical(value: unknown, max: number): string {
  if(typeof value !== "string") throw new Error("invalid");
  const s=value.trim(); if(s.length>max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s))throw new Error("invalid"); return s;
}
function parse(data: Record<string,unknown>) {
  if(!data || typeof data!=="object" || Array.isArray(data)) throw new Error("invalid");
  const name=canonical(data.name,100), email=canonical(data.email,254).toLowerCase(),
    phone=canonical(data.phone??"",30), country=canonical(data.country,80), age=canonical(data.age,12),
    curr=canonical(data.curriculum,40), program=canonical(data.program,20), stem=canonical(data.stem??"",50),
    format=canonical(data.format,40), message=canonical(data.message??"",800),
    token=canonical(data.turnstileToken,2048), requestId=canonical(data.requestId,36);
  if(!name||!EMAIL.test(email)||!country||!ageGroups.includes(age)||!curriculum.includes(curr)||
    !Object.hasOwn(programmes,program)||!formats.includes(format)|| (stem&&(!stemAreas.includes(stem)||program!=="stem"))||
    (phone&&!/^[+0-9 ().-]{5,30}$/.test(phone))||data.consent!==true||!UUID.test(requestId)||!token||data.website)throw new Error("invalid");
  return {name,email,phone,country,age,curr,program,stem,format,message,token,requestId};
}
async function hashedIp(ip: string) {
  if(!ip) return null;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env("INQUIRY_RATE_SECRET")),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function sendMail(to: string, subject: string, text: string, key: string, replyTo?: string) {
  const res=await fetch("https://api.resend.com/emails",{
    method:"POST",headers:{"Authorization":"Bearer "+env("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":key},
    body:JSON.stringify({from:env("INQUIRY_FROM_EMAIL"),to:[to],subject,text,...(replyTo?{reply_to:replyTo}:{})}),
    signal:AbortSignal.timeout(10000)
  });
  if(!res.ok)throw new Error("delivery");
}
Deno.serve(async (req: Request) => {
  const origin=req.headers.get("origin")||"";
  const allowed=env("INQUIRY_ALLOWED_ORIGINS").split(",").map(o=>o.trim()).filter(Boolean);
  const cors: Record<string,string> = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type","Vary":"Origin","Cache-Control":"no-store"};
  const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(!allowed.includes(origin)||!origin||origin==="null")return new Response("Forbidden",{status:403});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return json(405,{ok:false,message:"Method not allowed."});
  const required=["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","TURNSTILE_SECRET_KEY","INQUIRY_RATE_SECRET","RESEND_API_KEY","INQUIRY_FROM_EMAIL","INQUIRY_ADMIN_EMAIL"];
  if(required.some(k=>!env(k)))return json(503,{ok:false,message:"Inquiry service is unavailable."});
  let data;
  try{
    if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return json(415,{ok:false});
    if(Number(req.headers.get("content-length")||"0")>10000)return json(413,{ok:false});
    const raw=await req.text();if(new TextEncoder().encode(raw).length>10000)return json(413,{ok:false});
    data=parse(JSON.parse(raw));
  }catch{return json(400,{ok:false,message:"Please check your inquiry details."});}
  try {
    const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",body:new URLSearchParams({secret:env("TURNSTILE_SECRET_KEY"),response:data.token}),signal:AbortSignal.timeout(8000)
    });
    const result=await check.json();
    if(!check.ok||result.success!==true||result.hostname!==new URL(origin).hostname)return json(400,{ok:false,message:"Verification failed."});
    // Trust the deployment's platform IP header only for supplemental throttling; CAPTCHA and other quotas still apply.
    const ip=(req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]||"").trim().slice(0,100);
    const ipHash=await hashedIp(ip);
    const base=env("SUPABASE_URL").replace(/\/$/,"")+"/rest/v1";
    const service=env("SUPABASE_SERVICE_ROLE_KEY");
    const headers={"apikey":service,"Authorization":"Bearer "+service,"Content-Type":"application/json"};
    const db=await fetch(base+"/rpc/submit_inquiry",{method:"POST",headers,body:JSON.stringify({
      p_request_id:data.requestId,p_parent_name:data.name,p_email:data.email,p_phone:data.phone||null,p_country:data.country,
      p_age_group:data.age,p_curriculum:data.curr,p_programme:data.program,p_stem_interest:data.stem||null,
      p_learning_format:data.format,p_message:data.message||null,p_ip_hash:ipHash
    }),signal:AbortSignal.timeout(10000)});
    if(!db.ok){const error=await db.json().catch(()=>({}));return json(error.message==="rate_limit"?429:503,{ok:false,message:"Unable to submit at this time."});}
    const rows=await db.json();const row=rows[0];
    if(!row?.inquiry_id)return json(503,{ok:false,message:"Unable to confirm submission."});
    if(!row.is_new)return json(200,{ok:true,emailStatus:row.confirmation_status});
    const id=row.inquiry_id;
    const adminText=[
      "A new Smart Mind Tutors inquiry has been received.","",
      "Reference: "+id,"Parent/guardian: "+data.name,"Email: "+data.email,"Phone: "+(data.phone||"Not provided"),
      "Country: "+data.country,"Age group: "+data.age,"Curriculum: "+data.curr,
      "Programme: "+programmes[data.program],"STEM interest: "+(data.stem||"Not specified"),"Format: "+data.format,
      "Additional requirements: "+(data.message||"Not provided"),"",
      "Review this inquiry in the secure Supabase dashboard."
    ].join("\n");
    const parentText=[
      "Hello,","", "Thank you for contacting Smart Mind Tutors. We have received your inquiry, and our team will be in touch to discuss available tutoring options.",
      "", "If you would like to arrange a consultation, visit:","https://calendly.com/chukwukaegbuiwe/curriculum-review-meeting",
      "", "Kind regards,","Smart Mind Tutors","smartmindtutors@gmail.com"
    ].join("\n");
    const delivery=await Promise.allSettled([
      sendMail(env("INQUIRY_ADMIN_EMAIL"),"New Smart Mind Tutors inquiry",adminText,id+"/admin",data.email),
      sendMail(data.email,"We received your Smart Mind Tutors inquiry",parentText,id+"/parent","smartmindtutors@gmail.com")
    ]);
    const admin=delivery[0].status==="fulfilled"?"sent":"failed", parent=delivery[1].status==="fulfilled"?"sent":"failed";
    try{
      const update=await fetch(base+"/inquiries?id=eq."+encodeURIComponent(id),{method:"PATCH",headers,body:JSON.stringify({admin_email_status:admin,parent_email_status:parent}),signal:AbortSignal.timeout(10000)});
      if(!update.ok)console.error("Inquiry delivery status update failed");
    }catch{console.error("Inquiry delivery status update failed");}
    return json(200,{ok:true,emailStatus:parent});
  }catch{console.error("Inquiry processing failed");return json(503,{ok:false,message:"Unable to confirm submission."});}
});
