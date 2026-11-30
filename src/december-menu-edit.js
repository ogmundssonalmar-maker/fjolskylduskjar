import { household } from './household.js';
import { readKronanLibrary } from './kronan.js';

const week = '2026-11-30';
const pizza = {
  date:'2026-12-04', name:'Heimagerð pítsa', minutes:100, source:'Deig aðlagað úr uppskrift Krónunnar',
  url:'https://kronan.is/uppskriftir/pizzadeig',
  ingredients:["400 g Tipo 00 hveiti", "100 g semolina hveiti", "1/2 tsk. fínt sjávarsalt", "7 g þurrger",
    "1½ tsk. sykur", "2 msk. ólífuolía", "200 ml pítsasósa", "250 g rifinn mozzarellaostur"],
  recipe:{ title:'Heimagerð pítsa með deigi frá grunni', servings:4, instructions:
    'Blandið 325 ml af volgu vatni við ger, sykur og olíu. Hnoðið saman við hveitið og saltið þar til deigið er slétt. ' +
    'Hyljið og látið hefast í um klukkustund.\n\nSkiptið deiginu í tvo eða þrjá botna og fletjið út. Setjið sósu, ost og álegg að eigin vali á.\n\n' +
    'Bakið eina pítsu í einu á heitri plötu við 250 °C í 8–12 mínútur, þar til kantarnir gyllast og osturinn bráðnar.' },
};
const noDinner = { date:'2026-12-03', name:'Enginn kvöldmatur' };
const respond = (body, status = 200) => Response.json(body, { status, headers:{ 'Cache-Control':'private, no-store' } });
const isPasta = ({ name, url }) => /pasta|spaget|spaghet|lasagn|lasanj|alfredo|carbonara|tortellini|tagliatelle|linguine|makarón/iu.test(name + ' ' + url);
const dateFor = index => new Date(Date.parse(week + 'T00:00:00Z') + index * 86400000).toISOString().slice(0, 10);

export async function editDecemberDraft(request, env) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (request.method !== 'POST' || !token ||
      new URL(request.url).hostname !== 'fjolskylduskjar.ogmundssonalmar.workers.dev' ||
      Date.now() >= Date.parse('2026-11-30T11:18:17+00:00')) return respond({ error:'Not found.' },404);
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
  if (digest !== '9e99a5be0fb9b2fcbab8e01f7386c938cceee680507246bcf3e6429e3cd8af14') return respond({ error:'Not found.' },404);

  const url = new URL('/api/household/menu?week=' + week, request.url);
  const read = await household(new Request(url),env);
  if (!read.ok) return respond({ error:'The current menu could not be read.' },read.status);
  const current = await read.json();
  if (current.version < 1 || current.meals.length !== 7) return respond({ error:'The weekly draft was not found.' },409);
  const before = current.meals.filter(isPasta).length;
  if (current.meals[3].name === noDinner.name && current.meals[4].name === pizza.name &&
      current.meals[4].url === pizza.url && before <= 1) {
    return respond({ week, status:current.status, beforePasta:before, afterPasta:before,
      thursday:current.meals[3].name, friday:current.meals[4].name, replacements:[] });
  }

  const proposed = [noDinner, pizza];
  const used = new Set(current.meals.map(meal => meal.url).filter(Boolean));
  const library = await readKronanLibrary(env.DB);
  const extras = ['graenmetissupa','fajitas_graenmetis','fiskibollur_lindaben','chana_masala','ostafylltar_kjotbollur']
    .map(key => library.get(key)).filter(meal => meal && !used.has(meal.url));
  let allowance = Math.min(1, Math.max(0, before - 1));
  const replacements = [];
  for (const [index,meal] of current.meals.entries()) {
    if (index === 3 || index === 4 || !isPasta(meal)) continue;
    if (allowance > 0) {
      allowance--;
      continue;
    }
    const replacement = extras.shift();
    if (!replacement) return respond({ error:'A different saved recipe could not be selected.' },409);
    proposed.push({ ...replacement, date:dateFor(index) });
    replacements.push({ day:dateFor(index), name:replacement.name });
  }

  const write = await household(new Request(url,{method:'POST',
    headers:{ Origin:url.origin,'Content-Type':'application/json' },
    body:JSON.stringify({version:current.version,data:{week,meals:proposed}}),
  }),env);
  if (!write.ok) return respond({ error:'The revised draft could not be saved.' },write.status);
  const after = await write.json();
  return respond({ week,status:after.status,beforePasta:before,afterPasta:after.meals.filter(isPasta).length,
    thursday:after.meals[3].name,friday:after.meals[4].name,replacements });
}
