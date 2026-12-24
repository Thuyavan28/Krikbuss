import {execFileSync} from 'node:child_process'
import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:1024*1024*16})
const files=git('ls-files','-z').split('\0').filter(Boolean)
const code=files.filter(f=>/^(frontend\/src|backend\/src|shared)\/.*\.tsx?$/.test(f))
const read=f=>readFileSync(f,'utf8')
test('private environments and dependency trees stay outside version control',()=>{
 const paths=git('log','--all','--format=','--name-only').split(/\r?\n/).concat(files)
 assert.equal(paths.filter(f=>/(^|\/)(\.env($|\.(?!example$))|node_modules\/|\.vercel\/)/.test(f)).length,0)
})
test('browser code and its generated bundle contain no private backend credentials',()=>{
 const secrets=['MONGODB_URI','REDIS_URL','JWT_SECRET','VAPID_PRIVATE_KEY','GEMINI_API_KEY','GEMINI_API_KEY_FALLBACK','ADMIN_PASSWORD']
 const values=existsSync('backend/.env')?read('backend/.env').split(/\r?\n/).filter(l=>secrets.includes(l.split('=')[0])).map(l=>l.slice(l.indexOf('=')+1).trim().replace(/^['"]|['"]$/g,'')).filter(v=>v.length>=8):[]
 const assets=existsSync('frontend/dist/assets')?readdirSync('frontend/dist/assets').filter(f=>f.endsWith('.js')).map(f=>'frontend/dist/assets/'+f):[]
 for(const f of [...code.filter(f=>!f.startsWith('backend/')),...assets]){
  const src=read(f)
  assert(![...secrets,...values].some(v=>src.includes(v)),f)
  if(f.startsWith('frontend/src/')&&!f.includes('/config/'))assert(!/https?:\/\/(localhost|127\.0\.0\.1)/.test(src),f)
 }
})
test('relative source imports resolve without cycles',()=>{
 const done=new Set(),active=new Set()
 function visit(file){
   if(done.has(file))return
   assert(!active.has(file),'Dependency cycle in '+file)
   active.add(file)
   const source=read(file)
   for(const [,spec] of source.matchAll(/(?:from\s*|import\s*(?:\(\s*)?)['"](\.{1,2}\/[^'"]+)['"]/g)){
    const dest=resolve(dirname(file),spec)
    const found=[dest,dest+'.ts',dest+'.tsx'].find(x=>existsSync(x))
    assert(found,'Missing import '+spec+' in '+file)
    if(/\.tsx?$/.test(found))visit(found)
   }
   active.delete(file);done.add(file)
 }
 code.forEach(f=>visit(resolve(f)))
})
test('static install assets and manifest icons exist',()=>{
 for(const file of ['frontend/public/sw.js','frontend/public/manifest.webmanifest','frontend/index.html']){
  for(const [,path] of read(file).matchAll(/['"](\/[^'"]+\.(?:webp|js|png|svg|webmanifest))['"]/g)){
    assert(existsSync(join('frontend/public',path)),path)
  }
 }
})
