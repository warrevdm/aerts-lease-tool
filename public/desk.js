import {staff,partners,days,canMail,titleOf} from './engine.js';
import {budgetRows,budgetTotals,views,inView} from './budget.js';

const defaults=()=>({view:'due',customer:'',search:'',partner:'',owner:'',min:'',sort:'priority',expanded:false});
const dateLabel=s=>s?s.split('-').reverse().join('/'):'';
const fmtMoney=n=>n==null?'':n.toFixed(2).replace('.',',');
const nameList=values=>Object.fromEntries(values.map(v=>[v,v]));
const limits=p=>p.end&&[p.submitBy,p.invoiceBy].filter(v=>v&&v<p.end).sort()[0];
const reason=p=>!limits(p)?'Budget vervalt':limits(p)===p.submitBy?'Indienen uiterlijk':'Factureren uiterlijk';
const contactResults={attempt:'Niet bereikt',contact:'Contact gehad',appointment:'Afspraak gemaakt',declined:'Geen onderhoud gewenst'};

export function createDesk(ui){
  const {h,I,fmt,euros,button,avatar,selectOpts,inpt,choose,grid,check,empty,modal,toast,showCase,download}=ui;
  const $=s=>document.querySelector(s);
  let filters=defaults(),selected='',tab='',mobileDetail=false,rows=[],filtered=[],list=[],day,actor,data;
  const narrow=()=>window.matchMedia('(max-width: 880px)').matches;
  const current=()=>list.find(x=>x.key===selected);
  const scope=()=>Object.entries(filters).filter(([k,v])=>v&&['partner','owner','min'].includes(k)).length;
  const filterSelect=(key,label,opts)=>`<label class="picker"><span class="sr">${label}</span><select data-desk-filter="${key}" aria-label="${label}">${selectOpts(opts,filters[key])}</select>${I('ChevronDown',16)}</label>`;
  const action=(title,id,val='',icon='',css='soft')=>button(title,'desk-'+id,val,icon,css);
  const nextDate=(n,r)=>[days(day,n),r.limit,!r.p.afterEnd?r.d.end:''].filter(Boolean).sort()[0];
  const count=n=>n+' '+(n===1?'dossier':'dossiers');
  const short=s=>s?fmt(s,{day:'numeric',month:'short'}):'Onbekend';
  const dateText=s=>s===day?'Vandaag':s===days(day,1)?'Morgen':s===days(day,-1)?'Gisteren':short(s);
  const timeLeft=r=>r.left==null?'Datum ontbreekt':r.left<0?'Termijn verstreken':r.left===0?'Vandaag':r.left===1?'Morgen':'Nog '+r.left+' dagen';
  const money=(r)=>r.balance!=null?euros(r.balance):r.valid?'Onbekend':'Geen geldig saldo';
  const autoTab=r=>filters.view==='payment'||['invoice','payment'].includes(r.stage)?'finance':
    filters.view==='verify'||['verify','done','expired'].includes(r.stage)?'check':
    r.stage==='planned'&&r.when<=day?'work':'contact';
  function selectRows(){
    const term=filters.search.trim().toLocaleLowerCase('nl-BE');
    filtered=rows.filter(({d,p,u,owner,balance})=>
      (!filters.customer||d.customerId===filters.customer)&&(!filters.partner||d.partner===filters.partner)&&(!filters.owner||owner===filters.owner)&&
      (!Number(filters.min)||(balance!=null&&balance>=Number(filters.min)))&&
      (!term||[u.name,u.email,u.phone,d.contractNo,d.id,d.partner,d.company,d.customerId,d.frame,p.invoice,titleOf(d)].join(' ').toLocaleLowerCase('nl-BE').includes(term)));
    list=filtered.filter(r=>inView(r,filters.view,day));
    if(filters.sort==='amount')list.sort((a,b)=>(b.balance||0)-(a.balance||0));
    if(filters.sort==='deadline')list.sort((a,b)=>(a.limit||'9999').localeCompare(b.limit||'9999'));
    if(filters.sort==='name')list.sort((a,b)=>a.u.name.localeCompare(b.u.name,'nl-BE'));
    if(!current()){selected=list[0]?.key||'';tab='';}
    if(!list.length)mobileDetail=false;
  }
  function metrics(){
    const f=budgetTotals(filtered);
    const cells=[
      ['due','ListChecks','Vandaag te doen',f.due,f.late?f.late+' te laat':'Geen achterstand'],
      ['all','Banknote','Alle open budgetten',euros(f.available),count(f.open)],
      ['soon','CalendarClock','Binnen 3 maanden',euros(f.soon),euros(f.urgent)+' binnen 14 dagen'],
      ['payment','FileCheck2','Nog te ontvangen',euros(f.owed),count(f.paymentCount)+' met open factuur']
    ];
    return `<div class="bd-metrics">${cells.map(([k,icon,label,value,caption])=>`<button data-action="desk-view" data-v="${k}" aria-pressed="${filters.view===k}">
      <span>${I(icon,18)} ${label}</span><b>${value}</b><small>${caption}</small></button>`).join('')}</div>`;
  }
  function controls(){
    const options=Object.fromEntries(Object.entries(views).map(([v,label])=>[v,label+' ('+filtered.filter(r=>inView(r,v,day)).length+')']));
    const search=`<label class="find">${I('Search',18)}<input type="search" id="budgetSearch" aria-label="Zoek in de werklijst" placeholder="Klant, fiets of factuur…" value="${h(filters.search)}"></label>`;
    const chips=['urgent','contact','callback','planned','invoice','verify'];
    return `<div class="bd-tools">
      ${filters.customer?`<div class="bd-customer">${I('UserRound',17)} <b>${h(data.customers.find(u=>u.id===filters.customer)?.name)}</b> ${action('Alle klanten','customers','','X','link')}</div>`:''}
      <div class="bd-bar">${filterSelect('view','Werklijst',options)}${search}${action('Filters'+(scope()?' ('+scope()+')':''),'filters','','SlidersHorizontal',filters.expanded?'primary':'soft')}
      ${filterSelect('sort','Sortering',{priority:'Op prioriteit',deadline:'Eerste deadline',amount:'Hoogste saldo',name:'Klantnaam'})}</div>
      ${filters.expanded?`<div class="bd-extra">
        ${filterSelect('partner','Leasepartner',{'':'Alle leasepartners',...nameList([...new Set([...partners,...rows.map(r=>r.d.partner)])])})}
        ${filterSelect('owner','Verantwoordelijke',{'':'Alle medewerkers',...nameList(staff)})}
        <label class="bd-min">Vanaf € <input type="number" step="0.01" min="0" id="budgetMin" value="${h(filters.min)}" placeholder="0"></label>
        ${action('Wis filters','reset','','RotateCcw','link')}
      </div>`:''}
      <div class="bd-chips">${chips.map(k=>`<button data-action="desk-view" data-v="${k}" aria-pressed="${filters.view===k}">${k==='urgent'?'Binnen 14 dagen':views[k]} <b>${filtered.filter(r=>inView(r,k,day)).length}</b></button>`).join('')}
      ${!filters.expanded&&(scope()||filters.search)?action('Wis filters','reset','','','link'):''}</div></div>`;
  }
  function item(r){
    const {d,p,u,stage,late,when,limit}=r;
    const bill=filters.view==='payment'||(stage==='payment'&&(!r.balance||filters.view==='due'));
    const status=bill?'Betaling opvolgen':r.action;
    const attention=r.urgent||late;
    const note=late?'Te laat · '+short(when):stage==='callback'||stage==='planned'?dateText(when):
      bill?p.invoice||'Factuur':limit?short(limit):'Te controleren';
    return `<button type="button" class="bd-item" data-action="desk-pick" data-v="${h(r.key)}" aria-pressed="${r.key===selected}">
      ${avatar(u.name)}<span class="bd-client"><b>${h(u.name)}</b><small>${h(d.partner)} · ${h(titleOf(d))}</small>
      <span class="bd-stage ${stage}">${h(status)}</span></span>
      <span class="bd-right"><b>${h(bill?euros(r.owed):money(r))}</b>${bill?'<small>Te ontvangen</small>':''}<small class="${attention?'bd-late':''}">${h(note)}</small></span>
    </button>`;
  }
  function form(r,kind,fields,label,skip=true){
    return `<form data-form="desk" data-kind="${kind}" data-id="${h(r.key)}">${fields}<div class="error" role="alert"></div>
      <div class="row"> <button class="primary" type="submit">${I('Check',17)}${label}</button>
      ${skip&&list.length>1?'<button type="submit" class="link" data-next="1">Opslaan en volgende</button>':''}</div></form>`;
  }
  const noteBox=(label='Notitie')=>`<label class="field">${label}<textarea rows="2" name="note" maxlength="500" placeholder="Wat is er afgesproken?"></textarea></label>`;
  const hint=msg=>`<p class="bd-hint">${h(msg)}</p>`;
  const periodButton=r=>action('Dossier openen','open',r.key,'FileText','link');
  function contactFields(r){
    const {p,u,valid,balance}=r;
    if(!valid||!(balance>0)||p.awaitingInvoice)return hint('Controleer eerst de dekking, het saldo en de eventuele factuur.');
    if(!p.checked||p.checked>day)return hint('Controleer het saldo in het dealerportaal voor je de klant contacteert.')+action('Saldo controleren','tab','check','Banknote');
    const allowed=canMail(u,'service');
    const channels=['Telefoon',...(allowed?['E-mail']:[]),'Winkel','Ander kanaal'];
    const choice=p.appointment?'appointment':p.response==='declined'?'declined':'attempt';
    return `<div class="bd-contact">
      <div><span>${I('Phone',16)} ${h(u.phone||'Geen telefoonnummer')}</span>
      <span>${I('Mail',16)} ${h(u.email||'Geen e-mailadres')}</span></div>
      ${allowed&&p.response!=='declined'?action('Mailvoorbeeld','mail',r.key,'Mail','link'):''}
    </div>`+
      (!allowed?hint('Geen servicemail mogelijk. Controleer de contactvoorkeur in Tilroy.'):'')+
      (p.response==='declined'?hint('Deze klant wenst geen onderhoud. Wijzig dit alleen als de klant zelf opnieuw interesse toont.'):'')+
      (p.contactNote?`<p class="bd-prev">${p.contactOn?'Op '+fmt(p.contactOn)+' · ':''}${h(p.contactNote)}</p>`:'')+
      form(r,'contact',grid(choose('Resultaat','result',contactResults,choice),choose('Kanaal','channel',channels,channels.includes(p.channel)?p.channel:u.phone?'Telefoon':allowed?'E-mail':'Ander kanaal'))+
        `<div id="bdDate">${dateField(r,choice)}</div>`+noteBox(),'Contact bewaren');
  }
  function dateField(r,choice){
    if(choice==='declined')return hint('De contacttaak stopt. Het resterende saldo blijft zichtbaar.');
    const visit=choice==='appointment', value=visit?r.p.appointment||'':r.p.followUp>day?r.p.followUp:nextDate(2,r);
    return inpt(visit?'Datum onderhoud':'Opnieuw contacteren op','date',value,'date','required')+
      (!visit?`<div class="bd-quick">${[1,3,7].filter(n=>nextDate(n,r)===days(day,n)).map(n=>action(n===1?'Morgen':'Over '+n+' dagen','date',days(day,n),'','link')).join('')}</div>`:'');
  }
  function checkFields(r){
    const {d,p}=r;
    const details=`<dl><div><dt>Contracteinde</dt><dd>${fmt(d.end)}</dd></div><div><dt>Budget geldig tot</dt><dd>${fmt(p.end)}</dd></div>
      <div><dt>Factureren uiterlijk</dt><dd>${p.invoiceBy?fmt(p.invoiceBy):'Niet opgegeven'}</dd></div>
      <div><dt>Indienen uiterlijk</dt><dd>${p.submitBy?fmt(p.submitBy):'Niet opgegeven'}</dd></div></dl>`;
    if(p.status!=='open'||p.type!=='bedrag'||d.terminated||!d.end||r.expired)return details+hint('Open het dossier om de termijn, contractgegevens of dekking te controleren.')+periodButton(r);
    return details+form(r,'check',inpt('Restsaldo in het dealerportaal (€)','balance',p.balance??'','number')+
      hint('Laat leeg als het saldo nog onbekend is. Wijzig de termijnen via het dossier.')+
      check('Ook geldig na contracteinde','afterEnd',p.afterEnd)+
      check('Vandaag in het portaal gecontroleerd','checked',false,true)+inpt('Referentie of opmerking','note'),'Controle bewaren');
  }
  function workFields(r){
    const {p,d}=r;
    return hint('Laatste beurt op '+fmt(d.lastService)+'. '+(p.appointment?'Gepland op '+fmt(p.appointment)+'.':''))+
      (!r.valid||!(r.balance>0)||p.awaitingInvoice?hint(p.awaitingInvoice?'De beurt is uitgevoerd. Registreer de factuur onder Facturatie.':'Controleer eerst de geldigheid en het saldo.'):
      form(r,'work',inpt('Datum uitvoering','workOn',day,'date','required')+
        inpt('Werkbon of uitgevoerde werken','reference','','text','required')+noteBox(),'Beurt registreren'));
  }
  function financeFields(r){
    const {p,owed,d}=r;
    return `<div class="bd-fin"><b>${euros(owed)} nog te ontvangen</b> van ${h(d.partner)}</div>`+
      hint((p.awaitingInvoice?'Beurt op '+fmt(p.workOn)+(p.workReference?' · '+p.workReference:'')+'. ':'')+'Vul de totalen van deze budgetperiode in, inclusief eerdere facturen en betalingen.')+
      form(r,'finance',grid(inpt('Factuurreferentie','invoice',p.invoice||''),inpt('Ingediend op','submittedOn',p.submittedOn||'','date'),
        inpt('Gefactureerd (€)','invoiced',p.invoiced||0,'number','required'),inpt('Goedgekeurd (€)','approved',p.approved||0,'number','required'),
        inpt('Ontvangen (€)','paid',p.paid||0,'number','required'),inpt('Betaling nakijken op','paymentCheck',p.paymentCheck>=day?p.paymentCheck:'','date'))+
        (p.type==='bedrag'?`<div class="bd-recheck" hidden>${inpt('Nieuw restsaldo (€)','balance','','number')}${hint('Laat leeg zolang het nieuwe saldo niet bekend is.')}${check('Restsaldo in portaal bevestigd','checked')}</div>`:'')+
        inpt('Notitie','note'),'Facturatie bewaren');
  }
  function logFields(r){
    const history=[...r.d.history].reverse().filter(e=>e.periodId===r.p.id).sort((a,b)=>b.date.localeCompare(a.date));
    return form(r,'note',noteBox('Notitie bij deze budgetperiode'),'Notitie toevoegen',false)+
      (history.length?`<div class="timeline">${history.map(e=>`<div><small>${fmt(e.date)} · ${h(e.by)}</small><p>${h(e.text)}</p></div>`).join('')}</div>`:hint('Nog geen notities voor deze periode. Eerdere dossieracties vind je in de historiek van het dossier.'));
  }
  function details(r){
    const {d,p,u,owner,limit,stage,late}=r,activeTab=tab||autoTab(r);
    const related=rows.filter(other=>other.d.customerId===d.customerId&&other.balance>0);
    const sections={contact:'Contact',check:'Budget',work:'Beurt',finance:'Facturatie',log:'Historiek'};
    const body={contact:contactFields,check:checkFields,work:workFields,finance:financeFields,log:logFields};
    const dueLabel=r.when&&['planned','callback','payment','invoice'].includes(stage)?' · '+fmt(r.when):'';
    const task=stage==='invoice'&&r.expired?'Termijn verstreken. Controleer de factuur bij de leasepartner.':r.action+dueLabel;
    return `<section class="panel bd-detail" aria-label="Budgetdossier">
      <div class="bd-header">
        <div class="bd-historynav">${action('Werklijst','back','','ListChecks','link bd-back')}
          ${periodButton(r)}<span>${list.indexOf(r)+1} van ${list.length}</span>${list.length>1?action('Volgende','next','','','link'):''}</div>
        <div class="bd-identity">${avatar(u.name)}<div><h2>${h(u.name)}</h2><p>${h(titleOf(d))}</p></div>
          ${action(owner,'owner',r.key,'UserRound','soft bd-assign')}</div>
        <div class="bd-ref">${h(d.partner)} · ${h(d.contractNo||d.id)}${d.end&&day>d.end&&r.valid?' · Geldig na contracteinde':''}</div>
        ${related.length>1&&!filters.customer?action('Bekijk '+related.length+' open budgetten van deze klant · '+euros(budgetTotals(related).available),'customer',d.customerId,'Banknote','link bd-related'):''}
        <div class="bd-amounts ${r.urgent?'urgent':''}">
          <div><small>${r.valid?'Beschikbaar saldo':'Budgetstatus'}</small><b>${money(r)}</b><small>${p.checked?'Controle '+fmt(p.checked):'Nog niet gecontroleerd'}</small></div>
          <div><small>${reason(p)}</small><b>${fmt(limit)}</b><small>${timeLeft(r)}</small></div>
        </div>
        <p class="bd-task ${late?'bd-late':''}">${I(late?'Clock3':'ListChecks',18)} ${h(task)}${late?' · Te laat':''}</p>
      </div>
      <div class="bd-sections">${Object.entries(sections).map(([v,n])=>`<button data-action="desk-tab" data-v="${v}" aria-pressed="${v===activeTab}">${n}</button>`).join('')}</div>
      <div class="bd-body">${body[activeTab](r)}</div>
    </section>`;
  }
  function display(){
    const t=budgetTotals(list), r=current();
    return `<div class="bd ${mobileDetail?'show-detail':''}">
      <div class="bd-overview">${metrics()}${controls()}</div>
      <div class="bd-split">
        <section class="panel bd-list">
          <div class="bd-heading"><h2>Werklijst <span class="number">${list.length}</span></h2>
          <span>${filters.view==='payment'?euros(t.owed)+' te ontvangen':euros(t.available)+' beschikbaar'}</span></div>
          <div class="bd-items">${list.length?list.map(item).join(''):empty('Geen dossiers in deze lijst','Wijzig je filters of bekijk alle periodes.')+action('Alle periodes bekijken','showAll','','ListChecks')}</div>
        </section>
        ${r?details(r):`<section class="panel bd-detail">${empty('Geen dossier geselecteerd','Kies een budget uit de werklijst.')}</section>`}
      </div>
    </div>`;
  }
  function render(context){
    ({data,today:day,actor}=context);
    rows=budgetRows(data,day);selectRows();
    return display();
  }
  function redraw({focus=false,keep=false}={}){
    const pos=$('.bd-items')?.scrollTop||0;
    selectRows();
    $('#screen').innerHTML=display();
    if(keep&&$('.bd-items'))$('.bd-items').scrollTop=pos;
    if(focus){
      const target=narrow()&&mobileDetail?$('.bd-detail'):$('.bd-items [aria-pressed=true]');
      if(target){
        if(!narrow()){
          const box=$('.bd-items'),rect=target.getBoundingClientRect(),area=box.getBoundingClientRect();
          if(rect.top<area.top)box.scrollTop+=rect.top-area.top;
          else if(rect.bottom>area.bottom)box.scrollTop+=rect.bottom-area.bottom;
        }else target.scrollIntoView({block:'start'});
      }
    }
  }
  function useView(view){
    filters.view=view;selected='';tab='';mobileDetail=false;redraw();
  }
  function openView(view='due'){
    filters=defaults();filters.view=view;selected='';tab='';mobileDetail=false;
  }
  function preview(r){
    const {u,d,p}=r;
    if(!canMail(u,'service')||p.response==='declined')return;
    const message=`Dag ${u.name.split(' ')[0]},

Volgens onze laatste controle bij ${d.partner} heb je nog ${money(r)} onderhoudsbudget voor je ${titleOf(d)}. We houden rekening met de uiterste datum van ${fmt(r.limit)}.

Zullen we samen bekijken welk onderhoud je fiets nodig heeft? Laat gerust weten wanneer je kan langskomen. We controleren vooraf welke werken je leasepartner dekt.

Sportieve groeten,
${actor}
Aerts Action Bike`;
    modal('Voorbeeld van een servicemail',hint('Naar '+u.email+'. De pilot verstuurt geen mail.')+
      `<div class="mailtext" id="bdMail">${h(message)}</div>${action('Tekst kopiëren','copy','','Copy','primary')}`);
  }
  function report(){
    const t=budgetTotals(filtered),groups=[...new Set(filtered.map(r=>r.d.partner))].sort();
    const figures=groups.map(name=>{
      const list=filtered.filter(r=>r.d.partner===name), s=budgetTotals(list);
      const sum=k=>euros(list.reduce((n,r)=>n+Math.round((r.p[k]||0)*100),0)/100);
      return `<section class="bd-partner"><h3>${h(name)}</h3><span>${s.due} te doen</span>
      <dl><div><dt>Beschikbaar</dt><dd>${euros(s.available)}</dd></div><div><dt>Binnen 3 maanden</dt><dd>${euros(s.soon)}</dd></div>
      <div><dt>Gefactureerd</dt><dd>${sum('invoiced')}</dd></div><div><dt>Goedgekeurd</dt><dd>${sum('approved')}</dd></div>
      <div><dt>Ontvangen</dt><dd>${sum('paid')}</dd></div><div><dt>Nog te ontvangen</dt><dd>${euros(s.owed)}</dd></div></dl></section>`;
    });
    modal('Budgetrapport',hint('Stand op '+fmt(day)+'. Alle periodes met de huidige zoekterm en filters, ongeacht de gekozen werklijst.')+
      `<div class="bd-report"><b>${euros(t.available)} beschikbaar</b>${hint(euros(t.urgent)+' binnen 14 dagen · '+euros(t.soon)+' binnen 3 maanden. Deze bedragen maken deel uit van het beschikbare saldo.')}
      ${hint(euros(t.owed)+' te ontvangen van de leasepartners.')}</div>`+
      (figures.join('')||empty()));
  }
  function exportRows(){
    if(!list.length){toast('Geen dossiers om te exporteren.');return;}
    download([['Klant','Fiets','Dossier','Contract','Leasepartner','Beheerder','Actie','Actiedatum','Saldo','Vervaldatum budget','Uiterste actie','Contracteinde','Portaalcontrole','Terugbellen','Afspraak','Factuurreferentie','Gefactureerd','Ingediend','Goedgekeurd','Ontvangen','Nog te ontvangen','Betaling nakijken'],
      ...list.map(({d,u,p,owner,when,action,balance,limit,owed})=>[u.name,titleOf(d),d.id,d.contractNo,d.partner,owner,action,dateLabel(when),fmtMoney(balance),dateLabel(p.end),dateLabel(limit),dateLabel(d.end),dateLabel(p.checked),dateLabel(p.followUp),dateLabel(p.appointment),p.invoice,fmtMoney(p.invoiced),dateLabel(p.submittedOn),fmtMoney(p.approved),fmtMoney(p.paid),fmtMoney(owed),dateLabel(p.paymentCheck)])]);
  }
  function click(id,value){
    const r=current();
    switch(id){
      case 'view':useView(value);return;
      case 'filters':filters.expanded=!filters.expanded;redraw({keep:true});return;
      case 'reset':{const v=filters.view;filters=defaults();useView(v);return;}
      case 'showAll':filters=defaults();useView('any');return;
      case 'customer':filters={...defaults(),customer:value,view:'all'};mobileDetail=false;tab='';redraw({focus:true});return;
      case 'customers':filters.customer='';useView(filters.view);return;
      case 'pick':selected=value;tab='';mobileDetail=true;redraw({focus:true,keep:true});return;
      case 'tab':tab=value;redraw({keep:true});return;
      case 'back':mobileDetail=false;redraw({focus:true,keep:true});return;
      case 'next':selected=list[(list.indexOf(r)+1)%list.length].key;tab='';redraw({focus:true,keep:true});return;
      case 'date':$('.bd [name=date]').value=value;return;
      case 'open':showCase(r.d.id,'service','',r.p.id);return;
      case 'owner':modal('Budget toewijzen',form(r,'owner',hint(r.u.name+' · '+titleOf(r.d))+choose('Verantwoordelijke','owner',staff,r.owner),'Toewijzing bewaren',false));return;
      case 'mail':preview(r);return;
      case 'copy':{const text=$('#bdMail').innerText;
        const fallback=()=>{const sel=getSelection();sel.selectAllChildren($('#bdMail'));$('#bdMail').insertAdjacentHTML('afterend','<p>Druk op Ctrl+C of Cmd+C om de tekst te kopiëren.</p>');};
        if(navigator.clipboard)navigator.clipboard.writeText(text).then(()=>{$('#bdMail')?.nextElementSibling?.querySelector('span')?.replaceChildren('Gekopieerd');}).catch(fallback);else fallback();return;}
      case 'report':report();return;
      case 'export':exportRows();return;
    }
  }
  function input(x){
    if(x.id==='budgetSearch'||x.id==='budgetMin'){
      const id=x.id, pos=x.selectionStart;
      filters[id==='budgetSearch'?'search':'min']=x.value;
      redraw();const after=$('#'+id);after.focus({preventScroll:true});if(pos!=null)after.setSelectionRange(pos,pos);
    }
    if(x.name==='invoiced'&&x.closest('.bd-detail')&&$('.bd-recheck'))$('.bd-recheck').hidden=!(Number(x.value)>(current().p.invoiced||0));
  }
  function change(x){
    const key=x.dataset.deskFilter;
    if(key){if(key==='view')useView(x.value);else{filters[key]=x.value;tab='';selected='';redraw();}}
    if(x.name==='result'&&x.closest('.bd-detail'))$('#bdDate').innerHTML=dateField(current(),x.value);
  }
  function saved(key,next,kind){
    const index=list.findIndex(r=>r.key===key);
    const other=next&&list.length>1?list[(index+1)%list.length]?.key:'';
    tab='';selected=other||key;
    if(kind==='work'&&!next)tab='finance';
    if(kind==='note'&&!next)tab='log';
    if(kind==='check'&&!next)tab='check';
    if(kind==='finance'&&!next)tab='finance';
    if(next)mobileDetail=true;
  }
  function afterRender(){
    if(!list.length)return;
    const picked=$('.bd-items [aria-pressed=true]');
    if(picked&&!narrow()){
      const scroller=$('.bd-items');
      const delta=picked.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
      if(delta+picked.offsetHeight>scroller.clientHeight)scroller.scrollTop=delta-30;
    }
    if((narrow()&&mobileDetail)||(!narrow()&&$('.bd-header')?.getBoundingClientRect().top<0))$('.bd-detail')?.scrollIntoView({block:'start'});
  }
  return {render,click,input,change,openView,saved,afterRender,exportRows};
}
