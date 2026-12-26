import * as fs from 'node:fs';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
fs.mkdirSync('web',{recursive:true});
const version = fs.readFileSync('VERSION','utf8').trim();
const html = fs.readFileSync('../transfer/index.html','utf8')
 .replace("https://cdn.jsdelivr.net;", ";")
 .replace(/  <script defer .*?<\/script>/g,'')
 .replace(/<script type="module".*?<\/script>/,
  '<link rel="stylesheet" href="desktop.css"><script defer src="supabase.js"></script><script defer src="fflate.js"></script><script defer src="app.js"></script>')
 .replace('</main>', '<div class="foot"><small>ZSend · v'+version+'</small><button class="plain" id="expand"></button></div></main>');
fs.writeFileSync('web/index.html',html);
for(const f of ['style.css','mark.svg','grain.svg','inbox.svg','folder.svg','sky.svg']) fs.copyFileSync('../transfer/'+f,'web/'+f);
fs.copyFileSync('desktop.css','web/desktop.css');
fs.copyFileSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js','web/supabase.js');
fs.copyFileSync('node_modules/fflate/umd/index.js','web/fflate.js');
fs.writeFileSync('web/LICENSES.txt',['fflate','@supabase/supabase-js'].map(n=>fs.readFileSync('node_modules/'+n+'/LICENSE','utf8')).join('\n'));
await build({absWorkingDir:process.cwd(),entryPoints:['shell.js'],bundle:true,outfile:'web/app.js',format:'iife',target:'safari16'});
