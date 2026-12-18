// 在 Coopanion 源码目录打包。只提供窗口上下文和 WebUI 只读快照，市场由 mountWorlds 创建。
import { createConsoleUi } from './console/base/ui/index.ts';
import { Lifecycle } from './console/base/lifecycle.ts';
import { Router } from './console/base/router.ts';
import { LANGUAGE, baseLanguage } from './console/base/language.ts';
import { applyPalette } from './console/base/theme/palette.ts';
import { DEFAULT_SCHEME_ID, fallbackPalette } from './console/base/theme/schemes.ts';
import { mountWorlds } from './console/advanced/features/worlds/index.ts';

const data = JSON.parse(document.getElementById('snapshot').textContent);
const single = data.target.startsWith('post-');
// 稿件试排时将市场时钟定在稿件的上线时间，活动保留真实截止日期。
globalThis.previewNow = () => single ? Date.parse(data.posts[0].starts) : data.time;
const mode = single ? sessionStorage.getItem(data.target) || 'article' : 'layout';
const tools = document.getElementById('tools');
const root = document.getElementById('market');
const tr = (zh,en) => baseLanguage(LANGUAGE)==='zh' ? zh : en;
const local = value => value?.[LANGUAGE] ?? value?.[baseLanguage(LANGUAGE)] ?? value?.en ?? value?.zh;
function button(text,fn) {
  const el=document.createElement('button');
  el.textContent=text;
  el.onclick=fn;
  tools.append(el);
  return el;
}
function select(options,value,change) {
  const node=document.createElement('select');
  for(const [key,label] of options) node.add(new Option(label,key,false,key===value));
  node.onchange=()=>change(node.value);
  tools.append(node);
}
const label=document.createElement('strong');
label.textContent=data.target==='layout'?tr('发现页预览','Discover preview'):data.target;
tools.append(label);
if(single){
  document.body.dataset.single='';
  for(const [key,text] of [['article',tr('正文','Article')],['card',tr('动态卡片','Story card')],['hero',tr('头图试排','Hero test')]]){
    button(text,()=>{sessionStorage.setItem(data.target,key);location.reload()})
      .setAttribute('aria-pressed',String(key===mode));
  }
}
if(data.target.startsWith('collection-') || (single && mode!=='hero')) document.body.dataset.focus='';
select(data.languages.map(k=>[k,k]),LANGUAGE,k=>{
  localStorage.setItem('cortico.console.language',k);
  location.reload();
});
select([['',tr('自适应','Auto')],['720px','720 px'],['960px','960 px'],['1280px','1280 px']],'',v=>root.style.maxWidth=v);
function theme(dark){
  const appearance = dark ? 'dark' : 'light';
  applyPalette(document, fallbackPalette(appearance), { appearance, schemeId: DEFAULT_SCHEME_ID });
  sessionStorage.setItem('preview-theme',appearance);
}
theme(sessionStorage.getItem('preview-theme')==='dark');
button(tr('明暗切换','Light / dark'),()=>theme(document.documentElement.dataset.colorMode!=='dark'));
if(data.warnings.length){
  const notes=document.createElement('details'), summary=document.createElement('summary');
  summary.textContent=tr('提示','Notes')+' · '+data.warnings.length;
  notes.append(summary,document.createTextNode(data.warnings.join(' · ')));
  tools.append(notes);
}

const tags=Object.fromEntries(Object.entries(data.tags).map(([key,t])=>[key,{
  style:t.style,label:local(t.label)||key,hint:local(t.hint),
}]));
const hits=Object.entries(data.packages).filter(([,p])=>single||p.kind==='world').map(([name,p])=>{
  const text=p.locales[baseLanguage(LANGUAGE)];
  return {...p,locales:undefined,name,displayName:text?.title||p.title,description:text?.summary||p.summary||'',
    installed:false,links:{},keywords:[],dependents:0};
});
const heroes=[], stories=[];
for(const p of data.posts){
  const t=local(p.text);
  const article=t.article.map(b=>b.kind==='image'?{...b,src:p.images[b.src]}:b);
  const entry={id:p.id,package:p.package,author:p.author,title:t.title,article};
  if(single?mode==='hero':data.heroes?.includes(p.id)){
    heroes.push({...entry,eyebrow:t.eyebrow,subtitle:t.summary,poster:p.cover,
      video:p.video && p.video+'#preview.webm'});
  }else{
    stories.push({...entry,kind:p.kind,body:t.summary,cover:p.cover,ends:p.ends});
  }
}
const discover=single ? (mode==='hero'?[]:[{type:'happening',kinds:['event','story']}]) :
  data.shelves.map(s=>({...s,title:local(s.title),subtitle:local(s.subtitle)}));
const routes={
  '/api/extensions/feed':{heroes,stories,collections:[],pages:{discover}},
  '/api/extensions/search':{hits,index:{tags,window:data.window}},
  '/api/extensions':{dir:'',extensions:[]},
  '/api/extensions/updates':{updates:[],errors:[]},
  '/api/worlds':{worlds:[]},
  '/api/worlds/layout':{layout:null},
  '/api/capabilities':{capabilities:{worlds:true,extensions:true}},
};
window.fetch=async (url,opts={})=>{
  const value=routes[String(url).split('?')[0]];
  if(!value || (opts.method && opts.method!=='GET')) return new Response(null,{status:403});
  return Response.json(value);
};
const story=mode==='article'?'&story='+data.posts[0].id:'';
history.replaceState(null,'','#/world?view=market'+story);
const lifecycle=new Lifecycle(console.error);
const ui=createConsoleUi({memo:{get:()=>null,set:()=>{}},overlayHost:document.body,signal:lifecycle.signal,doc:document});
const router=new Router({win:window,confirmLeave:async()=>true,onError:console.error});
lifecycle.own(router.start());
mountWorlds({root,ui,lifecycle,signal:lifecycle.signal,router,route:router.route,
  capabilities:{worlds:true,extensions:true},onError:console.error});
// 保留真实按钮的占位和外观。预览只允许浏览文章、头图和货架。
root.addEventListener('click',event=>{
  if(event.target.closest('.featureintro,.extension-get,.sf-more,.sf-lockup-main,.sf-tile-open,.sf-article-by,.sf-article-card-open')){
    event.preventDefault();
    event.stopImmediatePropagation();
  }
},true);
