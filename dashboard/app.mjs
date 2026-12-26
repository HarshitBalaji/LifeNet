import {groups,hospitals} from './network.mjs'
import {defaults} from './config.mjs'
import {connect,rawState,control} from './data.mjs'
import {fillIcons,icon} from './icons.mjs'
import {initMap,drawMap,highlight} from './map.mjs'
import {$,makeMetrics,updateMetrics,updateTable,inspector,filters,hm,download} from './widgets.mjs'
import {showCompare} from './compare.mjs'
let sim, speed=1, playing=false, table='events', previous=0, fraction=0
let view='live'
const modal=$('modal')
const settings=[
  ['demand','Base demand',0,40,'req/h','Expected requests per hour across all five hospitals.'],
  ['supply','Bank replenishment',0,500,'units/day','Average daily release per bank.'],
  ['fleet','Fleet size',1,16,'bots','The backend sets the fixed fleet for this run.']
]
const inputs=[
  ['minDeadline','Min deadline (min)',1,240],['maxDeadline','Max deadline (min)',1,240],
  ['threshold','Rest threshold (CU)',1,1000],['rest','Rest duration (min)',1,180],
  ['kmh','Bot speed (km/h)',5,90],['perKm','Cost per km (CU)',1,20],
  ['local','Hospital cover (days)',0,10],['bank','Bank cover (days)',0,20],
  ['life','Shelf life (days)',1,42],['review','Policy interval (min)',30,1440],
  ['horizon','Arrival horizon (min)',1,43200],['fleet','Bots at reset',1,16],
  ['surgeStart','Surge starts (min)',0,43200],['surgeLength','Surge length (min)',1,43200],
  ['seed','Random seed',1,999999]
]
function syncControls(){
  for(const [key,,min,max,unit] of settings){
    const value=sim.config[key],el=$(key)
    if(el.matches(':active'))continue
    el.value=value;el.style.setProperty('--pct',(value-min)/(max-min)*100+'%')
    $(key+'Value').textContent=value+' '+(key==='fleet'&&value===1?'bot':unit)+(key==='fleet'?' · fixed':'')
    el.setAttribute('aria-valuetext',$(key+'Value').textContent)
  }
  $('footerSeed').textContent=`Seed ${sim.config.seed} · ${sim.config.mode==='V2'&&sim.config.adaptive?'Demand-aware':'Fixed'} positioning`
}

function initControls(){
  $('source').innerHTML=icon('flask',16)+(globalThis.lifeNetStandalone?'Offline simulation':'Connected backend')
  $('speed').innerHTML=[1,2,5,10,30].map(v=>`<button data-speed="${v}">${v}×</button>`).join('')
  $('speed').onclick=e=>{
    if(e.target.dataset.speed)control('speed',{speed:+e.target.dataset.speed})
  }
  $('sliders').innerHTML=settings.map(([key,label,min,max,unit,hint])=>`<div class="slider" title="${hint}"><div class="param"><label for="${key}">${label}</label><output id="${key}Value" for="${key}"></output></div><input id="${key}" type="range" min="${min}" max="${max}"><div class="rangeends"><span>${min}</span><span>${max}</span></div></div>`).join('')
  for(const [key,,,,unit] of settings){
    const el=$(key)
    if(key==='demand')el.step='0.5'
    el.disabled=key==='fleet'
    el.oninput=()=>{
      $(key+'Value').textContent=el.value+' '+unit
      el.style.setProperty('--pct',(el.value-el.min)/(el.max-el.min)*100+'%')
    }
    el.onchange=()=>control('settings',{config:{[key]:Number(el.value)}})
    if(key==='fleet')el.parentNode.title='The backend sets the fixed fleet for this run.'
  }
}
function updateButtons(){
  $('pause').innerHTML=playing?icon('pause')+'Pause':icon('play')+'Resume'
  $('status').textContent=playing?'Running':'Paused'
  $('status').classList.toggle('paused',!playing)
  for(const el of $('speed').children)el.setAttribute('aria-pressed',+el.dataset.speed===speed)
}
function update(){
  $('day').textContent='Day '+(Math.floor(sim.tick/1440)+1);$('time').textContent=hm(sim.tick)
  updateMetrics(sim);updateTable(table,sim);drawMap(sim,fraction)
}
function receive(next){
  const first=!sim
  if(first||next.tick!==sim.tick||!next.playing)fraction=0
  if(first||sim.run_id!==next.run_id){
    $('scenario').value=next.config.scenario;$('mode').value=next.config.mode;highlight()
    $('find').value=''
  }
  sim=next;speed=sim.speed||1;playing=sim.playing
  $('error').hidden=!sim.error
  if(sim.error)$('error').textContent=sim.error
  $('source').innerHTML=icon('flask',16)+(sim.engine==='n8n'?(sim.config.mode==='V2'?'n8n · Ollama':'n8n · Fixed rules'):sim.engine==='offline'?'Offline · Rules':'Local · Rules')
  $('runlabel').textContent=sim.config.mode+' · '+sim.config.scenario+' · '+(sim.config.scenario==='Quiet'?'No automatic arrivals':sim.config.scenario==='Happy'?'30% of base rate':'Seed '+sim.config.seed)+' · Minute '+sim.tick
  $('inject').disabled=sim.done||sim.tick>=sim.config.horizon
  $('pause').disabled=$('step').disabled=sim.done
  $('step').disabled=sim.busy||sim.done
  if(first)changeTable('events')
  syncControls();updateButtons();update()
  if(sim.done)$('status').textContent='Completed'
  else if(sim.busy&&sim.engine==='n8n')$('status').textContent='Running n8n'
}
function report(error){
  $('error').hidden=false
  $('error').textContent='Connection or command failed. '+error.message+' · Retrying state sync.'
}
function frame(t){
  const elapsed=previous?Math.min(.5,(t-previous)/1000):0
  previous=t
  if(sim&&view==='live'&&!modal.open&&!document.hidden){
    if(playing){
      fraction+=elapsed*speed
      fraction=Math.min(.999,fraction)
    }
    drawMap(sim,fraction)
  }
  requestAnimationFrame(frame)
}
function openModal(title,content){
  $('modalHeading').textContent=title;$('modalBody').innerHTML=content.replace(/\b1 units\b/g,'1 unit')
  modal.showModal();modal.scrollTop=0
}
function inspect(id){openModal('Agent inspector',inspector(sim,id))}
function assumptions(){
  openModal('Model assumptions',`<p>Set the synthetic starting conditions. Applying changes resets the clock and all results. Live demand and supply settings are retained. Fleet changes apply at reset only.</p>
    <form id="settings"><div class="fields">
    ${inputs.map(([key,label,min,max])=>`<label>${label}<input required type="number" step="1" min="${min}" max="${max}" id="cfg-${key}" value="${sim.config[key]}"></label>`).join('')}</div>
    <label class="check"><input type="checkbox" id="adaptive" ${sim.config.adaptive?'checked':''}>Demand-aware repositioning</label>
    <label class="check"><input type="checkbox" id="restock" ${sim.config.restock?'checked':''}>Restock hospitals with spare bots</label>
    <label class="check"><input type="checkbox" id="substitution" ${sim.config.substitution?'checked':''}>Allow synthetic group substitutions</label>
    <p class="note">Each order uses one bot. Bots finish their assigned work before resting. One missed deadline counts as one simulated death. All quantities and outcomes are synthetic.</p>
    <div class="actions"><button type="button" class="link" id="restore">Use defaults</button><button type="button" class="btn" id="cancel">Cancel</button><button class="btn primary">Apply & reset</button></div>
    </form>`)
  $('restore').onclick=()=>{
    for(const [k] of inputs)$('cfg-'+k).value=defaults[k]
    $('substitution').checked=false;$('adaptive').checked=defaults.adaptive;$('restock').checked=defaults.restock;$('cfg-maxDeadline').setCustomValidity('')
  }
  $('cancel').onclick=()=>modal.close()
  $('settings').oninput=()=>$('cfg-maxDeadline').setCustomValidity('')
  $('settings').onsubmit=e=>{
    e.preventDefault()
    const cfg={...sim.config,substitution:$('substitution').checked,adaptive:$('adaptive').checked,restock:$('restock').checked}
    for(const [k] of inputs)cfg[k]=+$('cfg-'+k).value
    if(cfg.maxDeadline<cfg.minDeadline){
      $('cfg-maxDeadline').setCustomValidity('Maximum must be at least the minimum deadline.')
      $('cfg-maxDeadline').reportValidity();return
    }
    control('reset',{config:cfg});modal.close()
  }
}

function guide(){
  openModal('Dashboard guide',`<div class="guide">
    <h3>${globalThis.lifeNetStandalone?'Offline simulation':'Connected backend'}</h3>
    <p>${globalThis.lifeNetStandalone?'A local rules engine runs in this tab. The simulation resets on reload. Export snapshots to keep your results. Connect the full application for n8n and Ollama.':'The server supplies the clock, agent positions and metrics. Commands are sent to the connected backend. Closing this page does not pause the server. One second at 1× targets one simulated minute. Model reviews can slow the clock.'}</p>
    <h3>Run a quiet shift</h3><p>Choose Quiet and V2, then New run and Resume. There are no patient arrivals. Two hospitals start below target. Watch bots consider staging after ten idle minutes and hospitals check their shelves every 10–20 minutes. Happy uses 30% of base demand. Disaster scenarios begin at minute 1,440 by default.</p>
    <h3>Agent decisions</h3><p>In n8n mode each V2 agent periodically reviews its own observation with Ollama. A short wait during reviews is expected. The clock advances only on a completed batch. Local mode uses explicit rules. V0 is centralized and V1 uses fixed agent policies. All estimates reset on a new run.</p>
    <h3>Explore the network</h3><p>Blue crosses are hospitals, red drops are blood banks and purple robots are delivery bots. Resting robots turn gray. Select an agent to inspect a snapshot or zoom in and drag the map.</p>
    <h3>Compare and export</h3><p>Download a JSON snapshot from the activity log. Compare runs accepts snapshots from either backend and exports the difference as CSV.</p>
    <h3>Synthetic data only</h3><p>Each missed deadline counts as a simulated death. All locations, orders and outcomes are fictional. No clinical use.</p></div>`)
}
function changeTable(t){
  table=t
  document.querySelectorAll('[data-table]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.table===table))
  $('filter').innerHTML=filters[t].map(x=>'<option>'+x+'</option>').join('')
  $('activity').parentNode.scrollTop=0
  updateTable(table,sim)
}
function show(next){
  view=next
  $('live').hidden=next!=='live';$('compare').hidden=next!=='compare'
  $(next+'Tab').setAttribute('aria-current','page')
  $(next==='live'?'compareTab':'liveTab').removeAttribute('aria-current')
  if(next==='compare')showCompare()
  else if(sim)update()
}

fillIcons();makeMetrics();initMap(inspect);initControls()
$('pause').onclick=()=>control(playing?'pause':'start')
$('reset').onclick=()=>{fraction=0;control('reset')}
$('step').onclick=()=>{fraction=0;control('step')}
$('advanced').onclick=assumptions
$('help').onclick=$('speedInfo').onclick=guide
$('close').onclick=()=>modal.close()
modal.onclick=e=>{
  const r=modal.getBoundingClientRect()
  if(e.target===modal&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))modal.close()
}
$('logtabs').onclick=e=>{if(e.target.dataset.table)changeTable(e.target.dataset.table)}
$('filter').onchange=()=>updateTable(table,sim)
$('find').oninput=()=>updateTable(table,sim)
$('clearRoute').onclick=()=>highlight()
$('inject').onclick=()=>{
  openModal('Add a synthetic request',`<p>This adds one patient order to the current run. If paused, press Step to process it. Manual orders change the trace for comparisons.</p>
    <form id="orderForm"><div class="fields">
    <label>Hospital<select id="orderDest">${hospitals.map(x=>'<option value="'+x.id+'">'+x.name+'</option>').join('')}</select></label>
    <label>Group<select id="orderG">${groups.map((x,i)=>'<option value="'+i+'" '+(i===2?'selected':'')+'>'+x+'</option>').join('')}</select></label>
    <label>Units<input required id="orderUnits" type="number" min="1" max="8" value="5"></label>
    <label>Deadline in minutes<input required id="orderTime" type="number" min="1" max="240" value="60"></label>
    </div><div class="actions"><button type="submit" class="btn primary">Add to run</button></div></form>`)
  $('orderForm').onsubmit=e=>{
    e.preventDefault()
    control('inject',{dest:$('orderDest').value,g:+$('orderG').value,units:+$('orderUnits').value,minutes:+$('orderTime').value})
    modal.close()
  }
}
$('runbar').onsubmit=e=>{
  e.preventDefault()
  control('reset',{config:{...sim.config,mode:$('mode').value,scenario:$('scenario').value}})
}
$('activity').onclick=e=>{
  const who=e.target.closest('[data-agent]')
  if(who)return inspect(who.dataset.agent)
  const id=e.target.closest('[data-request]')?.dataset.request
  if(!id)return
  const r=sim.requests.find(x=>x.id===id)
  if(!r)return
  highlight(r)
  openModal('Request '+r.id,`<h3>${r.refill?'Inventory restock':'Patient order'} · ${r.state}</h3>
    <p>${r.dest} · ${r.units} units · Opened at ${r.opened} · Due at ${r.deadline}</p>
    <p>${r.route?.join(' → ')||'No external contract'} ${r.bot?'· '+r.bot+' · ETA '+r.eta:''}</p>
    <h3>Recent negotiation and delivery</h3><div class="trace">${r.trace.map(([t,a,k,d])=>`<p><b>${t} · ${a} </b> ${d}</p>`).join('')}</div>
    <p class="note">Close this window to see the route on the map. ${globalThis.lifeNetStandalone?'':'The full message history is in the run events API.'}</p>`)
}

$('export').onclick=()=>download('lifeflow-tick-'+sim.tick+'.json',JSON.stringify(rawState(),null,2),'application/json')
$('liveTab').onclick=()=>show('live');$('compareTab').onclick=()=>show('compare')
document.addEventListener('visibilitychange',()=>previous=0)
requestAnimationFrame(frame)

$('live').inert=true
connect(next=>{receive(next);$('live').inert=false},report).catch(report)
