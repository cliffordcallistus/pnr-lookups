'use strict';
(function workerEntry() {
  const engine = globalThis.MyPOIEngine;
  if (!engine || !['parse','tokenize','readTVL','derive','route','pretty','dateParts','localInstant','contacts','fillTemplate']
      .every(name => typeof engine[name] === 'function')) throw Error('Invalid engine API');

  const calendarDay = ({y,m,d}) => Date.UTC(y,m-1,d);
  const cancelled = new Set(['XX','HX','UN','UC','NO']);
  const activeFlights = book => book.flights.filter(flight => !cancelled.has(flight.status));
  // Published Economy booking classes for carriers serving New Zealand.
  // A published subset is intentional. Unmapped classes stay for manual review.
  const economyClasses = {
    AA:'Y B H K M L V G S N Q O',
    AC:'Y B M U H L K Q V W S T',
    CA:'Y B M U H Q V W S T L K P',
    CX:'Y B H K M L V S N Q O',
    EK:'V T L Q S K U B M R X Y',
    FJ:'Y B H K L W V S N Q O T G R',
    MH:'Y B H K M L V S N Q O',
    NZ:'Y B M H Q V W T L S G K',
    QF:'X E N O Q G K L M S V B H Y',
    QR:'Y B H K M L V N S W O T Q',
    SQ:'K V N Q W H M E B Y',
    UA:'Y B E G H K L M Q S T U V W',
    VA:'Y B W H K L R E O N V P Q T I S',
  };
  const arrivalAirports = new Map([
    ['AKL','Auckland'], ['CHC','Christchurch'], ['DUD','Dunedin'], ['HLZ','Hamilton'],
    ['ROT','Rotorua'], ['WLG','Wellington'], ['ZQN','Queenstown']
  ]);

  function emailArrivalPort(port) {
    const raw = String(port ?? '').trim();
    const city = arrivalAirports.get(raw.split(/\s+/, 1)[0].toUpperCase());
    return city ? city + ' International Airport' : raw;
  }

  const isNzAirport = (code, air) => air.airports[code]?.country === 'NZ' || air.nzCodes.includes(code);
  // UN M49 ISO crosswalk and a conservative subset for departure outside the named regions.
  const passportCountryCodes = Object.fromEntries([
    'AD:AND AE:ARE AF:AFG AG:ATG AI:AIA AL:ALB AM:ARM AO:AGO AQ:ATA AR:ARG AS:ASM AT:AUT',
    'AU:AUS AW:ABW AX:ALA AZ:AZE BA:BIH BB:BRB BD:BGD BE:BEL BF:BFA BG:BGR BH:BHR BI:BDI',
    'BJ:BEN BL:BLM BM:BMU BN:BRN BO:BOL BQ:BES BR:BRA BS:BHS BT:BTN BV:BVT BW:BWA BY:BLR',
    'BZ:BLZ CA:CAN CC:CCK CD:COD CF:CAF CG:COG CH:CHE CI:CIV CK:COK CL:CHL CM:CMR CN:CHN',
    'CO:COL CR:CRI CU:CUB CV:CPV CW:CUW CX:CXR CY:CYP CZ:CZE DE:DEU DJ:DJI DK:DNK DM:DMA',
    'DO:DOM DZ:DZA EC:ECU EE:EST EG:EGY EH:ESH ER:ERI ES:ESP ET:ETH FI:FIN FJ:FJI FK:FLK',
    'FM:FSM FO:FRO FR:FRA GA:GAB GB:GBR GD:GRD GE:GEO GF:GUF GG:GGY GH:GHA GI:GIB GL:GRL',
    'GM:GMB GN:GIN GP:GLP GQ:GNQ GR:GRC GS:SGS GT:GTM GU:GUM GW:GNB GY:GUY HK:HKG HM:HMD',
    'HN:HND HR:HRV HT:HTI HU:HUN ID:IDN IE:IRL IL:ISR IM:IMN IN:IND IO:IOT IQ:IRQ IR:IRN',
    'IS:ISL IT:ITA JE:JEY JM:JAM JO:JOR JP:JPN KE:KEN KG:KGZ KH:KHM KI:KIR KM:COM KN:KNA',
    'KP:PRK KR:KOR KW:KWT KY:CYM KZ:KAZ LA:LAO LB:LBN LC:LCA LI:LIE LK:LKA LR:LBR LS:LSO',
    'LT:LTU LU:LUX LV:LVA LY:LBY MA:MAR MC:MCO MD:MDA ME:MNE MF:MAF MG:MDG MH:MHL MK:MKD',
    'ML:MLI MM:MMR MN:MNG MO:MAC MP:MNP MQ:MTQ MR:MRT MS:MSR MT:MLT MU:MUS MV:MDV MW:MWI',
    'MX:MEX MY:MYS MZ:MOZ NA:NAM NC:NCL NE:NER NF:NFK NG:NGA NI:NIC NL:NLD NO:NOR NP:NPL',
    'NR:NRU NU:NIU NZ:NZL OM:OMN PA:PAN PE:PER PF:PYF PG:PNG PH:PHL PK:PAK PL:POL PM:SPM',
    'PN:PCN PR:PRI PS:PSE PT:PRT PW:PLW PY:PRY QA:QAT RE:REU RO:ROU RS:SRB RU:RUS RW:RWA',
    'SA:SAU SB:SLB SC:SYC SD:SDN SE:SWE SG:SGP SH:SHN SI:SVN SJ:SJM SK:SVK SL:SLE SM:SMR',
    'SN:SEN SO:SOM SR:SUR SS:SSD ST:STP SV:SLV SX:SXM SY:SYR SZ:SWZ TC:TCA TD:TCD TF:ATF',
    'TG:TGO TH:THA TJ:TJK TK:TKL TL:TLS TM:TKM TN:TUN TO:TON TR:TUR TT:TTO TV:TUV TZ:TZA',
    'UA:UKR UG:UGA UM:UMI US:USA UY:URY UZ:UZB VA:VAT VC:VCT VE:VEN VG:VGB VI:VIR VN:VNM',
    'VU:VUT WF:WLF WS:WSM YE:YEM YT:MYT ZA:ZAF ZM:ZMB ZW:ZWE',
  ].join(' ').split(' ').map(pair => pair.split(':')));
  const knownNationalityCodes = new Set(Object.values(passportCountryCodes));
  const outsideDepartureRegions = new Set([
    'AE AF AM AO AR AS AZ BD BF BH BI BJ BN BO BR BT BW CD CF CG CI CL CM CN CO',
    'CV DJ DZ EC EG EH ER ET FJ FM GA GE GH GM GN GQ GU GW GY HK ID IL IN IQ IR',
    'JO JP KE KG KH KI KM KP KR KW KZ LA LB LK LR LS LY MA MG MH ML MM MN MO MP',
    'MR MU MV MW MY MZ NA NE NG NP NR NZ OM PE PG PH PK PS PW PY QA RW SA SB SC',
    'SD SG SL SN SO SR SS ST SY SZ TD TG TH TJ TL TM TN TO TV TZ UG UM UY UZ VE',
    'VN VU WS YE ZA ZM ZW',
  ].join(' ').split(' '));

  function matchesPushedFlight(flight, segments) {
    if (!flight.depDate) return false;
    const start = segments.findLastIndex(segment => segment.index < flight.index && segment.tag === 'UNH');
    if (start < 0 || segments[start].c[1]?.[0] !== 'PNRGOV') return false;
    const end = segments.findIndex((segment, index) => index > start &&
      ['SRC','UNH','UNT','UNZ'].includes(segment.tag));
    if (end < 0 || segments[end].tag !== 'SRC' || segments[end].index >= flight.index) return false;
    const headers = segments.slice(start + 1, end).filter(segment => segment.tag === 'TVL');
    if (headers.length !== 1) return false;
    const header = engine.readTVL(headers[0], flight.depDate.y);
    const number = value => value.replace(/^0+(?=\d)/, '');
    return Boolean(header && header.dep === flight.dep && header.arr === flight.arr &&
      header.carrier === flight.carrier && number(header.flight) === number(flight.flight) &&
      header.depDate?.key === flight.depDate.key &&
      (!header.depTime || header.depTime === flight.depTime) &&
      (!header.arrDate || header.arrDate.key === flight.arrDate?.key));
  }

  function recordedOperator(flight) {
    return flight.operatingCarrier || (flight.operatingFlight ? '' : flight.carrier);
  }

  function departureCountry(book, arrival, {airports,nzCodes}) {
    const trip = engine.route(book, airports, nzCodes);
    const country = airports[arrival.dep]?.country;
    if (trip.arrival?.index !== arrival.index ||
        trip.warnings.includes('Itinerary is disconnected; check origin and transit ports.') ||
        !country || airports[trip.origin]?.country !== country) return '';
    return country;
  }

  function confirmedPlaces(flight, sourceByIndex) {
    const following = sourceByIndex.get(flight.index + 1);
    const rpi = following?.tag === 'TRA' ? sourceByIndex.get(flight.index + 2) : following;
    const quantity = rpi?.c[0]?.[0] ?? '';
    return rpi?.tag === 'RPI' && rpi.c[1]?.[0] === 'HK' && /^\d+$/.test(quantity)
      ? Number(quantity) : null;
  }

  function sharedAgeArrival(book, air, segments, sourceByIndex) {
    const {passengers} = book;
    if (passengers.length < 2 ||
        book.warnings.includes('An open, non-air or incomplete travel segment needs manual review.') ||
        !passengers.every(pax => pax.type === 'A' && pax.ref) ||
        new Set(passengers.map(pax => pax.ref)).size !== passengers.length) return null;

    // The pushed leg must have a confirmed place for every identified adult.
    const arrivals = activeFlights(book).filter(flight => flight.status === 'HK' && flight.arrDate &&
      !isNzAirport(flight.dep, air) && isNzAirport(flight.arr, air) &&
      matchesPushedFlight(flight, segments));
    if (arrivals.length !== 1) return null;
    const [arrival] = arrivals;
    return confirmedPlaces(arrival, sourceByIndex) === passengers.length ? arrival.arrDate : null;
  }

  function bookedItinerary(book, air, segments, sourceByIndex) {
    // The parser does not link each flight segment to an individual member of a group.
    if (book.passengers.length !== 1 ||
        book.warnings.includes('An open, non-air or incomplete travel segment needs manual review.')) return {};
    const {airports} = air;
    const nz = code => isNzAirport(code, air);
    const flights = activeFlights(book);
    const entries = flights.filter(flight => !nz(flight.dep) && nz(flight.arr));
    const exits = flights.filter(flight => nz(flight.dep) && !nz(flight.arr));
    const candidates = entries.filter(flight => flight.status === 'HK' && flight.arrDate &&
      (entries.length === 1 || matchesPushedFlight(flight, segments)));
    if (candidates.length !== 1) return {};
    const [arrival] = candidates;
    const arrivalDate = arrival.arrDate;
    const oneConfirmedSeat = confirmedPlaces(arrival, sourceByIndex) === 1;
    const facts = {arrivalDate, oneConfirmedSeat, departureCountry:departureCountry(book, arrival, air)};
    const arrived = engine.localInstant(arrivalDate, arrival.arrTime, airports[arrival.arr]?.tz).ms;
    if (!Number.isFinite(arrived)) return facts;
    const departureInstant = flight => engine.localInstant(flight.depDate, flight.depTime, airports[flight.dep]?.tz).ms;
    let visitExits = exits;
    let visitLegs;
    if (entries.length > 1) {
      const otherArrivals = entries.filter(flight => flight !== arrival).map(flight => ({
        flight,
        arrival:engine.localInstant(flight.arrDate, flight.arrTime, airports[flight.arr]?.tz).ms,
      }));
      if (otherArrivals.some(({arrival}) => !Number.isFinite(arrival)) ||
          !exits.every(flight => Number.isFinite(departureInstant(flight)))) return facts;
      const laterDepartures = otherArrivals.filter(({arrival}) => arrival > arrived)
        .map(({flight}) => departureInstant(flight));
      if (!laterDepartures.length || !laterDepartures.every(Number.isFinite)) return facts;
      const nextTrip = Math.min(...laterDepartures);
      visitExits = exits.filter(flight => {
        const departure = departureInstant(flight);
        return departure > arrived && departure < nextTrip;
      });
      const [exit] = visitExits;
      if (visitExits.length === 1 && exit.status === 'HK') {
        const domestic = flights.filter(flight => nz(flight.dep) && nz(flight.arr));
        if (domestic.every(flight => Number.isFinite(departureInstant(flight)))) {
          const end = departureInstant(exit);
          visitLegs = [arrival, ...domestic.filter(flight => {
            const departure = departureInstant(flight);
            return departure >= arrived && departure < end;
          }), exit];
        }
      }
    }
    const [onward] = visitExits;
    if (visitExits.length !== 1 || onward.status !== 'HK' || !onward.depDate) return facts;
    const departed = engine.localInstant(onward.depDate, onward.depTime, airports[onward.dep]?.tz).ms;
    if (!Number.isFinite(departed) || departed <= arrived) return facts;
    const threshold = new Date(Date.UTC(arrivalDate.y, arrivalDate.m + 1, 1));
    const lastDay = new Date(Date.UTC(threshold.getUTCFullYear(), threshold.getUTCMonth() + 1, 0)).getUTCDate();
    threshold.setUTCDate(Math.min(arrivalDate.d, lastDay));
    const onwardDay = calendarDay(onward.depDate);
    return {
      ...facts,
      visitLegs,
      stayDays:(onwardDay - calendarDay(arrivalDate)) / 86400000,
      atLeastTwoMonths:onwardDay >= threshold.getTime(),
      differentCarrier: /^[A-Z0-9]{2}$/.test(recordedOperator(arrival)) &&
        /^[A-Z0-9]{2}$/.test(recordedOperator(onward)) &&
        arrival.carrier !== onward.carrier && recordedOperator(arrival) !== recordedOperator(onward),
    };
  }

  function documentFacts(pax, arrival, departureCountry) {
    const document = pax.details;
    if (document.docType !== 'P' || !document.docNo ||
        pax.type === 'IN' || ['MI','FI'].includes(document.sex)) return {};
    const agrees = key => document[key] && pax.docs.every(item => !item[key] || item[key] === document[key]);
    const male = document.sex === 'M' && agrees('sex');
    const departureNationality = passportCountryCodes[departureCountry];
    const differentNationality = Boolean(departureNationality && agrees('nationality') &&
      knownNationalityCodes.has(document.nationality) && document.nationality !== departureNationality);
    const birth = arrival && agrees('dob') && engine.dateParts(document.dob, 'birth', arrival.y);
    if (!birth || calendarDay(birth) > calendarDay(arrival)) return {male,differentNationality};
    const beforeBirthday = arrival.m < birth.m || (arrival.m === birth.m && arrival.d < birth.d);
    return {male,differentNationality,ageOnArrival:arrival.y - birth.y - Number(beforeBirthday)};
  }

  function economyBooking(book, air, sourceByIndex, visitLegs) {
    if (book.passengers.length !== 1) return false;
    const localLegs = visitLegs ?? activeFlights(book).filter(flight => isNzAirport(flight.dep, air) || isNzAirport(flight.arr, air));
    return localLegs.length > 0 && localLegs.every(flight => {
      const segment = sourceByIndex.get(flight.index);
      const reportedOperator = segment?.c[3]?.[1];
      if (flight.status !== 'HK' || flight.carrier !== recordedOperator(flight) ||
          segment?.tag !== 'TVL' || (reportedOperator && reportedOperator !== flight.carrier)) return false;
      // Jetstar's published fleet has only Economy on these specific Airbus types.
      if (flight.carrier === 'JQ') {
        const equipment = sourceByIndex.get(flight.index + 1)?.tag === 'RPI'
          ? sourceByIndex.get(flight.index + 2) : sourceByIndex.get(flight.index + 1);
        return equipment?.tag === 'APD' && ['320','32N','321','32Q'].includes(equipment.c[0]?.[0]);
      }
      return economyClasses[flight.carrier]?.split(' ').includes(segment.c[4]?.[1]) === true;
    });
  }

  function explicitItineraryMarkers(book, segments, bookingCount, air) {
    if (bookingCount !== 1 || book.passengers.length !== 1) return {};
    const start = segments.findIndex(segment => segment.index === book.passengers[0].index && segment.tag === 'TIF');
    if (start < 0) return {};
    const boundary = segments.findIndex((segment, index) => index > start &&
      ['UNH','UNT','UNE','UNZ','SRC','ABI','SAC'].includes(segment.tag));
    const relevant = segments.slice(start, boundary < 0 ? undefined : boundary);
    const openTicket = relevant.some((segment, index) => {
      if (segment.tag !== 'TVL' || segment.c[4]?.[0] !== 'OPEN') return false;
      const following = relevant[index + 1];
      if (following?.tag === 'RPI' && following.c[1]?.[0] !== 'HK') return false;
      const origin = segment.c[1]?.[0], destination = segment.c[2]?.[0];
      return origin !== destination && Boolean(air.airports[origin] && air.airports[destination]) &&
        (isNzAirport(origin, air) || isNzAirport(destination, air));
    });
    const splitBooking = relevant.some((segment, index) => {
      if (segment.tag !== 'EQN' || !/^[1-9]\d*$/.test(segment.c[0]?.[0] ?? '')) return false;
      const next = relevant[index + 1];
      return next?.tag === 'RCI' && next.c.some(([system, locator, kind]) =>
        kind === 'P' && Boolean(locator) && book.locators.some(current =>
          current.system === system && current.locator !== locator && current.type !== 'P'));
    });
    return {openTicket,splitBooking};
  }

  function singleTicketForTraveller(book, segments, bookingCount) {
    if (bookingCount !== 1 || book.passengers.length !== 1) return null;
    const tickets = segments.filter(segment => segment.tag === 'TKT');
    if (tickets.length !== 1) return null;
    const [ticket] = tickets;
    const [details] = ticket.c;
    const travellerIndex = book.passengers[0].index;
    const passengerSegments = segments.filter(segment => segment.index >= travellerIndex && segment.index < ticket.index);
    if (passengerSegments[0]?.tag !== 'TIF' ||
        passengerSegments.slice(1).some(segment => ['UNH','UNT','SRC','TIF','TVL','ABI','SAC'].includes(segment.tag))) return null;
    if (ticket.c.length !== 1 || !/^\d{13}$/.test(details?.[0] ?? '') ||
        details[1] !== 'T' || !['', '1'].includes(details[2] ?? '') || details.slice(3).some(Boolean)) return null;
    return ticket;
  }

  function cashTicket(book, segments, ticket) {
    if (!ticket || book.payments.length !== 1) return false;
    const [composite] = book.payments;
    const [payment] = composite;
    if (composite.length !== 1 || payment?.[0] !== 'CA' || payment[1]) return false;
    const amount = payment[2];
    if (amount && (!/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0)) return false;

    // The current parser collects payment segments at booking level. Require a
    // single ticket and the standard ticket/payment group before using one.
    const payments = segments.filter(segment => segment.tag === 'FOP');
    if (payments.length !== 1 || ticket.index >= payments[0].index) return false;
    const [paymentSegment] = payments;
    return segments
      .filter(segment => segment.index > ticket.index && segment.index < paymentSegment.index)
      .every(segment => ['MON','PTK','TXD','DAT'].includes(segment.tag));
  }

  addEventListener('message', ({data:{id, method, args}}) => {
    try {
      let result;
      if (method === 'analyse') {
        const [raw, context] = args;
        const parsed = engine.parse(raw);
        const segments = engine.tokenize(raw);
        const sourceByIndex = new Map(segments.map(segment => [segment.index, segment]));
        result = {warnings:parsed.warnings, bookings:parsed.bookings.map(book => {
          const {arrivalDate, oneConfirmedSeat, stayDays, atLeastTwoMonths, differentCarrier, visitLegs, departureCountry} =
            bookedItinerary(book, context.air, segments, sourceByIndex);
          const ageArrival = arrivalDate ?? sharedAgeArrival(book, context.air, segments, sourceByIndex);
          const markers = explicitItineraryMarkers(book, segments, parsed.bookings.length, context.air);
          const singleTicket = singleTicketForTraveller(book, segments, parsed.bookings.length);
          const solo = Boolean(oneConfirmedSeat && parsed.bookings.length === 1 && !markers.splitBooking &&
            !segments.some(segment => segment.tag === 'TIF' && segment.c[0]?.[1] === 'G'));
          return {
            id:book.id, locator:book.locators[0]?.locator,
            stayDays, atLeastTwoMonths, differentCarrier, solo,
            outsideDepartureRegions:outsideDepartureRegions.has(departureCountry),
            economy: !markers.openTicket && economyBooking(book, context.air, sourceByIndex, visitLegs),
            singleTicket: Boolean(singleTicket),
            cash: cashTicket(book, segments, singleTicket),
            ...markers,
            passengers:book.passengers.map(pax => ({
              id:pax.id, surname:pax.surname, given:engine.pretty(pax.given), ref:pax.ref,
              singlePassport:pax.details.docType === 'P' && Boolean(pax.details.docNo),
              derived:engine.derive(book, pax, {...context, parseWarnings:parsed.warnings}),
              documentFacts:documentFacts(pax, ageArrival, departureCountry),
            })),
          };
        })};
      } else if (method === 'arrivalTime') {
        const [date, time, airport, air] = args;
        const zone = air.nzCodes.includes(airport) ? air.airports[airport]?.tz : '';
        result = engine.localInstant(engine.dateParts(date), time, zone).ms ?? null;
      } else if (method === 'email') {
        const [templates, port, carrier, values] = args;
        const record = engine.contacts(templates.contacts)[port + '|' + carrier];
        if (!record?.to.length) result = null;
        else {
          const parts = engine.dateParts(values.dob, 'birth');
          const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
          if (parts) values.dob = String(parts.d).padStart(2,'0') + '/' + months[parts.m-1] + '/' + parts.y;
          values.al = record.name || carrier;
          result = {to:record.to.join('; '), cc:record.cc.join('; '),
            subject:engine.fillTemplate(templates.subject, values), body:engine.fillTemplate(templates.body, {...values, arrPort:emailArrivalPort(values.arrPort)})};
        }
      } else throw Error('Unsupported operation');
      postMessage({id, result});
    } catch {
      postMessage({id, failed:true});
    }
  });
  postMessage({ready:true});
})();
