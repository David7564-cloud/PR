import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import type { Profile } from '@shared/content/schema';
import type { RegistryFile, RegistryEntry } from '@shared/registry/aggregate';
import type { Localized } from '@shared/registry/schema';
import { projectCopy } from '@shared/content/project-copy';
import { outcomes, outcomeNote, combined } from '@shared/content/outcomes';
import { approvedCareerFields, emptyTerms } from '@security/scanner/public-career';
import { loadDenylist, normalizeText } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { scanText } from '@security/scanner/scan';
import { readUrlAllowlist } from '@security/scanner/allowlist';

type Lang='ko'|'en';
const profile=JSON.parse(readFileSync('shared/content/profile.json','utf8')) as Profile;
const registry=JSON.parse(readFileSync('apps/portfolio/src/generated/registry.json','utf8')) as RegistryFile;
if(registry.mode!=='production'||registry.entries.some(e=>!e.ready||!e.gate.publishApproved||e.id.startsWith('fixture-')))throw Error('PDF requires approved production entries');
const list=loadDenylist();
if(!list)throw Error('Private release list is required');
const denylist=list;
const rules=createRules({urlHosts:[],exactUrls:readUrlAllowlist('security/url-allowlist.txt').exactUrls});
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const base='https://david7564-cloud.github.io/mypr/';
const fonts=[400,600,800].map(w=>{
 const names:Record<number,string>={400:'4Regular',600:'6SemiBold',800:'8ExtraBold'};
 return '@font-face{font-family:Paperlogy;src:url(data:font/ttf;base64,'+readFileSync('shared/design-system/fonts/Paperlogy-'+names[w]+'.ttf').toString('base64')+') format("truetype");font-weight:'+w+';}';
}).join('');
const style=fonts+`
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;background:white;color:#111111;font-family:Paperlogy,sans-serif;font-size:10.8pt;line-height:1.55;word-break:keep-all;overflow-wrap:anywhere}
.sheet{width:210mm;height:296.8mm;padding:15mm 16mm 16mm;position:relative;break-after:page;background:#fff}
.sheet:last-child{break-after:auto}
.content{max-width:100%}
h1,h2,h3,p,ul{margin:0 0 8pt}
h1{font-size:29pt;font-weight:800;line-height:1.25;letter-spacing:-.04em;white-space:pre-line}
h2{font-size:23pt;line-height:1.25;font-weight:800;letter-spacing:-.03em}
h3{font-size:13.5pt;font-weight:600;line-height:1.35}
p,li{font-weight:400}
ul{padding-left:17pt}
li+li{margin-top:3pt}
.eyebrow{font-size:9pt;font-weight:600;color:#3f6212;letter-spacing:.07em;margin:0 0 15pt;border-top:4pt solid #c9fe6e;padding-top:10pt}
.lead{font-size:12pt;color:#44403c;line-height:1.65}
.muted,.note{color:#57534e;font-size:9pt;line-height:1.55}
.panel{border:1px solid #e7e5e4;background:#fafaf9;padding:11pt 13pt;border-radius:7pt;margin-bottom:12pt}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:9pt;margin:12pt 0}
.grid .panel{margin:0}
.metric{font-size:26pt;color:#3f6212;font-weight:800;line-height:1.2}
.metric.baseline{color:#111111}
.label{font-size:9pt;color:#57534e;font-weight:600;margin-bottom:3pt}
.section-title{font-size:13pt;font-weight:600;color:#3f6212;margin:16pt 0 7pt}
.career{padding:9pt 0;border-bottom:1px solid #e7e5e4}
.career:last-child{border:0}
.career h3{margin-bottom:3pt}
.career .muted{margin-bottom:5pt}
.career ul{margin-bottom:0}
.shot{display:block;width:100%;height:77mm;object-fit:contain;background:#fafaf9;border:1px solid #e7e5e4;border-radius:6pt;margin:10pt 0 12pt}
.fact{margin-bottom:8pt}
.fact b{display:block;font-size:9.5pt;color:#57534e;margin-bottom:2pt;font-weight:600}
a{color:#3f6212;text-decoration:underline}
.links{display:flex;gap:16pt;flex-wrap:wrap;margin:10pt 0}
footer{position:absolute;bottom:8mm;left:16mm;right:16mm;border-top:1px solid #e7e5e4;padding-top:6pt;display:flex;justify-content:space-between;font-size:8.5pt;color:#57534e}
@media print{html,body{width:210mm} .sheet{break-inside:avoid}}
`;
type Section={title:string;html:string;required:string;allowed:{value:string;redacted:string}[]};
const sorted=[...registry.entries].sort((a,b)=>{
 const rank=(e:RegistryEntry)=>{const i=profile.featured.indexOf(e.id);return i<0?100+e.order:i};
 return rank(a)-rank(b);
});
function build(lang:Lang){
 const ko=lang==='ko',loc=(v:Localized)=>v[lang],tr=(k:string,e:string)=>ko?k:e;
 const approved=approvedCareerFields(lang);
 const pages:Section[]=[];
 const para=(s:string,cls='')=>'<p class="'+cls+'">'+esc(s)+'</p>';
 const title=(s:string)=>'<h2>'+esc(s)+'</h2>';
 const label=(s:string)=>'<div class="section-title">'+esc(s)+'</div>';
 const bullet=(items:string[])=>'<ul>'+items.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>';
 const field=(key:string,value:string)=>{
   const allowed=approved[key];
   if(!allowed||allowed.value!==value)throw Error('Career label changed; review required');
   return '<span data-approved-field="'+esc(key)+'">'+esc(value)+'</span>';
 };
 const link=(href:string,caption:string)=>'<a href="'+esc(href)+'">'+esc(caption)+'</a>';
 function add(t:string,html:string,required=t,keys:string[]=[]){
   pages.push({title:t,html,required,allowed:keys.map(k=>approved[k])});
 }
 const heading=loc(profile.identity.headline);
 const cover='<h1>'+esc(heading)+'</h1>'+para(profile.identity.nameEn+'  /  '+loc(profile.identity.kicker),'lead')+
 '<p class="lead">'+field('summary',loc(profile.identity.summary))+'</p>'+
 '<div class="grid">'+outcomes.filter(x=>x.id==='revenue-analytics'||x.id==='launch-calendar').map(x=>'<div class="panel"><div class="label">'+esc(loc(x.title))+'</div><div class="metric">'+esc(x.value)+'</div>'+para(loc(x.detail))+'</div>').join('')+'</div>'+
 para(loc(outcomeNote),'note')+label(tr('핵심 역량','Core competencies'))+
 '<div class="grid">'+profile.competencies.map(c=>'<div class="panel"><h3>'+esc(loc(c.title))+'</h3>'+para(loc(c.desc))+'</div>').join('')+'</div>'+
 '<div class="links">'+link(base,tr('온라인 포트폴리오','Online portfolio'))+link(profile.contact.github,'GitHub')+'</div>'+
 para(tr('공개 프로젝트는 합성 데이터를 활용한 독립 재구현입니다.','Public projects are independent rebuilds using synthetic data.'),'note');
 add('Portfolio',cover,profile.identity.nameEn,['summary']);
 for(const [group,careers] of [profile.careers.slice(0,3),profile.careers.slice(3)].entries()){
   const t=tr(group===0?'경력 및 주요 업무':'이전 경력 및 협업 경험',group===0?'Career and responsibilities':'Previous career and collaboration');
   const body=careers.map(c=>'<section class="career"><h3>'+field('title:'+c.id,loc(c.title))+'</h3>'+
     para(c.start.replace('-','.')+' ~ '+(c.end?.replace('-','.')??tr('현재','Present')),'muted')+
     para(loc(c.headline))+bullet(c.items.map(loc))+'</section>').join('');
   add(t,title(t)+para(tr('경력 정보는 본인 제공 정보입니다.','Career history is self-reported.'),'note')+body+
   (group===1?label(tr('협업 경험','Cross-functional collaboration'))+bullet(profile.collaboration.map(loc)):''),
   t,careers.map(c=>'title:'+c.id));
 }
 for(const e of sorted){
   const copy=projectCopy[e.id],o=outcomes.find(x=>x.id===e.id),demo=e.type==='live-demo';
   const fact=(k:string,v:string)=>'<div class="fact"><b>'+esc(k)+'</b>'+esc(v)+'</div>';
   const img='screenshots/demo-'+e.id+'-'+(ko?'dark-ko':'light-en')+'.png';
   if(demo&&!existsSync(img))throw Error('Approved screenshot missing: '+e.id);
   const screenshot=demo?'<img class="shot" alt="" src="data:image/png;base64,'+readFileSync(img).toString('base64')+'">':'';
   const status=e.status;
   const body=title(loc(e.title))+para(loc(copy?.summary??e.summary),'lead')+
     (o?'<div class="panel"><div class="label">'+esc(loc(o.title))+'</div><div class="metric '+(e.id==='partner-outreach'?'baseline':'')+'">'+esc(o.value+(e.id==='partner-outreach'?tr('분 이상',' min+').replace(' min+',' min'):''))+'</div>'+para(loc(o.detail))+para(tr('본인 제공 수치 · 독립 검증 전','Self-reported · not independently verified'),'note')+'</div>':'')+
     screenshot+
     fact(tr('해결한 문제','Problem'),loc(copy?.problem??e.problem))+
     fact(tr('내 역할','My role'),loc(copy?.role??e.contribution.design[0]??e.contribution.problem[0]??e.problem))+
     label(tr(demo?'주요 구현 기능':'설계 내용',demo?'Key demo features':'Design scope'))+bullet(e.features.slice(0,3).map(x=>loc(x.label)))+
     (status?'<div class="note">'+esc(loc(status.knownLimitations[0]))+'</div>':'')+
     para(tr('기술: ','Stack: ')+e.stack.join(' · '),'note')+
     (e.tests?para(tr('명세에 기록된 테스트: 단위 ','Manifest test record: unit ')+e.tests.unit+' / E2E '+e.tests.e2e+' ('+e.tests.updated+')','note'):'')+
     '<div class="links">'+link(base+'#/projects/'+e.id,tr('프로젝트 상세 보기','Project details'))+(demo?link(base+'#/demo/'+e.id,'Live Demo'):'')+'</div>';
   add(demo?'LIVE DEMO':'CASE STUDY',body,loc(e.title));
 }
 const impactTitle=tr('업무 개선 성과','Work outcomes');
 add(impactTitle,title(impactTitle)+para(loc(combined),'lead')+
  '<div class="grid">'+outcomes.map(o=>'<div class="panel"><div class="label">'+esc(loc(o.title))+'</div><div class="metric '+(o.id==='partner-outreach'?'baseline':'')+'">'+esc(o.value+(o.id==='partner-outreach'?tr('분',' min'):''))+'</div>'+para(loc(o.detail))+'</div>').join('')+'</div>'+
  para(loc(outcomeNote),'note')+label(tr('성과와 검증의 구분','Outcomes versus verification'))+
  para(tr('공개 데모의 사업 효과는 별도로 측정하지 않았습니다. 예상 효과 계산과 실제 업무 성과를 구분합니다.','Business effects of public demos were not measured. Estimates are separate from workplace outcomes.'))+
  '<div class="links">'+link(base+'#/impact',tr('Business Impact 상세','Business Impact details'))+'</div>');
 const techTitle=tr('AI 활용 및 기술 역량','AI and technology');
 add(techTitle,title(techTitle)+label(tr('AI 활용 원칙','AI principles'))+bullet(profile.aiPrinciples.map(loc))+
  label(tr('사용 기술','Technology'))+para(registry.stats.stack.map(x=>x.name).join(' · '))+
  label(tr('업무 지향점','Professional direction'))+para(loc(profile.direction))+
  label(tr('일하는 방식','How I work'))+bullet(profile.workPrinciples.map(loc))+
  label(tr('관심 직무','Career interests'))+para(profile.interests.map(loc).join(' · '))+
  '<div class="links">'+link(base+'#/ai-technology',tr('기술 및 품질 검증 상세','Technology and quality details'))+link(profile.contact.github,'GitHub')+'</div>');
 const html='<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><title>David | Portfolio</title><style>'+style+'</style></head><body>'+
 pages.map((p,i)=>'<section class="sheet"><div class="content"><div class="eyebrow">DAVID / '+esc(p.title)+'</div>'+p.html+'</div><footer><span>DAVID · Portfolio '+esc(profile.version)+'</span><span>'+String(i+1).padStart(2,'0')+' / '+String(pages.length).padStart(2,'0')+'</span></footer></section>').join('')+'</body></html>';
 return {html,pages};
}
function safeScan(original:string,scoped:string,label:string){
 const generic=scanText(original,label,{...emptyTerms(denylist.source),colors:denylist.colors},rules);
 const terms=scanText(scoped,label,{...denylist,colors:[]},[]);
 if(generic.length||terms.length)throw Error('PDF security scan blocked: '+label+' ('+(generic.length+terms.length)+' findings)');
}
const browser=await chromium.launch({headless:true});
try{
 for(const lang of ['ko','en'] as const){
   const {html,pages}=build(lang);
   const page=await browser.newPage({viewport:{width:794,height:1123}});
   await page.setContent(html,{waitUntil:'load'});
   await page.evaluate(()=>document.fonts.ready);
   await page.emulateMedia({media:'print'});
   const captures=await page.locator('.sheet').evaluateAll(els=>els.map(el=>{
     const content=el.querySelector('.content')!,footer=el.querySelector('footer')!;
     const fields=Array.from(el.querySelectorAll('[data-approved-field]')).map(n=>({key:n.getAttribute('data-approved-field')!,value:n.textContent??''}));
     return {text:(el as HTMLElement).innerText,fields,overflow:content.getBoundingClientRect().bottom>footer.getBoundingClientRect().top-5,wide:content.scrollWidth>content.clientWidth+1,images:Array.from(el.querySelectorAll('img')).every(i=>i.complete&&i.naturalWidth>0),links:Array.from(el.querySelectorAll('a')).map(a=>a.href)};
   }));
   const approved=approvedCareerFields(lang);
   for(const [i,c] of captures.entries()){
     if(c.overflow||c.wide||!c.images)throw Error('PDF layout overflow or image failure: '+lang+' page '+(i+1));
     let scoped=c.text;
     for(const f of c.fields){
       const a=approved[f.key];
       if(!a||a.value!==f.value||!pages[i].allowed.some(x=>x.value===a.value))throw Error('Unapproved career field');
       // Only the single approved field occurrence is removed, not every matching term.
       scoped=scoped.replace(a.value,a.redacted);
     }
     for(const href of c.links){
       const allowed=href===profile.contact.github||href===base||['#/impact','#/ai-technology',...sorted.flatMap(e=>['#/projects/'+e.id,...(e.route?['#'+e.route]:[])])].some(s=>href===base+s);
       if(!allowed)throw Error('Unapproved PDF link');
     }
     safeScan(c.text,scoped,lang+' page '+(i+1));
   }
   const path='dist/portfolio-'+lang+'.pdf';
   await page.pdf({path,preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
   await page.close();
   const info=execFileSync('pdfinfo',[path],{encoding:'utf8'});
   const count=Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]);
   if(count!==pages.length||statSync(path).size<10000||readFileSync(path).subarray(0,5).toString()!=='%PDF-')throw Error('Invalid PDF page count or format: '+lang+' '+count);
   for(const [i,section] of pages.entries()){
     const n=String(i+1);
     const extracted=execFileSync('pdftotext',['-f',n,'-l',n,'-layout',path,'-'],{encoding:'utf8'});
     if(!normalizeText(extracted).includes(normalizeText(section.required)))throw Error('Missing extractable PDF title: '+lang+' page '+n);
     let scoped=extracted;
     // Exact approved phrases, allowing PDF line wrapping, are the only text exceptions.
     for(const a of section.allowed){
       const pattern=a.value.split(/\s+/).map(s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&')).join('\\s+');
       scoped=scoped.replace(new RegExp(pattern,'u'),a.redacted);
     }
     safeScan(extracted,scoped,lang+' PDF text '+n);
   }
   // Verify that each page can be rasterized, without publishing diagnostic images.
   const dir=process.env.RUNNER_TEMP??'/tmp';
   mkdirSync(dir,{recursive:true});
   execFileSync('pdftoppm',['-r','60','-png',path,dir+'/portfolio-render-'+lang],{stdio:'ignore'});
   console.log(lang+' PDF verified: '+count+' pages, '+statSync(path).size+' bytes');
 }
}finally{await browser.close();}
