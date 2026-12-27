'use strict';
(() => {
const $=id=>document.getElementById(id),cfg=window.MANGA_CONFIG, count=cfg.pages;
const local=location.protocol==='file:' && Array.isArray(window.LOCAL_PREVIEW_PAGES) && window.LOCAL_PREVIEW_PAGES.length===count;
const ready=/^https:\/\/[a-zA-Z0-9.-]+$/.test(cfg.supabaseUrl)&&!!cfg.publishableKey;
let token=null,member=null,expiryTimer=null,expiresAt=0,current=1,mode='page',generation=0,scrollObserver=null,intersections=null,urls=new Map(),readerOpen=false,touchX=0,touchY=0,touchAt=0;
const show=(id,val)=>$(id).hidden=!val;
const status=(id,msg)=>$(id).textContent=msg;
const display=(name)=>{for(const id of ['login','library','reader'])show(id,id===name);};
const key=()=> 'manga-progress-ep01-'+(local?'local':member||'unknown');
function getProgress(){try{const n=Number(localStorage.getItem(key()));return n>=1&&n<=count?n:1}catch{return 1}}
function saveProgress(n){try{localStorage.setItem(key(),String(n))}catch{}}
function clearImages(){for(const u of urls.values()) URL.revokeObjectURL(u);urls.clear();$('cover').removeAttribute('src');$('pageImage').removeAttribute('src');$('scrollView').replaceChildren();if(scrollObserver)scrollObserver.disconnect();if(intersections)intersections.disconnect();}
async function api(path, options={}){const headers={apikey:cfg.publishableKey,...options.headers};if(token)headers['x-manga-session']=token;const r=await fetch(cfg.supabaseUrl+'/functions/v1/manga'+path,{...options,headers,cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok){const e=new Error('アクセスできません。');e.status=r.status;throw e}return r;}
async function pageURL(n){
 if(local)return window.LOCAL_PREVIEW_PAGES[n-1];
 if(!token||!member||Date.now()>=expiresAt){const e=new Error('ログインが必要です。');e.status=401;throw e}
 if(urls.has(n))return urls.get(n);
 const requestToken=token;const file=String(n).padStart(3,'0')+'.webp';
 const r=await api('/page/'+encodeURIComponent(cfg.episode)+'/'+file);
 const b=await r.blob();
 if(token!==requestToken||!member)throw new Error('ログインが必要です。');
 const u=URL.createObjectURL(b);if(urls.has(n)){URL.revokeObjectURL(u);return urls.get(n)}urls.set(n,u);return u;
}
async function openLibrary(){
 generation++;readerOpen=false;if(scrollObserver)scrollObserver.disconnect();if(intersections)intersections.disconnect();
 display('library');const n=getProgress();$('read').textContent=n>1?'続きを読む（'+n+'ページ）':'第1話を読む';show('restart',n>1);show('logout',!local);
 try{const u=await pageURL(1);if(local||member)$('cover').src=u}catch(e){if(!local)signOut('閲覧権限がありません。管理者にお問い合わせください。')}
}
function signOut(msg='ログアウトしました。'){if(expiryTimer)clearTimeout(expiryTimer);expiryTimer=null;expiresAt=0;token=null;member=null;readerOpen=false;generation++;clearImages();show('logout',false);display('login');$('password').value='';status('loginStatus',msg)}
$('passwordForm').addEventListener('submit',async e=>{e.preventDefault();if(!ready){status('loginStatus','現在は公開準備中です。管理者による認証設定が必要です。');return}
 const b=e.submitter;b.disabled=true;status('loginStatus','確認中…');try{const r=await api('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value})});const s=await r.json();if(!s.session)throw Error();token=s.session;member='shared';expiresAt=Date.now()+Math.min(7200,Number(s.expires_in)||7200)*1000;expiryTimer=setTimeout(()=>signOut('閲覧期限が切れました。もう一度ログインしてください。'),Math.max(0,expiresAt-Date.now()));$('password').value='';await openLibrary();}catch(e){signOut(e.status===429?'認証回数の上限です。しばらく待ってからお試しください。':'パスワードを確認してください。')}finally{b.disabled=false}});
$('logout').onclick=()=>signOut();
function updateControls(){ $('pageNumber').textContent=current+' / '+count;$('progressFill').style.width=(100*current/count)+'%';$('prev').disabled=current===1;$('next').disabled=current===count;show('end',current===count);$('jump').value=current;$('jumpValue').textContent=current;saveProgress(current);}
async function showPage(n){if(!readerOpen)return;current=Math.max(1,Math.min(count,n));updateControls();const g=++generation;show('loading',true);status('readerStatus','');try{const u=await pageURL(current);if(g!==generation||!readerOpen)return;$('pageImage').src=u;$('pageImage').alt='第1話 '+current+'ページ';show('loading',false);
 if(current<count)pageURL(current+1).catch(()=>{});
}catch{if(g===generation){show('loading',false);if(e.status===401||e.status===403){signOut('閲覧期限が切れました。もう一度ログインしてください。');return}status('readerStatus','ページを取得できません。再ログインしてください。');}}}
async function openReader(n){if(!local&&!member)return;readerOpen=true;display('reader');mode='page';$('reader').classList.remove('mode-scroll');show('scrollView',false);show('pageView',true);$('mode').textContent='縦読みへ';$('readerHint').textContent='左側をタップ・右へスワイプで次のページ';window.scrollTo(0,0);await showPage(n);}
function move(n){if(mode==='scroll'){const target=$('scrollView').children[n-1];if(target)target.scrollIntoView({behavior:'smooth',block:'start'});}else showPage(n);}
$('read').onclick=()=>openReader(getProgress());$('episode1').onclick=()=>openReader(getProgress());$('restart').onclick=()=>openReader(1);$('closeReader').onclick=openLibrary;$('endHome').onclick=openLibrary;$('brand').onclick=e=>{e.preventDefault();if(local||member)openLibrary()};
$('prev').onclick=()=>move(Math.max(1,current-1));$('next').onclick=()=>move(Math.min(count,current+1));$('leftTap').onclick=()=>{if(Date.now()-touchAt>450)move(current+1)};$('rightTap').onclick=()=>{if(Date.now()-touchAt>450)move(current-1)};
$('pageView').addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX;touchY=e.changedTouches[0].clientY},{passive:true});
$('pageView').addEventListener('touchend',e=>{let dx=e.changedTouches[0].clientX-touchX,dy=e.changedTouches[0].clientY-touchY;if(Math.abs(dx)>55&&Math.abs(dx)>1.4*Math.abs(dy)){touchAt=Date.now();move(current+(dx>0?1:-1))}},{passive:true});
document.addEventListener('keydown',e=>{if(!readerOpen||e.target.matches('input,button'))return;if(e.key==='ArrowLeft'){e.preventDefault();move(current+1)}if(e.key==='ArrowRight'){e.preventDefault();move(current-1)}});
$('pageNumber').onclick=()=>show('picker',$('picker').hidden);$('jump').oninput=()=>{$('jumpValue').textContent=$('jump').value};$('go').onclick=()=>{move(+$('jump').value);show('picker',false)};
$('mode').onclick=()=>{
 if(mode==='scroll'){mode='page';$('reader').classList.remove('mode-scroll');if(scrollObserver)scrollObserver.disconnect();if(intersections)intersections.disconnect();show('scrollView',false);show('pageView',true);$('mode').textContent='縦読みへ';$('readerHint').textContent='左側をタップ・右へスワイプで次のページ';window.scrollTo(0,0);showPage(current);return}
 mode='scroll';$('reader').classList.add('mode-scroll');generation++;show('pageView',false);show('scrollView',true);$('mode').textContent='ページ読みへ';$('readerHint').textContent='下へスクロールして読む';
 const start=current;const area=$('scrollView');area.replaceChildren();let ratios=new Map();
 scrollObserver=new IntersectionObserver(entries=>entries.forEach(async entry=>{if(!entry.isIntersecting)return;scrollObserver.unobserve(entry.target);const n=Number(entry.target.dataset.n);try{const u=await pageURL(n);if(readerOpen&&mode==='scroll'&&entry.target.isConnected)entry.target.querySelector('img').src=u}catch{status('readerStatus','ページを取得できません。再ログインしてください。')}}),{rootMargin:'600px'});
 intersections=new IntersectionObserver(entries=>{for(const e of entries)ratios.set(Number(e.target.dataset.n),e.intersectionRatio);const sorted=[...ratios].sort((a,b)=>b[1]-a[1]);if(sorted[0]?.[1]>0&&readerOpen&&mode==='scroll'){current=sorted[0][0];updateControls()}},{threshold:[0,.1,.25,.5,.75,1]});
 for(let n=1;n<=count;n++){const f=document.createElement('figure');f.dataset.n=n;const img=document.createElement('img');img.alt='第1話 '+n+'ページ';const cap=document.createElement('figcaption');cap.textContent=n+' / '+count;f.append(img,cap);area.append(f);scrollObserver.observe(f);intersections.observe(f)}
 area.children[start-1]?.scrollIntoView({block:'start'});
};
if(local){show('demoNotice',true);openLibrary()}else{display('login');if(!ready)status('loginStatus','現在は公開準備中です。招待認証の設定後に閲覧できます。')}
})();
