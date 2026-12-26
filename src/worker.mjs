// One request per line. Supports the offline reference engine and local control validation.
import {createInterface} from 'node:readline'
import {run} from './core.mjs'
for await(const line of createInterface({input:process.stdin})){
  try{console.log(JSON.stringify(run(JSON.parse(line))))}
  catch(e){console.log(JSON.stringify({error:e.message}))}
}
