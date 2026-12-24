/* 말씀공방 · 드롭박스 동기화. 앱 폴더(앱/말씀공방 설교원고)만 쓰며, 앱 키는 공개용 식별자입니다. */
(function(){
var KEY='92ruxyrp1i3ufof',BACK='https://scanby002-code.github.io/malsseum-viewer/';
var API='https://api.dropboxapi.com/',CON='https://content.dropboxapi.com/2/files/';
var tok='',exp=0,busy=null;
function get(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}}
function put(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
function err(m,k){var e=new Error(m);e.kind=k;return e}
function b64(u){return btoa(String.fromCharCode.apply(null,u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function net(url,o){return fetch(url,o).catch(function(){throw err('인터넷에 연결되지 않았습니다.','net')})}
function form(d){return net(API+'oauth2/token',{method:'POST',body:new URLSearchParams(d)}).then(function(r){return r.json().then(function(j){
  if(!r.ok){if(j.error==='invalid_grant'&&d.grant_type==='refresh_token')put('mgDbx',null);throw err('드롭박스를 다시 연결해 주십시오.','auth')}
  tok=j.access_token;exp=Date.now()+(j.expires_in-120)*1000;if(j.refresh_token)put('mgDbx',{r:j.refresh_token});return tok})})}
function token(){
  if(tok&&Date.now()<exp)return Promise.resolve(tok);
  var s=get('mgDbx');if(!s)return Promise.reject(err('드롭박스가 연결되어 있지 않습니다.','auth'));
  if(!busy)busy=form({grant_type:'refresh_token',refresh_token:s.r,client_id:KEY}).finally(function(){busy=null});
  return busy;
}
async function connect(){
  var v=b64(crypto.getRandomValues(new Uint8Array(48))),st=b64(crypto.getRandomValues(new Uint8Array(12)));
  put('mgPkce',{v:v,s:st});
  var c=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
  location.href='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:KEY,response_type:'code',code_challenge:c,code_challenge_method:'S256',token_access_type:'offline',redirect_uri:BACK,state:st});
}
/* 허용을 누르고 돌아왔을 때 */
function finish(){
  var q=new URLSearchParams(location.search),p=get('mgPkce');
  if(!q.get('state'))return Promise.resolve(false);
  history.replaceState(null,'',location.pathname);put('mgPkce',null);
  if(!p||p.s!==q.get('state')||!q.get('code'))return Promise.reject(err('드롭박스 연결이 끝나지 않았습니다. 연결 단추를 다시 누르십시오.','auth'));
  return form({grant_type:'authorization_code',code:q.get('code'),client_id:KEY,code_verifier:p.v,redirect_uri:BACK}).then(function(){return true});
}
function call(url,o,again){
  return token().then(function(t){var h=Object.assign({Authorization:'Bearer '+t},o.headers);return net(url,{method:'POST',headers:h,body:o.body})}).then(function(r){
    if(r.status===401&&!again){tok='';return call(url,o,true)}
    if(r.ok)return r;
    return r.text().then(function(x){throw /insufficient_space/.test(x)?err('드롭박스에 빈자리가 없습니다. 파일을 조금 지운 뒤 다시 저장하십시오.','full'):/conflict/.test(x)?err('겹침','conflict'):/not_found/.test(x)?err('드롭박스에서 그 원고를 찾지 못했습니다.','gone'):err('드롭박스가 잠시 응답하지 않습니다. 조금 뒤 다시 누르십시오. ('+r.status+')','etc')})});
}
function rpc(p,a){return call(API+'2/files/'+p,{headers:{'Content-Type':'application/json'},body:JSON.stringify(a)}).then(function(r){return r.json()})}
function arg(a){return JSON.stringify(a).replace(/[\u007f-\uffff]/g,function(c){return '\\u'+('000'+c.charCodeAt(0).toString(16)).slice(-4)})}
async function list(){
  var j=await rpc('list_folder',{path:''}),a=j.entries;
  while(j.has_more){j=await rpc('list_folder/continue',{cursor:j.cursor});a=a.concat(j.entries)}
  return a.filter(function(f){return f['.tag']==='file'&&/\.txt$/.test(f.name)}).sort(function(x,y){return x.server_modified<y.server_modified?1:-1});
}
function base(f){return {path:f.path_lower,name:f.name,rev:f.rev}}
function open(p){return call(CON+'download',{headers:{'Dropbox-API-Arg':arg({path:p})}}).then(function(r){var f=JSON.parse(r.headers.get('dropbox-api-result'));return r.text().then(function(t){return {text:t,base:base(f)}})})}
/* 마지막으로 본 판 그대로일 때만 덮어씀. 다른 기기에서 고친 판이 있으면 드롭박스가 새 이름으로 따로 저장 */
function up(it,loose){
  var want=it.base?it.base.path:('/'+it.name+'.txt').toLowerCase(),rev=it.base&&it.base.rev;
  return call(CON+'upload',{headers:{'Content-Type':'application/octet-stream','Dropbox-API-Arg':arg({path:it.base?it.base.path.replace(/[^\/]+$/,it.base.name):'/'+it.name+'.txt',mode:rev?{'.tag':'update',update:rev}:'add',autorename:loose||!rev})},body:it.data})
   .then(function(r){return r.json()}).then(function(f){var b=base(f);if(it.k)put('mgB:'+it.k,b);return {base:b,both:b.path!==want}});
}
function queue(it){var q=(get('mgQ')||[]).filter(function(x){return x.name!==it.name});q.push(it);return put('mgQ',q)}
async function flush(){
  var n=0,q;
  while((q=get('mgQ')||[]).length){var it=q[0];await up(it,true);put('mgQ',(get('mgQ')||[]).filter(function(x){return x.data!==it.data}));n++}
  return n;
}
function save(name,data,b,k){
  var it={name:name,data:data,base:b||null,k:k};
  return up(it).then(function(r){put('mgQ',(get('mgQ')||[]).filter(function(x){return x.name!==name}));return r},function(e){if(e.kind==='net'&&queue(it))e.kept=true;throw e});
}
function meta(p){return rpc('get_metadata',{path:p})}
/* 지우기: 드롭박스의 '삭제된 파일'로 가므로 일정 기간 되살릴 수 있음 */
function del(p){return rpc('delete_v2',{path:p})}
window.MGDbx={on:function(){return !!get('mgDbx')},connect:connect,finish:finish,list:list,open:open,save:save,queue:queue,flush:flush,meta:meta,del:del,at:function(k){return get('mgB:'+k)}};
})();
