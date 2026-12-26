import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const {build}=createRequire(import.meta.url)('esbuild')
const file=(path,enc='utf8')=>readFileSync('dashboard/'+path,enc)
const script=await build({
  stdin:{contents:"import './src/standalone.mjs';import './dashboard/app.mjs'",resolveDir:process.cwd()},
  bundle:true,write:false,format:'iife',target:'es2022',minify:true
})
const js=script.outputFiles[0].text.replaceAll('</script','<\\/script')
const css=file('app.css').replace('Inter.woff2','data:font/woff2;base64,'+file('Inter.woff2','base64'))
const html=file('index.html').replace(/<link rel="preload".*?>/,'')
  .replaceAll('logo.svg','data:image/svg+xml;base64,'+file('logo.svg','base64'))
  .replace('<link rel="stylesheet" href="app.css">',()=>'<style>'+css+'</style>\n<!--\n'+file('Inter-LICENSE.txt')+'\n-->')
  .replace('<script type="module" src="app.mjs"></script>',()=>'<script>'+js+'</script>')
  .replace('LifeFlow · Network simulation','LifeFlow · Offline lab')
writeFileSync('LifeNet-Dashboard.html',html)
