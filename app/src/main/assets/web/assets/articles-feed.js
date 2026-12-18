import { r as React, O as API_BASE, L as apiGet, u as useNavigate } from "./index-cc969bf9.js";

const h = React.createElement;

const CATEGORY_LABELS = {
  '科普': '科技',
  '教育考试': '考试',
  '文学诗歌': '文学',
  '爱看世界': '看世界',
  '名人传记': '人物',
};

const PAGE_STYLE = `
.mint-articles-chips::-webkit-scrollbar{display:none}
.mint-article-card{transition:transform .12s ease}
.mint-article-card:active{transform:scale(.992)}
.mint-article-more:active{background:#EAF8F7!important}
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
  const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean).slice(0, 3) : [];
  const cover = item.cover_img || item.thumbnail || '';
  const dateText = formatDate(item.online_time);
  const words = item.words_count ? `${item.words_count}词` : '';
  const grade = item.grade_show_name || '';
  const source = item.name_cn || '';

  return h('div', {
    className: 'mint-article-card',
    onClick: () => onOpen(item.article_id),
    style: {
      display: 'flex', alignItems: 'flex-start', gap: 12,
      background: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 12,
      boxShadow: '0 2px 10px rgba(0,0,0,0.04)', cursor: 'pointer',
    },
  },
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 } },
        isLatest ? h('span', {
          style: { fontSize: 11, fontWeight: 600, color: '#00B4AA', background: '#E5F7F6', borderRadius: 4, padding: '2px 6px' },
        }, '最新') : null,
        dateText ? h('span', { style: { fontSize: 11, color: '#999999' } }, dateText) : null,
        grade ? h('span', {
          style: { fontSize: 11, color: '#7A8A8A', background: '#F2F6F6', borderRadius: 4, padding: '2px 6px' },
        }, grade) : null,
        words ? h('span', {
          style: { fontSize: 11, color: '#7A8A8A', background: '#F2F6F6', borderRadius: 4, padding: '2px 6px' },
        }, words) : null,
      ),
      h('div', {
        style: { fontSize: 16, fontWeight: 600, color: '#222222', lineHeight: 1.45, wordBreak: 'break-word' },
      }, item.title_cn || item.title || ''),
      item.title && item.title_cn ? h('div', {
        style: {
          fontSize: 12, color: '#8A8A8A', lineHeight: 1.45, marginTop: 4,
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        },
      }, item.title) : null,
      (tags.length || source) ? h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 } },
        ...tags.map((tag) => h('span', {
          key: tag,
          style: { fontSize: 11, color: '#00A39A', background: '#EAF8F7', borderRadius: 4, padding: '2px 6px' },
        }, tag)),
        source ? h('span', {
          style: {
            fontSize: 11, color: '#A0A0A0', maxWidth: 130, overflow: 'hidden',
            textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          },
        }, source) : null,
      ) : null,
    ),
    cover ? h('img', {
      src: cover,
      alt: '',
      loading: 'lazy',
      style: { width: 86, height: 86, borderRadius: 10, objectFit: 'cover', flexShrink: 0, background: '#EEF4F4' },
      onError: (e) => { e.currentTarget.style.visibility = 'hidden'; },
    }) : null,
  );
}

export default function ArticlesFeed() {
  const navigate = useNavigate();
  const [activeTag, setActiveTag] = React.useState('');
  const [categories, setCategories] = React.useState([]);
  const [items, setItems] = React.useState([]);
  const [page, setPage] = React.useState(1);
  const [pageOver, setPageOver] = React.useState(true);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState('');
  const requestRef = React.useRef(0);

  const fetchPage = React.useCallback(async (tag, targetPage, append) => {
    const seq = ++requestRef.current;
    if (append) setLoadingMore(true);
    else { setLoading(true); setError(''); }
    try {
      const params = new URLSearchParams({ page: String(targetPage), page_size: '20' });
      if (tag) params.set('tag', tag);
      const data = await apiGet(`${API_BASE}/api/ireading/new_reading/get_latest_articles?${params.toString()}`);
      if (seq !== requestRef.current) return;
      const pageItems = Array.isArray(data && data.page_items) ? data.page_items : [];
      const nextCategories = Array.isArray(data && data.categories) ? data.categories : [];
      setCategories(nextCategories);
      setItems((prev) => (append ? [...prev, ...pageItems] : pageItems));
      setPage(targetPage);
      setPageOver(!!(data && data.page_over));
      setTotal(Number((data && data.total) || 0));
    } catch (e) {
      if (seq !== requestRef.current) return;
      if (!append) {
        setItems([]);
        setError((e && e.message) || '文章加载失败');
      }
    } finally {
      if (seq === requestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  React.useEffect(() => {
    fetchPage(activeTag, 1, false);
  }, [activeTag, fetchPage]);

  const openArticle = React.useCallback((articleId) => {
    if (!articleId) return;
    navigate(`/reading-article?articleId=${articleId}`);
  }, [navigate]);

  const latestDate = items.length ? formatDate(items[0].online_time) : '';

  return h('div', { style: { minHeight: '100%', background: '#F5F7F8', padding: '4px 16px 28px' } },
    h('style', null, PAGE_STYLE),
    h('div', { style: { padding: '12px 4px 4px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
        h('h1', { style: { margin: 0, fontSize: 22, fontWeight: 700, color: '#1A1A1A' } }, '今日文章'),
        h('span', {
          style: { fontSize: 12, fontWeight: 600, color: '#00B4AA', background: '#E5F7F6', borderRadius: 10, padding: '2px 8px' },
        }, '每日更新'),
      ),
      h('p', { style: { margin: '6px 0 0', fontSize: 13, color: '#888888', lineHeight: 1.5 } },
        '精选时事、科技、文化、趣闻等最新双语文章',
      ),
      latestDate ? h('p', { style: { margin: '4px 0 0', fontSize: 12, color: '#AAAAAA' } }, `最近更新：${latestDate}`) : null,
    ),
    h('div', {
      className: 'mint-articles-chips',
      style: { display: 'flex', gap: 8, overflowX: 'auto', padding: '12px 4px 14px', WebkitOverflowScrolling: 'touch' },
    },
      h('button', {
        key: '__all__',
        type: 'button',
        onClick: () => setActiveTag(''),
        style: {
          flexShrink: 0, height: 32, padding: '0 14px', borderRadius: 16,
          border: activeTag === '' ? '1px solid #00B4AA' : '1px solid #E6ECEC',
          background: activeTag === '' ? '#00B4AA' : '#FFFFFF',
          color: activeTag === '' ? '#FFFFFF' : '#555555',
          fontSize: 13, fontWeight: activeTag === '' ? 600 : 500, cursor: 'pointer',
        },
      }, '全部'),
      ...categories.map((cat) => {
        const active = activeTag === cat.name;
        return h('button', {
          key: cat.name,
          type: 'button',
          onClick: () => setActiveTag(active ? '' : cat.name),
          style: {
            flexShrink: 0, height: 32, padding: '0 14px', borderRadius: 16,
            border: active ? '1px solid #00B4AA' : '1px solid #E6ECEC',
            background: active ? '#00B4AA' : '#FFFFFF',
            color: active ? '#FFFFFF' : '#555555',
            fontSize: 13, fontWeight: active ? 600 : 500, cursor: 'pointer',
          },
        }, categoryLabel(cat.name));
      }),
    ),
    loading
      ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '加载中...')
      : error
        ? h('div', { style: { padding: '48px 0', textAlign: 'center' } },
            h('p', { style: { margin: '0 0 14px', fontSize: 14, color: '#999999' } }, error),
            h('button', {
              type: 'button',
              onClick: () => fetchPage(activeTag, 1, false),
              style: {
                height: 36, padding: '0 20px', borderRadius: 18, border: '1px solid #00B4AA',
                background: '#FFFFFF', color: '#00B4AA', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              },
            }, '重新加载'),
          )
        : items.length === 0
          ? h('div', { style: { padding: '56px 0', textAlign: 'center', fontSize: 14, color: '#999999' } }, '暂无文章')
          : h(React.Fragment, null,
              h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '2px 4px 10px' } },
                h('h2', { style: { margin: 0, fontSize: 17, fontWeight: 700, color: '#1A1A1A' } },
                  activeTag ? categoryLabel(activeTag) : '最新发布',
                ),
                h('span', { style: { fontSize: 12, color: '#999999' } }, `共 ${total} 篇`),
              ),
              ...items.map((item, idx) => h(ArticleCard, {
                key: item.article_id || idx,
                item,
                isLatest: idx === 0,
                onOpen: openArticle,
              })),
              !pageOver ? h('button', {
                type: 'button',
                className: 'mint-article-more',
                disabled: loadingMore,
                onClick: () => fetchPage(activeTag, page + 1, true),
                style: {
                  width: '100%', height: 44, borderRadius: 22, marginTop: 8,
                  border: '1px solid #DDE7E7', background: '#FFFFFF',
                  color: '#00A39A', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                },
              }, loadingMore ? '加载中...' : '加载更多') : h('div', {
                style: { padding: '18px 0 4px', textAlign: 'center', fontSize: 12, color: '#BBBBBB' },
              }, '已经到底了'),
            ),
  );
}
