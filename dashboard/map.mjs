import {sites,edges,byID,name} from './network.mjs'
import {icon} from './icons.mjs'
const $=id=>document.getElementById(id)
const canvas=$('canvas'),world=$('world'),network=$('network')
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const pos=(el,x,y)=>{el.style.left=x+'px';el.style.top=y+'px'}
let scale=1,tx=0,ty=0,w=0,h=0,n=54,d=33,label=13,points={},drag
const lines={},bots=new Map(),parked=new Map()
let lastSim=null,lastVersion=null,lastFraction=null
// Reuse the last animation frame while paused, and smooth lane changes near crowded stops.
function moveDisc(el,x,y,dt){
  const prev=el.lastPoint
  if(prev&&dt>0&&dt<=1&&Math.hypot(x-prev.x,y-prev.y)>d*.25){
    const alpha=Math.min(1,dt*4)
    x=prev.x+(x-prev.x)*alpha
    y=prev.y+(y-prev.y)*alpha
  }
  el.lastPoint={x,y};pos(el,x,y)
}
function fit(){tx=ty=0;scale=1;layout()}
function layout(){
  const W=canvas.clientWidth,H=canvas.clientHeight
  tx=clamp(tx,W*(1-scale),0);ty=clamp(ty,H*(1-scale),0)
  w=W*scale;h=H*scale
  const portrait=W<610&&H>W*.8
  const factor=clamp(Math.min(W/840,H/410),.75,1.14)*Math.sqrt(scale)
  n=Math.round(54*factor);d=Math.round(32*factor);label=clamp(13*factor,12,16)
  world.style.transform='translate('+tx+'px,'+ty+'px)'
  world.style.setProperty('--node',n+'px');world.style.setProperty('--bot',d+'px')
  world.style.setProperty('--label',label+'px')
  canvas.classList.toggle('zoomed',scale>1)
  $('out').disabled=scale<=1;$('in').disabled=scale>=2
  // Rotate the topology on narrow screens so both hubs and all targets stay separable.
  const tall={H1:[19,13],H2:[77,11],H3:[81,78],H4:[16,48],H5:[19,78],B1:[54,31],B2:[59,57]}
  for(const s of sites){
    const [x,y]=portrait?tall[s.id]:[s.x,s.y]
    const p=points[s.id]={x:w*x/100,y:h*y/100}
    pos($('place'+s.id),p.x,p.y)
  }
  for(const {a,b,id} of edges)for(const l of lines[id]){
    for(const [k,v] of Object.entries({x1:points[a].x,y1:points[a].y,x2:points[b].x,y2:points[b].y}))l.setAttribute(k,v)
  }
  parked.clear();lastSim=null
}
function zoom(delta){
  const next=clamp(scale+delta,1,2),k=next/scale
  tx=(tx-canvas.clientWidth/2)*k+canvas.clientWidth/2
  ty=(ty-canvas.clientHeight/2)*k+canvas.clientHeight/2
  scale=next;layout()
}
function expand(){
  const full=network.classList.toggle('full')
  $('expand').innerHTML=icon(full?'close':'expand',20)
  $('expand').title=full?'Exit expanded map':'Expand map'
  $('expand').setAttribute('aria-label',$('expand').title)
  fit()
}
export function initMap(inspect){
  $('places').innerHTML=sites.map(s=>{
    const bank=s.id.startsWith('B')
    return '<button class="place '+(bank?'bank':'hospital')+'" id="place'+s.id+'" data-agent="'+s.id+'">'+icon(bank?'drop':'cross',32)+'<span>'+s.name+'</span></button>'
  }).join('')
  for(const e of edges){
    lines[e.id]=['edge','edge flow'].map(cls=>{
      const line=document.createElementNS('http://www.w3.org/2000/svg','line')
      line.setAttribute('class',cls);$('edges').append(line);return line
    })
  }
  $('in').onclick=()=>zoom(.25);$('out').onclick=()=>zoom(-.25);$('fit').onclick=fit;$('expand').onclick=expand
  window.addEventListener('keydown',e=>{
    if($('modal').open)return
    if(e.key==='Escape'&&network.classList.contains('full'))expand()
  })
  canvas.onpointerdown=e=>{
    if(scale<=1||e.target.closest('button'))return
    canvas.setPointerCapture(e.pointerId);drag={x:e.clientX-tx,y:e.clientY-ty}
  }
  canvas.onpointermove=e=>{if(drag){tx=e.clientX-drag.x;ty=e.clientY-drag.y;layout()}}
  canvas.onpointerup=canvas.onlostpointercapture=()=>drag=null
  canvas.onclick=e=>{const el=e.target.closest('[data-agent]');if(el)inspect(el.dataset.agent)}
  new ResizeObserver(layout).observe(canvas)
  layout()
}
// Dock just outside a facility disc. Keep labels and nearby bots clickable, including at a full hub.
function clear(x,y,used){
  if(x<d*.51||x>w-d*.51||y<d*.51||y>h-d*.51)return false
  for(const p of Object.values(points)){
    if(Math.hypot(x-p.x,y-p.y)<n*.54+d*.5+3)return false
    if(Math.abs(x-p.x)<label*3.48+d*.41&&y-p.y>n*.54+7-d*.45&&y-p.y<n*.54+label*2.7+d*.4)return false
  }
  if(y>h-60&&x<135)return false
  return !used.some(q=>Math.hypot(x-q.x,y-q.y)<d*1.04)
}
function dock(b,p,used,theta=0){
  let r=(n+d)*.5+10
  for(let j=0;j<6;j++){
    const count=Math.floor(2*Math.PI*r/(d+2))
    for(let i=0;i<count;i++){
      const angle=theta+Math.ceil(i/2)*(i%2===0?-1:1)*2*Math.PI/count
      const x=p.x+r*Math.cos(angle),y=p.y+r*Math.sin(angle)
      if(clear(x,y,used))return {x,y}
    }
    r+=d+3
  }
  return {x:p.x+r,y:p.y}
}
export function drawMap(sim,fraction){
  if(!w||!h)return
  const current=sim.tick+fraction
  if(lastSim===sim&&lastFraction===current&&lastVersion===sim.sequence)return
  const dt=sim===lastSim?current-lastFraction:0
  lastSim=sim;lastFraction=current;lastVersion=sim.sequence
  const active=new Set(),used=[],moving=[]
  for(const [id,el] of bots)if(!sim.bots.some(b=>b.id===id)){el.remove();bots.delete(id);parked.delete(id)}
  for(const b of sim.bots){
    if(!bots.has(b.id)){
      const el=document.createElement('button')
      el.className='vehicle bot';el.dataset.agent=b.id
      el.innerHTML=icon('bot',23);$('vehicles').append(el);bots.set(b.id,el)
    }
    const el=bots.get(b.id),desc=name(b.id)+' · '+b.state+(b.job?' · '+name(b.job.dest):'')
    if(el.title!==desc){
      el.title=desc;el.setAttribute('aria-label',desc);el.classList.toggle('rest',b.state==='Resting')
    }
    if(!b.leg)continue
    parked.delete(b.id)
    const l=b.leg,a=points[l.from],z=points[l.to],dx=z.x-a.x,dy=z.y-a.y,len=Math.hypot(dx,dy)
    const margin=Math.min((n+d)/2+7,len*.39)
    const t=(sim.tick+fraction-l.start)/l.duration
    const f=(margin+(len-2*margin)*t)/len
    active.add(l.edge)
    moving.push({b,el,x:a.x+dx*f,y:a.y+dy*f,dx:dx/len,dy:dy/len})
  }
  for(const {b,el,x,y,dx,dy} of moving){
    let pt={x,y}
    if(!clear(x,y,used)){
      // Separate overlapping vehicles into short parallel lanes beside the same edge.
      outer:for(let k=1;k<=10;k++)for(const dir of [1,-1]){
        const off=k*d*.34*dir
        if(clear(x-dy*off,y+dx*off,used)){pt={x:x-dy*off,y:y+dx*off};break outer}
      }
    }
    used.push(pt);moveDisc(el,pt.x,pt.y,dt)
  }
  for(const b of sim.bots){
    if(b.leg)continue
    const p=points[b.node],el=bots.get(b.id)
    let pt=parked.get(b.id)
    if(!pt||pt.node!==b.node||!clear(pt.x,pt.y,used)){
      pt={...dock(b,p,used,p.x<w/2?Math.PI:0),node:b.node};parked.set(b.id,pt)
    }
    used.push(pt);moveDisc(el,pt.x,pt.y,dt)
  }
  for(const id in lines){
    const [line,flow]=lines[id]
    line.classList.toggle('active',active.has(id));flow.style.display=active.has(id)?'':'none'
  }
}
export function highlight(r){
  const route=r?.route||[]
  const keys=route.slice(1).map((id,i)=>[route[i],id].sort().join('-'))
  for(const [id,pair] of Object.entries(lines))pair[0].classList.toggle('selected',keys.includes(id))
  for(const el of canvas.querySelectorAll('[data-agent]'))el.classList.toggle('selected',!!r&&[r.supplier,r.dest,r.bot].includes(el.dataset.agent))
  $('clearRoute').hidden=!r
  $('clearRoute').textContent=r?'×  Clear '+r.id:''
}
