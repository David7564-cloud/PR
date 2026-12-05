import { expect, test } from '@playwright/test';
import { parseDenylist } from '@security/scanner/denylist';
import { createPageRules, hashUrl, scanPage } from './helpers';

test('approved career labels stay visible; other occurrences, changes and storage are still scanned',async({page})=>{
 const list=parseDenylist('원스토어\nONE store\nexact:AX TF','synthetic test terms');
 await page.goto(hashUrl('/career'));
 await expect(page.locator('[data-public-career-field="title:ax"]').first()).toContainText('원스토어');
 const rules=createPageRules();
 const scan=()=>scanPage(page,'fixture',list,rules);
 expect(await scan()).toEqual([]);
 await page.evaluate(()=>{const el=document.createElement('p');el.id='scope-check';el.textContent='원스토어';document.body.append(el);});
 expect((await scan()).some(x=>x.includes('[denylist-term]'))).toBe(true);
 await page.evaluate(()=>document.getElementById('scope-check')?.remove());
 await page.evaluate(()=>{const el=document.querySelector('[data-public-career-field="title:ax"]');if(el)el.textContent+=' 변경됨';});
 expect((await scan()).some(x=>x.includes('[denylist-term]'))).toBe(true);
 await page.reload();
 await page.evaluate(()=>localStorage.setItem('scope-check','원스토어'));
 expect((await scan()).some(x=>x.includes('[denylist-term]'))).toBe(true);
 await page.evaluate(()=>localStorage.removeItem('scope-check'));
 await page.goto(hashUrl('/projects'));
 await page.evaluate(()=>{const el=document.createElement('span');el.setAttribute('data-public-career-field','title:ax');el.textContent='원스토어 · AX TF';document.body.append(el);});
 expect((await scan()).some(x=>x.includes('[denylist-term]'))).toBe(true);
});
