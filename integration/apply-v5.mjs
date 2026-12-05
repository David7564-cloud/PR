import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[2] || '.';
const read = p => readFileSync(join(root,p),'utf8');
const write = (p,s) => writeFileSync(join(root,p),s);
const patch = (p,from,to) => {const s=read(p);if(!s.includes(from))throw Error('Missing anchor: '+p+' '+from);write(p,s.replace(from,to));};
const loc=(ko,en)=>({ko,en});
const p=JSON.parse(read('shared/content/profile.json'));
p.version='5.0.0';p.updated='2026-12-03';
p.identity.kicker=loc('Senior Business Operations & AX','Senior Business Operations & AX');
p.identity.headline=loc('사업을 이해하고, AI로 업무를 혁신합니다.','I understand business and improve how work gets done with AI.');
p.identity.summary=loc('19년 이상의 영업·유통·커머스·게임 플랫폼 사업 경험을 바탕으로 현업 문제를 정의하고 AI 기반 업무 개선을 기획·구현·검증합니다.','With over 19 years in sales, distribution, commerce and game platforms, I define business problems and plan, build and validate AI-assisted work improvements.');
p.careers[0].title=loc('원스토어 · AX TF','ONE store · AX team');
p.careers[1].title=loc('원스토어 · 게임사업','ONE store · Game business');
p.careers[2].title=loc('원스토어 · 커머스사업','ONE store · Commerce business');
p.careers[0].items.push(loc('업무 개선 도구 8개, 실제 활용 인원 20명 (본인 제공 수치)','8 work improvement tools, 20 actual users (self-reported)'),loc('매출 분석·출시 일정·시장 모니터링 도구의 업무 적용 및 운영','Applied and operated revenue analysis, release scheduling and market monitoring tools'));
p.careers.push({id:'dmac',kind:'business',start:'2013-02',end:'2016-07',title:loc('DMAC INTERNATIONAL','DMAC INTERNATIONAL'),headline:loc('온라인 영업 팀장 · 오프라인 영업 · 물류 팀장','Online sales team lead · offline sales · logistics team lead'),items:[loc('모바일 액세서리 및 웨어러블 온라인 공식 인증점 영업','Authorized online retail sales of mobile accessories and wearables'),loc('해외 브랜드 온라인 총판 영업, 매출 분석 및 프로모션 관리','Online distribution of international brands, revenue analysis and promotions'),loc('오프라인 유통 영업 및 대형마트 채널 관리','Offline distribution sales and major retail channels'),loc('재고 관리 및 입·출고 프로세스 구축·개선','Inventory management and inbound/outbound process design and improvement')],relatedProjects:[]},{id:'dnsc',kind:'business',start:'2007-04',end:'2013-01',title:loc('DNSC','DNSC'),headline:loc('온라인 영업 팀장 · 물류 팀장','Online sales team lead · logistics team lead'),items:[loc('모바일 단말 공식 인증점 온라인 영업 및 스마트폰 판매','Authorized online retail sales of mobile devices and smartphones'),loc('기업·금융·의료·교육기관 대상 법인 영업','B2B sales to corporate, financial, healthcare and educational institutions'),loc('재고 관리 및 RMA 업무','Inventory management and RMA')],relatedProjects:[]});
p.featured=['launch-calendar','partner-outreach','revenue-analytics'];
write('shared/content/profile.json',JSON.stringify(p,null,2)+'\n');
const data = `import type { Localized } from '@shared/registry/schema';
export const outcomeNote: Localized = {ko:'본인 제공 업무 수치이며 공개 데모의 테스트 결과와 구분합니다. 측정 기간 및 원자료는 비공개이며 독립 검증되지 않았습니다.',en:'Self-reported workplace figures, separate from public-demo tests. Measurement periods and original records are not public or independently verified.'};
export const outcomes = [
{id:'revenue-analytics',title:{ko:'매출 분석 자동화',en:'Revenue analysis automation'},value:'95%',detail:{ko:'일평균 60분 → 3분 (57분 절감)',en:'60 → 3 min/day (57 min saved)'},before:60,after:3},
{id:'launch-calendar',title:{ko:'출시 캘린더',en:'Release schedule'},value:'96.7%',detail:{ko:'일평균 30분 → 1분 (29분 절감)',en:'30 → 1 min/day (29 min saved)'},before:30,after:1},
{id:'market-watch',title:{ko:'정기 시장 리포트 생성 성공률',en:'Scheduled market report generation success'},value:'100%',detail:{ko:'기존 수동 확인 일평균 30분 · 측정 기간 및 실행 건수 미제공',en:'Previously 30 min/day manually; period and run count not provided'}},
{id:'adoption',title:{ko:'업무 개선 및 활용',en:'Work improvements and adoption'},value:'8 / 20',detail:{ko:'업무 개선 도구 8개 · 실제 활용 인원 20명',en:'8 work improvement tools · 20 actual users'}},
{id:'partner-outreach',title:{ko:'파트너 후보 발굴',en:'Partner discovery'},value:'60+',detail:{ko:'기존 후보 탐색 일평균 60분 이상 · 개선 후 시간과 후보 확보 건수 미확인',en:'Previously 60+ min/day; new time and qualified lead count not provided'}}
];
export const combined: Localized = {ko:'매출 분석과 출시 일정 관리 합산: 일평균 90분 → 4분, 86분 절감 (95.6%). 다른 업무는 합산하지 않았습니다.',en:'Revenue analysis and release scheduling combined: 90 → 4 min/day, saving 86 min (95.6%). Other tasks are excluded.'};
`;
write('shared/content/outcomes.ts',data);
write('shared/components/OutcomeCards.tsx',`import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { outcomes, outcomeNote, combined } from '@shared/content/outcomes';
export function OutcomeCards({ compact=false }: { compact?:boolean }) {
  const { lang,loc }=useI18n();
  return <section className="spaced" aria-label={lang==='ko'?'업무 개선 성과':'Work outcomes'} data-testid="work-outcomes">
    <h2>{lang==='ko'?'숫자로 보는 업무 개선':'Work improvements in numbers'}</h2>
    <ul className="competency-grid">{outcomes.filter(x=>!compact||x.id!=='partner-outreach').map(x=><li className="panel" key={x.id}>
      <p className="kicker">{loc(x.title)}</p><h3 style={{fontSize:'clamp(22px,3vw,34px)',color:'var(--accent-text)'}}>{x.value}{x.id==='partner-outreach'?(lang==='ko'?'분':' min'):''}</h3><p>{loc(x.detail)}</p>
      {!compact && 'before' in x && x.before && x.after!==undefined && <div aria-label={loc(x.detail)} style={{display:'grid',gap:'6px',marginBottom:'12px'}}><div style={{height:10,width:'100%',background:'var(--muted)',borderRadius:'var(--radius-sm)'}}/><div style={{height:10,width:(x.after/x.before*100)+'%',background:'var(--accent-text)',borderRadius:'var(--radius-sm)'}}/></div>}
      {x.id!=='adoption'&&<Link to={'/projects/'+x.id+'?section=impact'}>{lang==='ko'?'관련 프로젝트':'Related project'} →</Link>}
    </li>)}</ul>
    <p><strong>{loc(combined)}</strong></p><p className="muted">{loc(outcomeNote)}</p>
  </section>;
}
export function ProjectOutcome({id}:{id:string}) {
 const {loc}=useI18n();const x=outcomes.find(x=>x.id===id);return x?<p className="panel" style={{padding:'var(--space-3)'}}><strong>{loc(x.title)} · {loc(x.detail)}</strong><br/><span className="muted">{loc(outcomeNote)}</span></p>:null;
}
`);
patch('apps/portfolio/src/pages/Home.tsx',"import './pages.css';","import { OutcomeCards } from '@shared/components/OutcomeCards';\nimport './pages.css';");
patch('apps/portfolio/src/pages/Home.tsx','      <section aria-labelledby="home-comp" className="spaced">','      <OutcomeCards compact />\n      <section aria-labelledby="home-comp" className="spaced">');
patch('apps/portfolio/src/pages/Impact.tsx',"import './pages.css';","import { OutcomeCards } from '@shared/components/OutcomeCards';\nimport './pages.css';");
patch('apps/portfolio/src/pages/Impact.tsx','      <section aria-labelledby="impact-summary">','      <OutcomeCards />\n      <section aria-labelledby="impact-summary">');
patch('apps/portfolio/src/pages/ProjectDetail.tsx',"import './pages.css';","import { ProjectOutcome } from '@shared/components/OutcomeCards';\nimport './pages.css';");
patch('apps/portfolio/src/pages/ProjectDetail.tsx',"<p>{t('detail.impactNotMeasured')}</p>","<ProjectOutcome id={entry.id} />\n            <p>{t('detail.impactNotMeasured')}</p>");
patch('shared/components/ProjectCard.tsx',"import { StatusBadges } from './StatusBadges';","import { StatusBadges } from './StatusBadges';\nimport { outcomes } from '@shared/content/outcomes';");
patch('shared/components/ProjectCard.tsx','        <p>{loc(entry.summary)}</p>','        <p>{loc(entry.summary)}</p>\n        {outcomes.filter(x=>x.id===entry.id).map(x=><p key={x.id} className="muted"><strong>{loc(x.detail)}</strong> ({lang===\'ko\'?\'본인 제공\':\'self-reported\'})</p>)}');
patch('apps/portfolio/src/pages/ai-tech/AutomationPanel.tsx',"import '../pages.css';","import { outcomes, outcomeNote } from '@shared/content/outcomes';\nimport '../pages.css';");
patch('apps/portfolio/src/pages/ai-tech/AutomationPanel.tsx',"<p className=\"muted\">{t('automation.subtitle')}</p>","<p className=\"muted\">{t('automation.subtitle')}</p>\n      <p className=\"panel\" style={{padding:'var(--space-4)'}}><strong>{loc(outcomes[3].detail)}</strong><br/><span className=\"muted\">{loc(outcomeNote)}</span></p>");
for(const lang of ['ko','en']){
 const path='shared/i18n/'+lang+'.json';const d=JSON.parse(read(path));
 d.career.selfReported=lang==='ko'?'본인 제공 경력입니다. 근무 기업명은 공개 요청에 따라 표기하며 실제 고객 정보와 내부 자료는 공개하지 않습니다.':'Self-reported career history. Employer names are included at the owner’s request; customer information and internal records are not disclosed.';
 d.impact.notMeasured=lang==='ko'?'공개 재구현의 실제 사업 효과는 측정하지 않았습니다. 위의 업무 수치는 본인 제공 원본 업무 성과입니다.':'Business results of the public rebuilds have not been measured. The figures above are self-reported workplace outcomes.';
 d.detail.impactNotMeasured=lang==='ko'?'공개용 재구현 자체의 실제 사업 효과는 미측정입니다. 업무 성과와 데모 검증을 구분합니다.':'Actual business impact of the public rebuild has not been measured. Workplace outcomes and demo verification are separate.';
 write(path,JSON.stringify(d,null,2)+'\n');
}
patch('tests/unit/ui/home.test.tsx','사업 현장의 문제를 발견하고 AI와 기술로 해결합니다.','사업을 이해하고, AI로 업무를 혁신합니다.');
patch('tests/unit/ui/home.test.tsx','toHaveLength(3);','toHaveLength(5);');
patch('tests/unit/ui/home.test.tsx','10년 4개월','19년 8개월');
patch('tests/unit/ui/home.test.tsx',"['agent-office', 'partner-outreach', 'revenue-analytics', 'market-watch'].map(e)","['agent-office', 'launch-calendar', 'partner-outreach', 'revenue-analytics', 'market-watch'].map(e)");
patch('tests/unit/ui/home.test.tsx',"toEqual(['agent-office', 'partner-outreach', 'revenue-analytics'])","toEqual(['launch-calendar', 'partner-outreach', 'revenue-analytics'])");
patch('tests/unit/ui/career.test.tsx','toHaveLength(3);','toHaveLength(5);');
patch('tests/unit/ui/career.test.tsx','/회사명은 공개하지 않습니다/','/근무 기업명은 공개 요청에 따라 표기/');
patch('tests/e2e/navigation.spec.ts','사업 현장의 문제를 발견하고 AI와 기술로 해결합니다.','사업을 이해하고, AI로 업무를 혁신합니다.');
patch('tests/e2e/navigation.spec.ts',"getByRole('listitem')).toHaveCount(3)","getByRole('listitem')).toHaveCount(5)");
write('docs/v5-integration.md','# V5 integration\n\nOriginal public source: PR commit 5af4a5587a51dcb613841a86398319779bfa65f8. Design tokens, fonts, demo implementations and screenshots are preserved unchanged.\n\nCareer history and workplace outcome figures are self-reported; public demo verification is separate. 100% report generation has no supplied measurement period or denominator. No partner lead count or post-improvement duration was supplied. Beta program and logistics remain career history, not measured outcomes.\n');

// V5 metadata assertions: keep test coverage, update only expected version and date.
patch('tests/unit/ui/about.test.tsx', '2\\.0\\.0', '5\\.0\\.0');
patch('tests/unit/ui/about.test.tsx', '2026-12-01', '2026-12-03');
