import {icon} from './icons.js';
import {format, indexAt, mini, wave} from './wave.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport'), world = $('world'), footer = document.querySelector('footer');
const colors = ['#52dfc1','#69aaff','#b89aff','#f7b967','#f182ac','#7dd2f7','#d8df73'];
const clamp = (n,lo,hi) => Math.max(lo, Math.min(hi,n));
const make = (tag, cls='', text='') => {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
};
function button(parent, text, action, cls='', glyph='') {
  const b = make('button',cls,text);
  if (glyph) b.prepend(icon(glyph));
  b.onclick = action;
  parent.append(b);
  return b;
}
let notice;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(notice);
  notice = setTimeout(() => $('toast').hidden = true,3400);
}
function modal(title) {
  stop();
  $('dialogTitle').textContent = title;
  $('content').replaceChildren();
  $('dialog').showModal();
  return $('content');
}
const close = () => $('dialog').close();
$('close').onclick = close;
function confirmAction(title, message, yes, action) {
  const box = modal(title);
  box.append(make('p','',message));
  const row = make('div','buttons');
  box.append(row);
  button(row,'取消',close,'outline');
  button(row,yes,() => {close();action();},'primary');
}

let data = {scale:'1 ns', end:0, signals:[], traces:{}}, signals = new Map();
let board = {name:'未命名工作台', items:[]}, filename='', tick=0, range=[0,1];
let view = {x:0,y:0,z:1}, autoFit=true, selection=null, tool='pointer', space=false;
let undo=[], redo=[], folded=new Set(), playing=0, dirty=false, demoMode=false;
let factor=1, unit='ns', origin=0, startTick=0;
const end = () => Math.max(1,data.end);
const probes = () => board.items.filter(i=>i.type==='probe');
const rect = el => el.getBoundingClientRect();
const changes = s => s ? data.traces[s.code] : [];
const value = (item,s) => {
  const ev = changes(s);
  return s ? format(ev[indexAt(ev,tick)]?.[1],s.width,item.radix) : '未绑定';
};
function record() {
  undo.push(structuredClone(board));
  if (undo.length>50) undo.shift();
  redo=[];
  dirty=true;
}
function history(from,to) {
  if (!from.length) return;
  to.push(board);
  board=from.pop();
  selection=null;
  dirty=true;
  render();
}
$('undo').onclick=()=>history(undo,redo);
$('redo').onclick=()=>history(redo,undo);
function loadData(d,file) {
  data=d;filename=file;
  signals=new Map(d.signals.map(s=>[s.path,s]));
  const scale = data.scale.split(' ');
  factor=Number(scale[0]);unit=scale[1];
  tick=0;range=[0,end()];folded.clear();
  $('search').value='';
  $('filename').textContent=file||'尚未导入 VCD';
  $('filename').title=file;
  $('count').textContent=signals.size+' 信号';
  $('unit').textContent=unit;
  $('duration').textContent='/ '+data.end*factor+' '+unit;
  $('play').disabled=!data.end;
  $('time').disabled=!data.end;
  stop();
}
function reset(next,d,file) {
  board=next;
  loadData(d,file);
  undo=[];redo=[];selection=null;demoMode=false;dirty=false;
  setTool('pointer');
}
function newProbe(path,x,y,color) {
  return {type:'probe',path,x,y,w:204,h:142,color,radix:'hex',mode:'mini'};
}
async function demo(original=false) {
  try {
    const res=await fetch('/api/demo');
    if (!res.ok) throw new Error('无法读取示例波形');
    const d=await res.json();
    const pic = original ? {src:'/sample.png',w:936,h:579,x:82,y:0} :
      {src:'/pipeline.svg',w:1100,h:240,x:0,y:0};
    const items = [{type:'image',...pic,locked:true}];
    d.signals.filter(s=>s.width===32).forEach((s,i)=>
      items.push(newProbe(s.path,i*224,original?600:240,colors[i])));
    reset({name:'五级流水线',items},d,'pipeline.vcd');
    demoMode=true;tick=85;render();fit();
  } catch(e) {toast(e.message);}
}

function renderTree() {
  const tree=$('tree'), query=$('search').value.trim().toLowerCase();
  tree.replaceChildren();
  const traced=new Map(probes().map(p=>[p.path,p.color]));
  const root=new Map();
  for (const s of signals.values()) {
    if (query && !s.path.toLowerCase().includes(query)) continue;
    let here=root;
    for (const name of s.scope) {
      if (!here.has(name)) here.set(name,new Map());
      here=here.get(name);
    }
    here.set(s,s);
  }
  let rows=0;
  function branch(nodes, prefix, depth) {
    for (const [key,node] of nodes) {
      if (rows>=3000) return;
      const group = node instanceof Map;
      const path = group ? prefix+key : node.path;
      const row=make('div','row'+(group?' scope':''));
      row.style.paddingLeft=(6+depth*14)+'px';
      row.tabIndex=0;row.setAttribute('role','button');
      row.title=path+(group?'':' · 点击添加追踪，或拖到画布');
      row.onkeydown=e=>{if(e.key==='Enter') row.click();};
      tree.append(row);rows++;
      if (group) {
        const hidden=!query && folded.has(path);
        row.append(icon(hidden?'right':'down'),icon('module'),make('span','',key));
        row.onclick=()=>{
          if (query) $('search').value='';
          if(hidden) folded.delete(path);else folded.add(path);
          renderTree();
        };
        if(!hidden) branch(node,path+'.',depth+1);
      } else {
        row.append(icon(node.width>1?'bus':'wave'),make('span','',node.name),
          make('span','bits',node.width+'b'),make('span','quick','+'));
        if(traced.has(path)) {
          row.dataset.traced='';row.style.setProperty('--c',traced.get(path));
        }
        row.draggable=true;
        row.ondragstart=e=>e.dataTransfer.setData('text/plain',path);
        row.onclick=()=>addProbe(path);
      }
    }
  }
  branch(root,'',0);
  if (!rows || rows>=3000) tree.append(make('div','empty',!rows?
    (signals.size?'没有匹配的信号':'导入 VCD 后查看信号'):'请搜索以缩小范围'));
}
$('search').oninput=renderTree;
$('fold').onclick=()=>{
  $('search').value='';
  if (folded.size) folded.clear();
  else for(const s of signals.values()) if(s.scope.length) folded.add(s.scope[0]);
  renderTree();
};

function transform() {
  const {x,y,z}=view;
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
  $('zoom').textContent=Math.round(z*100)+'%';
  viewport.style.backgroundPosition=x+'px '+y+'px';
  placeActions();
}
function fit() {
  autoFit=true;
  const list=board.items,w=viewport.clientWidth,h=viewport.clientHeight;
  if (!list.length) {view={x:0,y:0,z:1};transform();return;}
  const x=Math.min(...list.map(i=>i.x)), y=Math.min(...list.map(i=>i.y));
  const bw=Math.max(...list.map(i=>i.x+i.w))-x,bh=Math.max(...list.map(i=>i.y+i.h))-y;
  const z=clamp(Math.min((w-76)/bw,(h-54)/bh),.01,1.5);
  view={x:(w-bw*z)/2-x*z,y:(h-bh*z)/2-y*z,z};transform();draw();
}
function zoom(z,x=viewport.clientWidth/2,y=viewport.clientHeight/2) {
  autoFit=false;z=clamp(z,.01,5);
  view={x:x-(x-view.x)*z/view.z,y:y-(y-view.y)*z/view.z,z};transform();draw();
}
function point(x,y) {
  return [(x-rect(viewport).left-view.x)/view.z,(y-rect(viewport).top-view.y)/view.z];
}
$('fit').onclick=fit;
$('zoom').onclick=()=>zoom(1);
$('minus').onclick=()=>zoom(view.z/1.2);
$('plus').onclick=()=>zoom(view.z*1.2);
viewport.onwheel=e=>{
  e.preventDefault();
  zoom(view.z*(e.deltaY<0?1.12:1/1.12),e.clientX-rect(viewport).left,e.clientY-rect(viewport).top);
};
function setTool(next) {
  tool=next;
  for(const id of ['pointer','hand']) $(id).classList.toggle('active',next===id);
  viewport.classList.toggle('pan',next==='hand'||space);
}
$('hand').onclick=()=>setTool('hand');
$('pointer').onclick=()=>setTool('pointer');
$('sidebar').onclick=()=>{
  const aside=$('tree').parentElement;
  aside.hidden=!aside.hidden;
};
if (innerWidth<=850) $('tree').parentElement.hidden=true;

function placeActions() {
  const el=$('actions'), p=selection;
  el.hidden=!p;
  if (!p) return;
  const x=p.x*view.z+view.x, y=p.y*view.z+view.y;
  const w=p.w*view.z,h=p.h*view.z;
  if(x+w<0||y+h<0||x>viewport.clientWidth||y>viewport.clientHeight) {el.hidden=true;return;}
  el.style.left=clamp(x+(w-el.offsetWidth)/2,4,viewport.clientWidth-el.offsetWidth-4)+'px';
  el.style.top=clamp(y>=48?y-48:y+h+10,4,viewport.clientHeight-44)+'px';
}
function removeSelected() {
  if (!selection) return;
  record();
  board.items=board.items.filter(i=>i!==selection);
  selection=null;render();
}
function select(item) {
  selection=item;
  for (const el of world.children) {
    el.classList.toggle('selected',el.item===item);
    el.querySelector('.handle')?.remove();
    if (el.item===item && !item.locked) el.append(make('div','handle'));
  }
  const actions=$('actions');actions.replaceChildren();
  if(item) {
    if(item.type==='probe') {
      button(actions,'绑定',()=>choose(item),'','edit');
      button(actions,item.mode==='value'?'显示波形':item.mode==='mini'?'展开':'仅数值',()=>cycle(item),'','wave');
    } else {
      button(actions,item.locked?'解除固定':'固定图片',()=>{
        record();item.locked=!item.locked;render();
      },'',item.locked?'unlock':'lock');
    }
    button(actions,'',removeSelected,'danger','trash').title='删除选中组件';
  }
  placeActions();
}
function cycle(item) {
  record();
  item.mode=({mini:'expanded',expanded:'value',value:'mini'})[item.mode];
  item.h=probeHeight(item);
  render();
  const bottom=(item.y+item.h)*view.z+view.y;
  if(bottom>viewport.clientHeight-5) {view.y-=bottom-viewport.clientHeight+10;transform();}
}
function probeHeight(p) {
  return Math.round(46+(p.w-32)*({mini:.555,value:.20,expanded:.815})[p.mode]);
}
function geometry(el,item) {
  for (const [css,k] of [['left','x'],['top','y'],['width','w'],['height','h']])
    el.style[css]=item[k]+'px';
}
let links=[];
function render() {
  $('projectName').textContent=board.name;
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  $('blank').hidden=!!board.items.length;
  renderTree();
  world.replaceChildren();links=[];
  $('tracks').replaceChildren();
  for (const p of board.items) {
    const el=make('div','item '+p.type+(p.locked?' locked':''));
    el.item=p;geometry(el,p);
    if(p.type==='image') {
      const img=make('img');img.src=p.src;img.alt='工作台背景图';el.append(img);
      el.style.zIndex=0;
    } else {
      const s=signals.get(p.path), name=s?.name||p.path.split('.').pop();
      el.style.setProperty('--c',p.color);el.style.zIndex=1;
      el.classList.toggle('expanded',p.mode==='expanded');
      const label=make('div','label');
      label.append(make('span','dot'),make('span','name',name));
      button(label,'',()=>choose(p),'','down').title='信号与显示设置';
      const number=make('div','value');
      el.append(label,number);
      const chart=make('canvas');
      if(p.mode!=='value') el.append(chart);
      el.title=p.path+' · 点击数值切换波形，右上角修改绑定';
      const row=make('div','track'),legend=make('div','legend'),val=make('span','value');
      legend.style.setProperty('--c',p.color);legend.title=p.path;
      legend.append(make('span','dot'),make('span','name',name),make('span','grow'),val);
      legend.onclick=()=>{select(p);choose(p);};
      const plot=make('div','plot'),canvas=make('canvas');
      plot.append(canvas);row.append(legend,plot);$('tracks').append(row);
      links.push({p,s,number,chart,row,val,canvas});
    }
    world.append(el);
  }
  $('trackCount').textContent=links.length;
  if (!links.length) $('tracks').append(make('div','empty','选择信号添加追踪窗口'));
  select(selection);layoutTracks();transform();
}

function drag(e,move,finish=()=>{}) {
  e.preventDefault();
  const target=e.currentTarget;
  target.setPointerCapture(e.pointerId);
  const update=ev=>move(ev,ev.clientX-e.clientX,ev.clientY-e.clientY);
  function done(ev) {
    target.removeEventListener('pointermove',update);
    target.removeEventListener('lostpointercapture',done);
    finish(ev);
  }
  target.addEventListener('pointermove',update);
  target.addEventListener('lostpointercapture',done);
}
viewport.onpointerdown=e=>{
  if (e.target.closest('button,#actions')||e.button===2) return;
  const el=e.target.closest('.item'), item=el?.item;
  if(space||tool==='hand'||e.button===1||!item) {
    if (!item) select(null);
    const {x,y}=view;let moved=false;
    drag(e,(_,dx,dy)=>{
      if(!dx&&!dy)return;
      moved=true;autoFit=false;view.x=x+dx;view.y=y+dy;transform();
    },()=>{if(moved && space) space='moved';});
    return;
  }
  const resize=e.target.classList.contains('handle');
  select(item);
  if(item.locked) return;
  if(e.target.tagName==='CANVAS') {
    scrub(e,e.target,[0,end()]);return;
  }
  const {x,y,w,h}=item;let moved=false;
  drag(e,(_,dx,dy)=>{
    if(!moved) {
      if(Math.hypot(dx,dy)<3) return;
      moved=true;record();autoFit=false;
    }
    if(resize) {
      item.w=clamp(w+dx/view.z,item.type==='probe'?160:40,8000);
      item.h=item.type==='probe'?probeHeight(item):h*item.w/w;
    } else {
      item.x=x+dx/view.z;item.y=y+dy/view.z;
    }
    geometry(el,item);placeActions();
  },()=>{
    if(moved) render();
    else if(!resize && item.type==='probe') cycle(item);
  });
};
function addProbe(path,at=null,settings={}) {
  record();
  const p=newProbe(path,0,0,colors[probes().length%colors.length]);
  Object.assign(p,settings);p.h=probeHeight(p);
  const [x,y]=at||point(rect(viewport).left+viewport.clientWidth/2,rect(viewport).top+viewport.clientHeight/2);
  p.x=x-p.w/2;p.y=y-p.h/2;
  if(!at) {
    const offset=probes().filter(i=>Math.abs(i.x-p.x)<100&&Math.abs(i.y-p.y)<100).length*20;
    p.x+=offset;p.y+=offset;
  }
  board.items.push(p);selection=p;autoFit=false;setTool('pointer');render();
  $('tracks').scrollTop=$('tracks').scrollHeight;
  if(innerWidth<=850) $('tree').parentElement.hidden=true;
}
viewport.ondragover=e=>e.preventDefault();
viewport.ondrop=e=>{
  e.preventDefault();
  const path=e.dataTransfer.getData('text/plain');
  if(signals.has(path)) addProbe(path,point(e.clientX,e.clientY));
  else if(e.dataTransfer.files.length) {
    const files=[...e.dataTransfer.files];
    const ext=files[0].name.split('.').pop().toLowerCase();
    const handler=files.length===1 && (ext==='vcd'?importVcd:['json','tracedeck'].includes(ext)?importConfig:null);
    stop();
    (handler||importImages)(files).catch(err=>toast(err.message));
  }
};

function choose(item=null) {
  if(!signals.size) {toast('请先导入 VCD');return;}
  const box=modal(item?'追踪窗口设置':'添加追踪窗口');
  const query=make('input','field'), list=make('div','choices');
  query.placeholder='按名称或层级搜索';
  const selected=make('p'), radix=make('select'), color=make('input');
  color.type='color';color.value=item?.color||colors[probes().length%colors.length];
  for(const [key,title] of Object.entries({hex:'十六进制',bin:'二进制',dec:'无符号十进制',signed:'有符号十进制'}))
    radix.add(new Option(title,key));
  radix.value=item?.radix||'hex';
  let path=item?.path;
  function filter() {
    list.replaceChildren();
    selected.textContent=path?'已选  '+path:'请选择信号';
    selected.style.overflowWrap='anywhere';
    for(const s of signals.values()) {
      if(!s.path.toLowerCase().includes(query.value.toLowerCase()))continue;
      button(list,s.path+'  ['+s.width+']',()=>{path=s.path;filter();},s.path===path?'active':'').title=s.path;
      if(list.childElementCount>=200)break;
    }
    if(!list.childElementCount) list.append(make('p','','没有匹配的信号'));
  }
  query.oninput=filter;filter();
  const row=make('div','buttons');
  box.append(query,list,selected,'显示进制',radix,'信号颜色　',color,row);
  button(row,'取消',close,'outline');
  button(row,item?'应用':'添加',()=>{
    if(!signals.has(path)) {selected.textContent='请先选择有效信号';return;}
    const opts={radix:radix.value,color:color.value};
    close();
    if(item) {record();Object.assign(item,opts,{path});render();}
    else addProbe(path,null,opts);
  },'primary');
  query.focus();
}
$('add').onclick=()=>choose();

const ruler=make('canvas');$('ruler').append(ruler);
function layoutTracks() {
  const height=clamp($('tracks').clientHeight/Math.max(links.length,1),29,48);
  for(const {row} of links) row.style.height=height+'px';
  $('ruler').style.marginRight=($('tracks').offsetWidth-$('tracks').clientWidth)+'px';
  draw();
}
function draw() {
  if(document.activeElement!==$('time')) $('time').value=tick*factor;
  $('time').style.width=Math.max(3,String(data.end*factor).length)+'ch';
  $('prev').disabled=$('start').disabled=tick===0;
  $('next').disabled=tick>=data.end;
  $('zoomOut').disabled=range[1]-range[0]>=end();
  $('zoomIn').disabled=range[1]-range[0]<=1;
  wave(ruler,range,tick,factor);
  for (const {p,s,number,chart,row,val,canvas} of links) {
    const v=value(p,s);
    number.textContent=val.textContent=number.title=val.title=v;
    number.style.fontSize=(v.length<=11?12.5:Math.max(6,155/v.length))+'cqw';
    const ev=changes(s);
    if(s && p.mode!=='value') mini(chart,ev,s,p,end(),tick,factor,unit);
    if (row.offsetTop+row.offsetHeight>=$('tracks').scrollTop && row.offsetTop<$('tracks').scrollTop+$('tracks').clientHeight)
      wave(canvas,range,tick,factor,s||{width:1},ev,p);
  }
}
$('tracks').onscroll=draw;
function seek(t) {
  if(!Number.isFinite(t))return;
  tick=clamp(Math.round(t),0,data.end);
  const span=range[1]-range[0];
  if(tick<range[0]||tick>range[1]) {
    const left=clamp(tick-Math.floor(span/2),0,end()-span);
    range=[left,left+span];
  }
  draw();
}
function scrub(e,canvas,domain) {
  stop();
  const box=rect(canvas);
  const offset=Number(canvas.dataset.axisOffset||0)*box.width;
  const update=event=>seek(domain[0]+clamp((event.clientX-box.left-offset)/(box.width-offset),0,1)*(domain[1]-domain[0]));
  update(e);drag(e,update);
}
for (const id of ['ruler','tracks']) {
  $(id).onpointerdown=e=>{if(e.target.tagName==='CANVAS')scrub(e,e.target,range);};
}
function zoomWave(by) {
  const span=clamp(Math.round((range[1]-range[0])*by),1,end());
  const left=clamp(tick-Math.floor(span/2),0,end()-span);
  range=[left,left+span];draw();
}
$('zoomIn').onclick=()=>zoomWave(.5);
$('zoomOut').onclick=()=>zoomWave(2);
$('resetWave').onclick=()=>zoomWave(Infinity);
$('time').onchange=()=>{stop();seek(Number($('time').value)/factor);$('time').value=tick*factor;};
$('time').onkeydown=e=>{if(e.key==='Enter')$('time').blur();};
function step(dir) {
  stop();
  let t=dir>0?data.end:0;
  for(const {s} of links) {
    const ev=changes(s);
    const i=dir>0?indexAt(ev,tick)+1:indexAt(ev,tick-1);
    if(ev[i]) t=dir>0?Math.min(t,ev[i][0]):Math.max(t,ev[i][0]);
  }
  seek(links.length?t:tick+dir);
}
$('prev').onclick=()=>step(-1);
$('next').onclick=()=>step(1);
$('start').onclick=()=>{stop();seek(0);};
function stop() {
  cancelAnimationFrame(playing);playing=0;$('play').replaceChildren(icon('play'));
}
function play() {
  if(playing||!data.end) {stop();return;}
  if(tick===data.end)seek(0);
  $('play').replaceChildren(icon('pause'));
  startTick=tick;origin=performance.now();
  function frame(now) {
    const t=Math.floor(startTick+(now-origin)*end()*parseFloat($('speed').value)/15000);
    if(t!==tick)seek(t);
    if(tick>=data.end)stop();
    else playing=requestAnimationFrame(frame);
  }
  playing=requestAnimationFrame(frame);
}
$('speed').onchange=()=>{origin=performance.now();startTick=tick;};
$('play').onclick=play;
$('collapse').onclick=()=>footer.classList.toggle('folded');
$('split').onpointerdown=e=>{
  const h=footer.clientHeight;
  drag(e,(_,dx,dy)=>document.body.style.setProperty('--bottom',clamp(h-dy,130,innerHeight-230)+'px'));
};
new ResizeObserver(()=>{if(autoFit)fit();else transform();layoutTracks();}).observe(viewport);
new ResizeObserver(layoutTracks).observe($('tracks'));

function fileButton(id,input,handler) {
  $(id).onclick=()=>$(input).click();
  $(input).onchange=async e=>{
    const files=[...e.target.files];e.target.value='';
    if(!files.length)return;
    stop();
    try {await handler(files);}
    catch(err) {toast(err.message);}
  };
}
fileButton('load','vcdFile',importVcd);
async function importVcd([file]) {
  if(file.size>64*1024*1024)throw new Error('VCD 文件上限为 64 MiB');
  $('load').disabled=true;
  let d;
  try {
    const res=await fetch('/api/parse',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
    d=await res.json();
    if(!res.ok)throw new Error(d.error);
  } finally {$('load').disabled=false;}
  function apply(clear) {
    if(clear) board={name:file.name.replace(/\.vcd$/i,''),items:[]};
    loadData(d,file.name);demoMode=false;dirty=true;
    undo=[];redo=[];selection=null;
    render();if(clear)fit();
    const missing=probes().filter(p=>!signals.has(p.path)).length;
    toast('已导入 '+signals.size+' 个信号'+(missing?'，'+missing+' 个窗口需要重新绑定':''));
  }
  if(demoMode && board.items.length) {
    const box=modal('导入 '+file.name);
    box.append(make('p','','可以沿用当前图片和同名信号的绑定，或从空白画布开始。未保存的波形将被替换。'));
    const row=make('div','buttons');box.append(row);
    button(row,'取消',close);
    button(row,'空白画布',()=>{close();apply(true);},'outline');
    button(row,'沿用布局',()=>{close();apply(false);},'primary');
  } else if(dirty && data.signals.length) {
    confirmAction('替换波形','将保留图片和追踪窗口，按完整路径重新匹配信号。旧波形将被替换。','替换',()=>apply(false));
  } else apply(false);
}
const imgType=/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i;
async function importImages(files) {
  try {
    const added=[];
    for(const file of files) {
      const src=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('无法读取图片'));
        reader.readAsDataURL(file);
      });
      if(!imgType.test(src))throw new Error('仅支持 PNG、JPEG、WebP、GIF 和 SVG 图片');
      const img=new Image();img.src=src;await img.decode();
      const w=Math.min(1100,img.naturalWidth),h=img.naturalHeight*w/img.naturalWidth;
      if(!w||!h)throw new Error('图片尺寸无效');
      const x=Math.max(0,...[...board.items,...added].filter(p=>p.type==='image').map(p=>p.x+p.w+40));
      added.push({type:'image',src,x,y:0,w,h,locked:false});
    }
    record();board.items.push(...added);selection=added[added.length-1];
    setTool('pointer');render();fit();
  } catch(e) {toast(e.message);}
}
fileButton('image','imgFile',importImages);

$('save').onclick=()=>{
  const a=make('a');
  const snapshot={version:1,board,data,filename,tick,range,view,autoFit};
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}));
  a.href=url;a.download=(board.name||'trace')+'.tracedeck.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  dirty=false;toast('已导出配置，包含布局和波形数据');
};
function validate(c) {
  const check=ok=>{if(!ok)throw new Error('配置无效或版本不兼容');};
  const str=s=>typeof s==='string', num=Number.isFinite, integer=Number.isSafeInteger;
  check(c?.version===1&&str(c.filename)&&str(c.board?.name)&&Array.isArray(c.board.items));
  const d=c.data;
  check(integer(d.end)&&d.end>=0&&/^[1-9]\d* (?:[munpf]?s|tick)$/.test(d.scale)&&Array.isArray(d.signals));
  const checked=new Set();
  for(const s of d.signals) {
    check(str(s.name)&&str(s.path)&&str(s.code)&&Array.isArray(s.scope)&&s.scope.every(str)
      &&integer(s.width)&&s.width>0&&s.width<=65536);
    if(checked.has(s.code))continue;
    checked.add(s.code);
    const ev=d.traces[s.code];
    check(Array.isArray(ev));
    let last=-1;
    for(const [t,v] of ev) {
      check(integer(t)&&t>last&&t<=d.end&&str(v)&&/^(?:[01xz]+|[rs].*)$/.test(v));last=t;
    }
  }
  for(const i of c.board.items) {
    check([i.x,i.y,i.w,i.h].every(num)&&i.w>0&&i.h>0);
    if(i.type==='image') check(str(i.src)&&(['/pipeline.svg','/sample.png'].includes(i.src)||imgType.test(i.src)));
    else check(i.type==='probe'&&str(i.path)&&/^#[\da-f]{6}$/i.test(i.color)
      &&['hex','dec','signed','bin'].includes(i.radix)&&['mini','expanded','value'].includes(i.mode));
  }
  check(integer(c.tick)&&c.tick>=0&&c.tick<=d.end&&Array.isArray(c.range)&&c.range.length===2&&
    c.range.every(integer)&&c.range[0]>=0&&c.range[1]<=Math.max(1,d.end)&&c.range[0]<c.range[1]);
  check([c.view.x,c.view.y,c.view.z].every(num)&&c.view.z>=.01&&c.view.z<=5);
}
fileButton('open','configFile',importConfig);
async function importConfig([file]) {
  const c=JSON.parse(await file.text());validate(c);
  replaceBoard(()=>{
    reset(c.board,c.data,c.filename);tick=c.tick;range=c.range;view=c.view;autoFit=c.autoFit;
    render();if(autoFit)fit();toast('工作台已恢复');
  });
}
function replaceBoard(action) {
  if(dirty) confirmAction('替换当前工作台','当前未保存的编辑将丢失，是否继续？','继续',action);
  else action();
}
$('project').onclick=()=>{
  const box=modal('工作台');
  const name=make('input','field');name.value=board.name;name.maxLength=80;
  box.append(name);
  function rename() {
    if(name.value.trim()) {record();board.name=name.value.trim();close();render();}
  }
  name.onkeydown=e=>{if(e.key==='Enter')rename();};
  button(box,'重命名',rename,'menu');
  button(box,'新建空白工作台',()=>{
    close();replaceBoard(()=>{
      reset({name:'未命名工作台',items:[]},{scale:'1 ns',end:0,signals:[],traces:{}},'');
      render();fit();
    });
  },'menu');
  button(box,'载入五级流水线示例',()=>{close();replaceBoard(()=>demo());},'menu');
  button(box,'载入原图示例 · sample_background.png',()=>{close();replaceBoard(()=>demo(true));},'menu');
};
$('help').onclick=()=>{
  const box=modal('使用帮助');
  for(const text of [
    '点击顶部工作台名称可新建、重命名或载入示例。导入 VCD 后，点击左侧信号或拖到画布即可追踪。',
    '点击窗口数值切换小波形、展开波形和仅数值。右上角菜单可重新绑定信号、调整颜色和进制。',
    '拖动组件移动，拖动右下角调整大小。选中图片后可固定。滚轮缩放，按住空格拖动画布，F 适应画布。',
    '拖动时间轴或小波形定位时间，输入时间可精确跳转。左右键跳到前后变化，空格播放或暂停。',
    'Delete 删除选中组件，Ctrl+Z 撤销，Ctrl+Y 重做。Ctrl+S 导出包含波形和图片的配置，请妥善保管。'
  ])box.append(make('p','',text));
};
window.addEventListener('keydown',e=>{
  if($('dialog').open||e.target.closest('input,select,textarea'))return;
  const key=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey) {
    const id=({s:'save',z:e.shiftKey?'redo':'undo',y:'redo'})[key];
    if(id){e.preventDefault();$(id).click();}
    return;
  }
  if(e.code==='Space') {e.preventDefault();if(!e.repeat){space=true;setTool(tool);}}
  if(key==='escape') {select(null);setTool('pointer');}
  if(key==='delete')removeSelected();
  if(key==='arrowleft')step(-1);
  if(key==='arrowright')step(1);
  if(key==='f')fit();
  if(key==='v')setTool('pointer');
  if(key==='h')setTool('hand');
});
window.addEventListener('keyup',e=>{
  if(e.code==='Space'&&space) {if(space===true)play();space=false;setTool(tool);}
});
window.addEventListener('blur',()=>{space=false;setTool(tool);});
window.addEventListener('beforeunload',e=>{if(dirty) {e.preventDefault();e.returnValue='';}});
demo();
