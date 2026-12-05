/**
 * Reviewed public career display exceptions (user-approved existing labels).
 * Independent of the mutable profile: any changed value fails closed.
 * Not a denylist modification. Never used for demos, storage, URLs or generic rules.
 */
type Lang = 'ko' | 'en';
type Pair = {ko:string;en:string};
type Field = {value:string;redacted:string};
export const employerNames = ['원스토어','ONE store','DMAC INTERNATIONAL','DNSC','AX TF','AX team'] as const;
const titles: Record<string,Pair> = {
 ax:{ko:'원스토어 · AX TF',en:'ONE store · AX team'},
 game:{ko:'원스토어 · 게임사업',en:'ONE store · Game business'},
 commerce:{ko:'원스토어 · 커머스사업',en:'ONE store · Commerce business'},
 dmac:{ko:'DMAC INTERNATIONAL',en:'DMAC INTERNATIONAL'},
 dnsc:{ko:'DNSC',en:'DNSC'}
};
const summaries:Pair = {
 ko:'19년 이상 영업·유통·커머스·게임 플랫폼 사업을 경험했습니다. 현재 원스토어에서 현업의 비효율을 분석하고 AI 기반 업무 도구를 기획·구현·검증합니다.',
 en:'With over 19 years in sales, distribution, commerce and game platforms, I define business problems and plan, build and validate AI-assisted work improvements.'
};
function field(value:string):Field {
 let redacted=value;
 for(const name of employerNames) redacted=redacted.split(name).join(' ');
 return {value,redacted};
}
export function approvedCareerFields(lang:Lang):Record<string,Field>{
 const fields:Record<string,Field>={summary:field(summaries[lang])};
 for(const [id,title] of Object.entries(titles)){
  fields['title:'+id]=field(title[lang]);
  fields['related:'+id]=field(lang==='ko'?title.ko+' 관련 프로젝트':'Projects related to '+title.en);
 }
 return fields;
}
export const careerFieldScopes:Record<string,{selector:string;kind:'summary'|'title'|'related'}[]> = {
 '/':[
  {selector:'.home-hero > div > p > span[data-public-career-field]',kind:'summary'},
  {selector:'[data-testid="career-summary"] li > b > span[data-public-career-field]',kind:'title'}
 ],
 '/career':[
  {selector:'section[aria-labelledby="career-summary"] > p > span[data-public-career-field]',kind:'summary'},
  {selector:'[data-testid="career-timeline"] li > b > span[data-public-career-field]',kind:'title'},
  {selector:'section[aria-labelledby="career-business"] .career-block > h3 > span[data-public-career-field]',kind:'title'},
  {selector:'section[aria-labelledby="career-ax"] .career-block > h3 > span[data-public-career-field]',kind:'title'},
  {selector:'section[aria-labelledby="career-related"] .career-block > h3 > span[data-public-career-field]',kind:'related'}
 ],
 '/about':[{selector:'section[aria-labelledby="about-summary"] > p > span[data-public-career-field]',kind:'summary'}]
};
export const emptyTerms=(source:string)=>({terms:[],exact:[],colors:[],source});
