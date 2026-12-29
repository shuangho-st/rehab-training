/* 線上課程活潑版：包在課程原本的函式外面，只加畫面，不改紀錄與回傳 */
(function(){
if(typeof home!=='function'||typeof D==='undefined')return;
const ART='../adventure/art/';
const OWL=ART+'owl.png',RAB=ART+'xiaoan.png',DEER=ART+'deer.png';
const COLORS=['#E9A15F','#7FB59A','#8AA8D8','#C98BB9','#D9B44A','#E07B6A'];
const ICONS=['📘','🩺','🔍','🧭','💬','🧩','🌱','🎯'];
const day=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const DK='fn-days';
function days(){try{return JSON.parse(localStorage.getItem(DK)||'[]')}catch(e){return[]}}
function markDay(){const a=days(),t=day();if(!a.includes(t)){a.push(t);localStorage.setItem(DK,JSON.stringify(a.slice(-400)))}}
function streak(){const a=new Set(days());let n=0;const d=new Date();if(!a.has(day()))d.setDate(d.getDate()-1);
 while(a.has(d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate())){n++;d.setDate(d.getDate()-1)}return n}
const pick=a=>a[Math.floor(Math.random()*a.length)];
const nm=()=>me&&me.name?me.name.slice(-2):'';
function ring(p,c){const r=21,C=2*Math.PI*r;return`<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="5"/><circle cx="24" cy="24" r="${r}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${C*p} ${C}"/></svg>`}
function burst(x,y,chars,n){for(let i=0;i<n;i++){const s=document.createElement('span');s.className='fn-p';s.textContent=pick(chars);
 const a=Math.random()*Math.PI*2,d=60+Math.random()*90;s.style.left=x+'px';s.style.top=y+'px';
 s.style.setProperty('--dx',Math.cos(a)*d+'px');s.style.setProperty('--dy',Math.sin(a)*d-40+'px');s.style.setProperty('--r',(Math.random()*360-180)+'deg');
 document.body.appendChild(s);setTimeout(()=>s.remove(),1100)}}
let toastT=0;
function toast(img,title,sub){let t=document.querySelector('.fn-toast');if(!t){t=document.createElement('div');t.className='fn-toast';t.setAttribute('role','status');document.body.appendChild(t)}
 t.innerHTML=`<img src="${img}" alt=""><div><b>${title}</b><span>${sub}</span></div>`;requestAnimationFrame(()=>t.classList.add('on'));
 clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),3200)}

/* 首頁 */
const _home=home;
home=function(){_home.apply(this,arguments);if(cur!=='home')return;
 const tot=ALL.length,n=ALL.filter(x=>done[x.l.id]).length,nx=ALL.find(x=>!done[x.l.id]),st=streak();
 const msg=!n?`${nm()}，歡迎來上課！每個單元大約 10 分鐘，<b>今天先讀一個</b>就很好。`
  :n>=tot?`全部 ${tot} 個單元都讀完了，太厲害了！記得把模擬個案也練到 80 分以上。`
  :pick([`${nm()}，已經完成 <b>${Math.round(100*n/tot)}%</b> 了。下一個是「${nx.l.t}」。`,`回來啦！接著讀「${nx.l.t}」吧，讀完我幫你打勾。`,`進度 ${n}/${tot}，一步一步來，比一次讀完記得牢。`]);
 const h1=app.querySelector('h1');if(!h1)return;
 h1.insertAdjacentHTML('afterend',`<div class="fn-hero"><img src="${OWL}" alt="阿梟督導"><div class="fn-bub"><b>阿梟督導：</b>${msg}${nx?`<div style="margin-top:10px"><button class="btn" id="fn-go">${n?'繼續讀':'開始第一個單元'} ▸</button></div>`:''}</div></div>
 <div class="fn-stats"><div class="fn-stat"><b>${n}/${tot}</b><span>單元完成</span></div><div class="fn-stat"><b>${Object.values(sims).filter(r=>r.best>=80).length}/${CASES.length}</b><span>個案通過</span></div><div class="fn-stat"><b>${st}</b><span>連續學習天數</span></div></div>`);
 const g=document.getElementById('fn-go');if(g)g.onclick=()=>lesson(nx.l.id);
 app.querySelectorAll('.card[data-d]').forEach((b,i)=>{const d=D.find(x=>x.id===b.dataset.d),k=d.L.filter(l=>done[l.id]).length,c=COLORS[i%COLORS.length];
  b.style.setProperty('--fn-c',c);b.insertAdjacentHTML('afterbegin',`<span class="fn-ic">${ring(k/d.L.length,c)}<i>${k===d.L.length?'🏅':ICONS[i%ICONS.length]}</i></span>`);
  if(k===d.L.length)b.insertAdjacentHTML('beforeend','<span class="fn-stamp">完成</span>')});
};
/* 領域頁 */
const _domain=domain;
domain=function(id){_domain.apply(this,arguments);app.querySelectorAll('.card[data-l]').forEach(b=>{if(done[b.dataset.l])b.classList.add('fn-done')})};
/* 單元頁：學習目標由小安說、臨床提示由阿梟說 */
const _lesson=lesson;
lesson=function(){_lesson.apply(this,arguments);markDay();
 const g=app.querySelector('.box.goal');if(g)g.innerHTML=`<div class="fn-say"><img src="${RAB}" alt="小安"><div>${g.innerHTML.replace('<b>學習目標：</b>','<b>小安：</b>這個單元讀完，我要能')}</div></div>`;
 app.querySelectorAll('.box.tip').forEach(t=>{t.innerHTML=`<div class="fn-say"><img src="${OWL}" alt="阿梟督導"><div>${t.innerHTML.replace('<b>臨床提示：</b>','<b>阿梟督導的臨床提示：</b>')}</div></div>`});
 app.querySelectorAll('.box.pitfall').forEach(t=>{t.innerHTML=`<div class="fn-say"><img src="${RAB}" alt="小安"><div>${t.innerHTML}</div></div>`})};
/* 答題反應 */
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.opt');if(!b)return;
 setTimeout(()=>{const fb=b.closest('.quiz,.scene,#app')&&b.parentElement.querySelector('.fb')||b.closest('.quiz')&&b.closest('.quiz').querySelector('.fb');
  if(!fb||fb.dataset.fn)return;fb.dataset.fn=1;const r=b.getBoundingClientRect();
  if(fb.classList.contains('ok')){burst(r.left+r.width/2,r.top,['⭐','✨','🌟'],10);fb.insertAdjacentHTML('afterbegin',`<b>${pick(['小安：「答對了！」','小安：「耶，這題我會！」','阿梟：「很好，理由也記起來。」'])}</b> `)}
  else if(fb.classList.contains('no'))fb.insertAdjacentHTML('afterbegin',`<b>${pick(['阿梟：「沒關係，看一下理由。」','小安：「我第一次也選錯…」','阿梟：「錯題會進錯題重考，再練一次就好。」'])}</b> `)},0)},true);
/* 完成單元 */
const _rec=recLesson;
recLesson=function(d,l){const first=!done[l.id];_rec.apply(this,arguments);markDay();
 const n=ALL.filter(x=>done[x.l.id]).length,dn=d.L.every(x=>done[x.id]);
 setTimeout(()=>{burst(innerWidth/2,innerHeight-90,['⭐','🎉','✨','🌸'],first?18:6);
  dn&&first?toast(DEER,`「${d.name}」全部完成！🏅`,`鹿鹿老師：休息一下，喝杯熱可可再繼續。`)
   :toast(first?RAB:OWL,first?`完成一個單元！⭐`:'複習完成',`已完成 ${n}/${ALL.length}・連續學習 ${streak()} 天`)},60)};
/* 頁面一開始的首頁是在包裝前畫的，重畫一次 */
if(cur==='home'&&me&&!app.querySelector('.fn-hero'))home();
})();
