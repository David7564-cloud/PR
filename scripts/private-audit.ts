import { readFileSync } from 'node:fs';
import { loadDenylist } from '../security/scanner/denylist';
import { readList, readUrlAllowlist } from '../security/scanner/allowlist';
import { createRules } from '../security/scanner/rules';
import { checkCsp, scanDirectory, type Finding } from '../security/scanner/scan';
import { checkGit } from '../security/scanner/git';
const denylist=loadDenylist();
if(!denylist)throw new Error('Private list missing');
const rules=createRules({...readUrlAllowlist('security/url-allowlist.txt'),ticketPrefixes:readList('security/ticket-prefix-allowlist.txt')});
const source=scanDirectory({root:'.',denylist,rules,ignore:readList('security/scan-ignore.txt')});
const bundle=scanDirectory({root:'dist',denylist,rules,bundle:true,pathPrefix:'dist/'});
const git=checkGit('.',denylist,rules);
const csp=checkCsp(readFileSync('dist/index.html','utf8'));
function summarize(findings:Finding[]){
 const counts:Record<string,number>={};
 for(const f of findings) counts[f.category]=(counts[f.category]??0)+1;
 return {total:findings.length,categories:counts};
}
console.log(JSON.stringify({source:summarize(source),bundle:summarize(bundle),history:summarize(git.findings),historyWarnings:git.warnings.length,csp:summarize(csp)}));
// All generic rules and non-career content must stay intact. This is a strict diagnostic;
// approved career values can be reported by the older full-tree scanner, which has no location-aware exemption.
const protectedFindings=source.filter(f=>/^(projects|synthetic-data|screenshots)\//.test(f.file));
console.log(JSON.stringify({protectedContent:summarize(protectedFindings)}));
if(protectedFindings.length||csp.length) process.exitCode=1;
