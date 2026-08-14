// build-pokedex.mjs
// PokeAPI에서 1~9세대 전체 포켓몬(+지역폼/메가진화 등 특수폼)을 미리 받아와
// pokedex.json(기본 정보)과 rarity.json(레어도 등급, 사람이 직접 수정 가능)으로 저장합니다.
//
// 사용법 (인터넷이 되는 로컬 PC에서 1회만 실행하면 됩니다):
//   node build-pokedex.mjs
//
// 완료되면 pokedex.json, rarity.json 을 index.html과 같은 폴더에 넣고 그대로 배포하세요.
// rarity.json이 이미 존재하면 절대 덮어쓰지 않고 rarity.suggested.json으로 따로 저장합니다
// (직접 손으로 조정해둔 레어도 값을 보호하기 위해서입니다).
//
// Node.js 18 이상 (내장 fetch 사용)이 필요합니다.

import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const TOTAL_SPECIES = 1025;
const GEN_RANGES = [[1,151],[152,251],[252,386],[387,493],[494,649],[650,721],[722,809],[810,905],[906,1025]];
function getGeneration(id){
  for(let i=0;i<GEN_RANGES.length;i++){ if(id>=GEN_RANGES[i][0] && id<=GEN_RANGES[i][1]) return i+1; }
  return 9;
}

const TYPE_KO = {normal:'노말',fire:'불꽃',water:'물',electric:'전기',grass:'풀',ice:'얼음',fighting:'격투',
  poison:'독',ground:'땅',flying:'비행',psychic:'에스퍼',bug:'벌레',rock:'바위',ghost:'고스트',
  dragon:'드래곤',dark:'악',steel:'강철',fairy:'페어리'};

const STARTER_BASE = [1,4,7,152,155,158,252,255,258,387,390,393,495,498,501,650,653,656,722,725,728,810,813,816,906,909,912];
const STARTER_IDS = new Set();
STARTER_BASE.forEach(b=>{ for(let i=0;i<3;i++) STARTER_IDS.add(b+i); });

const POPULAR_BONUS = {25:2,26:1,133:2,134:1,135:1,136:1,196:1,197:1,470:1,471:1,700:1,
  6:2,94:1,448:1,658:1,445:1,149:1,143:1,778:1,282:1,132:1};

// 초전설 큐레이션 목록 — 취향에 맞게 자유롭게 수정하세요
const SUPER_LEGENDARY = new Set([150,249,250,382,383,384,483,484,487,643,644,646,
  716,717,718,791,792,800,888,889,890,905,1007,1008]);

const TIER_KO = {1:'일반',2:'레어',3:'슈퍼레어',4:'에픽',5:'전설',6:'초전설',7:'환상'};

function detectFormType(pName, speciesName){
  if(pName===speciesName) return 'basic';
  if(pName.includes('-mega')) return 'mega';
  if(pName.includes('-gmax')) return 'gmax';
  if(pName.includes('-alola')) return 'alola';
  if(pName.includes('-galar')) return 'galar';
  if(pName.includes('-hisui')) return 'hisui';
  if(pName.includes('-paldea')) return 'paldea';
  return 'other';
}
function buildKoName(baseKo, formType, pName){
  switch(formType){
    case 'mega': return pName.endsWith('-x') ? `메가 ${baseKo} X` : pName.endsWith('-y') ? `메가 ${baseKo} Y` : `메가 ${baseKo}`;
    case 'gmax': return `거다이맥스 ${baseKo}`;
    case 'alola': return `알로라 ${baseKo}`;
    case 'galar': return `가라르 ${baseKo}`;
    case 'hisui': return `히스이 ${baseKo}`;
    case 'paldea': return `팔데아 ${baseKo}`;
    case 'other': return `${baseKo} (특수폼)`;
    default: return baseKo;
  }
}
function computeTier(entry){
  if(entry.isMythical) return 7;
  if(SUPER_LEGENDARY.has(entry.speciesId)) return 6;
  if(entry.isLegendary) return 5;
  let score=0; const bst = entry.bst;
  if(bst>=600) score+=4; else if(bst>=550) score+=3; else if(bst>=500) score+=2; else if(bst>=400) score+=1;
  if(entry.evolved) score+=1;
  if(STARTER_IDS.has(entry.speciesId)) score+=1;
  if(POPULAR_BONUS[entry.speciesId]) score+=POPULAR_BONUS[entry.speciesId];
  if(entry.formType==='mega') score+=3;
  else if(entry.formType==='gmax') score+=2;
  else if(['alola','galar','hisui','paldea'].includes(entry.formType)) score+=1;
  else if(entry.formType==='other') score+=1;
  if(score>=6) return 4; if(score>=4) return 3; if(score>=2) return 2; return 1;
}

async function fetchJSON(url, retries=4){
  for(let i=0;i<retries;i++){
    try{
      const res = await fetch(url);
      if(!res.ok) throw new Error('HTTP '+res.status+' '+url);
      return await res.json();
    }catch(e){
      if(i===retries-1) throw e;
      await new Promise(r=>setTimeout(r, 400*(i+1)));
    }
  }
}
async function runPool(items, worker, concurrency){
  let idx=0, done=0;
  async function next(){
    while(idx<items.length){
      const i=idx++;
      try{ await worker(items[i]); }catch(e){ console.error('FAIL', items[i], e.message); }
      done++;
      if(done % 25 === 0) process.stdout.write(`\r진행: ${done}/${items.length}`);
    }
  }
  await Promise.all(Array.from({length:concurrency}, next));
  process.stdout.write(`\r진행: ${items.length}/${items.length}\n`);
}

async function main(){
  const entries = [];
  const rarityRows = [];
  const ids = Array.from({length:TOTAL_SPECIES}, (_,i)=>i+1);

  await runPool(ids, async (speciesId)=>{
    const species = await fetchJSON(`https://pokeapi.co/api/v2/pokemon-species/${speciesId}`);
    const koNameObj = (species.names||[]).find(n=>n.language && n.language.name==='ko');
    const speciesKoName = koNameObj ? koNameObj.name : species.name;
    const gen = getGeneration(speciesId);
    const evolved = !!species.evolves_from_species;
    const isLegendary = !!species.is_legendary;
    const isMythical = !!species.is_mythical;
    const varieties = (species.varieties && species.varieties.length) ? species.varieties
      : [{pokemon:{name:species.name, url:`https://pokeapi.co/api/v2/pokemon/${speciesId}/`}}];

    for(const v of varieties){
      try{
        const p = await fetchJSON(v.pokemon.url);
        const bst = p.stats.reduce((s,x)=>s+x.base_stat,0);
        const typesEn = p.types.map(t=>t.type.name);
        const types = typesEn.map(t=> TYPE_KO[t] || t);
        const art = p.sprites?.other?.['official-artwork'];
        const sprite = art?.front_default || p.sprites?.front_default || '';
        const spriteShiny = art?.front_shiny || p.sprites?.front_shiny || sprite;
        if(!sprite) continue;
        const formType = detectFormType(p.name, species.name);
        const name = buildKoName(speciesKoName, formType, p.name);
        const flagEntry = { speciesId, bst, isLegendary, isMythical, evolved, formType };
        const tier = computeTier(flagEntry);
        entries.push({ formId:p.id, speciesId, dexNumber:speciesId, name, generation:gen,
          types, typesEn, bst, isLegendary, isMythical, evolved, formType, sprite, spriteShiny });
        rarityRows.push({ formId:p.id, dexNumber:speciesId, name, tier, tierName:TIER_KO[tier] });
      }catch(e){ console.error('variety fetch fail', v?.pokemon?.name, e.message); }
    }
  }, 10);

  entries.sort((a,b)=> a.dexNumber-b.dexNumber || a.formId-b.formId);
  rarityRows.sort((a,b)=> a.dexNumber-b.dexNumber || a.formId-b.formId);

  await writeFile('pokedex.json', JSON.stringify(entries));
  console.log(`\npokedex.json 저장 완료 (${entries.length}개 항목)`);

  if(existsSync('rarity.json')){
    await writeFile('rarity.suggested.json', JSON.stringify(rarityRows, null, 2));
    console.log('rarity.json이 이미 존재해서 덮어쓰지 않았습니다. 새로 계산된 값은 rarity.suggested.json에 저장했어요.');
  }else{
    await writeFile('rarity.json', JSON.stringify(rarityRows, null, 2));
    console.log(`rarity.json 저장 완료 (${rarityRows.length}개 항목) — 등급(tier)을 직접 열어서 조정할 수 있어요. (1=일반 … 7=환상)`);
  }
}

main().catch(e=>{ console.error(e); process.exit(1); });
