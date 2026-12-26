import {$,kpis,display,download} from './widgets.mjs'
import {icon} from './icons.mjs'
import {rawState} from './data.mjs'
const metrics=[...kpis,['generated','Requests generated',''],['fulfilled','Fulfilled requests',''],['deliveries','Patient deliveries',''],['rests','Rest periods',''],['moves','Repositioning trips',''],['restocks','Successful restocks',''],['stockouts','Initial shortages',''],['empty_km','Empty distance','km'],['messages','Protocol messages',''],['waste','Expired units','units']]
const sides=['A','B'], states={}
function set(side,s){
  if(s?.metrics)for(const key of ['restocks','stockouts','empty_km','messages','waste'])s.metrics[key]??=null
  if(!Number.isInteger(s?.tick)||!s.config||!metrics.every(([k])=>Number.isFinite(s.metrics?.[k])||(['time','restocks','stockouts','empty_km','messages','waste'].includes(k)&&s.metrics?.[k]===null)))throw Error('Choose a snapshot with valid metrics.')
  states[side]=s
  $('desc'+side).textContent=[s.config.mode,s.config.scenario,'Minute '+s.tick,'Seed '+s.config.seed,s.config.demand+' requests/h',s.config.supply+' units/bank/day',s.config.fleet+' bots'].join(' · ')
  $('importError').textContent=''
  if(states.A&&states.B)render()
}
function render(){
  const {A,B}=states, rows=[]
  const warning=A.tick!==B.tick||['seed','scenario','demand','supply','fleet','local','bank','horizon','minDeadline','maxDeadline','threshold','rest','kmh','perKm','life','restock','substitution','surgeStart','surgeLength'].some(k=>A.config[k]!==B.config[k])
  for(const [k,label,units] of metrics){
    const a=A.metrics[k],b=B.metrics[k],d=a===null||b===null?null:+(b-a).toFixed(k==='time'?1:0)
    rows.push([label,units,a,b,d,k])
  }
  $('results').innerHTML=`<div class="tabtitle"><h2>Simulation results</h2><button id="csv" class="btn small">${icon('download',16)}Export CSV</button></div>
    <div class="scroll"><table><thead><tr><th>Metric</th><th>Run A</th><th>Run B</th><th>Change (B − A)</th></tr></thead><tbody>
    ${rows.map(([label,unit,a,b,d,k])=>`<tr><td>${label}</td>${[a,b].map(n=>'<td>'+display(k,n)+(n===null?'':' '+unit)+'</td>').join('')}<td><span class="tag ${d&&['time','unmet','cost','deaths'].includes(k)?d>0?'negative':'positive':''}">${d>0?'+':''}${display(k,d)}</span></td></tr>`).join('')}
    </tbody></table></div><p class="note">${warning?'The times or scenario settings differ. Check the inputs before comparing results.':'For a fair comparison, use the same demand trace, time horizon and starting stock.'} Changes are calculated from the two snapshots.</p>`
  $('csv').onclick=()=>download('lifeflow-comparison.csv',[['Metric','Unit','Run A','Run B','Change B minus A'],...rows.map(r=>r.slice(0,5))].map(r=>r.join(',')).join('\r\n'),'text/csv')
}
export async function showCompare(){
  if($('compare').children.length)return
  $('compare').innerHTML=`<h1>Compare runs</h1><p class="sub">The examples are paired seven-day local runs with seed 31, V0 and V2. Load one exported JSON file from each system to compare your own runs.</p>
    <div class="pair">${sides.map(x=>`<section class="panel"><div class="tabtitle"><h2>Run ${x}</h2><button class="link" id="use${x}">Use current state</button></div>
    <p class="sub" id="desc${x}"></p><input type="file" id="file${x}" accept=".json,application/json" aria-label="Run ${x} JSON snapshot"></section>`).join('')}</div>
    <p id="importError" role="alert"></p><section class="panel results" id="results"></section>`
  try{
    await Promise.all(sides.map(async(x,i)=>{
      const sample=await fetch('./sample/'+(i?'second-run':'state')+'.json').then(r=>r.json())
      if(!states[x])set(x,sample)
    }))
  }catch(e){$('importError').textContent=e.message}
  for(const x of sides){
    $('use'+x).onclick=()=>{try{set(x,rawState())}catch(e){$('importError').textContent=e.message}}
    $('file'+x).onchange=async e=>{
      const file=e.target.files[0];if(!file)return
      try{set(x,JSON.parse(await file.text()))}catch(err){$('importError').textContent=err.message}
      e.target.value=''
    }
  }
}
