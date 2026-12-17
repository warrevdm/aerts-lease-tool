import {planSync,applySync} from './sync.js';
import {seed} from './demo.js';
import {creditState} from './credit.js';
import {titleOf} from './engine.js';

const labels={name:'Naam',email:'E-mail',phone:'Telefoon',company:'Werkgever',service:'Servicemail',marketing:'Marketing'};
const changes={new:'Nieuw',update:'Bijwerken',same:'Ongewijzigd',conflict:'Controleren'};
const sample=day=>{
  const rows=seed(day).customers.map(({id,name,email,company,service,marketing})=>({id,name,email,company,service,marketing}));
  rows.push({id:'T-DEMO-851',name:'Lou De Vries',company:'Voorbeeldbedrijf',email:'lou@example.com'});
  return {customers:rows,pages:1,scanned:rows.length};
};
export function createTilroy(ui){
  const {h,I,fmt,euros,button,tag,stats,table,tr,toolbar,sel,searchbox,empty,avatar,summary,expl,facts,modal,form,download}=ui;
  let page=0,preview=null,visible=[];
  const pageSize=50;
  function rollup(data){
    const map=new Map(data.customers.map(u=>[u.id,{u,ds:[],credited:0,toBook:0,inTransit:0}]));
    for(const d of data.cases){
      const a=map.get(d.customerId);
      a.ds.push(d);
      for(const p of d.periods||[]){
        const s=creditState(p);
        for(const k of ['credited','toBook','inTransit'])a[k]+=Math.round(s[k]*100);
      }
    }
    return map;
  }
  function status(u){return u.tilroySource==='api'?'API gekoppeld':u.tilroySource==='demo'?'Demo gekoppeld':'Enkel ID';}
  function render({data,config,query,filter}){
    const last=data.lastSync,api=config.configured;
    const contacts=Array.from(rollup(data).values());
    const total=key=>euros(contacts.reduce((n,a)=>n+a[key],0)/100);
    const info=api?'Haal de leasingklanten op en controleer de wijzigingen vóór je ze bewaart.':
      'Test het koppelen met fictieve klanten. De API wordt ingesteld op de lokale Node-server.';
    const banner=`<section class="panel tl-intro"><div class="tl-emblem">${I('RefreshCw',22)}</div><div>
      <h2>${api?'Tilroy-API ingesteld':'Tilroy · demonstratie'}</h2><p>${h(info)}</p>
      ${last?`<small>Laatste ${last.source==='demo'?'proefimport':'import'} · ${fmt(last.date)} · ${h(last.actor)} · ${last.added} nieuw · ${last.updated} bijgewerkt · ${last.conflicts} te controleren</small>`:''}
      </div><div class="tl-actions">${button(api?'Klanten ophalen':'Proefimport starten','tl-preview','','RefreshCw','primary')}
      ${button('API-instellingen','tl-info','','Settings2','link')}</div></section>`;
    visible=contacts.filter(({u,ds,toBook,credited})=>
      (!filter||filter==='linked'&&u.tilroySource||filter==='manual'&&!u.tilroySource||filter==='missing'&&!ds.length||filter==='book'&&toBook||filter==='posted'&&credited)&&
      [u.name,u.id,u.email,u.phone,u.company,...ds.map(d=>d.contractNo)].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    ).sort((a,b)=>b.toBook-a.toBook||a.u.name.localeCompare(b.u.name,'nl-BE'));
    page=Math.min(page,Math.max(0,Math.ceil(visible.length/pageSize)-1));
    const list=visible.slice(page*pageSize,(page+1)*pageSize).map(({u,ds,credited,toBook})=>
      tr(`data-action="tl-profile" data-v="${h(u.id)}"`,[
        `<div class="person">${avatar(u.name)}<div><b>${h(u.name)}</b><small>${h(u.company||'Werkgever onbekend')}</small></div></div>`,
        `<b>${h(u.id)}</b><small>${h(status(u))}</small>`,ds.length||tag('Geen dossier','orange'),
        toBook?tag(euros(toBook/100),'orange'):'—',credited?euros(credited/100):'—']));
    const pager=visible.length>pageSize?`<div class="tl-pager">${page?button('Vorige','tl-page',page-1,'ChevronLeft','link'):''} ${page+1} / ${Math.ceil(visible.length/pageSize)} ${(page+1)*pageSize<visible.length?button('Volgende','tl-page',page+1,'ChevronRight','link'):''}</div>`:'';
    return `<div class="tl">${banner}${stats([['Klanten met Tilroy-ID',contacts.length],['Zonder dossier',contacts.filter(a=>!a.ds.length).length],['Op fiche te zetten',total('toBook')],['Op fiche geboekt',total('credited')]])}
      <section class="panel">${toolbar('Leasingklanten '+tag(visible.length),searchbox('Klant, Tilroy-ID of contract…')+sel('filter','Klantenfilter',{'':'Alle klanten',linked:'Gekoppeld',manual:'Enkel ID',missing:'Zonder dossier',book:'Tegoed te boeken',posted:'Tegoed geboekt'},filter))}
      ${list.length?table(['Klant','Tilroy-ID','Dossiers','Te boeken','Geboekt',''],list):empty('Geen klanten gevonden',contacts.length?'Pas je filters aan.':'Start met een import van de leasingklanten.')}${pager}
      <p class="hint">Geboekt is het totaal van de bevestigde boekingen in deze tool. Eventuele bestedingen of andere tegoeden in Tilroy zijn hier niet in verrekend.</p></section></div>`;
  }
  function profile(data,id){
    const {u,ds,toBook,credited,inTransit}=rollup(data).get(id);
    const dossierRows=ds.map(d=>`<button class="line" data-action="case" data-v="${h(d.id)}"><b>${h(titleOf(d))}</b><span>${h(d.contractNo||d.id)}</span>${I('ChevronRight',16)}</button>`).join('');
    const ledger=ds.flatMap(d=>d.periods.flatMap(p=>(p.creditEntries||[]).map(e=>({e,d,p})))).reverse().sort((a,b)=>b.e.date.localeCompare(a.e.date));
    modal('Klantenfiche · '+u.name,
      facts([['Tilroy-ID',u.id],['Koppeling',status(u)],['E-mail',u.email],['Telefoon',u.phone],['Werkgever',u.company]])+
      summary('Klanttegoed uit leasing',facts([['Nog te innen',euros(inTransit/100)],['Op fiche te zetten',euros(toBook/100)],['Geboekt op fiche',euros(credited/100)]])+
      expl('Dit zijn de registraties in de leasingtool. Bekijk het actuele besteedbare tegoed in Tilroy.'))+
      summary('Dossiers',dossierRows+button('Nieuw dossier voor deze klant','new',id,'Plus','soft'))+
      (ledger.length?summary('Historiek per fiets',ledger.map(({e,d,p})=>`<button class="line" data-action="creditOpen" data-v="${h(JSON.stringify([d.id,p.id]))}"><span>${fmt(e.date)} · ${h(titleOf(d))}<small>${h(e.reference)} · ${h(e.by)}</small></span><b>${({claim:'Aangevraagd',receipt:'Geïnd',credit:'Geboekt',rejected:'Geweigerd'})[e.kind]} · ${euros(e.cents/100)}</b></button>`).join('')):''));
  }
  function info(config){
    modal('Tilroy-API',summary(config.configured?'Geconfigureerd op de server':'API niet actief',expl(config.configured?'De koppeling leest alleen klanten. Controleer het resultaat bij het ophalen.':config.reason))+
      summary('Wat moet Tilroy bevestigen?',expl('De URL en toegangsrechten van de testomgeving, het unieke klantnummer, de selectie van alle leasingklanten en de manier waarop de volledige klantenlijst wordt opgehaald.'))+
      summary('Wat wordt gekoppeld?',expl('De klantnaam en beschikbare contactgegevens worden gekoppeld op exacte Tilroy-ID. Meerdere fietsen blijven onder dezelfde klant staan. Bij twijfel slaan we de rij over. Dossiers, contracten, budgetten en tegoeden blijven behouden.'))+
      summary('Tegoed',expl('Registreer het tegoed eerst in Tilroy. Bevestig hier daarna de boeking met de referentie. Deze koppeling kan geen bedragen in Tilroy wijzigen.'))+
      expl('De beheerder vindt de instellingen in TILROY.md in de projectmap. Plaats geen API-sleutel in de browser.'));
  }
  async function prepare({data,version,config,today}){
    preview=null;
    const source=config.configured?'api':'demo';
    const raw=source==='demo'?sample(today):await (async()=>{
      const res=await fetch('/api/tilroy/customers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||'Klanten ophalen mislukt.');
      return result;
    })();
    const plan=planSync(data,raw.customers,source);
    preview={plan,source,version};
    const counts=Object.entries(changes).map(([v,n])=>[n,plan.filter(p=>p.status===v).length]);
    const priority={conflict:0,update:1,new:2,same:3};
    const examples=plan.slice().sort((a,b)=>priority[a.status]-priority[b.status]);
    const rows=examples.slice(0,40).map(e=>`<div class="line"><span>${h(e.name)} · ${h(e.id)}<small>${h(e.fields.map(k=>labels[k]||k).join(' · '))}</small></span>${tag(changes[e.status],e.status==='conflict'?'orange':'mint')}</div>`).join('');
    const title=source==='demo'?'Proefimport controleren':'Tilroy-import controleren';
    const note=expl((source==='demo'?'Fictieve klanten. ':'')+raw.scanned+' rijen gelezen op '+raw.pages+(raw.pages===1?' pagina. ':' pagina’s. ')+plan.length+' leasingklanten gevonden. Conflicten worden overgeslagen. Geen dossiers of tegoeden worden gewijzigd.');
    const body=note+facts(counts.map(([k,n])=>[k,String(n)]))+(plan.length>40?expl('De eerste 40 resultaten staan hieronder. Conflicten komen eerst.'):'')+
      `<div class="tl-preview">${rows}</div>`+(counts[3][1]?button('Download conflicten','tl-conflicts','','Download','link'):'');
    modal(title,plan.some(p=>p.status!=='conflict')?form('sync',body,source==='demo'?'Proefimport bevestigen':'Klanten koppelen'):body);
  }
  function confirm(data,version,date,by){
    if(!preview||preview.version!==version)throw Error('Haal de klantenlijst opnieuw op.');
    return applySync(data,preview.plan,preview.source,date,by);
  }
  function exportRows(){
    download([['Klant','Tilroy-ID','Status','Dossiers','Nog te innen','Op fiche te zetten','Geboekt'],...visible.map(({u,ds,inTransit,toBook,credited})=>[u.name,u.id,status(u),ds.length,...[inTransit,toBook,credited].map(n=>(n/100).toFixed(2).replace('.',','))])]);
  }
  const conflicts=()=>download([['Tilroy-ID','Naam','Controle'],...preview.plan.filter(p=>p.status==='conflict').map(p=>[p.id,p.name,p.fields[0]])]);
  return {render,profile,info,prepare,confirm,conflicts,exportRows,setPage:v=>{page=Number(v)||0;},clear:()=>{preview=null;}};
}
