// Optional self-contained reference demo only. The live dashboard never imports this module.
import {run} from './core.mjs'
import a from '../dashboard/sample/state.json'
import b from '../dashboard/sample/second-run.json'
let nextId=1
let state=run({command:{action:'reset',id:'offline-1',config:{}}})
function apply(command){
  if(command.action==='reset'){
    command.config={...state.world.config,...command.config}
    command.id='offline-'+(++nextId)
  }
  if(command.action==='step'){
    apply({action:'pause'})
    command={action:'advance',count:1}
  }
  state=run({world:state.world,command})
}
setInterval(()=>{if(state.world.playing)apply({action:'advance',count:state.world.speed})},1000)
globalThis.lifeNetStandalone=true
globalThis.fetch=async (url,options={})=>{
  if(url==='./sample/state.json')return Response.json(a)
  if(url==='./sample/second-run.json')return Response.json(b)
  try{
    if(url==='/api/control')apply(JSON.parse(options.body))
    else if(url!=='/api/state')throw Error('Offline resource unavailable')
    return Response.json({...state.view,engine:'offline'})
  }catch(error){return Response.json({detail:error.message},{status:422})}
}
