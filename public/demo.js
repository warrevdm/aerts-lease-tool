// Fictieve klanten, contracten en portaalgegevens voor de demomodus.
export function seed(today) {
  const iso = date => date.toISOString().slice(0, 10)
  const day = (delta, base = today) => iso(new Date(Date.parse(base) + delta * 86400000))
  const shift = (date, months) => {
    const d = new Date(date)
    const n = d.getUTCDate()
    d.setUTCMonth(d.getUTCMonth() + months + 1, 0)
    d.setUTCDate(Math.min(n, d.getUTCDate()))
    return iso(d)
  }
  const staff = ['Warre', 'Marcel', 'Berten', 'Krista']
  const schemes = [
    ['Cyclis', 'Zorggroep Heibos'],
    ['B2Bike', 'Kempen Techniek'],
    ['o2o', 'Bouwgroep Den Eik'],
    ['KBC', 'Studio Dennenhof'],
    ['Lease a Bike', 'Polderhaven Logistiek'],
    ['Cyclobility', 'De Vennen Onderwijs'],
    ['Joule', 'Noorderlicht IT'],
    ['Cycle Valley', 'Kempen Techniek']
  ]
  const customers = []
  // Naam of bestaande klantindex, leasingregeling, fiets, verkoper,
  // dagen tot einde of fase, restsaldo of formule, dagen sinds onderhoud, looptijd.
  const rows = [
    ['Noor Peeters', 0, 'SCOTT Addict Gravel 20', 1, 28, 0, 106],
    ['Jonas Claes', 3, 'Gazelle Ultimate C8+', 0, 12, 'pakket', 215],
    ['Lotte Wouters', 4, 'Trek Domane SL 5', 3, 40, 125, 284],
    ['An Van den Berg', 5, 'Gazelle Grenoble C8', 1, 59, 85.5, 192],
    ['Wout Maes', 6, 'SCOTT Speedster 10', 0, 77, 0, 56],
    ['Fatima Ait Ali', 7, 'CUBE Kathmandu Hybrid Pro', 3, 80, 175, 301],
    ['Sarah Verhoeven', 2, 'Trek Allant+ 7', 0, 130, 210, 389],
    ['Wim Janssens', 3, 'Stromer ST2', 1, 142, 'pakket', 96],
    ['Nele Smets', 1, 'Gazelle Avignon C380', 3, 158, 95, 183, 24],
    ['Joris Mertens', 0, 'SCOTT Scale 930', 0, 174, 245, 93, 12],
    ['Arne Goossens', 4, 'Trek Checkpoint ALR 5', 1, 202, 87.5, 78],
    ['Julie De Vos', 2, 'CUBE Touring Hybrid ONE', 3, 246, 'onbeperkt', 201],
    ['Ella Vermeiren', 6, 'Gazelle Paris C7', 1, 301, 160, 142],
    ['Bart Van Aelst', 3, 'SCOTT Sub Active eRIDE', 2, 358, 'pakket', 227],
    ['Frauke Hermans', 5, 'SCOTT Contessa Addict 25', 0, 401, 69, 259],
    ['Bram De Smet', 4, 'Trek Émonda SL 6', 3, 441, 95, 403],
    ['Katrien Willems', 0, 'Gazelle Medeo T10', 1, 598, 198, 139],
    ['Younes El Amrani', 7, 'CUBE Nuroad Race', 2, 766, 107, 81],
    ['Hanne Michiels', 1, 'SCOTT Patron eRIDE 920', 0, 906, 375, 48],
    ['Daan De Winter', 6, 'Stromer ST3', 3, 'geleverd', 250, 0, 24],
    [8, 1, 'Gazelle Arroyo C7', 1, 'afgelopen', 145, 221],
    [9, 0, 'SCOTT Aspect 940', 3, 'afgelopen', 64.5, 161],
    ['Sofie Jacobs', 1, 'Gazelle Ultimate T10', 1, 'lead', 1],
    ['Toon Coppens', 2, 'Trek Madone SL 5', 0, 'lead', 3],
    ['Lies Van Damme', 5, 'SCOTT Speedster Gravel 30', 3, 'offer', 12],
    ['Mohamed Benali', 0, 'Stromer ST1', 1, 'offer', 9],
    ['Kato Segers', 3, 'Gazelle Paris C7+', 0, 'offer', 2],
    ['Jan De Bruyn', 6, 'Trek Powerfly 4', 1, 'confirmed', 14],
    ['Eva Cuypers', 4, 'SCOTT Addict 30', 3, 'confirmed', 11],
    ['Thomas Verstraeten', 7, 'Trek FX 3', 0, 'lost', 26],
    ['Lien Pauwels', 1, 'Gazelle Chamonix C7', 1, 'lost', 36]
  ]
  const cases = rows.map(([name, plan, bike, rep, due, value, age, months = 36], i) => {
    const [partner, company] = schemes[plan]
    const seller = staff[rep]
    const brand = bike.split(' ')[0]
    const model = bike.slice(brand.length + 1)
    const existing = typeof name === 'number'
    const customerId = existing ? customers[name].id : 'T-' + (20124 + customers.length)
    if (!existing) customers.push({
      id: customerId, name, demo: true, email: name.toLowerCase().replaceAll(' ', '.') + '@example.com',
      phone: '', company, marketing: ![4, 10, 15, 23, 27].includes(i), service: ![11, 18, 30].includes(i)
    })
    const expired = due === 'afgelopen'
    const recent = due === 'geleverd'
    const active = expired || recent || typeof due === 'number'
    const stage = active ? 'active' : due
    const accepted = active || stage === 'confirmed'
    const heat = stage === 'lost' || i === 23 ? 'Koud' : accepted || i === 25 ? 'Heet' : 'Warm'
    const deliveryBy = active ? staff[(rep + 2) % 4] : ''
    const end = expired ? shift(day(plan === 1 ? 23 : 72), plan === 1 ? -24 : -12)
      : recent ? day(-1, shift(day(-7), months)) : active ? day(due) : ''
    const start = recent ? day(-7) : active ? day(1, shift(end, -months)) : ''
    let lastService = age ? day(-age) : ''
    const sent = active ? day(-19 - i % 9, start) : day(-value)
    const revision = [0, 8, 24, 27].includes(i)
    const created = stage === 'lead' ? sent : day(revision ? -6 : -2, sent)
    const offers = []
    const periods = []
    const history = []
    const log = (date, by, text) => history.push({date, by, text})
    log(created, seller, 'Leasevraag voor ' + bike + ' besproken in de winkel.')
    if (stage === 'lead') {
      log(today, seller, i === 22 ? 'Klant vraagt een proefrit op zaterdag.' : 'Klant vraagt de fietsregeling op bij HR.')
    } else {
      if (revision) offers.push({number: 'OF-' + (5400 + i * 2), sent: day(-4, sent)})
      offers.push({number: 'OF-' + (5401 + i * 2), sent})
      log(sent, seller, revision ? 'Bijgewerkte offerte met accessoires verstuurd.' : 'Offerte verstuurd naar de klant.')
    }
    if (stage === 'confirmed') log(day(6, sent), seller, 'Klant en ' + partner + ' gaven akkoord. Aflevering in te plannen.')
    if (stage === 'lost') log(day(12, sent), seller, i === 29 ? 'Klant kiest voor een privéaankoop.' : 'Werkgever stelt leasing uit.')
    const announced = i === 0 ? shift(end, -3) : ''
    if (active) {
      log(start, deliveryBy, 'Fiets afgeleverd en contract geactiveerd bij ' + partner + '.')
      if (announced) log(announced, seller, 'Klant gemaild over het contracteinde en de keuze voor een volgende fiets.')
      else if (lastService) log(lastService, 'Berten', 'Onderhoud uitgevoerd. Fiets opgehaald.')
      const annual = [4, 5, 6, 7].includes(plan)
      const afterEnd = plan === 0 || plan === 1
      let until = plan === 1 ? shift(end, 60 - months) : plan === 0 ? shift(end, 12) : end
      if (annual) {
        let back = 0
        while (shift(end, back - 12) >= today) back -= 12
        until = shift(end, back)
      }
      const from = annual ? day(1, shift(until, -12)) : start
      const checked = day(-((i * 3) % 14 + 1))
      const period = {
        id: 'P-' + (8800 + i), type: typeof value === 'number' ? 'bedrag' : value,
        start: from, end: until, invoiceBy: annual ? until : '',
        balance: typeof value === 'number' ? value : null, checked: checked < from ? from : checked,
        by: 'Berten', afterEnd, status: 'open', approved: 0, invoiced: 0, paid: 0, appointment: ''
      }
      // Verschillende stappen in de werkvoorraad op de eerste dag van de pilot.
      const record = (date, text) => history.push({ periodId: period.id, date, by: 'Berten', text })
      if (name === 'Wout Maes') {
        period.creditEntries = [
          {kind:'claim',cents:12500,reference:'DEMO-A-18',date:day(-4),by:'Berten'},
          {kind:'receipt',cents:10000,reference:'DEMO-O-18',date:day(-1),by:'Berten'}
        ]
        period.checked=day(-4)
        record(day(-4),'Voorbeeld · € 125 aangevraagd voor klanttegoed.')
        record(day(-1),'Voorbeeld · € 100 ontvangen. Boeking op de klantenfiche controleren.')
      } else if (name === 'Lotte Wouters') {
        period.submitBy = day(12)
      } else if (name === 'Younes El Amrani' || name === 'Frauke Hermans') {
        const dueToday = name === 'Younes El Amrani'
        const contactNote = dueToday ? 'Niet bereikt. Opnieuw proberen na 16 uur.' : 'Niet bereikt. Opnieuw proberen tijdens de middagpauze.'
        Object.assign(period, { owner: 'Berten', response: 'attempt', contactOn: day(-3),
          followUp: dueToday ? today : day(-1), contactNote })
        record(period.contactOn, contactNote)
      } else if (name === 'An Van den Berg') {
        Object.assign(period, { owner: 'Berten', response: 'contact', contactOn: day(-2),
          appointment: day(10), contactNote: 'Onderhoud en controle van de remmen afgesproken.' })
        record(period.contactOn, period.contactNote)
      } else if (name === 'Bram De Smet') {
        lastService = day(-2)
        Object.assign(period, { owner: 'Berten', workOn: lastService, workReference: 'WB-1048', awaitingInvoice: true })
        record(lastService, 'Onderhoud uitgevoerd. Werkbon WB-1048 moet nog gefactureerd worden.')
      } else if (name === 'Fatima Ait Ali') {
        lastService = day(-10)
        Object.assign(period, { owner: 'Berten', workOn: lastService, invoice: 'DEMO-2048', submittedOn: day(-6),
          approved: 120, invoiced: 120, paid: 80, checked: day(-2) })
        record(lastService, 'Onderhoud uitgevoerd en fiets opgehaald.')
        record(day(-6), 'Factuur DEMO-2048 van € 120 ingediend bij Cycle Valley.')
        record(period.checked, '€ 80 ontvangen voor DEMO-2048. Nog € 40 te ontvangen. Restsaldo van € 175 bevestigd.')
      }
      periods.push(period)
    }
    return {
      id: 'D-' + (1042 - i), customerId, company, seller, brand, model, partner, heat, stage, created,
      offers, approval: {client: accepted || i === 25, partner: accepted}, deliveryBy,
      frame: active ? 'DEMO' + (8526100 + i) : '', contractNo: active ? 'LS-' + (26220 + i) : '',
      start, end, periods, lastService, renewal: expired?'declined':'open', previousId: '', history,
      survey:active && !recent ? day(7,start) : '',
      ...(announced && {announced})
    }
  })
  return {schema: 1, customers, cases}
}
