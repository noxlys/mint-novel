import { r as React, O as API_BASE, L as apiGet, N as apiPost, u as useNavigate, a1 as useLocation } from "./index-cc969bf9.js";

const h = React.createElement;
const PAGE_SIZE = 20;

const FALLBACK_FETCH_TAGS = [
  '科普', '时事', '趣闻', '文化', '教育考试', '文学诗歌', '成长', '商业',
  '心理', '寓言', '教育', '名人传记', '爱看世界', '见闻', '美文', '演讲', '百科',
];
const DEFAULT_FALLBACK_CATEGORIES = [
  { name: '科普', count: 163 }, { name: '时事', count: 107 }, { name: '趣闻', count: 50 },
  { name: '文化', count: 33 }, { name: '教育考试', count: 31 }, { name: '文学诗歌', count: 29 },
  { name: '成长', count: 26 }, { name: '商业', count: 23 }, { name: '心理', count: 21 },
  { name: '寓言', count: 12 }, { name: '教育', count: 12 }, { name: '名人传记', count: 8 },
  { name: '爱看世界', count: 8 }, { name: '见闻', count: 8 }, { name: '美文', count: 7 },
  { name: '演讲', count: 6 },
];
const fallbackFeedCache = new Map();
const fallbackBookCache = new Map();
let fallbackCategoriesCache = null;

const CATEGORY_LABELS = {
  '科普': '科技',
  '教育考试': '考试',
  '文学诗歌': '文学',
  '爱看世界': '看世界',
  '名人传记': '人物',
};

const PAGE_STYLE = `
.mint-articles-chips::-webkit-scrollbar{display:none}
.mint-article-card:active{opacity:.86}
.mint-article-more:active{background:#E5F7F6!important}
`;

function categoryLabel(name) {
  return CATEGORY_LABELS[name] || name;
}

function formatDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const date = raw.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (date === today) return '今天';
  if (m[1] === String(now.getFullYear())) return `${Number(m[2])}月${Number(m[3])}日`;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function ArticleCard({ item, isLatest, onOpen }) {
  const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean).slice(0, 2) : [];
  const cover = item.cover_img || item.thumbnail || '';
  const dateText = formatDate(item.online_time);
  const words = item.words_count ? `${item.words_count}词` : '';
  const grade = item.grade_show_name || '';
  const level = Number(item.grade || 0) >= 500 ? 2 : Number(item.grade || 0) >= 300 ? 1 : 0;
  const rightMeta = [dateText, words].filter(Boolean).join(' · ');

  return h('div', {
    className: 'mint-article-card',
    onClick: () => onOpen(item),
    style: {
      background: '#FFFFFF', border: '1px solid #F2F2F2', borderRadius: 6,
      boxShadow: '0 4px 8px rgba(0,0,0,0.04)', padding: '14px 12px', marginBottom: 14, cursor: 'pointer',
    },
  },
    h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' } },
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', {
          style: {
            fontSize: 16, fontWeight: 600, color: '#333333', lineHeight: '24px',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word',
          },
        }, item.title_cn || item.title || ''),
        item.title && item.title_cn ? h('div', {
          style: {
            fontSize: 14, color: '#808080', lineHeight: '22px', marginTop: 3,
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
          },
        }, item.title) : null,
      ),
      cover ? h('div', { style: { position: 'relative', width: 76, height: 76, marginLeft: 12, flexShrink: 0 } },
        h('img', {
          src: cover,
          alt: '',
          loading: 'lazy',
          style: { display: 'block', width: 76, height: 76, borderRadius: 5, objectFit: 'cover', background: '#F7F7F7' },
          onError: (e) => { e.currentTarget.style.visibility = 'hidden'; },
        }),
        isLatest ? h('span', {
          style: {
            position: 'absolute', left: -2, top: -2, fontSize: 10, lineHeight: '16px', padding: '0 5px',
            borderRadius: 4, background: '#00B4AA', color: '#FFFFFF', fontWeight: 600,
          },
        }, '最新') : null,
      ) : null,
    ),
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 } },
      h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, minWidth: 0 } },
        grade ? h('span', {
          style: {
            display: 'inline-flex', alignItems: 'center', border: '1px solid #F2F2F2', borderRadius: 4,
            padding: '2px 8px', fontSize: 12, fontWeight: 600, color: '#333333', lineHeight: '18px',
          },
        },
          h('span', { style: { display: 'inline-flex', alignItems: 'flex-end', height: 12, marginRight: 4 } },
            ...[0, 1, 2].map((i) => h('span', {
              key: i,
              style: {
                width: 2, height: 6 + i * 3, marginLeft: i === 0 ? 0 : 2, borderRadius: 1,
                background: i <= level ? '#FF6E0A' : '#FFC59D', display: 'inline-block',
              },
            })),
          ),
          grade,
        ) : null,
        ...tags.map((tag) => h('span', {
          key: tag,
          style: {
            borderRadius: 4, background: '#F7F7F7', padding: '3px 6px', color: '#999999',
            fontSize: 12, lineHeight: '16px', fontWeight: 400,
          },
        }, tag)),
      ),
      rightMeta ? h('span', {
        style: { fontSize: 11, color: '#B3B3B3', marginLeft: 8, flexShrink: 0, whiteSpace: 'nowrap' },
      }, rightMeta) : null,
    ),
  );
}

function normalizeTime(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(raw)) return raw.replace('T', ' ').slice(0, 19);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw} 00:00:00`;
  return raw;
}

const FICTION_TAGS = new Set(['小说', '名著', '童话', '寓言', '悬疑', '爱情', '奇幻', '冒险', '影视']);

async function fetchAllArticlesPages(tag, maxPages) {
  const collected = [];
  let lastArticleId = '';
  for (let i = 0; i < maxPages; i++) {
    const params = new URLSearchParams({ page_size: '100', last_article_id: lastArticleId, tag_ids: tag || '', grades: '' });
    const data = await apiGet(`${API_BASE}/api/ireading/new_reading/get_all_articles?${params.toString()}`);
    const items = Array.isArray(data && data.page_items) ? data.page_items : [];
    collected.push(...items);
    if (!items.length || (data && data.page_over)) break;
    lastArticleId = String(items[items.length - 1].article_id || '');
    if (!lastArticleId) break;
  }
  return collected;
}

async function loadFallbackBooks(bookIds) {
  const missing = [];
  for (const id of bookIds) {
    const num = Number(id);
    if (num && !fallbackBookCache.has(num) && !missing.includes(num)) missing.push(num);
  }
  if (missing.length) {
    try {
      const books = await apiPost(`${API_BASE}/api/ireading/new_reading/home/get_book_briefs`, { book_ids: missing });
      if (Array.isArray(books)) {
        for (const book of books) {
          const bid = Number(book && book.book_id);
          if (bid) fallbackBookCache.set(bid, book);
        }
      }
    } catch (e) {
      // Ignore book metadata failures; articles still render with their own fields.
    }
  }
  const result = new Map();
  for (const id of bookIds) {
    const num = Number(id);
    if (fallbackBookCache.has(num)) result.set(num, fallbackBookCache.get(num));
  }
  return result;
}

async function loadFallbackFeed(tag) {
  const cacheKey = tag || '__all__';
  if (fallbackFeedCache.has(cacheKey)) return fallbackFeedCache.get(cacheKey);
  const promise = (async () => {
    if (tag && fallbackFeedCache.has('__all__')) {
      const allFeed = await fallbackFeedCache.get('__all__');
      const filtered = allFeed.items.filter((item) => (item.tags || []).includes(tag));
      if (filtered.length) return { items: filtered, categories: DEFAULT_FALLBACK_CATEGORIES };
    }
    const rawList = await fetchAllArticlesPages(tag, tag ? 1 : 3);
    const map = new Map();
    for (const item of rawList) {
      if (!item || !item.article_id) continue;
      if (item.article_type === 'interactive_version' || item.article_type === 'exam_version') continue;
      if (Number(item.reading_mode || 0) === 1) continue;
      map.set(Number(item.article_id), item);
    }
    const rawItems = [...map.values()];
    const bookIds = [];
    for (const item of rawItems) {
      const bid = Number(item.book_id);
      if (bid && !bookIds.includes(bid)) bookIds.push(bid);
    }
    const bookMap = await loadFallbackBooks(bookIds);
    let items = [];
    for (const item of rawItems) {
      const book = bookMap.get(Number(item.book_id));
      const bookTags = Array.isArray(book && book.tags) ? book.tags.filter(Boolean) : [];
      if (!tag && bookTags.some((t) => FICTION_TAGS.has(t))) continue;
      const articleTags = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
      const tags = articleTags.length ? articleTags : bookTags;
      if (tag && !tags.includes(tag)) continue;
      items.push({
        ...item,
        tags,
        online_time: normalizeTime(item.online_time || (book && book.online_time)),
        is_read_done: !!item.is_read_done,
      });
    }
    items.sort((a, b) => String(b.online_time || '').localeCompare(String(a.online_time || '')) || Number(b.article_id) - Number(a.article_id));
    return {
      items,
      categories: DEFAULT_FALLBACK_CATEGORIES,
    };
  })();
  fallbackFeedCache.set(cacheKey, promise);
  return promise;
}

const SECTION_ORDER = [
  '科普', '时事', '趣闻', '文化', '商业', '心理', '成长', '教育', '百科',
  '演讲', '美文', '见闻', '爱看世界', '名人传记', '文学诗歌', '教育考试', '寓言',
];

export default function ArticlesFeed() {
  const navigate = useNavigate();
  const [items, setItems] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const requestRef = React.useRef(0);

  const load = React.useCallback(async () => {
    const seq = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const feed = await loadFallbackFeed('');
      if (seq !== requestRef.current) return;
      setItems(Array.isArray(feed && feed.items) ? feed.items : []);
    } catch (e) {
      if (seq !== requestRef.current) return;
      setItems([]);
      setError((e && e.message) || '文章加载失败');
    } finally {
      if (seq === requestRef.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const openArticle = React.useCallback((item) => {
    if (!item || !item.article_id) return;
    if (item.book_id) navigate(`/book-detail?bookId=${item.book_id}&articleId=${item.article_id}`);
    else navigate(`/reading-article?articleId=${item.article_id}`);
  }, [navigate]);

  const sections = React.useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
      const tag = tags[0] || '其他';
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag).push(item);
    }
    const orderIndex = (tag) => {
      const i = SECTION_ORDER.indexOf(tag);
      return i < 0 ? 999 : i;
    };
    return [...map.entries()]
      .map(([tag, list]) => ({ tag, title: categoryLabel(tag), items: list }))
      .sort((a, b) => orderIndex(a.tag) - orderIndex(b.tag) || a.title.localeCompare(b.title, 'zh-CN'));
  }, [items]);

  return h('div', { style: { minHeight: '100%', background: '#FFFFFF', padding: '4px 20px 28px' } },
    h('style', null, PAGE_STYLE),
    loading
      ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '加载中...')
      : error
        ? h('div', { style: { padding: '48px 0', textAlign: 'center' } },
            h('p', { style: { margin: '0 0 14px', fontSize: 14, color: '#999999' } }, error),
            h('button', {
              type: 'button',
              onClick: load,
              style: {
                height: 40, padding: '0 24px', borderRadius: 20, border: '1px solid #00B4AA',
                background: '#FFFFFF', color: '#00B4AA', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              },
            }, '重新加载'),
          )
        : items.length === 0
          ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '暂无文章')
          : h(React.Fragment, null,
              ...sections.map((section, sectionIdx) => h('section', { key: section.tag, style: { paddingTop: sectionIdx === 0 ? 14 : 10 } },
                h('div', {
                  style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0 12px' },
                },
                  h('h2', { style: { margin: 0, fontSize: 20, fontWeight: 700, color: '#222222', lineHeight: '28px' } }, section.title),
                  section.items.length > 3 ? h('button', {
                    type: 'button',
                    onClick: () => navigate(`/article-category?tag=${encodeURIComponent(section.tag)}`),
                    style: {
                      border: 'none', background: 'transparent', padding: 0, fontSize: 12,
                      color: '#999999', cursor: 'pointer',
                    },
                  }, '更多 ›') : null,
                ),
                ...section.items.slice(0, 3).map((item, idx) => h(ArticleCard, {
                  key: item.article_id || `${section.tag}-${idx}`,
                  item,
                  isLatest: sectionIdx === 0 && idx === 0,
                  onOpen: openArticle,
                })),
              )),
            ),
  );
}

export function ArticleCategory() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeTag = React.useMemo(() => {
    try { return new URLSearchParams(location.search || '').get('tag') || ''; } catch (e) { return ''; }
  }, [location.search]);
  const [items, setItems] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const requestRef = React.useRef(0);

  const load = React.useCallback(async () => {
    const seq = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const feed = await loadFallbackFeed('');
      if (seq !== requestRef.current) return;
      setItems(Array.isArray(feed && feed.items) ? feed.items : []);
    } catch (e) {
      if (seq !== requestRef.current) return;
      setItems([]);
      setError((e && e.message) || '文章加载失败');
    } finally {
      if (seq === requestRef.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const openArticle = React.useCallback((item) => {
    if (!item || !item.article_id) return;
    if (item.book_id) navigate(`/book-detail?bookId=${item.book_id}&articleId=${item.article_id}`);
    else navigate(`/reading-article?articleId=${item.article_id}`);
  }, [navigate]);

  const goBack = React.useCallback(() => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/free-read/articles');
  }, [navigate]);

  const categoryItems = React.useMemo(() => {
    if (!activeTag) return items;
    return items.filter((item) => {
      const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
      return (tags[0] || '其他') === activeTag;
    });
  }, [items, activeTag]);

  const title = activeTag ? categoryLabel(activeTag) : '文章';

  return h('div', { style: { minHeight: '100vh', background: '#FFFFFF' } },
    h('style', null, PAGE_STYLE),
    h('div', { style: { position: 'sticky', top: 0, zIndex: 10, background: '#FFFFFF' } },
      h('div', { style: { position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 52, padding: '0 20px' } },
        h('button', {
          type: 'button',
          'aria-label': '返回',
          onClick: goBack,
          style: {
            position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)',
            width: 32, height: 32, border: 'none', background: 'transparent', padding: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          },
        },
          h('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
            h('path', {
              d: 'M12.5 4.2L6.7 10L12.5 15.8', stroke: '#333333', strokeWidth: 1.8,
              strokeLinecap: 'round', strokeLinejoin: 'round',
            }),
          ),
        ),
        h('div', { style: { fontSize: 18, fontWeight: 600, color: '#000000', lineHeight: '26px' } }, title),
      ),
    ),
    h('div', { style: { padding: '6px 20px 28px' } },
      loading
        ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '加载中...')
        : error
          ? h('div', { style: { padding: '48px 0', textAlign: 'center' } },
              h('p', { style: { margin: '0 0 14px', fontSize: 14, color: '#999999' } }, error),
              h('button', {
                type: 'button',
                onClick: load,
                style: {
                  height: 40, padding: '0 24px', borderRadius: 20, border: '1px solid #00B4AA',
                  background: '#FFFFFF', color: '#00B4AA', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                },
              }, '重新加载'),
            )
          : categoryItems.length === 0
            ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '暂无文章')
            : h(React.Fragment, null,
                ...categoryItems.map((item, idx) => h(ArticleCard, {
                  key: item.article_id || idx,
                  item,
                  isLatest: idx === 0,
                  onOpen: openArticle,
                })),
              ),
    ),
  );
}
