
const fs=require('fs'),path=require('path');
// Racine du projet = dossier parent de tests/ : fonctionne sur Linux comme sur Windows, sans chemin en dur.
const SITE=path.resolve(__dirname,'..');
global.window=global;global.self=global;
global.document={createElement:()=>({style:{},classList:{add(){},remove(){}},setAttribute(){},appendChild(){}}),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},body:{appendChild(){},classList:{add(){},remove(){}}}};
global.location={href:'http://localhost/',search:'',hash:'',reload(){}};global.navigator={userAgent:'node',language:'fr'};
const store={};global.localStorage={getItem:k=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}};
global.fetch=async(url)=>{const u=String(url).split('?')[0];const p=path.join(SITE,u);const txt=fs.readFileSync(p,'utf8');return{ok:true,status:200,json:async()=>JSON.parse(txt),text:async()=>txt}};
for(const f of ['js/lib.js','js/card-types.js','js/state.js','js/rules.js','tests/harness.js']) new Function(fs.readFileSync(path.join(SITE,f),'utf8')).call(global);
const DBF=JSON.parse(fs.readFileSync(path.join(SITE,'tests/db-forge.json'),'utf8'));
const DBS=JSON.parse(fs.readFileSync(path.join(SITE,'tests/db-site.json'),'utf8'));
const DB=Object.assign({},DBF); const have=new Set(Object.values(DB).map(v=>v.name));
for(const k of Object.keys(DBS)){ const v=DBS[k]; if(!have.has(v.name)){ DB['site_'+k]=v; } }
const by={}; for(const k of Object.keys(DB)){ by[DB[k].name]=k; const f=DB[k].name.split(' // ')[0]; if(!by[f]) by[f]=k; }
const decks=JSON.parse(fs.readFileSync(path.join(SITE,'tests/decks-site.json'),'utf8'));
const isC=(d)=>/Creature/.test(d.type||''); const isL=(d)=>/Land/.test(d.type||'');
const mk=(d)=>({cards:d.cards.map(c=>({key:by[c.name]||by[c.name.split(' // ')[0]],n:c.n,cmd:!!c.cmd})).filter(x=>x.key)});
function play(da,db_,turns){
  const T0=Date.now(), MAXMS=(+process.env.SELFPLAY_MAXMS)||20000; // garde-fou : une partie ne doit jamais bloquer un test non surveillé
  const s=MT.State.create(); MT.State.addPlayer(s,'A','Micka'); MT.State.addPlayer(s,'B','Bob');
  s.db=Object.assign({},DB); s.players.A.deck=mk(da); s.players.B.deck=mk(db_);
  MT.State.apply(s,'A',{type:'start'},'A');
  MT.Rules.action(s,'A',{type:'keep'}); MT.Rules.action(s,'B',{type:'keep'});
  const errs=[], manual=new Set(); let acts=0, casts=0, lastCast=null;
  let curStep='', done=new Set(); let stuck=0, lastSig='';
  let sameQ=0, qSig='', stall=null; // détecte une question qui revient à l'identique sans rien changer
  for(let i=0;i<6000;i++){
    if(s.phase!=='game'||!s.turn||s.turn.n>turns||s.players.A.lost||s.players.B.lost) break; // le moteur marque la défaite (p.lost) sans finir la partie
    if(Date.now()-T0>MAXMS){ return {errs,manual:[...manual],acts,casts,turn:s.turn?s.turn.n:null,phase:s.phase,timeout:true,bf:{A:s.players.A.zones.battlefield.length,B:s.players.B.zones.battlefield.length},life:{A:s.players.A.life,B:s.players.B.life}}; }
    const st=s.turn.n+':'+s.turn.step;
    if(st!==curStep){ curStep=st; done=new Set(); }
    if((s.choices||[]).length){
      const c0=(s.choices||[])[0]; const sig=String(c0.cid)+'|'+String(c0.q||c0.why||c0.kind)+'|'+s.players.A.life+'/'+s.players.B.life;
      if(sig===qSig){ if(++sameQ>400){ stall={q:String(c0.q||c0.why||c0.kind).slice(0,140),turn:s.turn?s.turn.n:null}; break; } }
      else { qSig=sig; sameQ=0; }
      try{ H.answer(s); }catch(e){ errs.push({at:st,err:e.message}); } continue;
    }
    const pid=(s.prio&&s.prio.pid)||s.turn.pid;
    const step=s.turn.step, me=s.players[pid], hand=me.zones.hand||[];
    try{
      let acted=false;
      if(s.turn.pid===pid && (step==='main1'||step==='main2')){
        const cards=hand.map(id=>({id,d:s.db[s.cards[id].key]||{}}));
        const cmdIds=(me.zones.command||[]);
        for(const id of cmdIds){ if(!done.has('C'+id)){ done.add('C'+id); try{ MT.Rules.action(s,pid,{type:'cast',id},'A'); }catch(e){ errs.push({at:st,card:(s.db[s.cards[id].key]||{}).name,err:e.message}); } } }
        const land=cards.find(x=>isL(x.d)&&!done.has('L'+x.id));
        if(land && !done.has('LAND')){ done.add('LAND'); done.add('L'+land.id); const nm=land.d.name; lastCast=nm;
          const n0=me.zones.hand.length; MT.Rules.action(s,pid,{type:'cast',id:land.id},'A'); if(me.zones.hand.length!==n0){ acted=true; casts++; } }
        if(!acted){
          const sp=cards.filter(x=>!isL(x.d)&&!done.has(x.id)).sort((a,b)=>(a.d.cmc||0)-(b.d.cmc||0));
          let cnt=0;
          for(const x of sp){ if(cnt>=3) break; done.add(x.id); const n0=me.zones.hand.length; lastCast=x.d.name;
            try{ MT.Rules.action(s,pid,{type:'cast',id:x.id},'A'); }catch(e){ errs.push({at:st,card:x.d.name,err:e.message}); }
            if(me.zones.hand.length!==n0){ acted=true; casts++; cnt++; } }
        }
      } else if(step==='attackers' && s.turn.pid===pid && s.combat && !s.combat.declared){
        // Le moteur n'accepte les attaques qu'à l'étape « attackers », puis attend confirmAttack (sinon la partie reste bloquée là).
        const opp=pid==='A'?'B':'A';
        for(const id of me.zones.battlefield){ if(!MT.Rules.canAttack(s,s.cards[id])) continue;
          try{ MT.Rules.action(s,pid,{type:'attack',id,def:opp},'A'); }catch(e){ errs.push({at:st,card:(s.db[s.cards[id].key]||{}).name,err:e.message}); } }
        MT.Rules.action(s,pid,{type:'confirmAttack'},'A');
        // Déclaration refusée (goad, « doit attaquer », coût d'attaque…) : on n'attaque pas, comme le bouton « Passer le tour ».
        if(s.combat && !s.combat.declared){ s.combat.attackers={}; s.combat.pw={}; MT.Rules.action(s,pid,{type:'confirmAttack',manual:true},'A'); }
        acted=true;
      } else if(step==='blockers' && s.combat && (s.combat.pending||[]).length){
        MT.Rules.action(s,s.combat.pending[0],{type:'confirmBlock'},'A'); acted=true; // défenseur : pas de bloqueurs
      }
      if(!acted) MT.Rules.action(s,pid,{type:'pass'},'A');
    }catch(e){ errs.push({at:st,card:lastCast,err:e.message}); }
    acts++;
    for(const e of (s.log||[])){ if(/✋/.test(e.t||'')) manual.add(String(e.t).slice(0,150)); }
    const sig=st+'|'+((s.stack||[]).length)+'|'+me.zones.hand.length+'|'+s.players[s.turn.pid].zones.battlefield.length;
    if(sig===lastSig){ if(++stuck>80){ try{ MT.Rules.action(s,(s.prio&&s.prio.pid)||s.turn.pid,{type:'pass'},'A'); }catch(e){} stuck=0; } } else { stuck=0; lastSig=sig; }
  }
  const winner=s.players.B.lost&&!s.players.A.lost?'A':s.players.A.lost&&!s.players.B.lost?'B':null;
  const lostWhy={A:!!(s.players.A.lost),B:!!(s.players.B.lost)}, poison={A:s.players.A.poison||0,B:s.players.B.poison||0};
  const choicesLeft=(s.choices||[]).map(c=>String((c&&(c.q||c.why))||'').slice(0,90));
  const tail=(s.log||[]).slice(-6).map(e=>String((e&&(e.msg||e.t))||'').slice(0,90));
  return {stall,lostWhy,poison,choicesLeft,tail,errs,manual:[...manual],acts,casts,turn:s.turn?s.turn.n:null,phase:s.phase,winner,
    bf:{A:s.players.A.zones.battlefield.length,B:s.players.B.zones.battlefield.length},
    life:{A:s.players.A.life,B:s.players.B.life}, poison:{A:s.players.A.poison,B:s.players.B.poison}};
}
// Ligne de commande : node tests/selfplay.js [deck A] [deck B] [tours]
//   sans argument      -> les 25 decks s'affrontent en gauntlet (deck i contre deck i+1)
//   un deck            -> ce deck contre le suivant de la liste
//   deux decks         -> ce duel uniquement
const ARGS=process.argv.slice(2);
const findDeck=(q)=>{ const s0=String(q).toLowerCase(); return decks.find(d=>String(d.name).toLowerCase()===s0) || decks.find(d=>String(d.name).toLowerCase().startsWith(s0)) || decks.find(d=>String(d.name).toLowerCase().includes(s0)); };
const TURNS=+(((ARGS.find(a=>/^\d+$/.test(a)))||22));
const ALL=ARGS.includes('--all'); const QUIET=ARGS.includes('--quiet'); // --quiet : seulement le bilan et les anomalies // toutes les paires (n(n-1)/2 duels), pas le tournoi circulaire
let PAIRS;
if(ALL){
  PAIRS=[]; for(let i=0;i<decks.length;i++) for(let j=i+1;j<decks.length;j++) PAIRS.push([decks[i],decks[j]]);
  console.log('Toutes les paires : '+PAIRS.length+' duels sur '+decks.length+' decks (tours max '+TURNS+')');
}else if(ARGS.length && findDeck(ARGS[0])){
  const a=findDeck(ARGS[0]);
  const b2=ARGS[1]?findDeck(ARGS[1]):null;
  if(ARGS[1] && !b2){ console.log('Deck introuvable : '+ARGS[1]); console.log('Decks : '+decks.map(d=>d.name).join(' | ')); process.exit(1); }
  const b=b2||decks[(decks.indexOf(a)+1)%decks.length];
  PAIRS=[[a,b]];
  console.log('Duel : '+a.name+' vs '+b.name+' (tours max '+TURNS+')');
}else if(ARGS.length){ console.log('Deck introuvable : '+ARGS[0]); console.log('Decks : '+decks.map(d=>d.name).join(' | ')); process.exit(1); }
else PAIRS=decks.map((a,i)=>[a,decks[(i+1)%decks.length]]);
const out=[]; const T00=Date.now();
for(const [a,b] of PAIRS){
  if(ALL && out.length && out.length%100===0) console.log('  … '+out.length+'/'+PAIRS.length+' duels ('+Math.round((Date.now()-T00)/1000)+' s)');
  let r; try{ r=play(a,b,TURNS); }catch(e){ r={errs:[{err:'CRASH: '+e.message}],manual:[],casts:0}; }
  out.push({deck:a.name,author:a.author,vs:b.name,...r});
  if(!QUIET) console.log((r.errs.length?'ERR ':'ok  ')+a.name.slice(0,38)+' | sorts:'+r.casts+' tours:'+r.turn+' | erreurs:'+r.errs.length+' | ✋:'+(r.manual||[]).length+' | '+(r.life?('PV A/B '+r.life.A+'/'+r.life.B):'CRASH')+' | gagnant: '+(r.winner?(r.winner==='A'?a.name:b.name).slice(0,24):'aucun')+(r.errs[0]?(' | 1re: '+String(r.errs[0].err).slice(0,90)):''));
}
fs.writeFileSync(path.join(SITE,'tests/selfplay-resultat.json'), JSON.stringify(out,null,1));
const errsN=out.reduce((n,x)=>n+x.errs.length,0);
const manuals=[...new Set(out.flatMap(x=>x.manual||[]))];
const nul=out.filter(x=>!x.winner&&!x.timeout&&x.lostWhy&&x.lostWhy.A&&x.lostWhy.B); // défaite simultanée = match nul en duel
const to=out.filter(x=>x.timeout), early=out.filter(x=>!x.winner&&!x.timeout&&!(x.turn>=TURNS)&&!nul.includes(x)), limit=out.filter(x=>!x.winner&&!x.timeout&&x.turn>=TURNS);
const won=out.filter(x=>x.winner);
const dur=Math.round((Date.now()-T00)/1000);
console.log('--- bilan : '+out.length+' parties | '+won.length+' avec vainqueur | '+limit.length+' a la limite de '+TURNS+' tours | '+early.length+' fin prématurée | '+nul.length+' match nul | '+out.filter(y=>y.stall).length+' en boucle | '+to.length+' au garde-fou (timeout) | '+errsN+' erreurs | '+manuals.length+' ✋ distincts | '+dur+' s');
for(const x of out.filter(y=>y.stall)) console.log('--- ⚠ boucle : '+x.deck+' vs '+x.vs+' (tour '+(x.stall.turn||x.turn)+') question figée : « '+x.stall.q+' »');
for(const x of early){ console.log('--- ⚠ fin prématurée : '+x.deck+' vs '+x.vs+' (tour '+x.turn+', PV '+x.life.A+'/'+x.life.B+', poison '+JSON.stringify(x.poison)+', perdus '+JSON.stringify(x.lostWhy)+(x.choicesLeft.length?' | questions en attente '+JSON.stringify(x.choicesLeft):'')+')');
  for(const t of x.tail||[]) console.log('      · '+t); }
for(const x of nul) console.log('--- (nul) '+x.deck+' vs '+x.vs+' (tour '+x.turn+', PV '+x.life.A+'/'+x.life.B+')');
for(const x of limit.slice(0,12)) console.log('--- (limite) '+x.deck+' vs '+x.vs);
for(const m of manuals) console.log('--- ✋ '+String(m).slice(0,150));
