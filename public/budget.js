import {creditState,registerCredit} from './credit.js';
import {deadline,eligible,months,diff,days,findCustomer,staff,canMail,updateService,validatePeriod,reconcilePeriod} from './engine.js';

const cents = v => Math.round((v||0)*100);
const total = (list,key) => list.reduce((sum,row)=>sum+cents(row[key]),0)/100;
export const defaultOwner=data=>staff.includes(data.budgetOwner)?data.budgetOwner:'Berten';
export const stageLabels={
  collect:'Inning controleren',transit:'Ontvangst nakijken',book:'Tegoed op Tilroy-fiche zetten',posted:'Tegoed geboekt',
  contact:'Klant contacteren',callback:'Opnieuw contacteren',planned:'Onderhoud gepland',
  verify:'Saldo controleren',invoice:'Onderhoud factureren',payment:'Betaling opvolgen',
  later:'Later opvolgen',declined:'Geen onderhoud gewenst',expired:'Termijn verstreken',done:'Afgerond'
};

// Eén regel per periode. Een open factuur blijft zichtbaar als de periode al voorbij is.
export function budgetRows(data,day) {
  const rows=[], horizon=months(day,3);
  for(const d of data.cases){
    if(d.stage!=='active'||d.start>day)continue;
    const u=findCustomer(data,d);
    for(const p of d.periods||[]){
      const limit=deadline(p), owed=Math.max(0,cents(p.invoiced)-cents(p.paid))/100;
      if(p.start>day||(p.type!=='bedrag'&&!owed&&!p.awaitingInvoice))continue;
      const amounts=creditState(p);
      const valid=eligible(d,p,day)&&p.type==='bedrag', closed=d.terminated||['closed','transferred'].includes(p.status);
      const balance=valid&&Number.isFinite(p.balance)&&p.balance>=0?p.balance:null;
      const left=limit?diff(day,limit):null;
      const soon=balance>0&&limit<=horizon, urgent=soon&&left<=14;
      const expired=!!limit&&limit<day;
      const paymentDue=owed>0&&(!p.paymentCheck||p.paymentCheck<=day);
      let stage,when='',action;
      if(p.awaitingInvoice){stage='invoice';when=p.workOn||day;}
      else if(owed&&(closed||!valid||balance===0||p.response==='declined')){stage='payment';when=p.paymentCheck||day;}
      else if(closed||balance===0){stage=amounts.credited?'posted':'done';}
      else if(expired){stage='expired';}
      else if(!valid){stage='verify';action='Geldigheid controleren';when=day;}
      else if(p.appointment){stage='planned';when=p.appointment;if(when<=day)action='Uitvoering nakijken';}
      else if(p.response==='declined'){stage='declined';}
      else if(balance==null||!p.checked||p.checked>day){stage='verify';when=day;}
      else if(p.followUp){stage='callback';when=p.followUp;}
      else if(!soon){stage='later';when=months(limit,-3);}
      else {
        stage='collect';when=day;
        if(p.response==='attempt'){stage='contact';action='Opnieuw contacteren';}
        else if(p.workOn&&p.invoiced>0)action='Restsaldo opvolgen';
        else if(p.response==='contact'){stage='contact';action='Afspraak vastleggen';}
      }
      let due=paymentDue||!!(when&&when<=day&&stage!=='later');
      // Een latere betaalcontrole mag een eerdere actie op het restsaldo niet uitstellen.
      if(owed&&((paymentDue&&['contact','collect'].includes(stage))||(!when||when>day)&&(!p.paymentCheck||p.paymentCheck<=when))){stage='payment';when=p.paymentCheck||day;action='Betaling opvolgen';}
      if(amounts.toBook>0||amounts.inTransit>0){
        stage=amounts.toBook>0?'book':'transit'; action=stageLabels[stage];
        when=p.creditEntries.at(-1).date;due=true;
      }
      const owner=p.owner||defaultOwner(data);
      rows.push({...amounts,d,p,u,owner,limit,valid,balance,owed,left,soon,urgent,stage,when,due,
        key:JSON.stringify([d.id,p.id]),action:action||stageLabels[stage],
        late:due&&!!when&&when<day&&!['book','transit'].includes(stage), paymentDue,expired});
    }
  }
  return rows.sort(priority);
}
export function priority(a,b){
  const rank=r=>r.late?0:r.urgent&&r.due?1:r.due?2:3;
  return rank(a)-rank(b)||(a.limit||'9999').localeCompare(b.limit||'9999')||
    (b.balance||0)-(a.balance||0)||a.key.localeCompare(b.key);
}
export function budgetTotals(rows){
  const due=rows.filter(r=>r.due),soon=rows.filter(r=>r.soon),urgent=rows.filter(r=>r.urgent);
  return {claimed:total(rows,'claimed'),received:total(rows,'received'),credited:total(rows,'credited'),inTransit:total(rows,'inTransit'),toBook:total(rows,'toBook'),rejected:total(rows,'rejected'),
    available:total(rows,'balance'),soon:total(soon,'balance'),urgent:total(urgent,'balance'),owed:total(rows,'owed'),
    due:due.length,late:due.filter(r=>r.late).length,soonCount:soon.length,urgentCount:urgent.length,
    paymentCount:rows.filter(r=>r.owed>0).length,open:rows.filter(r=>r.balance>0).length};
}
export const views={
  due:'Vandaag te doen',all:'Alle open budgetten',soon:'Binnen 3 maanden',urgent:'Binnen 14 dagen',
  collect:'Inning controleren',transit:'Nog te innen',book:'Op fiche te zetten',posted:'Tegoed geboekt',contact:'Contact opnemen',callback:'Terugbellen',planned:'Afspraken',invoice:'Te factureren',payment:'Open onderhoudsfacturen',
  verify:'Portaalcontrole',after:'Na contracteinde',later:'Later opvolgen',declined:'Geen onderhoud gewenst',
  expired:'Termijn verstreken',done:'Afgerond',any:'Alle periodes'
};
export function inView(row,view,day){
  switch(view){
    case 'due': return row.due;
    case 'all': return row.balance>0;
    case 'collect':return row.valid&&row.balance>0&&row.p.checked&&row.p.checked<=day&&!row.p.awaitingInvoice&&!row.p.appointment&&!row.inTransit&&!row.toBook&&row.p.response!=='declined';
    case 'transit':return row.inTransit>0;
    case 'book':return row.toBook>0;
    case 'posted':return row.credited>0;
    case 'soon': return row.soon;
    case 'urgent': return row.urgent;
    case 'callback':return row.valid&&row.balance>0&&!!row.p.followUp&&row.p.response!=='declined';
    case 'planned':return row.valid&&!!row.p.appointment;
    case 'payment':return row.owed>0;
    case 'verify':return row.stage==='verify'||(row.valid&&row.balance==null);
    case 'after':return row.valid&&row.balance>0&&row.d.end<day;
    case 'any':return true;
    default:return row.stage===view;
  }
}
function amount(value,label,optional=false){
  if(value==null||value===''){
    if(optional)return null;
    throw Error('Vul '+label+' in.');
  }
  if(!/^\d+(?:[.,]\d{1,2})?$/.test(String(value)))throw Error('Controleer '+label+'. Gebruik maximaal twee decimalen.');
  const result=Number(String(value).replace(',','.'));
  if(!Number.isSafeInteger(cents(result)))throw Error('Controleer '+label+'.');
  return result;
}
const money=n=>n==null?'onbekend':n.toLocaleString('nl-BE',{style:'currency',currency:'EUR'});
const date=s=>s.split('-').reverse().join('/');
const checkedDate=(value,min,max)=>{
  if(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||days(value,0)!==value||value<min||value>max)
    throw Error('Kies een geldige datum van '+date(min)+' tot en met '+date(max)+'.');
};
export function changeOwner(d,p,owner){
  if(!staff.includes(owner))throw Error('Kies een medewerker.');
  p.owner=owner;
  for(const k of Object.keys(d.assign||{}))if(k.endsWith('|'+p.id))d.assign[k]=owner;
}
// De aanroeper bewaart de gewijzigde kopie pas na succesvolle validatie.
export function saveBudget(data,key,kind,v,day,actor){
  const row=budgetRows(data,day).find(r=>r.key===key);
  if(!row||!staff.includes(actor))throw Error('Open het dossier opnieuw en controleer de medewerker.');
  const {p,d,u,valid,balance,owner}=row;
  const next={...p};
  let text='', serviceDate;
  if(['claim','receipt','credit','rejected'].includes(kind)){
    text=registerCredit(data,row,next,kind,v,day,actor);
  }else if(kind==='owner'){
    changeOwner(d,next,v.owner);
    text='Budget toegewezen aan '+v.owner+'.';
  }else if(kind==='contact'){
    if(!valid||!(balance>0)||p.awaitingInvoice||!p.checked||p.checked>day)throw Error('Controleer eerst het beschikbare budget in het dealerportaal.');
    if(v.channel==='E-mail'&&!canMail(u,'service'))throw Error('Er is geen geldig mailadres met toestemming voor servicemails.');
    if(!['Telefoon','E-mail','Winkel','Ander kanaal'].includes(v.channel))throw Error('Kies hoe het contact verliep.');
    if(!['attempt','contact','appointment','declined'].includes(v.result))throw Error('Kies het resultaat van het contact.');
    const appointment=v.result==='appointment'?v.date:'';
    const followUp=['attempt','contact'].includes(v.result)?v.date:'';
    if(v.result!=='declined')checkedDate(v.date,day,row.limit);
    updateService(d,next,{owner,response:appointment?'contact':v.result,contactNote:v.note||'',appointment,followUp},day);
    next.channel=v.channel;
    text=v.channel+' · '+({attempt:'Niet bereikt',contact:'Klant gesproken',appointment:'Afspraak gepland',declined:'Geen onderhoud gewenst'})[v.result]+
      (appointment?' op '+date(appointment):followUp?' · Opnieuw contacteren op '+date(followUp):'');
  }else if(kind==='work'){
    if(!valid||!(balance>0)||p.awaitingInvoice)throw Error('Controleer de periode en de werkbon.');
    checkedDate(v.workOn,[p.start,d.start,d.lastService||''].sort().at(-1),[day,row.limit].sort()[0]);
    if(!v.reference)throw Error('Noteer de werkbon of de uitgevoerde werken.');
    Object.assign(next,{workOn:v.workOn,workReference:v.reference,awaitingInvoice:true,followUp:'',appointment:''});
    serviceDate=v.workOn;
    text='Beurt uitgevoerd op '+date(v.workOn)+' · '+v.reference+'. Te factureren.';
  }else if(kind==='check'){
    if(!v.checked)throw Error('Bevestig de controle in het dealerportaal.');
    if(p.type!=='bedrag')throw Error('Pas de dekking aan in het dossier.');
    if(!d.end||d.terminated||p.status!=='open')throw Error('Controleer de contractgegevens en periodestatus in het dossier.');
    next.balance=amount(v.balance,'het restsaldo',true);
    Object.assign(next,{checked:day,by:actor,afterEnd:!!v.afterEnd});
    if(next.balance===0)next.followUp='';
    validatePeriod(next,d);
    text='Portaal gecontroleerd bij '+d.partner+' · Restsaldo '+money(next.balance)+
      (next.afterEnd?' · Geldig na contracteinde.':'.');
  }else if(kind==='finance'){
    const invoiced=amount(v.invoiced,'het gefactureerde totaal');
    const paid=amount(v.paid,'het betaalde totaal');
    const approved=amount(v.approved,'het goedgekeurde totaal');
    if(invoiced>0&&!v.invoice)throw Error('Vul de factuurreferentie in.');
    if(invoiced<(p.invoiced||0)||paid<(p.paid||0))throw Error('Werk met de totalen voor de hele periode. Corrigeer oudere bedragen in het dossier.');
    const changed=invoiced>(p.invoiced||0);
    if(p.awaitingInvoice&&!changed&&paid===(p.paid||0)&&approved===(p.approved||0)&&(v.submittedOn||'')===(p.submittedOn||''))
      throw Error('Vul het nieuwe factuurtotaal in.');
    if(v.submittedOn)checkedDate(v.submittedOn,p.start,day);
    if(v.submittedOn&&!invoiced)throw Error('Registreer eerst de factuur.');
    if(v.submittedOn&&changed&&p.workOn&&v.submittedOn<p.workOn)throw Error('De datum van indiening ligt vóór de uitvoering van het onderhoud.');
    if(v.paymentCheck&&invoiced>paid)checkedDate(v.paymentCheck,day,'2200-12-31');
    Object.assign(next,{invoiced,paid,approved,invoice:v.invoice||'',submittedOn:v.submittedOn||'',
      paymentCheck:invoiced>paid?v.paymentCheck||'':''});
    if(changed&&p.type==='bedrag'){
      next.balance=amount(v.balance,'het nieuwe restsaldo',true);
      next.checked=v.checked?day:'';next.by=v.checked?actor:'';
    }
    validatePeriod(next);
    if(changed)reconcilePeriod(next,p,!!v.checked);
    if(next.balance===0)next.followUp='';
    text='Factuur '+(next.invoice||'zonder referentie')+' · Gefactureerd '+money(invoiced)+' · Goedgekeurd '+money(approved)+' · Betaald '+money(paid)+
      (changed?' · Restsaldo '+money(next.balance):'')+(next.submittedOn?' · Ingediend op '+date(next.submittedOn):'')+
      (next.paymentCheck?' · Betaling nakijken op '+date(next.paymentCheck):'');
  }else if(kind==='note'){
    if(!v.note)throw Error('Vul een notitie in.');
    text='Notitie';
  }else throw Error('Onbekende actie.');
  if(serviceDate)d.lastService=serviceDate;
  Object.assign(p,next);
  d.history.push({date:day,by:actor,periodId:p.id,kind,text:text+(v.note?' · '+v.note:'')});
  return text;
}
