import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { outcomes, outcomeNote, combined } from '@shared/content/impact';
// showTitle=false: 이미 제목이 있는 섹션 안에 넣을 때 자체 제목과 위 여백을 뺀다.
export function OutcomeCards({ compact=false, showTitle=true }: { compact?:boolean; showTitle?:boolean }) {
  const { lang,loc }=useI18n();
  return <section className={showTitle?'spaced':undefined} aria-label={lang==='ko'?'업무 개선 성과':'Work outcomes'} data-testid="work-outcomes">
    {showTitle && <h2>{lang==='ko'?'숫자로 보는 업무 개선':'Work improvements in numbers'}</h2>}
    <ul className="competency-grid outcome-grid">{outcomes.filter(x=>!compact||x.id!=='partner-outreach').map(x=><li className="panel" key={x.id}>
      <p className="outcome-label">{loc(x.title)}</p><h3 className={x.id==='partner-outreach'?'outcome-value baseline':'outcome-value'}>{x.id==='adoption'?(lang==='ko'?'8개 / 20명':'8 / 20'):x.value}{x.id==='partner-outreach'?(lang==='ko'?'분':' min'):''}</h3><p className="outcome-detail">{loc(x.detail)}</p>
      {!compact && 'before' in x && x.before && x.after!==undefined && <div aria-label={loc(x.detail)} style={{display:'grid',gap:'6px',marginBottom:'12px'}}><div style={{height:10,width:'100%',background:'var(--muted)',borderRadius:'var(--radius-sm)'}}/><div style={{height:10,width:(x.after/x.before*100)+'%',background:'var(--accent-text)',borderRadius:'var(--radius-sm)'}}/></div>}
      {x.id!=='adoption'&&<Link to={'/projects/'+x.id+'?section=impact'}>{lang==='ko'?'관련 프로젝트':'Related project'} →</Link>}
    </li>)}</ul>
    <p className="outcome-combined"><strong>{loc(combined)}</strong></p><p className="muted outcome-note">{loc(outcomeNote)}</p>
  </section>;
}
export function ProjectOutcome({id}:{id:string}) {
 const {loc}=useI18n();const x=outcomes.find(x=>x.id===id);return x?<p className="panel" style={{padding:'var(--space-3)'}}><strong>{loc(x.title)} · {loc(x.detail)}</strong><br/><span className="muted">{loc(outcomeNote)}</span></p>:null;
}
