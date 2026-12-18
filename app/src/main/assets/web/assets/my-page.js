import { r as React, O as API_BASE, L as apiGet, u as useNavigate } from "./index-cc969bf9.js";

const h = React.createElement;

const PAGE_STYLE = `
.comet-my-tile:active{background:#F7FBFB}
.comet-my-row:active{background:#FAFCFC}
`;

function MailIcon() {
  return h('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
    h('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2.2, stroke: '#222222', strokeWidth: 1.6 }),
    h('path', { d: 'M3.8 6.8L12 13L20.2 6.8', stroke: '#222222', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('path', { d: 'M4.2 18.2L9.2 13.2M19.8 18.2L14.8 13.2', stroke: '#222222', strokeWidth: 1.6, strokeLinecap: 'round' }),
  );
}

function Chevron() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
    h('path', { d: 'M6 3.5L10.5 8L6 12.5', stroke: '#BBBBBB', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
  );
}

function ProfileIcon() {
  return h('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
    h('rect', { x: 3.2, y: 3.5, width: 13.6, height: 13, rx: 2.2, stroke: '#333333', strokeWidth: 1.5 }),
    h('path', { d: 'M6.2 7.5H9.2M6.2 10.2H8.2M12.2 7.5H13.8M12.2 10.2H13.8M6.2 13H13.8', stroke: '#333333', strokeWidth: 1.5, strokeLinecap: 'round' }),
  );
}

function SettingIcon() {
  return h('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
    h('path', { d: 'M10 2.8L11.4 4.1L13.3 3.9L13.9 5.7L15.6 6.6L15.2 8.5L16.3 10L15.2 11.5L15.6 13.4L13.9 14.3L13.3 16.1L11.4 15.9L10 17.2L8.6 15.9L6.7 16.1L6.1 14.3L4.4 13.4L4.8 11.5L3.7 10L4.8 8.5L4.4 6.6L6.1 5.7L6.7 3.9L8.6 4.1L10 2.8Z', stroke: '#333333', strokeWidth: 1.4, strokeLinejoin: 'round' }),
    h('circle', { cx: 10, cy: 10, r: 2.2, stroke: '#333333', strokeWidth: 1.4 }),
  );
}

function ReadingIcon() {
  return h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
    h('rect', { x: 3.5, y: 4, width: 17, height: 16, rx: 2.5, stroke: '#4CCAC3', strokeWidth: 1.7 }),
    h('path', { d: 'M3.5 7.8H20.5', stroke: '#4CCAC3', strokeWidth: 1.7 }),
    h('path', { d: 'M7.8 11.5H16.2M7.8 15H13.2', stroke: '#4CCAC3', strokeWidth: 1.7, strokeLinecap: 'round' }),
  );
}

export default function MyPage() {
  const navigate = useNavigate();
  const [stats, setStats] = React.useState({
    done_count: 0,
    done_book_count: 0,
    favor_article_count: 0,
    star_word_count: 0,
    total_note_count: 0,
    article_record_count: 0,
    total_read_word_count: 0,
    total_read_minutes: 0,
    max_continuous_days: 0,
  });
  const [user, setUser] = React.useState({ name: '彗星读者', userId: '10001', level: 'L3' });

  React.useEffect(() => {
    let alive = true;
    const load = () => {
      Promise.all([
        apiGet(`${API_BASE}/api/ireading/new_reading/user_stat_data`).catch(() => null),
        apiGet(`${API_BASE}/api/ireading/new_reading/get_user_info`).catch(() => null),
        apiGet(`${API_BASE}/api/ireading/new_reading/home/today_commend`).catch(() => null),
      ]).then(([statData, userData, mintData]) => {
        if (!alive) return;
        if (statData && typeof statData === 'object') {
          setStats((prev) => ({ ...prev, ...statData }));
        }
        const mintLevel = mintData && (mintData.cur_mint_daily_level || mintData.read_level_assessment);
        const infoLevel = userData && (userData.wordLevel || userData.wordsLevel || userData.word_level);
        const level = String(mintLevel || infoLevel || 'L3');
        setUser((prev) => {
          if (!userData || typeof userData !== 'object') return { ...prev, level };
          const rawName = String(userData.nickname || userData.name || '').trim();
          const name = !rawName || rawName === 'Mint Reader' ? '彗星读者' : rawName;
          const userId = userData.userId || userData.user_id || userData.id || prev.userId;
          return { name, userId: String(userId), level };
        });
      });
    };
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  const go = React.useCallback((path) => {
    navigate(path);
  }, [navigate]);

  return h('div', { style: { minHeight: '100%', background: '#FFFFFF', paddingBottom: 24 } },
    h('style', null, PAGE_STYLE),
    h('div', {
      style: {
        position: 'relative', overflow: 'hidden', paddingBottom: 16,
        backgroundImage: 'url(assets/mint-daily-wide-background-b075a638.png)',
        backgroundSize: '100% auto', backgroundRepeat: 'no-repeat', backgroundPosition: 'top center',
      },
    },
      h('img', {
        src: 'assets/decoration-3452547c.svg', alt: '',
        style: { position: 'absolute', right: 8, top: 52, width: 76, height: 82, pointerEvents: 'none' },
      }),
      h('div', { style: { position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'flex-end', padding: '14px 14px 0' } },
        h('button', {
          type: 'button',
          'aria-label': '信箱',
          onClick: () => go('/message-center?click_from=my-tab'),
          style: {
            width: 34, height: 34, border: 'none', background: 'transparent', padding: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          },
        }, h(MailIcon)),
      ),
      h('div', { style: { position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', padding: '12px 20px 16px' } },
      h('div', {
        style: {
          width: 64, height: 64, borderRadius: '50%', background: '#00B4AA', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#FFFFFF', fontSize: 26, fontWeight: 700, marginRight: 16,
        },
      }, '彗'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('div', { style: { fontSize: 22, fontWeight: 700, color: '#222222', lineHeight: '30px' } }, user.name),
          h('span', { style: { fontSize: 13, fontWeight: 600, color: '#00B4AA' } }, user.level),
        ),
        h('div', { style: { fontSize: 12, color: '#999999', marginTop: 4 } }, `ID: ${user.userId}`),
        h('div', { style: { fontSize: 12, color: '#999999', marginTop: 2 } }, '每天读一点，遇见更大的世界'),
      ),
    ),
    ),
    h('div', {
      style: {
        margin: '16px 20px 0', padding: '18px 16px', borderRadius: 10,
        background: 'linear-gradient(90deg, #FFFFFF 0%, #E9FFFE 100%)',
        boxShadow: '0 0 20px rgba(0,0,0,0.08)',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'center' } },
        h(ReadingIcon),
        h('span', { style: { marginLeft: 10, fontSize: 14, color: '#595959' } }, '累计阅读'),
      ),
      h('div', { style: { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 8 } },
        [
          { value: String(Number(stats.total_read_word_count || 0)), unit: '字' },
          { value: String(Math.floor(Number(stats.total_read_minutes || 0) / 60)), unit: '小时' },
          { value: String(Number(stats.total_read_minutes || 0) % 60), unit: '分钟' },
        ].map((item) => h(React.Fragment, { key: item.unit },
          h('span', { style: { fontSize: 26, fontWeight: 600, color: '#333333', lineHeight: '36px', marginRight: 4 } }, item.value),
          h('span', { style: { fontSize: 12, color: '#595959', marginRight: 10 } }, item.unit),
        )),
      ),
    ),
    h('div', {
      style: {
        margin: '12px 20px 0', padding: '6px 8px', borderRadius: 10,
        background: 'linear-gradient(90deg, #FFFFFF 0%, #E9FFFE 100%)',
        boxShadow: '0 0 20px rgba(0,0,0,0.08)',
        display: 'flex', flexWrap: 'wrap',
      },
    },
      ...[
        { label: '单词收藏', value: stats.star_word_count, unit: '个', path: '/words-book' },
        { label: '阅读笔记', value: stats.total_note_count, unit: '个', path: '/my-notes' },
        { label: '文章收藏', value: stats.favor_article_count, unit: '篇', path: '/article-collection' },
        { label: '已读文章', value: stats.done_count, unit: '篇', path: '/my-read-books?showTab=article' },
        { label: '完读书籍', value: stats.done_book_count, unit: '本', path: '/my-read-books' },
        { label: '朗读作品', value: stats.article_record_count, unit: '个', path: '/my-speaking-archive' },
      ].map((item) => h('div', {
        key: item.label,
        className: 'comet-my-tile',
        onClick: () => go(item.path),
        style: { width: '33.3333%', boxSizing: 'border-box', padding: '12px 8px', cursor: 'pointer', borderRadius: 8 },
      },
        h('div', { style: { fontSize: 14, color: '#595959', lineHeight: '20px' } }, item.label),
        h('div', { style: { marginTop: 6, fontSize: 20, fontWeight: 600, color: '#333333', lineHeight: '26px' } },
          String(Number(item.value || 0)),
          h('span', { style: { fontSize: 12, fontWeight: 400, color: '#595959', marginLeft: 2 } }, item.unit),
        ),
      )),
    ),
    h('div', { style: { marginTop: 20, borderTop: '1px solid #F5F5F5' } },
      h('div', {
        className: 'comet-my-row',
        onClick: () => go('/my-file'),
        style: {
          display: 'flex', alignItems: 'center', padding: '16px 20px', cursor: 'pointer',
          borderBottom: '1px solid #F5F5F5',
        },
      },
        h('div', { style: { width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 10 } }, h(ProfileIcon)),
        h('div', { style: { flex: 1, fontSize: 15, color: '#222222' } }, '我的档案'),
        h('span', { style: { fontSize: 13, color: '#999999', marginRight: 4 } }, `阅读水平：${user.level}`),
        h(Chevron),
      ),
      h('div', {
        className: 'comet-my-row',
        onClick: () => go('/setting'),
        style: { display: 'flex', alignItems: 'center', padding: '16px 20px', cursor: 'pointer' },
      },
        h('div', { style: { width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 10 } }, h(SettingIcon)),
        h('div', { style: { flex: 1, fontSize: 15, color: '#222222' } }, '设置'),
        h(Chevron),
      ),
    ),
  );
}
