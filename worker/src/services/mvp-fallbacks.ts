import type { FounderInput } from '@omc/shared';

export type ProductKind = 'game2048' | 'price_monitor' | 'english_speaking' | 'generic_app';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function storageKey(projectName: string): string {
  return `omc_${projectName.replace(/[^a-z0-9]/gi, '_').slice(0, 40)}`;
}

function productBlob(
  projectName: string,
  founder: FounderInput,
  artifactsText = '',
): string {
  return `${projectName} ${founder.productIdea} ${founder.productGoals} ${founder.targetCustomer} ${artifactsText}`.toLowerCase();
}

/** Strong signals only — generic ops copy like "monitor performance" must not trigger price tools. */
function isPriceMonitorProduct(blob: string): boolean {
  return (
    /price\s*(monitor|track|alert|watch|change|drop|scrap)/i.test(blob) ||
    /competitor\s*(pric|page|monitor|track)/i.test(blob) ||
    /monitor\s*(competitor|pricing|prices)/i.test(blob) ||
    /pricing\s*page/i.test(blob) ||
    /subscription tool.*pric/i.test(blob) ||
    /theo dõi.*giá|giá.*đối thủ/i.test(blob)
  );
}

function isEnglishSpeakingProduct(blob: string): boolean {
  return (
    /\benglish\b/.test(blob) &&
    /\b(speak|speaking|pronunciation|fluency|language learning|speaking drill|speech)\b/.test(blob)
  );
}

export function detectProductKind(
  projectName: string,
  founder: FounderInput,
  artifactsText = '',
): ProductKind {
  const blob = productBlob(projectName, founder, artifactsText);
  if (/\b2048\b/.test(blob) || (/\bgame\b/.test(blob) && /\b(tile|puzzle|merge)\b/.test(blob))) {
    return 'game2048';
  }
  if (isPriceMonitorProduct(blob)) {
    return 'price_monitor';
  }
  if (isEnglishSpeakingProduct(blob)) {
    return 'english_speaking';
  }
  return 'generic_app';
}

export function fallbackApiPaths(kind: ProductKind): string[] {
  switch (kind) {
    case 'price_monitor':
      return ['/api/prices'];
    case 'english_speaking':
      return ['/api/drills', '/api/feedback'];
    case 'game2048':
      return ['/api/scores'];
    default:
      return ['/api/items'];
  }
}

export function fallback2048Html(projectName: string): string {
  const title = escapeHtml(projectName);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} — 2048</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:#bbada0;color:#776e65;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:1rem}
h1{margin:.25rem 0 .5rem}button{background:#8f7a66;color:#fff;border:0;border-radius:6px;padding:.6rem 1rem;font-weight:700;cursor:pointer}
#grid{display:grid;grid-template-columns:repeat(4,72px);gap:8px;padding:8px} .cell{width:72px;height:72px;background:rgba(238,228,218,.35);border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:1.75rem;font-weight:700}
.cell[data-v="2"]{background:#eee4da}.cell[data-v="4"]{background:#ede0c8}.cell[data-v="8"]{background:#f2b179;color:#fff}
footer{margin-top:1.5rem;font-size:.75rem}</style></head>
<body><h1>${title}</h1><p>Score: <strong id="score">0</strong></p><button type="button" id="new">New game</button><div id="grid"></div>
<footer>Built by One Man Company</footer>
<script>
const SIZE=4;let grid,score=0;const gridEl=document.getElementById('grid'),scoreEl=document.getElementById('score');
function empty(){return Array.from({length:SIZE},()=>Array(SIZE).fill(0))}
function randCell(g){const e=[];for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(!g[y][x])e.push([y,x]);if(!e.length)return;const [y,x]=e[Math.floor(Math.random()*e.length)];g[y][x]=Math.random()<.9?2:4}
function slide(row){const f=row.filter(Boolean);for(let i=0;i<f.length-1;i++)if(f[i]===f[i+1]){f[i]*=2;score+=f[i];f.splice(i+1,1)}while(f.length<SIZE)f.push(0);return f}
function move(dir){const g=grid.map(r=>r.slice());let moved=false;
if(dir==='left')for(let y=0;y<SIZE;y++){const s=slide(g[y]);if(s.some((v,j)=>v!==g[y][j]))moved=true;g[y]=s}
if(dir==='right')for(let y=0;y<SIZE;y++){const s=slide(g[y].slice().reverse()).reverse();if(s.some((v,j)=>v!==g[y][j]))moved=true;g[y]=s}
if(dir==='up')for(let x=0;x<SIZE;x++){const col=g.map(r=>r[x]);const s=slide(col);for(let y=0;y<SIZE;y++){if(g[y][x]!==s[y])moved=true;g[y][x]=s[y]}}
if(dir==='down')for(let x=0;x<SIZE;x++){const col=g.map(r=>r[x]).reverse();const s=slide(col).reverse();for(let y=0;y<SIZE;y++){if(g[y][x]!==s[y])moved=true;g[y][x]=s[y]}}
if(!moved)return;grid=g;randCell(grid);render()}
function render(){gridEl.innerHTML='';for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){const v=grid[y][x],d=document.createElement('span');d.className='cell';if(v){d.dataset.v=v;d.textContent=v}gridEl.appendChild(d)}scoreEl.textContent=score}
function newGame(){grid=empty();score=0;randCell(grid);randCell(grid);render()}
document.getElementById('new').onclick=newGame;document.addEventListener('keydown',e=>{const k={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];if(k){e.preventDefault();move(k)}});newGame();
</script></body></html>`.replace(/<\/?motion>/g, '');
}

export function fallbackPriceMonitorHtml(projectName: string, founder: FounderInput): string {
  const title = escapeHtml(projectName);
  const tagline = escapeHtml(founder.productIdea.slice(0, 220));
  const key = storageKey(projectName);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>
:root{--bg:#0b1220;--card:#141f33;--text:#e8eef7;--muted:#8fa3bf;--accent:#22c55e}
*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:var(--bg);color:var(--text)}
.wrap{max-width:960px;margin:0 auto;padding:1.25rem} h1{margin:0;color:#38bdf8} .sub{color:var(--muted);font-size:.95rem}
.card{background:var(--card);border:1px solid #24324d;border-radius:12px;padding:1rem;margin:1rem 0}
label{display:block;font-size:.8rem;color:var(--muted);margin:.5rem 0 .25rem}
input,select{width:100%;padding:.55rem;border-radius:8px;border:1px solid #334155;background:#0b1220;color:var(--text)}
button{background:var(--accent);color:#052e16;border:0;border-radius:8px;padding:.55rem .9rem;font-weight:700;cursor:pointer;margin:.5rem .5rem 0 0}
button.sec{background:#334155;color:var(--text)} table{width:100%;border-collapse:collapse;font-size:.85rem}
th,td{padding:.45rem;border-bottom:1px solid #24324d;text-align:left} .alert{padding:.5rem;border-radius:8px;background:#422006;margin:.35rem 0;font-size:.85rem}
.badge{padding:.15rem .4rem;border-radius:999px;font-size:.7rem}.up{background:#14532d;color:#86efac}.down{background:#450a0a;color:#fca5a5}
footer{margin-top:2rem;color:var(--muted);font-size:.75rem;text-align:center}
</style></head>
<body><div class="wrap"><h1>${title}</h1><p class="sub">${tagline}</p>
<div class="card"><h2>Add competitor page</h2>
<label>Product name<input id="name" placeholder="Widget Pro"/></label>
<label>Page URL<input id="url" type="url" placeholder="https://competitor.com/product"/></label>
<label>Alert if price below ($)<input id="target" type="number" step="0.01"/></label>
<button type="button" id="add">Track price</button><button type="button" id="check" class="sec">Check all now</button>
</div>
<div class="card"><h2>Tracked products (<span id="count">0</span>)</h2><table><thead><tr><th>Product</th><th>Price</th><th>Change</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>
<div class="card"><h2>Alerts</h2><div id="alerts"><p class="sub">No alerts yet.</p></div></div>
<footer>Built by One Man Company — demo uses simulated prices; wire a scraper for live data.</footer></div>
<script>
const KEY='${key}';
let items=JSON.parse(localStorage.getItem(KEY)||'[]');
let alerts=JSON.parse(localStorage.getItem(KEY+'_a')||'[]');
function money(n){return '$'+Number(n).toFixed(2)}
function save(){localStorage.setItem(KEY,JSON.stringify(items));localStorage.setItem(KEY+'_a',JSON.stringify(alerts));render()}
function addAlert(t){alerts.unshift({t,at:Date.now()});if(alerts.length>25)alerts.pop()}
function render(){
 document.getElementById('count').textContent=items.length;
 const tb=document.getElementById('rows');tb.innerHTML='';
 items.forEach((it,i)=>{const ch=it.prev!=null?it.price-it.prev:0;const tr=document.createElement('tr');
 tr.innerHTML='<td>'+it.name+'</td><td>'+money(it.price)+'</td><td><span class="badge '+(ch>0?'up':ch<0?'down':'')+'">'+(it.prev==null?'—':money(ch))+'</span></td><td><button class="sec" data-i="'+i+'">Remove</button></td>';tb.appendChild(tr)});
 tb.querySelectorAll('button').forEach(b=>b.onclick=()=>{items.splice(+b.dataset.i,1);save()});
 const al=document.getElementById('alerts');
 al.innerHTML=alerts.length?alerts.map(a=>'<div class="alert">'+a.t+' <small>'+new Date(a.at).toLocaleString()+'</small></div>').join(''):'<p class="sub">No alerts yet.</p>';
}
function checkAll(){items=items.map(it=>{const prev=it.price;const price=Math.max(1,+(it.price+(Math.random()-.45)*10).toFixed(2));
if(prev!=null&&Math.abs(price-prev)>.01)addAlert(it.name+': '+money(prev)+' → '+money(price));
if(it.target&&price<=it.target)addAlert('Target: '+it.name+' hit '+money(price));
return {...it,prev,price};});save()}
document.getElementById('add').onclick=()=>{const name=document.getElementById('name').value.trim();const url=document.getElementById('url').value.trim();
const target=parseFloat(document.getElementById('target').value)||null;if(!name||!url)return alert('Name and URL required');
items.push({name,url,target,price:+(20+Math.random()*150).toFixed(2),prev:null});document.getElementById('name').value='';document.getElementById('url').value='';document.getElementById('target').value='';save()};
document.getElementById('check').onclick=checkAll;render();
</script></body></html>`.replace(/<\/?motion>/g, '').replace('</p></div>', '</div>');
}

export function fallbackEnglishSpeakingHtml(projectName: string, founder: FounderInput): string {
  const title = escapeHtml(projectName);
  const tagline = escapeHtml(founder.productIdea.slice(0, 220));
  const key = storageKey(projectName);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>
:root{--bg:#0f172a;--card:#1e293b;--text:#e2e8f0;--muted:#94a3b8;--accent:#38bdf8;--ok:#22c55e}
*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:var(--bg);color:var(--text)}
.wrap{max-width:720px;margin:0 auto;padding:1.25rem}h1{margin:0;color:var(--accent)}.sub{color:var(--muted);font-size:.95rem}
.card{background:var(--card);border:1px solid #334155;border-radius:12px;padding:1rem;margin:1rem 0}
.timer{font-size:2.5rem;font-weight:800;text-align:center;margin:.5rem 0}
.prompt{font-size:1.1rem;line-height:1.5;background:#0b1220;padding:.85rem;border-radius:8px;border:1px solid #334155}
button{background:var(--accent);color:#082f49;border:0;border-radius:8px;padding:.6rem 1rem;font-weight:700;cursor:pointer;margin:.35rem .35rem 0 0}
button.sec{background:#475569;color:#fff}button.ok{background:var(--ok);color:#052e16}
.feedback{margin-top:.75rem;padding:.75rem;border-radius:8px;background:#172554;font-size:.9rem}
footer{margin-top:2rem;color:var(--muted);font-size:.75rem;text-align:center}
</style></head>
<body><div class="wrap"><h1>${title}</h1><p class="sub">${tagline}</p>
<div class="card"><h2>Daily speaking drill</h2><div class="timer" id="timer">10:00</div>
<p class="prompt" id="prompt">Repeat aloud: "Hello, I'd like to practice my English speaking today."</p>
<button type="button" id="start">Start drill</button><button type="button" id="next" class="sec">Next prompt</button>
<button type="button" id="done" class="ok">Mark complete</button>
<div id="feedback" class="feedback" hidden></div></div>
<div class="card"><h2>Completed drills (<span id="count">0</span>)</h2><div id="history"></div></div>
<footer>Built by One Man Company — demo feedback; wire speech API for live scoring.</footer></div>
<script>
const KEY='${key}';
const PROMPTS=[
 "Describe your morning routine in three sentences.",
 "Explain your favorite hobby and why you enjoy it.",
 "Tell a short story about learning something new.",
 "Practice introducing yourself to a new colleague.",
 "Summarize a news headline you read recently."
];
let secs=600, tick=null, idx=0;
let history=JSON.parse(localStorage.getItem(KEY)||'[]');
function fmt(s){return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function render(){
 document.getElementById('timer').textContent=fmt(secs);
 document.getElementById('count').textContent=history.length;
 document.getElementById('history').innerHTML=history.length?history.map(h=>'<div class="prompt" style="margin:.35rem 0">'+h.prompt+' <small style="color:#94a3b8">'+new Date(h.at).toLocaleString()+'</small></div>').join(''):'<p class="sub">No drills yet.</p>';
}
function stop(){if(tick){clearInterval(tick);tick=null}}
document.getElementById('start').onclick=()=>{stop();secs=600;tick=setInterval(()=>{if(secs<=0){stop();return}secs--;render()},1000);render()};
document.getElementById('next').onclick=()=>{idx=(idx+1)%PROMPTS.length;document.getElementById('prompt').textContent='Repeat aloud: "'+PROMPTS[idx]+'"';document.getElementById('feedback').hidden=true};
document.getElementById('done').onclick=()=>{const prompt=document.getElementById('prompt').textContent;
const tips=["Good pace — try linking words more smoothly.","Clear structure — expand with one more detail.","Strong opener — work on intonation on key phrases."][Math.floor(Math.random()*3)];
history.unshift({prompt,at:Date.now(),tip:tips});localStorage.setItem(KEY,JSON.stringify(history.slice(0,20)));
const fb=document.getElementById('feedback');fb.hidden=false;fb.textContent='AI feedback (demo): '+tips;render();stop()};
render();
</script></body></html>`;
}

export function fallbackGenericAppHtml(projectName: string, founder: FounderInput): string {
  const title = escapeHtml(projectName);
  const idea = escapeHtml(founder.productIdea.slice(0, 280));
  const key = storageKey(projectName);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>body{font-family:system-ui;max-width:720px;margin:0 auto;padding:1.25rem;background:#0f172a;color:#e2e8f0}
h1{color:#38bdf8;margin-top:0}.card{background:#1e293b;border-radius:10px;padding:1rem;margin:1rem 0}
input,textarea{width:100%;padding:.55rem;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff;margin:.35rem 0}
button{background:#22c55e;color:#052e16;border:0;border-radius:8px;padding:.55rem 1rem;font-weight:700;cursor:pointer}
.row{padding:.65rem 0;border-bottom:1px solid #334155}footer{font-size:.75rem;color:#64748b;margin-top:2rem}</style></head>
<body><h1>${title}</h1><p>${idea}</p>
<div class="card"><h2>Core workflow</h2>
<input id="title" placeholder="Main action or item"/><textarea id="body" rows="2" placeholder="Details"></textarea>
<button type="button" id="add">Add</button><div id="list"></div></div>
<footer>Built by One Man Company</footer>
<script>
const KEY='${key}';let rows=JSON.parse(localStorage.getItem(KEY)||'[]');
function render(){document.getElementById('list').innerHTML=rows.map((r,i)=>'<div class="row"><strong>'+r.title+'</strong><div style="color:#94a3b8">'+r.body+'</div><button data-i="'+i+'" style="background:#475569;color:#fff;margin-top:.35rem">Delete</button></div>').join('');
document.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{rows.splice(+b.dataset.i,1);localStorage.setItem(KEY,JSON.stringify(rows));render()})}
document.getElementById('add').onclick=()=>{const t=document.getElementById('title').value.trim();const b=document.getElementById('body').value.trim();if(!t)return;
rows.unshift({title:t,body:b,at:Date.now()});localStorage.setItem(KEY,JSON.stringify(rows));document.getElementById('title').value='';document.getElementById('body').value='';render()};render();
</script></body></html>`.replace(/<\/?motion>/g, '');
}

export function pickProductFallback(
  projectName: string,
  founder: FounderInput,
  artifactsText = '',
): string {
  const kind = detectProductKind(projectName, founder, artifactsText);
  if (kind === 'game2048') return fallback2048Html(projectName);
  if (kind === 'price_monitor') return fallbackPriceMonitorHtml(projectName, founder);
  if (kind === 'english_speaking') return fallbackEnglishSpeakingHtml(projectName, founder);
  return fallbackGenericAppHtml(projectName, founder);
}

export function pickFallbackMvp(
  projectName: string,
  founder: FounderInput,
  artifactsText = '',
): string {
  return pickProductFallback(projectName, founder, artifactsText);
}
