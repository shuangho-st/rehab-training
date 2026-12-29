// 從小安 App（adventure/index.html）算出每天的課表，寫進 gas/shared/Code.gs 的 PLAN_DATA 區塊，給 LINE 提醒與週報用
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const g=fs.readFileSync(root+'/adventure/index.html','utf8');
const grab=n=>{const m=g.match(new RegExp('const '+n+'=(.*?);\\n(?=\\S)','s'));return eval('('+m[1]+')')};
const LES=grab('LES'),PLAN=grab('PLAN'),STAGE_WEEK=grab('STAGE_WEEK'),WORLDS=grab('WORLDS'),COURSES=grab('COURSES');
const ALL=WORLDS.flatMap(w=>w.stages.map(s=>({id:s.id,title:s.title})));
const days=[],used={};
PLAN.forEach(([w,cs])=>{const items=[];
 cs.forEach(id=>{const c=LES[id];if(!c)return;used[id]=(used[id]||0)+1;const share=PLAN.filter(([,x])=>x.includes(id)).length,k=used[id];
  const L=c.L,per=Math.ceil(L.length/share),part=L.slice((k-1)*per,k*per);
  part.forEach(([lid,t])=>items.push(['L',id,lid,t]));
  if(k===share&&c.C.length)items.push(['S',id,c.C.join(','),'完成模擬個案']);});
 ALL.filter(x=>STAGE_WEEK[x.id]===w).forEach(x=>items.push(['G','',x.id,x.title]));
 for(let d=0;d<5;d++){const a=Math.floor(items.length*d/5),b=Math.floor(items.length*(d+1)/5);days.push([w,d+1,items.slice(a,b)])}});
const cname={};for(const d of fs.readdirSync(root)){const f=path.join(root,d,'index.html');if(fs.existsSync(f)){const m=fs.readFileSync(f,'utf8').match(/const COURSE_NAME = '([^']+)'/);if(m)cname[d]=m[1]}}
const short=Object.fromEntries(COURSES);
const LESL=Object.fromEntries(Object.entries(LES).map(([k,c])=>[k,{L:c.L,C:c.C}]));
const block='// PLAN_DATA_START（由 tools/gen_plan_gs.js 產生，不要手改）\nconst PLAN_DAYS = '+JSON.stringify(days)+';\nconst PLAN_CNAME = '+JSON.stringify(cname)+';\nconst PLAN_SHORT = '+JSON.stringify(short)+';\nconst PLAN_DEFAULT = '+JSON.stringify(PLAN)+';\nconst PLAN_LES = '+JSON.stringify(LESL)+';\nconst PLAN_STAGES = '+JSON.stringify(ALL.map(x=>[x.id,x.title,STAGE_WEEK[x.id]||0]))+';\n// PLAN_DATA_END';
const p=root+'/gas/shared/Code.gs';let s=fs.readFileSync(p,'utf8');
s=/\/\/ PLAN_DATA_START[\s\S]*?\/\/ PLAN_DATA_END/.test(s)?s.replace(/\/\/ PLAN_DATA_START[\s\S]*?\/\/ PLAN_DATA_END/,()=>block):s.trimEnd()+'\n\n'+block+'\n';
fs.writeFileSync(p,s);console.log('days',days.length,'bytes',block.length);
