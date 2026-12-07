
const fs=require('fs'),path=require('path');const SITE='/root/mtg-table';
global.window=global;global.self=global;
global.document={createElement:()=>({style:{},classList:{add(){},remove(){}},setAttribute(){},appendChild(){}}),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},body:{appendChild(){},classList:{add(){},remove(){}}}};
global.location={href:'http://localhost/',search:'',hash:'',reload(){}};global.navigator={userAgent:'node',language:'fr'};
const store={};global.localStorage={getItem:k=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}};
global.fetch=async(url)=>{const u=String(url).split('?')[0];const p=path.join(SITE,u);const txt=fs.readFileSync(p,'utf8');return{ok:true,status:200,json:async()=>JSON.parse(txt),text:async()=>txt}};
for(const f of ['js/lib.js','js/card-types.js','js/state.js','js/rules.js','tests/harness.js']) new Function(fs.readFileSync(path.join(SITE,f),'utf8')).call(global);
const DBF=JSON.parse(fs.readFileSync(path.join(SITE,'tests/db-forge.json'),'utf8'));
const DBS=JSON.parse(fs.readFileSync(path.join(SITE,'tests/db-site.json'),'utf8'));
const DB=Object.assign({},DBF); const have=new Set(Object.values(DB).map(v=>v.name));
for(const k of Object.keys(DBS)){ if(!have.has(DBS[k].name)) DB['site_'+k]=DBS[k]; }
const decks=JSON.parse(fs.readFileSync(path.join(SITE,'tests/decks-site.json'),'utf8'));
const by={}; for(const k of Object.keys(DB)){ const n=DB[k].name; if(!by[n]) by[n]=k; const f=n.split(' // ')[0]; if(!by[f]) by[f]=k; }
// cartes à tester : union des decks, hors terrains
const keys=new Map();
for(const d of decks) for(const c of d.cards){ const k=by[c.name]||by[c.name.split(' // ')[0]]; if(k && !/Land/.test(DB[k].type||'')) keys.set(k,DB[k].name); }
const isC=(d)=>/Creature/.test(d.type||'');
const res=[];
for(const [k,nm] of keys){
  const d=DB[k];
  const out={name:nm,key:k,err:null,manual:null,did:false,log:[]};
  try{
    const s=MT.State.create(); MT.State.addPlayer(s,'A','Micka'); MT.State.addPlayer(s,'B','Bob');
    s.db=DB; s.phase='game'; s.startLife=20;
    for(const p of Object.values(s.players)){ p.life=20; p.deck={cards:[]}; }
    s.turn={pid:'A',n:3,step:'main1'}; s.prio={pid:'A',passed:[]};
    s.players.A.pool={W:12,U:12,B:12,R:12,G:12,C:12};
    const tgtA=H.add(s,'A','Grizzly Bears','battlefield');
    H.add(s,'B','Grizzly Bears','battlefield'); H.add(s,'B','Grizzly Bears','battlefield');
    H.add(s,'B','Lightning Greaves','battlefield'); H.add(s,'B','All That Glitters','battlefield');
    const id=H.add(s,'A',k,'hand');
    const before={bf:s.players.A.zones.battlefield.length,bfB:s.players.B.zones.battlefield.length,lifeB:s.players.B.life,lifeA:s.players.A.life,gyA:s.players.A.zones.graveyard.length,gyB:s.players.B.zones.graveyard.length,ex:s.players.A.zones.exile.length,hand:s.players.A.zones.hand.length};
    MT.Rules.action(s,'A',{type:'cast',id,free:true},'A');
    for(let i=0;i<40;i++){
      const ch=(s.choices||[])[0];
      if(ch){ try{ H.answer(s); }catch(e){ out.err=out.err||('choix: '+e.message); break; } continue; }
      const it=(s.stack||[])[0];
      if(it && !(it.targets||[]).length){
        const cands=[]; 
        if(it.trig) { cands.push({id:tgtA}); s.players.B.zones.battlefield.forEach(x=>cands.push({id:x})); }
        else { s.players.B.zones.battlefield.forEach(x=>cands.push({id:x})); cands.push({id:tgtA}); cands.push({pid:'B'}); }
        try{ MT.Rules.action(s,'A',{type:'setTargets',sid:it.sid,targets:cands.slice(0,3)},'A'); }catch(e){ out.err=out.err||('cible: '+e.message); }
        continue;
      }
      if(!(s.stack||[]).length) break;
      try{ MT.Rules.action(s,(s.prio&&s.prio.pid)||'A',{type:'pass'},'A'); }catch(e){ out.err=out.err||('résolution: '+e.message); break; }
    }
    const after={bf:s.players.A.zones.battlefield.length,bfB:s.players.B.zones.battlefield.length,lifeB:s.players.B.life,lifeA:s.players.A.life,gyA:s.players.A.zones.graveyard.length,gyB:s.players.B.zones.graveyard.length,ex:s.players.A.zones.exile.length,hand:s.players.A.zones.hand.length};
    out.did=JSON.stringify(before)!==JSON.stringify(after);
    const logs=(s.log||[]).filter(e=>/✋/.test(e.t||'')); if(logs.length) out.manual=String(logs[0].t).slice(0,160);
    out.log=(s.log||[]).slice(-4).map(e=>String(e.t).slice(0,90));
  }catch(e){ out.err=(out.err||'')+' | '+e.message; }
  res.push(out);
}
fs.writeFileSync(path.join(SITE,'tests/cartes-test.json'), JSON.stringify(res,null,1));
const errs=res.filter(x=>x.err), mans=res.filter(x=>x.manual), nop=res.filter(x=>!x.did);
console.log('cartes testées:',res.length,'| exceptions:',errs.length,'| ✋:',mans.length,'| aucun effet visible:',nop.length);
for(const x of errs.slice(0,12)) console.log('  EXC',x.name.slice(0,40),'→',String(x.err).slice(0,110));
for(const x of mans.slice(0,12)) console.log('  MAIN',x.name.slice(0,40),'→',String(x.manual).slice(0,110));
