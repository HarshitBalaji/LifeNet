// Portable simulation kernel. Also embedded verbatim by build.mjs into the dispatcher.
import {sites,hospitals,banks,edges,groups} from '../dashboard/network.mjs'
import {defaults} from '../dashboard/config.mjs'
const ids=sites.map(p=>p.id), weights=[.36,.06,.29,.05,.14,.02,.07,.01]
const donors=[[0,1],[1],[2,3,0,1],[3,1],[4,5,0,1],[5,1],[6,7,2,3,4,5,0,1],[7,3,5,1]]
const vec=(v=0)=>groups.map(()=>v), sum=a=>a.reduce((x,y)=>x+y,0)
const zeros=()=>Object.fromEntries(ids.map(n=>[n,0]))
const cmp=(a,b)=>a<b?-1:a>b?1:0
const check=(condition,msg)=>{if(!condition)throw Error('LifeNet · '+msg)}
const isHospital=f=>f.id.startsWith('H')
const active=r=>!r.closed
const order=(a,b)=>Number(a.refill)-Number(b.refill)||a.deadline-b.deadline||cmp(a.id,b.id)
const mean=a=>a.length?sum(a)/a.length:null
function random(...parts){
  let x=2166136261
  for(const c of parts.join('/'))x=Math.imul(x^c.charCodeAt(0),16777619)
  x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296
}
const graph={}
for(const src of ids){
  const best=graph[src]={[src]:{km:0,path:[]}}, left=new Set(ids)
  while(left.size){
    const u=[...left].sort((a,b)=>(best[a]?.km??Infinity)-(best[b]?.km??Infinity)||cmp(a,b))[0]
    left.delete(u)
    for(const e of edges){
      const v=e.a===u?e.b:e.b===u?e.a:null
      if(!left.has(v))continue
      const km=best[u].km+e.km,path=[...best[u].path,{from:u,to:v,edge:e.id,km:e.km}]
      if(!best[v]||km<best[v].km||km===best[v].km&&path.map(x=>x.to).join()<best[v].path.map(x=>x.to).join())best[v]={km,path}
    }
  }
}
const travel=(s,a,b)=>sum(graph[a][b].path.map(e=>Math.ceil(e.km*60/s.config.kmh)))
const facility=(s,id)=>s.facilities.find(f=>f.id===id)
const agent=(s,id)=>facility(s,id)||s.bots.find(b=>b.id===id)
const held=a=>sum(a.map(h=>h.n))
const stock=(f,g,after=0)=>sum(f.batches.filter(b=>b.g===g&&b.exp>after).map(b=>b.qty-b.held))
function log(s,type,id,detail,r,related=[],extra={}){
  const e={seq:++s.seq,run_id:s.run_id,tick:s.tick,type,agent:id,detail,request:r?.id||null,related,...extra}
  s.outbox.push(e)
  if(type!=='Message'){s.events.push(e);if(s.events.length>100)s.events.shift()}
  if(r){r.trace.push([s.tick,id,type,detail]);if(r.trace.length>32)r.trace.shift()}
  return e
}
function msg(s,r,sender,receiver,performative,payload={},expiration=s.tick+1,reply_to=null){
  const message_id='M'+(++s.stats.messages)
  const env={schema_version:'1.0',message_id,conversation_id:r.id+':'+r.round,sender,receiver,performative,reply_to,
    expires_tick:expiration,payload:{request_id:r.id,group:groups[r.g].replace('−','-'),quantity:r.need,deadline_tick:r.deadline,...payload}}
  log(s,'Message',sender,performative+' → '+receiver+(payload.reason?' · '+payload.reason:'')+(payload.eta_tick?' · ETA '+payload.eta_tick:''),r,[receiver],env)
  return message_id
}
function add(s,f,g,qty,exp=s.tick+s.config.life*1440,origin=null){
  if(qty>0)f.batches.push({id:'U'+(++s.batchSeq),g,qty,held:0,exp,release:s.tick,origin})
}
const batch=(f,h)=>f.batches.find(b=>b.id===h.id)
function reserve(s,f,g,n,after,partial=false,floor=vec()){
  const a=[]
  for(const k of s.config.substitution?donors[g]:[g]){
    let cap=stock(f,k,after)-floor[k]
    for(const b of f.batches.filter(b=>b.g===k&&b.exp>after&&b.qty>b.held).sort((a,b)=>a.exp-b.exp||cmp(a.id,b.id))){
      const take=Math.min(n,cap,b.qty-b.held)
      if(take<=0)break
      a.push({id:b.id,g:k,n:take,exp:b.exp});b.held+=take;n-=take;cap-=take
    }
    if(!n)break
  }
  if(n&&!partial){release(f,a);return []}
  return a
}
function release(f,a,take=false){
  for(const h of a){
    const b=batch(f,h)
    check(b&&b.held>=h.n,'invalid hold '+h.id)
    b.held-=h.n
    if(take)b.qty-=h.n
  }
}
function initMemory(id,role){
  return {id,role,plan:'BALANCED',lastReview:null,reason:'Initial policy',reviews:0,lastLearning:null}
}
export function create(cfg={},run_id='test'){
  const c={...defaults,...cfg}
  for(const [k,min,max] of [['demand',0,40],['supply',0,500],['fleet',1,16],['seed',1,999999],['minDeadline',1,240],['maxDeadline',1,240],['kmh',5,90],['perKm',1,20],['threshold',1,1000],['rest',1,180],['local',0,10],['bank',0,20],['review',30,1440],['life',1,42],['horizon',1,43200],['surgeStart',0,43200],['surgeLength',1,43200]])
    check((k==='demand'?Number.isFinite(c[k]):Number.isInteger(c[k]))&&c[k]>=min&&c[k]<=max,'invalid '+k)
  check(c.minDeadline<=c.maxDeadline&&['Quiet','Happy','Normal','Local disaster','Network disaster'].includes(c.scenario)&&['V0','V1','V2'].includes(c.mode),'invalid scenario or deadlines')
  for(const k of ['adaptive','restock','substitution'])check(typeof c[k]==='boolean','invalid '+k)
  const s={run_id,version:0,tick:0,config:c,seq:0,batchSeq:0,requestSeq:0,playing:false,speed:1,done:false,
    facilities:[],bots:[],requests:[],history:[],events:[],outbox:[],observed:{},bulletins:{},stats:{generated:0,fulfilled:0,deaths:0,lost:0,
    deliveries:0,refills:0,moves:0,stockouts:0,messages:0,latency:[],deliveryTimes:[],sourced:vec(),waste:vec(),consumed:vec()}}
  for(const {id} of sites){
    const hosp=id[0]==='H',daily=weights.map(w=>w*(hosp?c.demand*12:c.supply))
    const f={...initMemory(id,hosp?'hospital':'bank'),batches:[],est:daily,today:vec(),target:daily.map(Math.ceil),sent:0,fulfilled:0,missed:0,heat:0,lastPatient:0,interests:0,lastDecision:null}
    s.facilities.push(f)
    for(let g=0;g<8;g++){
      let n=Math.ceil(daily[g]*(hosp?c.local:c.bank))
      if(['Quiet','Happy'].includes(c.scenario)&&((id==='H1'&&g===2)||(id==='H5'&&g===0)))n=Math.max(0,n-3)
      add(s,f,g,n);s.stats.sourced[g]+=n
    }
  }
  for(let i=0;i<c.fleet;i++){
    const id='BOT-'+String(i+1).padStart(2,'0'),node=['H1','H3','B1','B2','H4','H5','H2','H2'][i%8]
    const q=zeros()
    // Synthetic prior from the previous shift. Evidence from this run replaces it.
    q.B1=9;q.B2=9
    s.bots.push({...initMemory(id,'bot'),node,q,seen:zeros(),success:zeros(),cycle:0,km:0,cost:0,empty:0,completed:0,reward:0,
      rests:0,state:'Idle',idleSince:0,version:0,leg:null,job:null,target:null,until:0,idle:0,busy:0,resting:0})
  }
  s.roster=['H1','B1',s.bots[0].id,'H5','B2','H2','H3','H4',...s.bots.slice(1).map(b=>b.id)]
  log(s,'System',null,c.scenario+' · '+c.mode+' · seed '+c.seed)
  return s
}
// Each agent chooses its own standing intention on a staggered schedule.
// There is no shared chat history or unrestricted world view.
const options={
  hospital:{BALANCED:'Order largest deficit every 15 min. Allow bounded emergency aid.',PROTECT:'Prefer urgent local cover. Review every 10 min. Decline safety-stock counters.',SHARE:'Permit bounded aid. Restock scarce groups first every 20 min.'},
  bank:{BALANCED:'Keep 25% of forecast for patients when filling restock orders.',BUFFER:'Keep 50% of forecast for patients when filling restock orders.',RELEASE:'Release all spare stock to restock after patient offers.'},
  bot:{BALANCED:'Score pickups at normal distance cost. Use standard restock reward.',ECONOMY:'Prefer short moves and decline marginal restocks.',COVER:'Seek more pickups and volunteer for longer restocks.'}
}
export function review(s){
  if(s.config.mode!=='V2'||s.done||s.tick>=s.config.horizon)return null
  const id=s.roster[s.tick%s.config.review]
  if(!id)return null
  const a=agent(s,id), t=s.tick
  const obs={agent_id:id,role:a.role,tick:t,prior_plan:a.plan,choices:options[a.role]}
  if(a.role==='bot'){
    Object.assign(obs,{node:a.node,state:a.state,cycle:a.cycle,threshold:s.config.threshold,pickup_estimate:a.q,reward:a.reward,
      empty_km:a.empty,completed:a.completed,personal_success:a.success,neighbors:ids.map(n=>[n,graph[a.node][n].km,nearby(s,a,n)])})
  }else{
    Object.assign(obs,{groups,free:vec().map((_,g)=>stock(a,g)),forecast:a.est,observed_today:a.today,shipped:a.sent,
      open:s.requests.filter(r=>active(r)&&(r.dest===id||r.offers.some(o=>o.supplier===id))).map(r=>({request_id:r.id,group:groups[r.g],need:r.need,remaining_time:r.deadline-t,restock:r.refill}))})
    if(a.role==='hospital')Object.assign(obs,{target:a.target,missed:a.missed,quiet_minutes:t-a.lastPatient,previous_decision:a.lastDecision,public_supply:s.bulletins})
  }
  return obs
}
function heuristic(o){
  let choice='BALANCED'
  if(o.role==='hospital')choice=o.missed||o.open.some(r=>!r.restock)?'PROTECT':o.free.some((n,g)=>n>o.target[g])?'SHARE':'BALANCED'
  if(o.role==='bank')choice=sum(o.free)<sum(o.forecast)?'BUFFER':'RELEASE'
  if(o.role==='bot')choice=o.cycle>=.7*o.threshold?'ECONOMY':o.completed===0?'COVER':'BALANCED'
  return {agent_id:o.agent_id,tick:o.tick,choice,reason:'Local rule · '+o.choices[choice]}
}
function decide(s,obs,p){
  check(p?.agent_id===obs.agent_id&&p.tick===obs.tick&&Object.hasOwn(obs.choices,p.choice)&&typeof p.reason==='string'&&p.reason.trim(),'invalid or stale policy')
  const a=agent(s,obs.agent_id)
  a.plan=p.choice;a.lastReview=s.tick;a.reason=p.reason.slice(0,200);a.reviews++
  log(s,'Policy',a.id,a.plan+' · '+a.reason,null,[],{observation:obs,decision:p})
}
export function request(s,dest,g,units,deadline,refill=false){
  const f=facility(s,dest)
  check(f&&isHospital(f)&&Number.isInteger(g)&&g>=0&&g<8&&Number.isInteger(units)&&units>0&&deadline>s.tick,'invalid request')
  const r={id:'R'+String(++s.requestSeq).padStart(6,'0'),dest,g,units,need:units,deadline,opened:s.tick,refill,state:'Waiting',local:[],offers:[],bids:[],round:0,phase:'open',next:s.tick,trace:[]}
  s.requests.push(r)
  if(!refill){s.stats.generated++;f.today[g]+=units;f.lastPatient=s.tick}
  log(s,refill?'Restock':'Request',dest,r.id+' · '+units+' × '+groups[g]+' by minute '+deadline,r)
  return r
}
function finish(s,r,ok){
  check(!r.closed,'duplicate outcome')
  const f=facility(s,r.dest),m=s.stats
  release(f,r.local,ok)
  if(ok)for(const h of r.local)m.consumed[h.g]+=h.n
  r.local=[];r.closed=s.tick;r.state=ok?'Fulfilled':r.refill?'Expired':'Missed'
  if(r.refill){if(ok)m.refills++}
  else if(ok){
    f.fulfilled++;m.fulfilled++;m.latency.push(s.tick-r.opened)
    if(r.bot){m.deliveries++;m.deliveryTimes.push(s.tick-r.opened)}
  }else{f.missed++;m.deaths++;m.lost+=r.need}
  log(s,ok?(r.bot?'Delivery':'Local'):r.refill?'Expired':'Missed',r.dest,r.id+' · '+r.units+' × '+groups[r.g]+' · '+r.state,r,r.bot?[r.bot]:[])
}
function clearOffers(s,r,chosen=null){
  for(const o of r.offers)if(o!==chosen){
    release(facility(s,o.supplier),o.holds)
    if(s.config.mode!=='V0')msg(s,r,r.dest,o.supplier,'REJECT',{proposal_id:o.id,reason:chosen?'OTHER_AWARD':'NO_PAIR'})
  }
  r.offers=[];r.bids=[];r.phase='open';r.next=s.tick+1
}
function local(s,r){
  if(r.refill||r.bot||r.closed)return
  const f=facility(s,r.dest)
  // Local holds need survive only until a valid arrival. Reopen if a hold expires.
  const a=reserve(s,f,r.g,r.need,s.tick,true)
  if(a.length||!r.decision){
    const n=held(r.local)+held(a)
    const action=n===r.units?'CONSUME_LOCAL':n?'PARTIAL_LOCAL_AND_REQUEST':'REQUEST_EXTERNAL'
    const d={agent_id:f.id,request_id:r.id,tick:s.tick,group:groups[r.g],action,local_units:n,external_units:r.units-n,remaining_time:r.deadline-s.tick,
      reason:n===r.units?'Available locally':n?'Local units held while sourcing the shortage':'Seek a supplier for all units'}
    f.lastDecision=r.decision=d
    log(s,'Decision',f.id,r.id+' · '+action+' · '+n+' local / '+(r.units-n)+' external',r,[],{decision:d})
  }
  if(a.length){
    clearOffers(s,r);r.next=s.tick;r.local.push(...a);r.need-=held(a)
    if(!r.need)return finish(s,r,true)
    log(s,'Local',f.id,r.id+' · held '+held(r.local)+' locally · seeking '+r.need,r)
  }
  if(!r.stockout){r.stockout=true;s.stats.stockouts++}
}
function dawn(s){
  const c=s.config,t=s.tick
  for(const f of s.facilities){
    for(const b of f.batches)if(b.exp<=t&&b.qty){
      for(const r of s.requests.filter(active)){
        if(r.offers.some(o=>o.holds.some(h=>h.id===b.id)))clearOffers(s,r)
        if(r.local.some(h=>h.id===b.id)){
          check(!r.bot,'expired committed local hold')
          release(f,r.local);r.local=[];r.need=r.units;r.decision=null;clearOffers(s,r)
        }
      }
      check(!b.held,'expired confirmed shipment')
      s.stats.waste[b.g]+=b.qty;log(s,'Expired',f.id,b.qty+' × '+groups[b.g]+' expired');b.qty=0
    }
    f.batches=f.batches.filter(b=>b.qty>0)
    if(t%1440)continue
    if(c.mode==='V2'){
      f.est=f.est.map((v,g)=>+(.7*v+.3*f.today[g]).toFixed(5))
      f.target=f.est.map(Math.ceil);f.lastLearning=t
      log(s,'Learning',f.id,(isHospital(f)?'Daily target ':'Demand forecast ')+f.target.join(' / '))
    }
    f.today=vec()
    if(!isHospital(f)){
      const supply=weights.map((w,g)=>Math.round(c.supply*w*(.8+.4*random(c.seed,'supply',t,f.id,g))))
      supply.forEach((v,g)=>{add(s,f,g,v);s.stats.sourced[g]+=v})
      log(s,'Supply',f.id,'Daily release · '+sum(supply)+' units',null,[],{supply})
    }
  }
}
function arrivals(s){
  const c=s.config,t=s.tick
  if(t>c.horizon||c.scenario==='Quiet')return
  const surge=t>=c.surgeStart&&t<c.surgeStart+c.surgeLength
  for(const {id} of hospitals){
    const multi=c.scenario==='Happy'?.3:surge&&(c.scenario==='Network disaster'||(c.scenario==='Local disaster'&&id==='H1'))?(c.scenario==='Network disaster'?5:3):1
    const rnd=k=>random(c.seed,'patient',t,id,k)
    if(rnd(0)>=c.demand*multi/300)continue
    let x=rnd(1),g=0
    while(g<7&&x>=weights[g])x-=weights[g++]
    request(s,id,g,1+Math.floor(4*rnd(2)),t+c.minDeadline+Math.floor(rnd(3)*(1+c.maxDeadline-c.minDeadline)))
  }
}
// Bot movement integrates one minute of cost per tick and never teleports.
function available(b){return b.state==='Idle'&&!b.leg&&!b.job}
function idle(s,b){
  b.target=null;b.leg=null;b.job=null;b.version++;b.idleSince=s.tick
  if(b.cycle>=s.config.threshold){
    b.state='Resting';b.rests++;b.until=s.tick+s.config.rest
    log(s,'Rest',b.id,'Rest until minute '+b.until)
  }else b.state='Idle'
}
function drive(s,b,dest){
  const e=graph[b.node][dest].path[0]
  b.leg={...e,start:s.tick,duration:Math.ceil(e.km*60/s.config.kmh)}
}
function pickupStart(s,b){b.state='Pickup';b.until=s.tick+2}
function move(s,b){
  const t=s.tick,j=b.job,l=b.leg
  if(b.state==='Resting'){
    b.resting++
    if(t>=b.until){b.cycle=0;idle(s,b);log(s,'Ready',b.id,'Rest completed')}
    return
  }
  if(available(b)){b.idle++;return}
  b.busy++
  if(l){
    const d=l.km/l.duration
    b.km+=d;b.cycle+=d*s.config.perKm;b.cost+=d*s.config.perKm
    if(!j?.cargo)b.empty+=d
    if(t<l.start+l.duration)return
    for(const k of ['km','cycle','cost','empty'])b[k]=Math.round(b[k])
    b.node=l.to;b.leg=null
    if(!j){idle(s,b);b.idleSince=t-10;b.arrived=t;return}
    const dest=j.cargo?j.dest:j.supplier
    if(dest!==b.node)return drive(s,b,dest)
    if(!j.cargo)return pickupStart(s,b)
    b.state='Dropoff';b.until=t+2;return
  }
  if(t<b.until)return
  const r=s.requests.find(r=>r.id===j.id)
  if(b.state==='Pickup'){
    const f=facility(s,j.supplier)
    release(f,j.holds,true);f.sent+=j.need
    j.cargo=j.holds;j.holds=[];j.picked=t;b.state='Delivering'
    if(!r.closed)r.state='In transit'
    log(s,'Pickup',b.id,j.id+' · '+j.need+' from '+f.id,r,[f.id,j.dest])
    if(s.config.mode!=='V0')msg(s,r,b.id,r.dest,'INFORM',{contract_id:j.contract,event:'PICKED_UP'})
    drive(s,b,j.dest)
  }else{
    check(b.state==='Dropoff'&&t===j.eta,'ETA mismatch')
    const f=facility(s,j.dest),ok=!r.closed&&t<=r.deadline&&j.cargo.every(h=>h.exp>t)
    for(const h of j.cargo){
      if(h.exp<=t)s.stats.waste[h.g]+=h.n
      else if(ok&&!r.refill)s.stats.consumed[h.g]+=h.n
      else add(s,f,h.g,h.n,h.exp,h.id)
    }
    if(!r.closed)finish(s,r,ok)
    if(s.config.mode==='V2')b.success[j.supplier]=+(.7*b.success[j.supplier]+.3*(ok?1:0)).toFixed(4)
    if(ok)b.reward=+(b.reward+(r.refill?.3:1)).toFixed(2)
    if(s.config.mode!=='V0')msg(s,r,b.id,r.dest,'INFORM',{contract_id:j.contract,event:'DELIVERED',on_time:ok})
    b.completed++;idle(s,b)
  }
}
function trip(s,b,sid,r,delay=0){
  const km=graph[b.node][sid].km+graph[sid][r.dest].km
  const duration=delay+travel(s,b.node,sid)+4+travel(s,sid,r.dest)
  const cost=km*s.config.perKm
  return {bot:b.id,supplier:sid,eta:s.tick+duration,cost,duration,version:b.version}
}
export const rank=(a,b)=>a.eta-b.eta||Number(a.supplier.startsWith('H'))-Number(b.supplier.startsWith('H'))||a.cost-b.cost||cmp(a.supplier,b.supplier)||cmp(a.bot,b.bot)
function feasible(r,p){return p.eta<=r.deadline&&r.local.every(h=>h.exp>p.eta)}
function bid(s,b,o,r){
  if(!available(b)||b.cycle>=s.config.threshold)return
  const p=trip(s,b,o.supplier,r,1)
  if(!feasible(r,p)||o.holds.some(h=>h.exp<=p.eta))return
  const reward=r.refill?({ECONOMY:25,COVER:40}[b.plan]||30):100
  p.utility=reward-.5*p.cost-.5*p.duration-(b.cycle+p.cost>=s.config.threshold?5:0)
  if(p.utility<=0)return
  p.offer=o.id
  p.id=msg(s,r,b.id,r.dest,'PROPOSE_DELIVERY',{bot_id:b.id,reservation_id:o.id,eta_tick:p.eta,estimated_cost:p.cost,bot_version:b.version},s.tick+1,o.cfp)
  r.bids.push(p)
}
export function commit(s,r,p){
  const o=r.offers.find(x=>x.id===p.offer),b=agent(s,p.bot)
  if(!o||r.closed||r.bot||r.phase!=='award'||r.next!==s.tick||o.expires!==s.tick||!r.bids.includes(p)||!b||!available(b)||b.version!==p.version||b.cycle>=s.config.threshold||p.supplier!==o.supplier||!feasible(r,p))return false
  const f=facility(s,o.supplier),expected=trip(s,b,f.id,r)
  if(expected.eta!==p.eta||expected.cost!==p.cost||held(o.holds)!==r.need||o.holds.some(h=>h.exp<=p.eta||!(batch(f,h)?.held>=h.n)))return false
  const contract='C-'+r.id
  b.job={contract,id:r.id,g:r.g,need:r.need,supplier:f.id,dest:r.dest,eta:p.eta,deadline:r.deadline,refill:r.refill,holds:o.holds}
  b.version++;b.state='To pickup'
  r.state='Assigned';r.eta=p.eta;r.supplier=f.id;r.bot=b.id;r.contract=contract
  r.route=[b.node,...graph[b.node][f.id].path.map(e=>e.to),...graph[f.id][r.dest].path.map(e=>e.to)]
  if(b.node===f.id)pickupStart(s,b);else drive(s,b,f.id)
  if(s.config.mode!=='V0'){
    for(const receiver of [b.id,f.id])msg(s,r,r.dest,receiver,'ACCEPT',{proposal_id:receiver===b.id?p.id:o.id,contract_id:contract})
    for(const q of r.bids)if(p!==q)msg(s,r,r.dest,q.bot,'REJECT',{proposal_id:q.id,reason:'OTHER_AWARD'})
  }
  clearOffers(s,r,o);r.phase='committed'
  log(s,'Dispatch',r.dest,r.id+' · '+b.id+' via '+f.id+' · ETA '+r.eta,r,[b.id,f.id],{route:r.route,contract,units:o.holds,proposed_cost:p.cost})
  return true
}
// Supplier policy. A bank solves its own small packing problem over actual FEFO batches.
function floorFor(f,r,counter=false){
  if(isHospital(f))return f.target.map(n=>counter?Math.ceil(n/2):n)
  if(!r.refill)return vec()
  const fraction={BALANCED:.25,RELEASE:0,BUFFER:.5}[f.plan]
  return f.est.map(n=>Math.floor(fraction*n))
}
function takeOffer(s,f,r,eta,counter=false){
  return reserve(s,f,r.g,r.need,eta,false,floorFor(f,r,counter))
}
export function packing(s,f,list){
  const valid=list.filter(x=>x.eta<=x.r.deadline).sort((a,b)=>a.r.deadline-b.r.deadline||a.r.need-b.r.need||cmp(a.r.id,b.r.id))
  if(valid.length>12)return valid
  let best=[],score=[0,0,0,'']
  function search(i,chosen,d,e){
    if(chosen.length+valid.length-i<best.length)return
    if(i===valid.length){
      const key=[-chosen.length,d,e,chosen.map(x=>x.r.id).sort().join(',')]
      const first=key.findIndex((k,j)=>k!==score[j])
      if(first!==-1&&key[first]<score[first]){best=chosen.slice();score=key}
      return
    }
    const x=valid[i],a=takeOffer(s,f,x.r,x.eta)
    if(a.length){chosen.push(x);search(i+1,chosen,d+x.r.deadline,e+x.eta);chosen.pop();release(f,a)}
    search(i+1,chosen,d,e)
  }
  search(0,[],0,0)
  return best
}
function suppliers(s,rs){
  if(!rs.length)return
  const t=s.tick
  for(const r of rs){r.round++;r.phase='bid';r.next=t+1}
  for(const f of s.facilities){
    const asks=[]
    for(const r of rs){
      if(f.id===r.dest||r.refill&&isHospital(f))continue
      const call=msg(s,r,r.dest,f.id,'SUPPLY_CFP')
      if(!isHospital(f)&&r.round===1&&!r.refill){
        // Share pressure by catchment. Demand near this bank weighs more than distant calls.
        const weight=1/graph[f.id][r.dest].km
        f.today[r.g]+=r.need*weight/sum(banks.map(b=>1/graph[b.id][r.dest].km))
      }
      const eta=Math.min(...s.bots.filter(available).map(b=>trip(s,b,f.id,r,2).eta))
      if(!feasible(r,{eta})){msg(s,r,f.id,r.dest,'REFUSE',{reason:'NO_ROUTE'},t+1,call);continue}
      asks.push({r,eta,call})
    }
    const selected=isHospital(f)?asks:[...packing(s,f,asks.filter(x=>!x.r.refill)),...asks.filter(x=>x.r.refill)]
    for(const x of asks)if(!selected.includes(x))msg(s,x.r,f.id,x.r.dest,'REFUSE',{reason:'CAPACITY'},t+1,x.call)
    for(const {r,eta,call} of selected){
      let holds=takeOffer(s,f,r,eta),counter=false
      if(!holds.length&&s.config.mode==='V2'&&isHospital(f)&&!r.refill&&f.plan!=='PROTECT'&&!r.counters?.includes(f.id)&&
          !s.requests.some(q=>active(q)&&!q.refill&&q.dest===f.id&&q.g===r.g)){
        (r.counters??=[]).push(f.id)
        holds=takeOffer(s,f,r,eta,true);counter=true
      }
      if(!holds.length){msg(s,r,f.id,r.dest,'REFUSE',{reason:'PROTECTED_OR_EMPTY'},t+1,call);continue}
      const id=r.id+'-'+r.round+'-'+f.id
      const proposal=msg(s,r,f.id,r.dest,counter?'COUNTER':'PROPOSE_SUPPLY',{reservation_id:id,supplier_id:f.id,batches:holds},t+2,call)
      r.offers.push({id,supplier:f.id,holds,expires:t+2,proposal})
    }
  }
}
function bids(s,r){
  for(const o of r.offers){
    o.cfp=msg(s,r,r.dest,'BOTS','DELIVERY_CFP',{pickup_node:o.supplier,dropoff_node:r.dest,reservation_id:o.id},s.tick+1,o.proposal)
    const key=r.id+'-'+o.supplier
    if(!s.observed[key]){
      s.observed[key]=r.deadline
      if(s.config.mode==='V2')for(const b of s.bots)b.seen[o.supplier]++
    }
    for(const b of s.bots)bid(s,b,o,r)
  }
  r.phase='award';r.next=s.tick+1
}
function award(s,r){
  for(const p of r.bids.sort(rank))if(commit(s,r,p))return
  for(const p of r.bids)msg(s,r,r.dest,p.bot,'REJECT',{proposal_id:p.id,reason:'STALE_OR_BUSY'})
  clearOffers(s,r)
}
function traditional(s,r){
  const pairs=[]
  for(const f of s.facilities)if(f.id!==r.dest&&!(r.refill&&isHospital(f)))
    for(const b of s.bots)if(available(b))pairs.push(trip(s,b,f.id,r))
  for(const p of pairs.sort(rank)){
    if(!feasible(r,p))continue
    const f=facility(s,p.supplier),a=takeOffer(s,f,r,p.eta)
    if(!a.length)continue
    p.offer='V0-'+r.id;r.offers=[{id:p.offer,supplier:f.id,holds:a,expires:s.tick}]
    r.bids=[p];r.phase='award';r.next=s.tick
    check(commit(s,r,p),'baseline commit')
    break
  }
}
function protocol(s,rs){
  const due=rs.filter(r=>!r.bot&&active(r)&&r.next<=s.tick&&r.deadline>s.tick).sort(order)
  if(!due.length)return
  if(s.config.mode==='V0'){for(const r of due)traditional(s,r);return}
  for(const r of due)if(r.phase==='award')award(s,r)
  for(const r of due)if(r.phase==='bid')bids(s,r)
  suppliers(s,due.filter(r=>r.phase==='open'&&r.next<=s.tick))
}
function nearby(s,b,n){
  return s.bots.filter(x=>x.id!==b.id&&((available(x)&&x.node===n)||x.target===n)).length
}
function stage(s,b){
  if(b.lastReview===null||!available(b)||s.tick-b.idleSince<10||!s.config.adaptive||s.config.mode!=='V2')return
  const factor={BALANCED:.5,ECONOMY:.7,COVER:.4}[b.plan]
  const score=n=>b.q[n]+b.success[n]-factor*graph[b.node][n].km-2*nearby(s,b,n)
  const best=ids.filter(n=>graph[b.node][n].km<=10).sort((a,z)=>score(z)-score(a)||cmp(a,z))[0]
  const gain=score(best)-score(b.node)
  if(gain<1)return
  b.state='Repositioning';b.target=best;b.version++;s.stats.moves++
  drive(s,b,best)
  log(s,'Reposition',b.id,b.node+' → '+best+' · score gain '+gain.toFixed(2),null,[best])
}
// Banks proactively publish only what they can spare, keeping batch details private.
function announce(s,f){
  const floor=floorFor(f,{refill:true})
  const spare=vec().map((_,g)=>Math.max(0,stock(f,g)-floor[g]))
  const old=s.bulletins[f.id]
  if(old&&old.spare.every((v,g)=>v===spare[g])&&s.tick-old.tick<60)return
  s.bulletins[f.id]={spare,tick:s.tick}
  if(s.config.mode!=='V0'){
    const id='M'+(++s.stats.messages)
    log(s,'Bulletin',f.id,'Restock capacity · '+sum(spare)+' spare units',null,[],{
      schema_version:'1.0',sender:f.id,receiver:'HOSPITALS',message_id:id,conversation_id:'S-'+f.id+'-'+s.tick,
      performative:'INFORM',reply_to:null,expires_tick:s.tick+60,payload:{spare}})
  }
}
function restock(s,f,open){
  const interval={BALANCED:15,PROTECT:10,SHARE:20}[f.plan]
  if(s.tick%interval||s.tick-f.lastPatient<10||open.some(r=>!r.refill&&r.dest===f.id))return
  const gaps=[]
  for(let g=0;g<8;g++){
    if(open.some(r=>r.refill&&r.g===g&&r.dest===f.id))continue
    const incoming=sum(s.bots.filter(b=>b.job?.dest===f.id&&b.job.g===g&&b.job.refill).map(b=>b.job.need))
    const deficit=f.target[g]-stock(f,g)-incoming
    if(deficit<=0)continue
    const spare=Object.values(s.bulletins).map(x=>x.spare[g])
    if(Math.max(...spare)<deficit)continue
    gaps.push({g,deficit,score:f.plan==='SHARE'?deficit/Math.max(1,f.target[g]):deficit})
  }
  const first=gaps.sort((a,b)=>b.score-a.score||a.g-b.g)[0]
  if(first)request(s,f.id,first.g,first.deficit,s.tick+180,true)
}
function metrics(s,full=false){
  const m=s.stats,open=s.requests.filter(r=>active(r)&&!r.refill)
  const total=k=>sum(s.bots.map(b=>b[k]))
  const cost=total('cost')
  const result={unmet:m.lost+sum(open.map(r=>r.need)),deaths:m.deaths,time:mean(m.deliveryTimes),cost:+cost.toFixed(4)}
  if(!full)return result
  const l=m.latency.slice().sort((a,b)=>a-b)
  return {...result,generated:m.generated,fulfilled:m.fulfilled,pending:open.length,deliveries:m.deliveries,
    restocks:m.refills,moves:m.moves,rests:total('rests'),stockouts:m.stockouts,waste:sum(m.waste),messages:m.messages,
    empty_km:+total('empty').toFixed(4),idle:total('idle'),active:total('busy'),rest:total('resting'),
    fairness:cost?cost*cost/(s.bots.length*sum(s.bots.map(b=>b.cost**2))):null,mean:mean(l),p95:l[Math.ceil(l.length*.95)-1]??null}
}
export function validate(s){
  const accounted=vec(),heldById={},jobs=new Set()
  const remember=hs=>{for(const h of hs)heldById[h.id]=(heldById[h.id]||0)+h.n}
  for(const b of s.bots)if(b.job){
    const j=b.job
    check(!jobs.has(j.id)&&b.state!=='Resting'&&j.eta>=s.tick&&held(j.cargo||j.holds)===j.need,'conflicting job')
    jobs.add(j.id);remember(j.holds)
    for(const h of j.cargo||[])accounted[h.g]+=h.n
  }
  let pending=0
  for(const r of s.requests.filter(active)){
    if(!r.refill)pending++
    check(r.need+held(r.local)===r.units&&(!r.bot||jobs.has(r.id)),'request mismatch')
    remember(r.local)
    for(const o of r.offers)remember(o.holds)
  }
  for(const f of s.facilities)for(const b of f.batches){
    check(b.held>=0&&b.qty>=b.held&&b.held===(heldById[b.id]||0)&&b.exp>s.tick,'invalid stock '+b.id)
    accounted[b.g]+=b.qty;delete heldById[b.id]
  }
  const m=s.stats
  check(!Object.keys(heldById).length&&accounted.every((n,g)=>n+m.waste[g]+m.consumed[g]===m.sourced[g]),'unit conservation')
  check(pending+m.fulfilled+m.deaths===m.generated,'patient accounting')
  return true
}
function tick(s){
  s.tick++
  dawn(s)
  for(const b of s.bots)move(s,b)
  arrivals(s)
  const open=s.requests.filter(active).sort(order)
  for(const r of open)if(!r.refill)local(s,r)
  protocol(s,open.filter(r=>!r.refill))
  if(s.config.mode==='V2'&&s.tick%60===0){
    for(const b of s.bots){
      for(const id of ids){b.q[id]=+(.7*b.q[id]+.3*b.seen[id]).toFixed(5);b.seen[id]=0}
      b.lastLearning=s.tick
    }
    for(const f of s.facilities)f.heat=mean(s.bots.map(b=>b.q[f.id]))
    log(s,'Learning',null,'Bots updated pickup estimates from unique calls')
    for(const k of Object.keys(s.observed))if(s.observed[k]<=s.tick)delete s.observed[k]
  }
  const scarce=open.some(r=>active(r)&&!r.refill&&!r.bot)
  if(s.config.restock&&(s.tick===1||s.tick%5===0))for(const f of s.facilities)if(!isHospital(f))announce(s,f)
  if(s.config.restock&&s.tick<s.config.horizon&&!scarce)
    for(const f of s.facilities.filter(isHospital))restock(s,f,open.filter(active))
  const refills=s.requests.filter(r=>r.refill&&active(r))
  if(scarce)for(const r of refills){if(!r.bot&&r.phase!=='open')clearOffers(s,r)}
  else protocol(s,refills)
  if(s.tick<s.config.horizon){
    const bidders=new Set(s.requests.flatMap(r=>r.bids.map(p=>p.bot)))
    for(const b of s.bots)if(!bidders.has(b.id)&&!(b.arrived===s.tick&&s.requests.some(r=>r.phase==='bid')))stage(s,b)
  }
  for(const r of s.requests)if(active(r)&&r.deadline<=s.tick){clearOffers(s,r);finish(s,r,false)}
  if(s.tick>=s.config.horizon&&!s.requests.some(active)&&!s.bots.some(b=>b.job||b.leg)){
    s.done=true;s.playing=false;log(s,'System',null,'Horizon reached and orders resolved')
  }
  if(s.requests.length>65)s.requests=s.requests.filter((r,i)=>active(r)||i>=s.requests.length-60||s.bots.some(b=>b.job?.id===r.id))
  validate(s)
  s.history.push(metrics(s));if(s.history.length>45)s.history.shift()
}
export function advance(s,count,proposal=null,model=false){
  check(Number.isInteger(count)&&count>=1&&count<=60,'invalid batch size')
  for(let i=0;i<count&&!s.done;i++){
    const obs=review(s)
    if(obs&&model&&i>0)break
    if(obs)decide(s,obs,model?proposal:heuristic(obs))
    else if(i===0&&proposal)throw Error('unexpected policy')
    tick(s)
  }
  s.version++
  return s
}
export function snapshot(s){
  const {run_id,tick,version,config,playing,speed,history,bots,events,done}=s
  return {schema:'lifeflow.v1',synthetic:true,run_id,tick,version,config,playing,speed,history,bots,events,done,
    nodes:sites,edges,metrics:metrics(s,true),requests:s.requests.slice().reverse().map(r=>({...r,remaining_time:r.deadline-tick})),
    facilities:s.facilities.map(({batches,...f})=>{
      const stock=vec(),reserved=vec()
      for(const b of batches){stock[b.g]+=b.qty;reserved[b.g]+=b.held}
      return {...f,stock,reserved}
    })}
}
export function run(input){
  const {world,command:c}=input
  let s=world
  if(c.action==='reset')s=create(c.config,c.id)
  else if(c.action==='advance')advance(s,c.count,input.proposal,input.model)
  else if(c.action==='observe')return review(s)
  else if(c.action==='snapshot')return snapshot(s)
  else {
    if(c.action==='inject'){
      const {dest,g,units,minutes}=c
      check(!s.done&&s.tick<s.config.horizon&&Number.isInteger(minutes)&&minutes>=1&&minutes<=240&&units<=8,'invalid test event')
      request(s,dest,g,units,s.tick+minutes,false)
    }else if(c.action==='settings'){
      const cfg={...s.config}
      for(const k of Object.keys(c.config)){check(['demand','supply'].includes(k),'not a live control');cfg[k]=c.config[k]}
      create(cfg);s.config=cfg;log(s,'Settings',null,'Base demand '+cfg.demand+'/h · supply '+cfg.supply+'/day')
    }else if(c.action==='speed'){check([1,2,5,10,30].includes(c.speed),'invalid speed');s.speed=c.speed}
    else if(c.action==='start'||c.action==='pause')s.playing=c.action==='start'&&!s.done
    else throw Error('unknown command')
    s.version++
  }
  const events=s.outbox;s.outbox=[]
  return {world:s,events,view:snapshot(s)}
}
