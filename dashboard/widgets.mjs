import {name,sites,groups} from './network.mjs'
const free=(f,g)=>f.stock[g]-f.reserved[g]
const available=f=>f.stock.reduce((sum,_,g)=>sum+free(f,g),0)
import {icon} from './icons.mjs'
export const $=id=>document.getElementById(id)
export const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:0})
export const stamp=m=>`Day ${Math.floor(m/1440)+1} · ${hm(m)}`
export const hm=m=>[Math.floor(m/60)%24,m%60].map(n=>('0'+n).slice(-2)).join(':')
export const kpis=[
  ['unmet','Unmet demand','units','unmet','#f28a20','#fff3e4','Outstanding units on open requests plus shortfalls at missed deadlines.'],
  ['deaths','Simulated deaths','','heart','#ed435b','#ffeaee','One synthetic death for each request that misses its deadline.'],
  ['time','Avg. delivery time','min','timer','#367ff1','#e9f2ff','Request to delivery for successful external patient orders, including queue time.'],
  ['cost','Operating cost','CU','coins','#0ca486','#e0f7f1','Cost units for all travel, including pickup and repositioning.']
]
export const display=(k,v)=>v===null?'—':k==='time'?v.toFixed(1):num(v)
export function makeMetrics(){
  $('metrics').innerHTML=kpis.map(([k,label,unit,symbol,c,light,note])=>`
  <div class="panel metric" title="${note}" style="--chart:${c};--light:${light}">
    <div class="metricname"><i>${icon(symbol,19)}</i>${label}</div>
    <div class="metricvalue"><span id="m-${k}"></span><small>${unit}</small></div>
    <svg class="trend" viewBox="0 0 124 44" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="fill-${k}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${c}" stop-opacity=".21"/><stop offset="100%" stop-color="${c}" stop-opacity=".015"/></linearGradient></defs>
      <path id="area-${k}" fill="url(#fill-${k})"></path><path id="trend-${k}" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"></path>
    </svg>
  </div>`).join('')
}
export function updateMetrics(sim){
  const m=sim.metrics
  for(const [k] of kpis){
    const value=display(k,m[k]),el=$('m-'+k)
    el.textContent=value
    el.closest('.metric').classList.toggle('long',value.length>5)
    const vals=[...sim.history.slice(-45),m].filter(v=>v[k]!=null).map(v=>v[k])
    const min=Math.min(...vals),max=Math.max(...vals),range=max-min||1
    const points=vals.map((v,i)=>[i*124/Math.max(1,vals.length-1),38-(v-min)*33/range])
    let path=points.length?'M'+points[0].join(' '):''
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i], [prev,a]=points[i-1],mid=(x+prev)/2
      path+=` C${mid} ${a} ${mid} ${y} ${x} ${y}`
    }
    $('trend-'+k).setAttribute('d',path)
    $('area-'+k).setAttribute('d',path?path+' L124 44H0Z':'')
  }
}
export const tag=t=>`<span class="tag ${t}">${t}</span>`
const agent=id=>id?`<button data-agent="${id}">${name(id)}</button>`:'Network'
const headers=arr=>'<thead><tr>'+arr.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead>'
const row=arr=>'<tr>'+arr.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
export const remaining=(r,s)=>r.deadline===s.tick?'Due now':(r.deadline-s.tick)+' min left'
export function updateTable(table,s){
  const filter=$('filter').value
  const q=$('find').value.trim().toUpperCase().replace(/^#/,'')
  const hit=(...v)=>!q||v.join(' ').toUpperCase().includes(q)
  let head,rows,foot
  if(table==='events'){
    head=['Simulated time','Event','Agent','Details']
    const events=s.events.filter(e=>hit(e.agent,e.request,...e.related)).filter(e=>filter==='All events'||e.type===filter)
    rows=events.slice(0,100).map(e=>row([stamp(e.tick),tag(e.type),agent(e.agent),e.detail]))
    foot='Showing '+Math.min(100,events.length)+' of '+events.length+' recent events'
  }else if(table==='requests'){
    head=['Request','Hospital','Demand','Status','Deadline','Delivery bot']
    const reqs=s.requests.filter(r=>hit(r.id,r.bot,r.dest,r.supplier)).filter(r=>filter==='All requests'||(filter==='Pending'?!r.closed:r.state===filter))
    rows=reqs.slice(0,100).map(r=>row(['<button class="link" data-request="'+r.id+'">#'+r.id+'</button>'+(r.refill?' · refill':''),agent(r.dest),r.units+' × '+groups[r.g],tag(r.state),r.closed?stamp(r.deadline):remaining(r,s),agentOrNone(r.bot)]))
    foot='Showing '+Math.min(100,reqs.length)+' of '+reqs.length+' recent requests'
  }else{
    head=['Agent','Type','State','Location or inventory','Current work']
    const places=sites.map(site=>s.facilities[site.id]).filter(f=>filter==='All agents'||filter===f.kind)
    rows=places.filter(f=>hit(f.id,f.name)).map(f=>row([agent(f.id),f.kind,tag(available(f)?'Ready':'Empty'),available(f)+' free '+(available(f)===1?'unit':'units'),shipments(s,f)]))
    if(['All agents','Delivery bot'].includes(filter))rows.push(...s.bots.filter(b=>hit(b.id)).map(b=>row([agent(b.id),'Delivery bot',tag(b.state),b.leg?name(b.node)+' → '+name(b.leg.to):name(b.node),b.job?'To '+name(b.job.dest):b.retire?'Retiring':'—'])))
    foot=rows.length+' agents shown · Select an agent to inspect'
  }
  $('activity').innerHTML=headers(head)+'<tbody>'+(rows.join('')||`<tr><td class="empty" colspan="${head.length}">No matching activity yet</td></tr>`)+'</tbody>'
  $('logfoot').innerHTML=`<span>${foot}</span><span>${num(s.m.generated)} requests &nbsp;·&nbsp; ${num(s.m.fulfilled)} fulfilled &nbsp;·&nbsp; ${s.m.pending} pending &nbsp;·&nbsp; ${num(s.m.missed)} missed · ${s.m.restocks} restocks · Cost fairness ${s.m.fairness?.toFixed(3)??'—'}</span>`
}
function shipments(s,f){
  const n=s.bots.filter(b=>b.job?.supplier===f.id||b.job?.dest===f.id).length
  return n+' shipment'+(n===1?'':'s')
}
const agentOrNone=id=>id?agent(id):'—'
export const filters={events:['All events','Request','Local','Dispatch','Pickup','Delivery','Missed','Supply','Restock','Reposition','Rest','Ready','Settings','Decision','Bulletin','Policy','Learning','Expired','System'],requests:['All requests','Pending','Waiting','Assigned','In transit','Fulfilled','Missed','Expired'],agents:['All agents','Hospital','Blood bank','Delivery bot']}
const line=(key,val)=>`<div class="line"><span>${key}</span><b>${val}</b></div>`
const summary=values=>'<div class="summary">'+values.map(([k,v])=>`<div>${k}<b>${v}</b></div>`).join('')+'</div>'
export function inspector(s,id){
  const f=s.facilities[id],b=s.bots.find(b=>b.id===id)
  if(!f&&!b)return '<p>This bot has left the fleet.</p>'
  const hospital=id.startsWith('H'), cls=b?'bot':hospital?'hospital':'bank'
  let html=`<div class="inspect"><div class="inshead"><i class="agentdisc ${cls}">${icon(b?'bot':hospital?'cross':'drop',25)}</i><div><h3 style="margin:0">${name(id)}</h3><small>${b?'Delivery bot':f.kind} · ${id}</small></div>${tag(b?b.state:available(f)?'Ready':'Empty')}</div>`
  if(f){
    const inbound=s.bots.filter(o=>o.job?.dest===id).map(o=>o.job)
    const outbound=s.bots.filter(o=>o.job?.supplier===id)
    const count=f.reserved.reduce((a,v)=>a+v,0)
    html+=summary([['Free units',available(f)],['Reserved',count],['Incoming',inbound.reduce((a,r)=>a+r.need,0)]])
    if(hospital){
      const pending=s.pending.filter(r=>r.dest===id)
      if(f.lastDecision){
        const d=f.lastDecision
        html+='<h3>Latest allocation · '+d.request_id+'</h3>'+line(d.action,d.local_units+' local / '+d.external_units+' external')+line('Time left at decision',d.remaining_time+' min')
      }
      html+=line('Fulfilled / missed',f.fulfilled+' / '+f.missed)+'<h3>Open requests ('+pending.length+')</h3>'
      html+=pending.map(r=>line('#'+r.id+' · '+r.units+' × '+groups[r.g],(r.bot?name(r.bot)+' · ETA '+(r.eta-s.tick)+' min':r.need+' needed')+' · '+remaining(r,s))).join('')||'<p class="sub">No outstanding requests.</p>'
    }else{
      html+=line('Daily replenishment',s.config.supply+' units')+line('Next supply',s.config.supply?stamp(s.tick+1440-s.tick%1440):'Disabled')+line('Units dispatched',f.sent)+line('Recent pickup score',f.heat.toFixed(2))
    }
    html+='<h3>Inventory by group</h3><div class="scroll"><table>'+headers(['Group','Free','Held','In',hospital?'Target':'Forecast'])+'<tbody>'+groups.map((g,i)=>row([g,free(f,i),f.reserved[i],inbound.filter(r=>r.g===i).reduce((a,r)=>a+r.need,0),hospital?f.target[i]:f.est[i].toFixed(1)])).join('')+'</tbody></table></div>'
    if(outbound.length){
      html+='<h3>Outbound shipments</h3>'+outbound.map(o=>line(name(o.id),o.job.need+' × '+groups[o.job.g]+' to '+name(o.job.dest))).join('')
    }
  }else{
    const j=b.job
    html+=summary([['Shipments',b.completed],['Distance',b.km.toFixed(1)+' km'],['Total cost',num(b.cost)+' CU']])
    if(b.retire)html+='<p class="note">This bot will retire at its next safe stop.</p>'
    html+=line('Location',b.leg?name(b.node)+' → '+name(b.leg.to):name(b.node))
    if(b.leg)html+=line('Next stop',b.leg.duration-(s.tick-b.leg.start)+' min')
    html+=line('Capacity used',j?'1 / 1':'0 / 1')
    if(j){
      html+=line('Assignment',j.refill?'Inventory restock':'Request #'+j.id)+line('Route',name(j.supplier)+' → '+name(j.dest))+line('Shipment',j.need+' units · '+groups[j.g])+line('Time to delivery',(j.eta-s.tick)+' min')
      if(!j.refill)html+=line('Deadline',remaining(j,s))
    }
    if(b.state==='Repositioning')html+=line('Staging at',name(b.target))
    html+='<h3>Operating cycle</h3>'+line('Cost / threshold',b.cycle.toFixed(1)+' / '+s.config.threshold+' CU')+line('Rest periods',b.rests)
    if(b.state==='Resting')html+=line('Ready in',(b.until-s.tick)+' min')
    else if(b.cycle>=s.config.threshold)html+=line('Rest due',j?'After delivery':'At next stop')
    html+=line('Reward / empty km',b.reward+' / '+b.empty.toFixed(1))+line('Demand-aware positioning',s.config.mode==='V2'&&s.config.adaptive?'On':'Off')
    if(s.config.mode==='V2')html+='<h3>My pickup estimates</h3>'+Object.entries(b.q).sort((a,b)=>b[1]-a[1]).map(([id,q])=>line(name(id),q.toFixed(2))).join('')
  }
  const a=f||b
  if(s.config.mode==='V2'){
    html+='<h3>Private policy and memory</h3>'+line('Current plan',a.plan)+line('Reviews',a.reviews)+line('Last review',a.lastReview===null?'Queued':stamp(a.lastReview))+line('Last estimate update',a.lastLearning===null?'Initial prior':stamp(a.lastLearning))+'<p class="note">'+a.reason+'</p>'
  }
  html+='<h3>Recent activity</h3>'+(s.events.filter(e=>e.agent===id||e.related.includes(id)).slice(0,4).map(e=>line(hm(e.tick),e.detail)).join('')||'<p class="sub">No events yet.</p>')
  return html+'<div class="note">Snapshot at '+stamp(s.tick)+'. Reopen to refresh.</div></div>'
}
export function download(filename,text,type){
  const url=URL.createObjectURL(new Blob([text],{type}))
  const a=document.createElement('a');a.href=url;a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
