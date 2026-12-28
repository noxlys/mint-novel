'use strict';

// Both backends expose the same lookup result even before a library is installed.
const DICT = {
  one: { type: 'num. ', means: '一；一个', uk: '/wʌn/', us: '/wʌn/' },
  dollar: { type: 'n. ', means: '美元', uk: '/ˈdɒlə/', us: '/ˈdɑːlər/' },
  and: { type: 'conj. ', means: '和；并且', uk: '/ænd/', us: '/ænd/' },
  eighty: { type: 'num. ', means: '八十', uk: '/ˈeɪti/', us: '/ˈeɪti/' },
  seven: { type: 'num. ', means: '七', uk: '/ˈsevn/', us: '/ˈsevn/' },
  cents: { type: 'n. ', means: '分（货币单位）', uk: '/sents/', us: '/sents/' },
  that: { type: 'pron. ', means: '那；那个', uk: '/ðæt/', us: '/ðæt/' },
  was: { type: 'v. ', means: '是（be 的过去式）', uk: '/wɒz/', us: '/wʌz/' },
  all: { type: 'pron. ', means: '全部；所有', uk: '/ɔːl/', us: '/ɔːl/' },
  della: { type: 'n. ', means: '德拉（人名）', uk: '/ˈdelə/', us: '/ˈdelə/' },
  counted: { type: 'v. ', means: '数；计算', uk: '/ˈkaʊntɪd/', us: '/ˈkaʊntɪd/' },
  it: { type: 'pron. ', means: '它', uk: '/ɪt/', us: '/ɪt/' },
  three: { type: 'num. ', means: '三', uk: '/θriː/', us: '/θriː/' },
  times: { type: 'n. ', means: '次；倍数', uk: '/taɪmz/', us: '/taɪmz/' },
  still: { type: 'adv. ', means: '仍然；还', uk: '/stɪl/', us: '/stɪl/' },
  only: { type: 'adv. ', means: '仅仅；只', uk: '/ˈəʊnli/', us: '/ˈoʊnli/' },
  tomorrow: { type: 'n. ', means: '明天', uk: '/təˈmɒrəʊ/', us: '/təˈmɑːroʊ/' },
  would: { type: 'aux. ', means: '将会；愿意', uk: '/wʊd/', us: '/wʊd/' },
  be: { type: 'v. ', means: '是；成为', uk: '/biː/', us: '/biː/' },
  christmas: { type: 'n. ', means: '圣诞节', uk: '/ˈkrɪsməs/', us: '/ˈkrɪsməs/' },
  day: { type: 'n. ', means: '天；日子', uk: '/deɪ/', us: '/deɪ/' },
  she: { type: 'pron. ', means: '她', uk: '/ʃiː/', us: '/ʃiː/' },
  had: { type: 'v. ', means: '有（have 的过去式）', uk: '/hæd/', us: '/hæd/' },
  buy: { type: 'v. ', means: '买；购买', uk: '/baɪ/', us: '/baɪ/' },
  jim: { type: 'n. ', means: '吉姆（人名）', uk: '/dʒɪm/', us: '/dʒɪm/' },
  present: { type: 'n. ', means: '礼物', uk: '/ˈpreznt/', us: '/ˈpreznt/' },
  sat: { type: 'v. ', means: '坐（sit 的过去式）', uk: '/sæt/', us: '/sæt/' },
  down: { type: 'adv. ', means: '向下；坐下', uk: '/daʊn/', us: '/daʊn/' },
  by: { type: 'prep. ', means: '在……旁边', uk: '/baɪ/', us: '/baɪ/' },
  window: { type: 'n. ', means: '窗户', uk: '/ˈwɪndəʊ/', us: '/ˈwɪndoʊ/' },
  looked: { type: 'v. ', means: '看；注视', uk: '/lʊkt/', us: '/lʊkt/' },
  out: { type: 'adv. ', means: '向外；在外', uk: '/aʊt/', us: '/aʊt/' },
  at: { type: 'prep. ', means: '在；向', uk: '/æt/', us: '/æt/' },
  grey: { type: 'adj. ', means: '灰色的', uk: '/ɡreɪ/', us: '/ɡreɪ/' },
  street: { type: 'n. ', means: '街道', uk: '/striːt/', us: '/striːt/' },
  then: { type: 'adv. ', means: '然后；那时', uk: '/ðen/', us: '/ðen/' },
  stood: { type: 'v. ', means: '站立（stand 的过去式）', uk: '/stʊd/', us: '/stʊd/' },
  up: { type: 'adv. ', means: '向上；起来', uk: '/ʌp/', us: '/ʌp/' },
  let: { type: 'v. ', means: '让；允许', uk: '/let/', us: '/let/' },
  her: { type: 'pron. ', means: '她的；她', uk: '/hɜː/', us: '/hɜːr/' },
  long: { type: 'adj. ', means: '长的', uk: '/lɒŋ/', us: '/lɔːŋ/' },
  beautiful: { type: 'adj. ', means: '美丽的', uk: '/ˈbjuːtɪfl/', us: '/ˈbjuːtɪfl/' },
  hair: { type: 'n. ', means: '头发', uk: '/heə/', us: '/her/' },
  shop: { type: 'n. ', means: '商店', uk: '/ʃɒp/', us: '/ʃɑːp/' },
  across: { type: 'prep. ', means: '穿过；在……对面', uk: '/əˈkrɒs/', us: '/əˈkrɔːs/' },
  bought: { type: 'v. ', means: '买（buy 的过去式）', uk: '/bɔːt/', us: '/bɔːt/' },
  knew: { type: 'v. ', means: '知道（know 的过去式）', uk: '/njuː/', us: '/nuː/' },
  what: { type: 'pron. ', means: '什么', uk: '/wɒt/', us: '/wʌt/' },
  have: { type: 'v. ', means: '有；拥有', uk: '/hæv/', us: '/hæv/' },
  do: { type: 'v. ', means: '做；干', uk: '/duː/', us: '/duː/' },
  storm: { type: 'n. ', means: '暴风雨', uk: '/stɔːm/', us: '/stɔːrm/' },
  lighthouse: { type: 'n. ', means: '灯塔', uk: '/ˈlaɪthaʊs/', us: '/ˈlaɪthaʊs/' },
  traveller: { type: 'n. ', means: '旅人；旅行者', uk: '/ˈtrævələ/', us: '/ˈtrævələr/' },
  letter: { type: 'n. ', means: '信；字母', uk: '/ˈletə/', us: '/ˈletər/' },
  promise: { type: 'n. ', means: '承诺；诺言', uk: '/ˈprɒmɪs/', us: '/ˈprɑːmɪs/' },
  lamp: { type: 'n. ', means: '灯', uk: '/læmp/', us: '/læmp/' },
  statue: { type: 'n. ', means: '雕像', uk: '/ˈstætʃuː/', us: '/ˈstætʃuː/' },
  swallow: { type: 'n. ', means: '燕子', uk: '/ˈswɒləʊ/', us: '/ˈswɑːloʊ/' },
  prince: { type: 'n. ', means: '王子', uk: '/prɪns/', us: '/prɪns/' },
  city: { type: 'n. ', means: '城市', uk: '/ˈsɪti/', us: '/ˈsɪti/' },
  kindness: { type: 'n. ', means: '善良；善意', uk: '/ˈkaɪndnəs/', us: '/ˈkaɪndnəs/' },
  praise: { type: 'v. ', means: '称赞；表扬', uk: '/preɪz/', us: '/preɪz/' },
  cheese: { type: 'n. ', means: '奶酪', uk: '/tʃiːz/', us: '/tʃiːz/' },
  tortoise: { type: 'n. ', means: '乌龟', uk: '/ˈtɔːtəs/', us: '/ˈtɔːrtəs/' },
  race: { type: 'n. ', means: '赛跑；比赛', uk: '/reɪs/', us: '/reɪs/' },
  hare: { type: 'n. ', means: '野兔', uk: '/heə/', us: '/her/' },
};

function candidates(raw) {
  const exact = String(raw ?? '').trim().toLowerCase();
  const compact = exact.replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  const bare = compact.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return [...new Set([exact, compact, bare, bare.replace(/'s$/, '')].filter(Boolean))];
}

function lookup(word, entries) {
  const keys = candidates(word);
  for (const key of keys) {
    const data = entries.get(key);
    if (!data) continue;
    const sound = String(data.phonetic || '').trim().replace(/^\/|\/$/g, '');
    const phonetic = sound ? '/' + sound + '/' : '';
    return {
      means: data.means?.length ? data.means : [{ type: '', means: data.translation }],
      uk: phonetic, us: phonetic, exams: data.exams || [],
    };
  }
  const key = keys.find((k) => Object.hasOwn(DICT, k));
  if (!key) return null;
  const { type, means, uk, us } = DICT[key];
  return { means: [{ type, means }], uk, us, exams: [] };
}

function result(word, entry) {
  const key = String(word || '').trim().toLowerCase();
  const uk = { accent: entry?.uk || '', audio: '' };
  const us = { accent: entry?.us || '', audio: '' };
  return {
    origin_word: key, is_valid: entry ? 1 : 0, topic_id: entry ? 100000 + key.length * 31 : 0,
    mean_info: entry?.means || [{ type: '', means: '本地词典暂未收录' }],
    audio_info: { uk, us }, ukPhonetic: uk, usPhonetic: us,
  };
}

// Keep the reader's own definition. A sentence's translation is not a
// definition, and clients can send either a JSON string or a nested object.
function wordAttr(word, payload, entry) {
  let attr = payload?.word_attr ?? payload?.attr ?? {};
  if (typeof attr === 'string') {
    try { attr = JSON.parse(attr); } catch { attr = {}; }
  }
  if (!attr || typeof attr !== 'object' || Array.isArray(attr)) attr = {};
  const saved = attr.means || attr.mean_info || payload?.means;
  const own = attr.mean || attr.translate || attr.translation || payload?.mean || payload?.translation;
  const savedMeans = (Array.isArray(saved) ? saved : [saved]).flatMap((m) => {
    const text = typeof m === 'string' ? m : (m?.means || m?.mean || m?.meaning);
    if (typeof text !== 'string' || !text.trim()) return [];
    return [{ type: String(m?.type || m?.meanTypeStr || ''), means: text }];
  });
  const means = savedMeans.length ? savedMeans : own ? [{ type: '', means: String(own) }] : entry?.means || [];
  const mean = String(attr.mean || means[0]?.means || '暂无释义');
  const phonetic = attr.phonetic || payload?.phonetic || attr.ukPhonetic?.accent || attr.usPhonetic?.accent;
  return {
    ...attr, mean, means, translate: attr.translate || mean,
    formTextInSentence: attr.formTextInSentence || payload?.formTextInSentence || word,
    phonetic: phonetic || entry?.uk || entry?.us || '',
    usPhonetic: attr.usPhonetic || { accent: phonetic || entry?.us || '', audio: '' },
    ukPhonetic: attr.ukPhonetic || { accent: phonetic || entry?.uk || '', audio: '' },
    exams: attr.exams || payload?.exams || entry?.exams || [],
  };
}

module.exports = { candidates, lookup, result, wordAttr };
