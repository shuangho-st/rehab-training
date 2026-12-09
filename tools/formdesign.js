/* ---------- 實作練習：溝通需求詢問表單與版面設計 ---------- */
let FD=null;
const fds='width:100%;font:inherit;font-size:16px;padding:9px 11px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink);margin:4px 0 8px';
const QTYPES=['是非題','選擇題（2 到 4 個選項）','開放題','情境題'];
const ORGS=['需求式','主題式','情境式（視覺場景）','核心詞＋主題詞','生活記憶書'];
const SYMS=['實物','照片','照片＋文字','線條圖＋文字','文字'];
const FONTS=[14,20,28,36];
const COLORS=['依類別一致','每格不同顏色','不用色彩'];
const SIDES=['置中','偏左','偏右'];
const SELS=['直接指（手指）','直接指（左手）','眼神指向','夥伴掃描','手機或平板'];
const CATS=['需求','人物','修補','話題','其他'];
const CATCOL={需求:'#F6D9C9',人物:'#D7E7F7',修補:'#FBE9A6',話題:'#DCEFD9',其他:'#ECE7F5'};
function fdStart(id){const c=FORMCASES.find(x=>x.id===id);FD={c,qs:[],b:{org:'',rows:2,cols:3,sym:'',font:28,color:'',side:'置中',sel:'',words:'',note:''},t0:Date.now()};cur='fd';fdCase()}
function fdCase(){
 const c=FD.c;header('實作練習｜'+c.title);window.scrollTo(0,0);
 app.innerHTML=`<p class="small muted" style="margin-top:22px">實作練習　·　情境</p><h1>${esc(c.title)}</h1>
 <div class="chartpaper"><ul style="margin:4px 0">${c.info.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>
 <div class="box goal">你要做兩件事：<br>1. <b>設計溝通需求詢問表單</b>：自己寫題目，決定問誰、怎麼問、答案會用在輔具的哪裡。<br>2. <b>設計溝通板版面</b>：依表單可能得到的答案與病人能力，決定組織方式、格數、符號、字級、色彩與詞彙，畫面會即時顯示溝通板的樣子。</div>
 <div class="nav"><button class="btn ghost" id="bk">離開</button><button class="btn" id="nx">開始設計表單</button></div>`;
 document.getElementById('bk').onclick=home;document.getElementById('nx').onclick=fdForm;
}
function fdRead(){FD.qs.forEach((q,k)=>['q','tag','who','type','use'].forEach(f=>{const e=document.getElementById('fq'+k+'-'+f);if(e)q[f]=e.value.trim()}))}
function fdForm(){
 const c=FD.c;header('實作練習｜詢問表單');
 const sel=(id,v,arr,ph)=>`<select id="${id}" style="${fds}"><option value="">${ph}</option>${arr.map(a=>{const val=Array.isArray(a)?a[0]:a,lab=Array.isArray(a)?a[1]:a;return`<option value="${esc(val)}" ${v===val?'selected':''}>${esc(lab)}</option>`}).join('')}</select>`;
 app.innerHTML=`<p class="small muted" style="margin-top:22px">實作練習　·　第 1 步：設計溝通需求詢問表單</p><h1>我的詢問表單</h1>
 <div class="box goal">自己新增題目。每一題寫下：題目、屬於哪個面向、問誰、題型，以及<b>答案會用在輔具的哪裡</b>。至少 6 題。</div>
 <details class="box"><summary><b>卡住時再打開：表單可以涵蓋的面向</b></summary><ul>${FORM_TAGS.map(t=>`<li>${esc(t[1])}</li>`).join('')}</ul><p class="small muted">詳見「了解溝通需求」領域的單元。</p></details>
 <div id="fqlist">${FD.qs.map((q,k)=>`<div class="chartpaper"><div style="display:flex;justify-content:space-between;gap:8px"><b>第 ${k+1} 題</b><span><button class="linkbtn" data-up="${k}" ${k===0?'disabled':''}>上移</button>　<button class="linkbtn" data-dn="${k}" ${k===FD.qs.length-1?'disabled':''}>下移</button>　<button class="linkbtn" data-rm="${k}">刪除</button></span></div>
  <label class="small muted" for="fq${k}-q">題目</label><textarea id="fq${k}-q" style="${fds};min-height:60px" placeholder="例如：他想上廁所時，現在會怎麼讓你知道？">${esc(q.q||'')}</textarea>
  <label class="small muted" for="fq${k}-tag">面向</label>${sel('fq'+k+'-tag',q.tag,FORM_TAGS,'請選擇')}
  <label class="small muted" for="fq${k}-who">問誰</label>${sel('fq'+k+'-who',q.who,c.respondents,'請選擇')}
  <label class="small muted" for="fq${k}-type">題型</label>${sel('fq'+k+'-type',q.type,QTYPES,'請選擇')}
  <label class="small muted" for="fq${k}-use">答案會用在輔具的哪裡</label><input id="fq${k}-use" value="${esc(q.use||'')}" style="${fds}" placeholder="例如：決定需求板的第一頁內容"></div>`).join('')}</div>
 <button class="btn ghost" id="add" type="button">＋ 新增題目</button><div id="ferr"></div>
 <div class="nav"><button class="btn ghost" id="bk">上一步</button><button class="btn" id="nx">檢查我的表單</button></div>`;
 app.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>{fdRead();const k=+b.dataset.up;[FD.qs[k-1],FD.qs[k]]=[FD.qs[k],FD.qs[k-1]];fdForm()});
 app.querySelectorAll('[data-dn]').forEach(b=>b.onclick=()=>{fdRead();const k=+b.dataset.dn;[FD.qs[k+1],FD.qs[k]]=[FD.qs[k],FD.qs[k+1]];fdForm()});
 app.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{fdRead();FD.qs.splice(+b.dataset.rm,1);fdForm()});
 document.getElementById('add').onclick=()=>{fdRead();FD.qs.push({});fdForm();const l=app.querySelectorAll('#fqlist .chartpaper');l[l.length-1].scrollIntoView({behavior:'smooth'})};
 document.getElementById('bk').onclick=()=>{fdRead();fdCase()};
 document.getElementById('nx').onclick=()=>{fdRead();
  if(FD.qs.length<6){document.getElementById('ferr').innerHTML='<div class="fb no">至少設計 6 題。</div>';return}
  const bad=FD.qs.map((q,k)=>(q.q&&q.tag&&q.who&&q.type&&q.use)?0:k+1).filter(Boolean);
  if(bad.length){document.getElementById('ferr').innerHTML='<div class="fb no">第 '+bad.join('、')+' 題還有欄位沒填。</div>';return}
  fdFormCheck()};
}
function fdFormRules(){const c=FD.c,tags=FD.qs.map(q=>q.tag),who=FD.qs.map(q=>q.who);
 return c.formRules.map(r=>{let pass=true;
  if(r.type==='include')pass=tags.includes(r.tag);
  if(r.type==='respondent')pass=who.includes(r.who);
  if(r.type==='max')pass=FD.qs.length<=r.n;
  return {r,pass}})}
function fdFormCheck(){
 const res=fdFormRules();FD.fp=res.filter(x=>x.pass).length;FD.fn=res.length;
 header('實作練習｜表單檢核');window.scrollTo(0,0);
 app.innerHTML=`<p class="small muted" style="margin-top:22px">實作練習　·　表單檢核</p><h1>${esc(FD.c.title)}</h1>
 <div class="fb ${FD.fp===FD.fn?'ok':'no'}">符合 ${FD.fp} / ${FD.fn} 項。</div>
 <div class="chartpaper">${res.map(x=>`<div class="ln ${x.pass?'hit':'miss'}"><span class="tag">${x.pass?'符合':'再想想'}</span>${esc(x.r.msg)}</div>`).join('')}</div>
 <p class="small muted">檢核只看面向、對象與題數。題目寫得好不好，請和示範表單比較並與督導討論。</p>
 <div class="nav"><button class="btn ghost" id="bk">回去修改表單</button><button class="btn" id="nx">下一步：設計版面</button></div>`;
 document.getElementById('bk').onclick=fdForm;document.getElementById('nx').onclick=fdBoard;
}
function fdWords(){return FD.b.words.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const p=x.split(/[｜|]/);return{w:p[0].trim(),cat:(p[1]||'其他').trim()}})}
function fdPreview(){
 const b=FD.b,n=b.rows*b.cols,ws=fdWords().slice(0,n);
 const just=b.side==='偏左'?'flex-start':b.side==='偏右'?'flex-end':'center';
 const pal=['#F7D6D0','#D8E8F5','#FBE7A1','#D9EED6','#E7DDF5','#FAD9EA','#D4F0EE','#F5E3CC'];
 const cell=(x,i)=>{let bg='#FFFFFF';if(x){if(b.color==='依類別一致')bg=CATCOL[x.cat]||CATCOL['其他'];if(b.color==='每格不同顏色')bg=pal[i%pal.length]}
  const pic=b.sym&&b.sym!=='文字'?`<div style="flex:1;min-height:28px;border-radius:6px;background:rgba(0,0,0,.08);display:grid;place-items:center;font-size:11px;color:#555">${esc(b.sym.replace('＋文字',''))}</div>`:'';
  const txt=b.sym==='照片'||b.sym==='實物'?'':`<div style="font-size:${b.font}px;line-height:1.15;font-weight:700;color:#1B1C2B;text-align:center;word-break:break-all">${x?esc(x.w):''}</div>`;
  return`<div style="background:${bg};border:2px solid #9AA0BC;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;min-height:84px">${x?pic+txt:'<span style="color:#aaa;font-size:12px">空格</span>'}</div>`};
 return`<div style="display:flex;justify-content:${just}"><div style="width:min(100%,${Math.max(260,b.cols*120)}px);background:#F4F4F8;border-radius:14px;padding:10px;border:1px solid var(--line)">
  <div style="display:grid;grid-template-columns:repeat(${b.cols},minmax(0,1fr));gap:${b.font>=28?10:6}px">${Array.from({length:n},(_,i)=>cell(ws[i],i)).join('')}</div>
  ${b.note?`<div style="margin-top:8px;font-size:13px;color:#333;background:#fff;border-radius:8px;padding:6px 8px">給溝通夥伴：${esc(b.note)}</div>`:''}</div></div>
  ${fdWords().length>n?`<p class="small muted">還有 ${fdWords().length-n} 個詞放不下（需要第二頁或減少詞彙）。</p>`:''}`;
}
function fdBoard(){
 const b=FD.b;header('實作練習｜版面設計');window.scrollTo(0,0);
 const sel=(id,v,arr)=>`<select id="${id}" style="${fds}"><option value="">請選擇</option>${arr.map(a=>`<option ${String(v)===String(a)?'selected':''}>${esc(a)}</option>`).join('')}</select>`;
 app.innerHTML=`<p class="small muted" style="margin-top:22px">實作練習　·　第 2 步：設計溝通板版面</p><h1>我的溝通板</h1>
 <div class="box goal">依病人的能力與你預期從表單得到的答案設計第一版。詞彙一行一個，用「詞｜類別」標示類別（需求、人物、修補、話題、其他），例如「痛｜需求」。</div>
 <div class="stage2" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px">
 <div>
  <label class="small muted">組織方式</label>${sel('b-org',b.org,ORGS)}
  <label class="small muted">每頁格數</label><div style="display:flex;gap:8px;align-items:center">${sel('b-rows',b.rows,[1,2,3,4,5])}<span>列 ×</span>${sel('b-cols',b.cols,[1,2,3,4,5])}<span>欄</span></div>
  <label class="small muted">符號類型</label>${sel('b-sym',b.sym,SYMS)}
  <label class="small muted">字級（px）</label>${sel('b-font',b.font,FONTS)}
  <label class="small muted">色彩</label>${sel('b-color',b.color,COLORS)}
  <label class="small muted">版面位置</label>${sel('b-side',b.side,SIDES)}
  <label class="small muted">選擇方式</label>${sel('b-sel',b.sel,SELS)}
  <label class="small muted">詞彙（一行一個：詞｜類別）</label><textarea id="b-words" style="${fds};min-height:150px" placeholder="痛｜需求&#10;上廁所｜需求&#10;兒子｜人物&#10;是｜修補">${esc(b.words)}</textarea>
  <label class="small muted">給溝通夥伴的使用說明</label><input id="b-note" value="${esc(b.note)}" style="${fds}" placeholder="例如：先問是非題，等 5 秒讓他指">
 </div>
 <div><b>預覽</b><div id="pv" style="margin-top:6px">${fdPreview()}</div></div></div>
 <div id="berr"></div>
 <div class="nav"><button class="btn ghost" id="bk">回到表單</button><button class="btn" id="nx">檢查版面</button></div>`;
 const read=()=>{b.org=$f('b-org');b.rows=+$f('b-rows')||1;b.cols=+$f('b-cols')||1;b.sym=$f('b-sym');b.font=+$f('b-font')||20;b.color=$f('b-color');b.side=$f('b-side');b.sel=$f('b-sel');b.words=document.getElementById('b-words').value;b.note=$f('b-note');document.getElementById('pv').innerHTML=fdPreview()};
 app.querySelectorAll('select,textarea,input').forEach(x=>{x.oninput=read;x.onchange=read});
 document.getElementById('bk').onclick=()=>{read();fdForm()};
 document.getElementById('nx').onclick=()=>{read();if(!b.org||!b.sym||!b.color||!b.sel||fdWords().length<3){document.getElementById('berr').innerHTML='<div class="fb no">請選完所有項目，並至少輸入 3 個詞彙。</div>';return}fdEnd()};
 if(window.matchMedia('(max-width:700px)').matches)app.querySelector('.stage2').style.gridTemplateColumns='1fr';
}
function $f(id){const e=document.getElementById(id);return e?e.value.trim():''}
function fdBoardRules(){
 const c=FD.c,bd=c.board,b=FD.b,n=b.rows*b.cols,ws=fdWords(),wtxt=ws.map(x=>x.w).join('、');
 const R=[];
 const orgOk=bd.need==='需求'?b.org==='需求式':['生活記憶書','主題式','情境式（視覺場景）'].includes(b.org);
 R.push({pass:orgOk,msg:bd.need==='需求'?'組織方式：急性期以基本需求為主，適合需求式。':'組織方式：以聊天與參與為目標，適合生活記憶書、主題式或情境式。'});
 R.push({pass:n>=bd.minCells&&n<=bd.maxCells,msg:`每頁格數：這位病人適合約 ${bd.minCells} 到 ${bd.maxCells} 格（你的設計是 ${n} 格）。`});
 R.push({pass:bd.symbols.includes(b.sym),msg:`符號類型：依他的符號辨認與閱讀能力，適合「${bd.symbols.join('」或「')}」。`});
 R.push({pass:b.font>=bd.fontMin,msg:`字級：至少 ${bd.fontMin}px，讓他與溝通夥伴都看得清楚。`});
 R.push({pass:b.color==='依類別一致',msg:'色彩：用色彩區分類別並保持一致，幫助找詞。'});
 if(bd.side)R.push({pass:b.side==='偏'+bd.side,msg:`位置：考量視野與慣用手，版面放在他的${bd.side}側。`});
 R.push({pass:bd.selection.includes(b.sel),msg:`選擇方式：依他的動作能力，適合「${bd.selection.join('」或「')}」。`});
 R.push({pass:ws.some(x=>x.cat==='修補'),msg:'修補選項：至少放一個修補用的選項（例如是／不是、不是這個、我還有話說）。'});
 R.push({pass:bd.mustWords.every(w=>wtxt.includes(w)),msg:`關鍵詞彙：這位病人最需要的詞要放進去（${bd.mustWords.join('、')}）。`});
 R.push({pass:ws.length<=n,msg:'所有詞彙要放得下這一頁；放不下時，要減少詞彙或規劃第二頁。'});
 R.push({pass:b.note.length>=6,msg:'給溝通夥伴的使用說明：寫在版面上，讓每位照顧者都會用。'});
 return R;
}
function fdText(){const c=FD.c,b=FD.b,L=[];
 L.push(`溝通需求詢問表單｜${c.title}`);
 FD.qs.forEach((q,k)=>L.push(`${k+1}. 【${q.who}｜${q.type}】${q.q}（面向：${(FORM_TAGS.find(t=>t[0]===q.tag)||['',''])[1]}；用途：${q.use}）`));
 L.push('');L.push('溝通板設計');
 L.push(`組織：${b.org}｜格數：${b.rows}×${b.cols}｜符號：${b.sym}｜字級：${b.font}px｜色彩：${b.color}｜位置：${b.side}｜選擇方式：${b.sel}`);
 L.push('詞彙：'+fdWords().map(x=>x.w+'（'+x.cat+'）').join('、'));
 L.push('給溝通夥伴：'+b.note);
 return L.join('\n')}
function fdEnd(){
 const c=FD.c,br=fdBoardRules(),bp=br.filter(x=>x.pass).length;
 const score=Math.round(FD.fp/FD.fn*50+bp/br.length*50),text=fdText(),sec=Math.min((Date.now()-FD.t0)/1000,3600);
 const o=sims[c.id]||{best:0,n:0};sims[c.id]={best:Math.max(o.best,score),n:o.n+1};sv(K.sim,sims);
 queue({type:'模擬個案',domain:'實作練習',lesson:c.id,title:c.title,score,correct:score>=80,n:sims[c.id].n,sec:Math.round(sec),note:`表單 ${FD.fp}/${FD.fn}｜版面 ${bp}/${br.length}｜${text.slice(0,2500)}`});
 header('實作練習｜結果');window.scrollTo(0,0);
 app.innerHTML=`<h1>${esc(c.title)}｜結果</h1><div class="score">${score} 分</div>
 <div class="kv"><b>詢問表單</b><span>${FD.fp} / ${FD.fn}</span><b>版面設計</b><span>${bp} / ${br.length}</span></div>
 <h2>版面檢核</h2><div class="chartpaper">${br.map(x=>`<div class="ln ${x.pass?'hit':'miss'}"><span class="tag">${x.pass?'符合':'再想想'}</span>${esc(x.msg)}</div>`).join('')}</div>
 <h2>我的溝通板</h2>${fdPreview()}
 <h2>我的設計（已送給督導）</h2><div class="chartpaper" style="white-space:pre-wrap;font-size:14.5px">${esc(text)}</div>
 <div class="row"><button class="btn" id="cps" type="button">複製我的設計</button></div><div id="cpsbox"></div>
 <h2>示範</h2><div class="chartpaper" style="white-space:pre-line">${esc(c.model)}</div>
 <p class="small muted">計分：表單 50 分、版面 50 分，依檢核項目比例計算。80 分以上算通過。示範只是一種做法，請帶著你的設計和督導討論，再實際做給病人試用。</p>
 <div class="nav"><button class="btn ghost" id="ag">再設計一次</button><button class="btn" id="bk">回課程首頁</button></div>`;
 document.getElementById('cps').onclick=async()=>{try{await navigator.clipboard.writeText(text);document.getElementById('cps').textContent='已複製'}catch(e){document.getElementById('cpsbox').innerHTML=`<textarea style="${fds};min-height:200px" readonly>${esc(text)}</textarea>`;document.querySelector('#cpsbox textarea').select()}};
 document.getElementById('ag').onclick=()=>fdStart(c.id);document.getElementById('bk').onclick=home;
}

/* ---------- 畫面 ---------- */
