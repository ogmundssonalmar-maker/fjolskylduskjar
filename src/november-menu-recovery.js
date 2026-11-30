import { household } from './household.js';
import { generateWeeklyDraft } from './menu-automation.js';
import { readKronanLibrary } from './kronan.js';

const week = '2026-11-30';
const respond = (body, status = 200) => Response.json(body, { status, headers:{ 'Cache-Control':'private, no-store' } });

export async function recoverNovemberDraft(request, env) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!['GET','POST'].includes(request.method) || !token ||
      new URL(request.url).hostname !== 'fjolskylduskjar.ogmundssonalmar.workers.dev' ||
      Date.now() >= Date.parse('2026-11-30T09:18:48+00:00')) return respond({ error:'Not found.' },404);
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
  if (digest !== 'b045f5bd736b2da12795e965399eabf836c3b60fe2386f706a4e60f7609e04e3') return respond({ error:'Not found.' },404);
  const read = async () => {
    const result = await household(new Request(new URL('/api/household/menu?week=' + week, request.url)),env);
    const state = await result.json();
    return { version:state.version, status:state.status, meals:state.meals.length,
      sourced:state.meals.filter(meal => meal.source === 'Krónan' && meal.recipe?.instructions && meal.url).length };
  };
  const table = await env.DB.prepare("SELECT name FROM sqlite_master WHERE name = 'menu_generation'").first();
  const reserved = Boolean(table && await env.DB.prepare('SELECT week FROM menu_generation WHERE week = ?').bind(week).first());
  const enabled = env.WEEKLY_MENU_AUTOMATION_ENABLED === 'true';
  const library = (await readKronanLibrary(env.DB)).size;
  const before = await read();
  const attempted = request.method === 'POST' && before.version === 0 && before.meals === 0 && !reserved && enabled;
  if (attempted) await generateWeeklyDraft(env,Date.parse('2026-11-29T17:00:00Z'));
  return respond({ week, before, reserved, enabled, library, attempted, after:attempted ? await read() : before });
}
