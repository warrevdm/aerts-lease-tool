// Een aanvraag is geen uitgevoerde onderhoudsbeurt of betaling van een werkplaatsfactuur.
const cents=n=>Math.round(n*100);
const money=n=>(n/100).toLocaleString('nl-BE',{style:'currency',currency:'EUR'});
const labels={claim:'Aangevraagd bij leasepartner',receipt:'Geïnd bij leasepartner',credit:'Op Tilroy-fiche geboekt',rejected:'Aanvraag afgewezen'};
const refKey=s=>s.trim().toUpperCase();
export function creditState(p){
  let claim=0,receipt=0,credit=0,rejected=0;
  for(const entry of p.creditEntries||[]){
    if(entry.kind==='claim')claim+=entry.cents;
    if(entry.kind==='receipt')receipt+=entry.cents;
    if(entry.kind==='credit')credit+=entry.cents;
    if(entry.kind==='rejected')rejected+=entry.cents;
  }
  return {claimed:claim/100,received:receipt/100,credited:credit/100,rejected:rejected/100,
    inTransit:(claim-receipt-rejected)/100,toBook:(receipt-credit)/100};
}
export function validateEntries(p){
  if(p.creditEntries===undefined)return;
  if(!Array.isArray(p.creditEntries)||p.type!=='bedrag')throw Error('Behoud een bedragperiode voor de bestaande tegoedregistraties.');
  const used=new Set();
  let waiting=0,unbooked=0,last='';
  for(const e of p.creditEntries){
    if(!e||!Object.hasOwn(labels,e.kind)||!Number.isSafeInteger(e.cents)||e.cents<=0||
      typeof e.reference!=='string'||!e.reference.trim()||e.reference.length>120||!e.by||
      !/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||
      new Date(e.date).toISOString().slice(0,10)!==e.date||e.date<last)throw Error('Controleer de boekingsgegevens en de datum.');
    const key=e.kind+'|'+refKey(e.reference);
    if(used.has(key))throw Error('Deze referentie is al geregistreerd.');
    used.add(key);
    if(e.kind==='claim')waiting+=e.cents;
    if(e.kind==='receipt'){waiting-=e.cents;unbooked+=e.cents;}
    if(e.kind==='rejected')waiting-=e.cents;
    if(e.kind==='credit')unbooked-=e.cents;
    if(waiting<0||unbooked<0||!Number.isSafeInteger(waiting)||!Number.isSafeInteger(unbooked))
      throw Error('Het bedrag overschrijdt de openstaande aanvraag of het geïnde bedrag.');
    last=e.date;
  }
}
export function registerCredit(data,row,next,kind,v,day,actor){
  const {p,d,balance,valid,inTransit,toBook}=row;
  const reference=String(v.reference||'').trim();
  if(!Object.hasOwn(labels,kind)||!v.confirmed)throw Error('Bevestig de controle van deze stap.');
  if(!reference)throw Error('Noteer de referentie als bewijs van deze stap.');
  if(!/^\d+(?:[.,]\d{1,2})?$/.test(String(v.amount)))throw Error('Vul een positief bedrag in met maximaal twee decimalen.');
  const n=cents(Number(String(v.amount).replace(',','.')));
  if(!Number.isSafeInteger(n)||n<=0)throw Error('Het bedrag moet groter zijn dan nul.');
  if(kind==='claim'){
    if(!valid||!p.checked||p.checked>day||!(balance>0)||p.appointment||p.awaitingInvoice)
      throw Error('Controleer het portaalbedrag, de geldigheid en eventuele geplande werken.');
    if(n>cents(balance))throw Error('Je kan maximaal het bevestigde saldo aanvragen.');
    if(inTransit>0)throw Error('Verwerk eerst de lopende aanvraag van deze periode.');
    next.balance=(cents(balance)-n)/100;
    next.checked=day;next.by=actor;
    if(!next.balance)next.followUp='';
  }else if(kind==='credit'){
    if(!d.customerId||n>cents(toBook))throw Error('Boek maximaal het geïnde bedrag dat nog niet op de fiche staat.');
  }else if(n>cents(inTransit))throw Error('Het bedrag is hoger dan de openstaande aanvraag.');
  if(kind==='rejected'){next.balance=null;next.checked='';next.by='';}
  for(const item of data.cases){
    if(kind==='credit'?item.customerId!==d.customerId:item.partner!==d.partner)continue;
    for(const period of item.periods||[]){
      if(period.creditEntries?.some(e=>e.kind===kind&&refKey(e.reference)===refKey(reference)))
        throw Error('Deze referentie is al gebruikt voor deze stap. Controleer de historiek.');
    }
  }
  next.creditEntries=[...(p.creditEntries||[]),{kind,cents:n,reference,date:day,by:actor}];
  validateEntries(next);
  return labels[kind]+' · '+money(n)+' · '+reference+(kind==='credit'?' · Tilroy-ID '+d.customerId:'')+
    (kind==='claim'?' · Bevestigd restsaldo '+money(cents(next.balance)):kind==='rejected'?' · Controleer het portaal opnieuw.':'');
}
