'use strict';
(() => {
const $=id=>document.getElementById(id),cfg=window.MANGA_CONFIG, count=cfg.pages;
const local=location.protocol==='file:' && Array.isArray(window.LOCAL_PREVIEW_PAGES) && window.LOCAL_PREVIEW_PAGES.length===count;
const ready=/^https:\/\/[a-zA-Z0-9.-]+$/.test(cfg.supabaseUrl)&&!!cfg.publishableKey;
let token=null,member=null,expiryTimer=null,expiresAt=0,current=1,generation=0,scrollObserver=null,urls=new Map(),readerOpen=false,scrollFrame=0;
const show=(id,val)=>$(id).hidden=!val;
const status=(id,msg)=>$(id).textContent=msg;
const display=(name)=>{for(const id of ['login','library','reader'])show(id,id===name);};
const key=()=> 'manga-progress-ep01-'+(local?'local':member||'unknown');
function getProgress(){try{const n=Number(localStorage.getItem(key()));return n>=1&&n<=count?n:1}catch{return 1}}
function saveProgress(n){try{localStorage.setItem(key(),String(n))}catch{}}
function clearImages(){for(const u of urls.values()) URL.revokeObjectURL(u);urls.clear();$('cover').removeAttribute('src');$('scrollView').replaceChildren();stopReader();}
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
 generation++;readerOpen=false;stopReader();
 display('library');const n=getProgress();$('read').textContent=n>1?'続きを読む（'+n+'ページ）':'第1話を読む';show('restart',n>1);show('logout',!local);
 try{const u=await pageURL(1);if(local||member)$('cover').src=u}catch(e){if(!local)signOut('閲覧権限がありません。管理者にお問い合わせください。')}
}
function signOut(msg='ログアウトしました。'){if(expiryTimer)clearTimeout(expiryTimer);expiryTimer=null;expiresAt=0;token=null;member=null;readerOpen=false;generation++;clearImages();show('logout',false);display('login');$('password').value='';status('loginStatus',msg)}
$('passwordForm').addEventListener('submit',async e=>{e.preventDefault();if(!ready){status('loginStatus','現在は公開準備中です。管理者による認証設定が必要です。');return}
 const b=e.submitter;b.disabled=true;status('loginStatus','確認中…');try{const r=await api('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value})});const s=await r.json();if(!s.session)throw Error();token=s.session;member='shared';expiresAt=Date.now()+Math.min(7200,Number(s.expires_in)||7200)*1000;expiryTimer=setTimeout(()=>signOut('閲覧期限が切れました。もう一度ログインしてください。'),Math.max(0,expiresAt-Date.now()));$('password').value='';await openLibrary();}catch(e){signOut(e.status===429?'認証回数の上限です。しばらく待ってからお試しください。':'パスワードを確認してください。')}finally{b.disabled=false}});
$('logout').onclick=()=>signOut();
function stopReader(){
 if(scrollObserver)scrollObserver.disconnect();
 scrollObserver=null;
 if(scrollFrame)cancelAnimationFrame(scrollFrame);
 scrollFrame=0;
 show('picker',false);
 $('pageNumber').setAttribute('aria-expanded','false');
}
function updateControls(){
 $('pageNumber').textContent=current+' / '+count+' ページ';
 $('progressFill').style.width=(100*current/count)+'%';
 if($('picker').hidden){$('jump').value=current;$('jumpValue').textContent=current}
 saveProgress(current);
}
function updateFromScroll(){
 scrollFrame=0;
 if(!readerOpen)return;
 const figures=$('scrollView').children;
 const line=$('readerToolbar').getBoundingClientRect().bottom+2;
 let n=1;
 if(window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-3)n=count;
 else for(const f of figures){if(f.getBoundingClientRect().top>line)break;n=Number(f.dataset.n)}
 if(n!==current){current=n;updateControls()}
}
function scheduleProgress(){if(readerOpen&&!scrollFrame)scrollFrame=requestAnimationFrame(updateFromScroll)}
window.addEventListener('scroll',scheduleProgress,{passive:true});
window.addEventListener('resize',scheduleProgress);
async function loadFigure(f,g){
 if(!readerOpen||g!==generation||f.dataset.state==='loading'||f.dataset.state==='loaded')return;
 const n=Number(f.dataset.n),img=f.querySelector('img'),retry=f.querySelector('button'),msg=f.querySelector('.page-message');
 f.dataset.state='loading';retry.hidden=true;msg.hidden=false;msg.textContent='読み込み中…';
 try{
  const u=await pageURL(n);
  if(!readerOpen||g!==generation||!f.isConnected)return;
  img.src=u;f.dataset.state='loaded';msg.hidden=true;
 }catch(e){
  if(!readerOpen||g!==generation||!f.isConnected)return;
  if(e.status===401||e.status===403){signOut('閲覧期限が切れました。もう一度ログインしてください。');return}
  f.dataset.state='error';msg.textContent='ページを取得できませんでした。';retry.hidden=false;
 }
}
function openReader(n){
 if(!local&&!member)return;
 stopReader();
 const g=++generation;readerOpen=true;display('reader');status('readerStatus','');
 $('jump').max=count;
 const area=$('scrollView');area.replaceChildren();
 scrollObserver=new IntersectionObserver(entries=>{
  if(g!==generation||!readerOpen)return;
  for(const entry of entries){if(entry.isIntersecting){scrollObserver.unobserve(entry.target);loadFigure(entry.target,g)}}
 },{rootMargin:'600px'});
 for(let i=1;i<=count;i++){
  const f=document.createElement('figure');f.dataset.n=i;f.dataset.state='idle';
  const img=document.createElement('img');img.alt='第1話 '+i+'ページ';img.draggable=false;
  const msg=document.createElement('span');msg.className='page-message';msg.textContent='読み込み待ち…';
  const retry=document.createElement('button');retry.className='page-retry gold';retry.textContent='再読み込み';retry.hidden=true;
  retry.onclick=()=>loadFigure(f,g);
  const cap=document.createElement('figcaption');cap.textContent=i+' / '+count;
  f.append(img,msg,retry,cap);area.append(f);scrollObserver.observe(f);
 }
 move(n);
}
function move(n){
 if(!readerOpen)return;
 current=Math.max(1,Math.min(count,Math.trunc(Number(n))||1));
 const target=$('scrollView').children[current-1];
 if(!target)return;
 updateControls();
 const offset=$('readerToolbar').getBoundingClientRect().height;
 window.scrollTo({top:window.scrollY+target.getBoundingClientRect().top-offset,behavior:'instant'});
 loadFigure(target,generation);
 scheduleProgress();
}
$('read').onclick=()=>openReader(getProgress());$('episode1').onclick=()=>openReader(getProgress());$('restart').onclick=()=>openReader(1);$('closeReader').onclick=openLibrary;$('endHome').onclick=openLibrary;$('brand').onclick=e=>{e.preventDefault();if(local||member)openLibrary()};
$('pageNumber').onclick=()=>{
 const opening=$('picker').hidden;
 if(opening){$('jump').value=current;$('jumpValue').textContent=current}
 show('picker',opening);$('pageNumber').setAttribute('aria-expanded',String(opening));
};
$('jump').oninput=()=>{$('jumpValue').textContent=$('jump').value};
$('go').onclick=()=>{const n=+$('jump').value;show('picker',false);$('pageNumber').setAttribute('aria-expanded','false');move(n)};
if(local){show('demoNotice',true);openLibrary()}else{display('login');if(!ready)status('loginStatus','現在は公開準備中です。招待認証の設定後に閲覧できます。')}
})();
