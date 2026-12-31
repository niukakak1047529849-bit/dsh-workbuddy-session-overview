/**
 * Client half of dsh-workbuddy-session-overview.
 *
 * Registers one sidebar navigation row and one keyed main-area page showing a
 * unified, filterable list of sessions served by the Host route
 * /plugins/dsh-workbuddy-session-overview/sessions.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workbuddy-session-overview',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback, useRef } = React;

    const PANEL_ID = 'dsh-workbuddy-session-overview';
    const ROUTE = '/plugins/dsh-workbuddy-session-overview/sessions';
    const AUTH_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization';
    const BEGIN_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization/begin';
    const REVOKE_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization/revoke';
    const OPEN_ROUTE = '/plugins/dsh-workbuddy-session-overview/open-directory';
    const LOCALE_NS = 'dsh-workbuddy-session-overview';
    const PAGE_SIZE = 50;
    const VIRTUAL_THRESHOLD = 200;
    const EST_ROW_HEIGHT = 112;
    const VIRTUAL_OVERSCAN = 6;

    const dict = {
      zh: {
        title: '会话总览',
        subtitle: '本机各 AI 助手会话的统一只读视图（本地与云端缓存）',
        refresh: '刷新',
        loading: '加载中…',
        back: '返回对话',
        shownCount: '当前显示',
        totalCount: '全部会话',
        loadFailed: '读取失败：',
        partialUnavailable: '部分数据源不可用：',
        searchPlaceholder: '搜索标题、目录、状态、模型或 ID…',
        searchLabel: '搜索会话',
        sourceFilter: '来源筛选',
        all: '全部',
        sortLabel: '排序方式',
        sortUpdated: '按最近活动',
        sortCreated: '按创建时间',
        sortTitle: '按标题',
        empty: '没有符合条件的会话记录。',
        copied: '已复制',
        copyId: '复制 ID',
        updated: '更新',
        created: '创建',
        cloud: '云端缓存',
        local: '本地',
        authorize: '账号授权',
        authTitle: '云端会话账号授权',
        authIntro: '不收集账号密码。请先在对应官方客户端或网页登录，再确认授权；插件只读取已同步到本机的云端会话缓存，可随时撤销。',
        authOpen: '打开官方登录',
        authConfirm: '已完成登录，确认授权',
        authRevoke: '撤销授权',
        authAuthorized: '已授权',
        authPending: '未授权',
        authHidden: '云端缓存待授权',
        authClose: '关闭',
        authWorking: '处理中…',
        authAuthorizedAt: '授权时间',
        authDone: '授权成功，已载入云端缓存会话。',
        authRevoked: '已撤销授权，云端缓存会话已隐藏。',
        authCancelled: '已取消授权。',
        authNeeded: '待授权',
        viewTimeline: '按时间混排',
        viewGrouped: '按来源分组',
        viewLabel: '视图切换',
        sourceCount: '条',
        copyPath: '复制路径',
        openDir: '打开目录',
        openFailed: '打开目录失败：',
        loadMore: '加载更多',
        showing: '已显示',
        of: ' / 共 ',
        unit: ' 条',
        virtualized: '虚拟滚动已启用'
      },
      en: {
        title: 'Session Overview',
        subtitle: 'Unified read-only view of local and cloud-cached AI assistant sessions',
        refresh: 'Refresh',
        loading: 'Loading…',
        back: 'Back to conversation',
        shownCount: 'Shown',
        totalCount: 'Total',
        loadFailed: 'Failed to load: ',
        partialUnavailable: 'Some sources are unavailable: ',
        searchPlaceholder: 'Search title, directory, status, model or ID…',
        searchLabel: 'Search sessions',
        sourceFilter: 'Filter by source',
        all: 'All',
        sortLabel: 'Sort by',
        sortUpdated: 'Last activity',
        sortCreated: 'Created time',
        sortTitle: 'Title',
        empty: 'No matching sessions.',
        copied: 'Copied',
        copyId: 'Copy ID',
        updated: 'Updated',
        created: 'Created',
        cloud: 'Cloud cache',
        local: 'Local',
        authorize: 'Account authorization',
        authTitle: 'Cloud session account authorization',
        authIntro: 'No usernames or passwords are collected. Sign in with the official app or web page first, then confirm authorization. The plugin only reads the cloud cache already synced to this machine, and you can revoke anytime.',
        authOpen: 'Open official sign-in',
        authConfirm: 'Signed in, confirm authorization',
        authRevoke: 'Revoke',
        authAuthorized: 'Authorized',
        authPending: 'Not authorized',
        authHidden: 'Cloud cache pending authorization',
        authClose: 'Close',
        authWorking: 'Working…',
        authAuthorizedAt: 'Authorized at',
        authDone: 'Authorized. Cloud-cached sessions are now loaded.',
        authRevoked: 'Revoked. Cloud-cached sessions are now hidden.',
        authCancelled: 'Authorization cancelled.',
        authNeeded: 'pending auth',
        viewTimeline: 'Timeline',
        viewGrouped: 'Group by source',
        viewLabel: 'View mode',
        sourceCount: 'sessions',
        copyPath: 'Copy path',
        openDir: 'Open folder',
        openFailed: 'Failed to open folder: ',
        loadMore: 'Load more',
        showing: 'Showing',
        of: ' of ',
        unit: '',
        virtualized: 'Virtual scrolling active'
      }
    };

    const routeUrl = () => {
      try {
        return new URL(ROUTE.slice(1), document.baseURI).href;
      } catch {
        return ROUTE;
      }
    };
    const authUrl = (path) => {
      try {
        return new URL(path.slice(1), document.baseURI).href;
      } catch {
        return path;
      }
    };

    const CSS = [
      '.dsh-wbov-page{box-sizing:border-box;height:100%;overflow:auto;padding:24px 28px 40px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;}',
      '.dsh-wbov-page *{box-sizing:border-box;}',
      '.dsh-wbov-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:20px;}',
      '.dsh-wbov-title{margin:0;font-size:20px;font-weight:600;line-height:1.3;}',
      '.dsh-wbov-sub{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.dsh-wbov-actions{display:flex;gap:8px;flex:none;}',
      '.dsh-wbov-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 12px;font:inherit;font-size:12px;cursor:pointer;}',
      '.dsh-wbov-btn:hover{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-wbov-btn:disabled{opacity:.55;cursor:default;}',
      '.dsh-wbov-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);}',
      '.dsh-wbov-stats{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px;}',
      '.dsh-wbov-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.dsh-wbov-chip strong{color:var(--dsw-alias-label-primary);font-weight:600;}',
      '.dsh-wbov-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none;}',
      '.dsh-wbov-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px;}',
      '.dsh-wbov-input,.dsh-wbov-select{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:7px 10px;}',
      '.dsh-wbov-input{flex:1 1 220px;min-width:180px;}',
      '.dsh-wbov-tabs{display:inline-flex;flex-wrap:wrap;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-wbov-tab{appearance:none;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:5px 10px;cursor:pointer;}',
      '.dsh-wbov-tab[data-active="true"]{background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-weight:600;}',
      '.dsh-wbov-error,.dsh-wbov-warn{margin:0 0 12px;padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px;}',
      '.dsh-wbov-warn{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-wbov-empty{padding:36px 16px;text-align:center;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;}',
      '.dsh-wbov-list{display:flex;flex-direction:column;gap:8px;}',
      '.dsh-wbov-row{padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-wbov-row:hover{border-color:var(--dsw-alias-border-l2);}',
      '.dsh-wbov-rowhead{display:flex;align-items:center;gap:8px;min-width:0;}',
      '.dsh-wbov-badge{flex:none;border-radius:5px;padding:2px 7px;font-size:11px;font-weight:600;letter-spacing:.02em;color:#fff;}',
      '.dsh-wbov-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:13px;}',
      '.dsh-wbov-copy{flex:none;}',
      '.dsh-wbov-meta{margin-top:7px;display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--dsw-alias-label-secondary);font-size:11px;}',
      '.dsh-wbov-cloud{flex:none;border-radius:5px;padding:1px 6px;font-size:10px;border:1px solid var(--dsw-alias-border-l2);}',
      '.dsh-wbov-preview{margin-top:7px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}',
      '.dsh-wbov-path{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;}',
      '.dsh-wbov-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.45);}',
      '.dsh-wbov-dialog{width:min(560px,100%);max-height:85vh;overflow:auto;padding:20px 22px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 12px 40px rgba(0,0,0,.25);}',
      '.dsh-wbov-dialoghead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;}',
      '.dsh-wbov-dialogtitle{margin:0;font-size:16px;font-weight:600;}',
      '.dsh-wbov-dialogintro{margin:0 0 16px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.6;}',
      '.dsh-wbov-authrows{display:flex;flex-direction:column;gap:10px;}',
      '.dsh-wbov-authrow{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-wbov-authname{display:flex;align-items:center;gap:8px;font-weight:600;flex:0 0 auto;}',
      '.dsh-wbov-authstate{font-size:11px;padding:2px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);}',
      '.dsh-wbov-authstate[data-ok="true"]{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary);}',
      '.dsh-wbov-authbtns{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto;}',
      '.dsh-wbov-link{color:var(--dsw-alias-brand-primary);text-decoration:none;}',
      '.dsh-wbov-notice{margin:14px 0 0;padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary);font-size:12px;}'
      ,'.dsh-wbov-groups{display:flex;flex-direction:column;gap:18px;}'
      ,'.dsh-wbov-group{display:flex;flex-direction:column;gap:8px;}'
      ,'.dsh-wbov-grouphead{display:flex;align-items:center;gap:8px;margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);}'
      ,'.dsh-wbov-groupcount{font-weight:400;opacity:.8;}'
      ,'.dsh-wbov-viewtabs{display:inline-flex;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);}'
      ,'.dsh-wbov-pathwrap{display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:100%;min-width:0;}'
      ,'.dsh-wbov-mini{padding:2px 8px;border-radius:6px;font-size:11px;}'
      ,'.dsh-wbov-more{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:14px;color:var(--dsw-alias-label-secondary);font-size:12px;}'
      ,'.dsh-wbov-vlist{max-height:65vh;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:4px 8px;background:var(--dsw-alias-bg-layer-2);}'
      ,'.dsh-wbov-vspacer{position:relative;width:100%;}'
      ,'.dsh-wbov-vrow{position:absolute;left:0;right:0;padding-bottom:8px;}'
    ].join('\n');

    function Icon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 16;
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', 'stroke-width': 1.8,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true
      },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('path', { d: 'M7 9h6M7 13h10M7 17h4' }),
        h('circle', { cx: 17.5, cy: 8.5, r: 2 })
      );
    }

    function fmtTime(ms, localeId) {
      const raw = Number(ms);
      if (!raw) return '—';
      // Tolerate adapters that still emit Unix seconds instead of milliseconds.
      const value = raw > 0 && raw < 1e11 ? raw * 1000 : raw;
      try {
        return new Date(value).toLocaleString(localeId || undefined, { hour12: false });
      } catch {
        return String(value);
      }
    }

    function normalizePayload(payload, t) {
      if (!payload) return { sources: [], sessions: [], errors: [] };
      // Support both the new multi-source payload and the legacy dsh/workbuddy shape.
      if (Array.isArray(payload.sessions) && Array.isArray(payload.sources)) {
        return {
          sources: payload.sources,
          sessions: payload.sessions,
          errors: payload.errors || []
        };
      }
      const dsh = (payload.dsh || []).map((r) => ({ ...r, source: 'dsh' }));
      const wb = (payload.workbuddy || []).map((r) => ({ ...r, source: 'workbuddy' }));
      return {
        sources: [
          { id: 'dsh', label: t('dshCount') || 'DSH', color: '#4f8cff', detected: true },
          { id: 'workbuddy', label: t('workbuddyCount') || 'WorkBuddy', color: '#00b96b', detected: true }
        ],
        sessions: [...dsh, ...wb],
        errors: payload.errors || []
      };
    }

    function VirtualList(props) {
      const { items, renderItem, keyOf, estimate = EST_ROW_HEIGHT, overscan = VIRTUAL_OVERSCAN } = props;
      const viewport = useRef(null);
      const nodes = useRef({});
      const [viewportHeight, setViewportHeight] = useState(0);
      const [scrollTop, setScrollTop] = useState(0);
      const [heights, setHeights] = useState({});

      const offsets = useMemo(() => {
        const out = new Array(items.length + 1);
        out[0] = 0;
        for (let i = 0; i < items.length; i++) {
          const key = keyOf(items[i]);
          out[i + 1] = out[i] + (Number(heights[key]) > 0 ? heights[key] : estimate);
        }
        return out;
      }, [items, heights, keyOf, estimate]);
      const totalHeight = offsets[items.length] || 0;

      useEffect(() => {
        const el = viewport.current;
        if (!el) return;
        el.scrollTop = 0;
        setScrollTop(0);
      }, [items]);

      useEffect(() => {
        const el = viewport.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => setViewportHeight(el.clientHeight));
        observer.observe(el);
        setViewportHeight(el.clientHeight);
        return () => observer.disconnect();
      }, []);

      let start = 0;
      while (start < items.length && offsets[start + 1] <= scrollTop) start++;
      let end = start;
      const bottom = scrollTop + (viewportHeight || 600);
      while (end < items.length && offsets[end] < bottom) end++;
      const from = Math.max(0, start - overscan);
      const to = Math.min(items.length, end + overscan);
      const visible = items.slice(from, to);

      useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
          const updates = {};
          for (const entry of entries) {
            const key = entry.target.getAttribute('data-vkey');
            const measured = Math.ceil(entry.target.getBoundingClientRect().height);
            if (key && measured > 0 && Math.abs((heights[key] || estimate) - measured) > 1) {
              updates[key] = measured;
            }
          }
          if (Object.keys(updates).length) setHeights((cur) => ({ ...cur, ...updates }));
        });
        for (const node of Object.values(nodes.current)) {
          if (node) observer.observe(node);
        }
        return () => observer.disconnect();
      }, [from, to, heights, estimate]);

      return h('div', {
        ref: viewport, className: 'dsh-wbov-vlist',
        onScroll: (e) => setScrollTop(e.currentTarget.scrollTop)
      },
        h('div', { className: 'dsh-wbov-vspacer', style: { height: `${totalHeight}px` } },
          visible.map((item, i) => {
            const index = from + i;
            const key = keyOf(item);
            return h('div', {
              key, className: 'dsh-wbov-vrow', 'data-vkey': key,
              style: { top: `${offsets[index]}px` },
              ref: (node) => {
                if (node) nodes.current[key] = node;
                else delete nodes.current[key];
              }
            }, renderItem(item));
          })
        )
      );
    }

    function OverviewPage(props) {
      const t = props.t;
      const localeId = props.localeId;
      const [data, setData] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState('');
      const [selected, setSelected] = useState([]);
      const [query, setQuery] = useState('');
      const [sort, setSort] = useState('updated');
      const [view, setView] = useState('timeline');
      const [copied, setCopied] = useState('');
      const [authOpen, setAuthOpen] = useState(false);
      const [limit, setLimit] = useState(PAGE_SIZE);
      const [openError, setOpenError] = useState('');

      const load = useCallback(async (signal) => {
        setLoading(true);
        setError('');
        try {
          const res = await fetch(routeUrl(), { credentials: 'same-origin', signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          setData(await res.json());
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          setError(err && err.message ? err.message : String(err));
        } finally {
          setLoading(false);
        }
      }, []);

      useEffect(() => {
        const controller = new AbortController();
        load(controller.signal);
        return () => controller.abort();
      }, [load]);

      useEffect(() => {
        setLimit(PAGE_SIZE);
        setOpenError('');
      }, [selected, query, sort, view]);

      const { sources, sessions, errors } = normalizePayload(data, t);
      const sourceMap = useMemo(() => {
        const m = {};
        for (const s of sources) m[s.id] = s;
        return m;
      }, [sources]);
      const labelOf = (id) => (sourceMap[id] && sourceMap[id].label) || id;
      const colorOf = (id) => (sourceMap[id] && sourceMap[id].color) || '#8c8c8c';

      const rows = useMemo(() => {
        const all = selected.length === 0 ? sessions : sessions.filter((r) => selected.includes(r.source));
        const q = query.trim().toLowerCase();
        const matched = q ? all.filter((r) => [r.title, r.preview, r.cwd, r.id, r.status, r.model, labelOf(r.source)]
          .some((v) => String(v || '').toLowerCase().includes(q))) : all;
        return matched.sort((a, b) => {
          if (sort === 'created') return (b.createdAt || 0) - (a.createdAt || 0);
          if (sort === 'title') return String(a.title).localeCompare(String(b.title), localeId || 'en');
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
      }, [sessions, selected, query, sort, localeId, sourceMap]);

      const groups = useMemo(() => {
        if (view !== 'grouped') return [];
        return sources
          .map((s) => ({ source: s, rows: rows.filter((r) => r.source === s.id) }))
          .filter((g) => g.rows.length > 0);
      }, [view, sources, rows]);

      const shownCount = view === 'grouped'
        ? groups.reduce((n, g) => n + Math.min(g.rows.length, limit), 0)
        : Math.min(rows.length, limit);
      const virtualized = view === 'timeline' && rows.length > VIRTUAL_THRESHOLD;
      const effectiveShown = virtualized ? rows.length : shownCount;
      const rowKeyOf = useCallback((r) => `${r.source}:${r.id}`, []);

      const toggleSource = (id) => {
        setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
      };

      const onCopy = async (key, text) => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            setCopied(key);
            setTimeout(() => setCopied((cur) => (cur === key ? '' : cur)), 1500);
          }
        } catch { /* clipboard unavailable */ }
      };

      const onOpenDir = async (dir) => {
        setOpenError('');
        try {
          const res = await fetch(authUrl(OPEN_ROUTE), {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ path: dir })
          });
          if (!res.ok) {
            const info = await res.json().catch(() => null);
            throw new Error((info && info.error) || `HTTP ${res.status}`);
          }
        } catch (err) {
          setOpenError(t('openFailed') + (err && err.message ? err.message : String(err)));
        }
      };

      return h('div', { className: 'dsh-wbov-page' },
        h('style', null, CSS),
        h('div', { className: 'dsh-wbov-head' },
          h('div', null,
            h('h1', { className: 'dsh-wbov-title' }, t('title')),
            h('p', { className: 'dsh-wbov-sub' }, t('subtitle'))
          ),
          h('div', { className: 'dsh-wbov-actions' },
            h('button', {
              type: 'button', className: 'dsh-wbov-btn dsh-wbov-primary',
              onClick: () => setAuthOpen(true)
            }, t('authorize')),
            h('button', {
              type: 'button', className: 'dsh-wbov-btn', disabled: loading,
              onClick: () => load()
            }, loading ? t('loading') : t('refresh')),
            typeof props.backToConversation === 'function'
              ? h('button', {
                type: 'button', className: 'dsh-wbov-btn dsh-wbov-primary',
                onClick: props.backToConversation
              }, t('back'))
              : null
          )
        ),
        h('div', { className: 'dsh-wbov-stats' },
          h('span', { className: 'dsh-wbov-chip' }, t('totalCount'), ' ', h('strong', null, sessions.length)),
          h('span', { className: 'dsh-wbov-chip' }, t('shownCount'), ' ', h('strong', null, effectiveShown)),
          sources.map((s) =>
            h('span', { className: 'dsh-wbov-chip', key: s.id },
              h('span', { className: 'dsh-wbov-dot', style: { backgroundColor: s.color || '#8c8c8c' } }),
              s.label, ' ', h('strong', null, sessions.filter((r) => r.source === s.id).length),
              s.pendingAuth
                ? h('span', { title: t('authHidden'), style: { opacity: .7 } }, ` · ${t('authNeeded')}`)
                : null
            )
          )
        ),
        error ? h('p', { className: 'dsh-wbov-error', role: 'alert' }, t('loadFailed') + error) : null,
        errors.length ? h('p', { className: 'dsh-wbov-warn' }, t('partialUnavailable') + errors.join('; ')) : null,
        h('div', { className: 'dsh-wbov-toolbar' },
          h('input', {
            className: 'dsh-wbov-input', type: 'search', value: query,
            placeholder: t('searchPlaceholder'),
            onChange: (e) => setQuery(e.target.value),
            'aria-label': t('searchLabel')
          }),
          h('div', { className: 'dsh-wbov-tabs', role: 'group', 'aria-label': t('sourceFilter') },
            h('button', {
              key: 'all', type: 'button', className: 'dsh-wbov-tab',
              'data-active': selected.length === 0 ? 'true' : 'false',
              'aria-pressed': selected.length === 0,
              onClick: () => setSelected([])
            }, t('all')),
            ...sources.map((s) =>
              h('button', {
                key: s.id, type: 'button', className: 'dsh-wbov-tab',
                'data-active': selected.includes(s.id) ? 'true' : 'false',
                'aria-pressed': selected.includes(s.id),
                title: s.label,
                onClick: () => toggleSource(s.id)
              }, s.label)
            )
          ),
          h('select', {
            className: 'dsh-wbov-select', value: sort,
            onChange: (e) => setSort(e.target.value), 'aria-label': t('sortLabel')
          },
            h('option', { value: 'updated' }, t('sortUpdated')),
            h('option', { value: 'created' }, t('sortCreated')),
            h('option', { value: 'title' }, t('sortTitle'))
          ),
          h('div', { className: 'dsh-wbov-viewtabs', role: 'group', 'aria-label': t('viewLabel') },
            [['timeline', t('viewTimeline')], ['grouped', t('viewGrouped')]].map(([key, label]) =>
              h('button', {
                key, type: 'button', className: 'dsh-wbov-tab',
                'data-active': view === key ? 'true' : 'false',
                'aria-pressed': view === key,
                onClick: () => setView(key)
              }, label)
            )
          )
        ),
        openError ? h('p', { className: 'dsh-wbov-error', role: 'alert' }, openError) : null,
        !loading && rows.length === 0
          ? h('div', { className: 'dsh-wbov-empty' }, t('empty'))
          : view === 'grouped'
            ? h('div', { className: 'dsh-wbov-groups' }, groups.map((g) =>
              h('section', { className: 'dsh-wbov-group', key: g.source.id },
                h('h3', { className: 'dsh-wbov-grouphead' },
                  h('span', {
                    className: 'dsh-wbov-badge',
                    style: { backgroundColor: colorOf(g.source.id) }
                  }, labelOf(g.source.id)),
                  h('span', { className: 'dsh-wbov-groupcount' }, `${g.rows.length} ${t('sourceCount')}`)
                ),
                h('div', { className: 'dsh-wbov-list' }, g.rows.slice(0, limit).map((r) => renderRow(r)))
              )
            ))
            : virtualized
              ? h(VirtualList, { items: rows, keyOf: rowKeyOf, renderItem: renderRow })
              : h('div', { className: 'dsh-wbov-list' }, rows.slice(0, limit).map((r) => renderRow(r))),
        rows.length > 0 ? h('div', { className: 'dsh-wbov-more' },
          h('span', null, virtualized
            ? `${t('showing')} ${rows.length}${t('of')}${rows.length}${t('unit')} · ${t('virtualized')}`
            : `${t('showing')} ${shownCount}${t('of')}${rows.length}${t('unit')}`),
          !virtualized && shownCount < rows.length
            ? h('button', {
              type: 'button', className: 'dsh-wbov-btn',
              onClick: () => setLimit((n) => n + PAGE_SIZE)
            }, t('loadMore'))
            : null
        ) : null,
        authOpen ? h(AuthDialog, { t, localeId, onClose: () => setAuthOpen(false), onChanged: () => load() }) : null
      );

      function renderRow(r) {
        return (
            h('div', { className: 'dsh-wbov-row', key: `${r.source}:${r.id}` },
              h('div', { className: 'dsh-wbov-rowhead' },
                h('span', {
                  className: 'dsh-wbov-badge', 'data-source': r.source,
                  style: { backgroundColor: colorOf(r.source) }
                }, labelOf(r.source)),
                h('span', { className: 'dsh-wbov-name', title: r.title }, r.title),
                r.cloudCached
                  ? h('span', { className: 'dsh-wbov-cloud', title: t('cloud') }, t('cloud'))
                  : null,
                h('button', {
                  type: 'button', className: 'dsh-wbov-btn dsh-wbov-copy',
                  onClick: () => onCopy(`${r.source}:${r.id}:id`, r.id)
                }, copied === `${r.source}:${r.id}:id` ? t('copied') : t('copyId'))
              ),
              h('div', { className: 'dsh-wbov-meta' },
                h('span', null, t('updated'), ' ', fmtTime(r.updatedAt, localeId)),
                h('span', null, t('created'), ' ', fmtTime(r.createdAt, localeId)),
                r.source === 'dsh'
                  ? h('span', null, `${r.turns || 0} turns · ${r.steps || 0} steps${r.tokens ? ` · ${r.tokens} tokens` : ''}`)
                  : h('span', null, [r.status, r.mode, r.model].filter(Boolean).join(' · ') || '—'),
                r.cwd ? h('span', { className: 'dsh-wbov-pathwrap' },
                  h('span', { className: 'dsh-wbov-path', title: r.cwd }, r.cwd),
                  h('button', {
                    type: 'button', className: 'dsh-wbov-btn dsh-wbov-mini',
                    onClick: () => onCopy(`${r.source}:${r.id}:path`, r.cwd)
                  }, copied === `${r.source}:${r.id}:path` ? t('copied') : t('copyPath')),
                  h('button', {
                    type: 'button', className: 'dsh-wbov-btn dsh-wbov-mini',
                    onClick: () => onOpenDir(r.cwd)
                  }, t('openDir'))
                ) : null
              ),
              r.preview ? h('div', { className: 'dsh-wbov-preview' }, r.preview) : null
            )
        );
      }
    }

    function AuthDialog(props) {
      const t = props.t;
      const localeId = props.localeId;
      const [items, setItems] = useState([]);
      const [busy, setBusy] = useState('');
      const [notice, setNotice] = useState('');
      const [error, setError] = useState('');

      const loadAuth = useCallback(async (signal) => {
        setError('');
        try {
          const res = await fetch(authUrl(AUTH_ROUTE), { credentials: 'same-origin', signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          setItems(json.items || []);
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          setError(err && err.message ? err.message : String(err));
        }
      }, []);

      useEffect(() => {
        const controller = new AbortController();
        loadAuth(controller.signal);
        const onKey = (e) => { if (e.key === 'Escape') props.onClose(); };
        window.addEventListener('keydown', onKey);
        return () => { controller.abort(); window.removeEventListener('keydown', onKey); };
      }, [loadAuth, props.onClose]);

      const post = async (path, body, source, okText) => {
        setBusy(source);
        setError('');
        setNotice('');
        try {
          const res = await fetch(authUrl(path), {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body)
          });
          const json = await res.json();
          if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
          setNotice(json.status === 'cancelled' ? t('authCancelled') : okText);
          await loadAuth();
          props.onChanged();
        } catch (err) {
          setError(err && err.message ? err.message : String(err));
        } finally {
          setBusy('');
        }
      };

      return h('div', {
        className: 'dsh-wbov-overlay',
        onMouseDown: (e) => { if (e.target === e.currentTarget) props.onClose(); }
      },
        h('div', { className: 'dsh-wbov-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('authTitle') },
          h('div', { className: 'dsh-wbov-dialoghead' },
            h('h2', { className: 'dsh-wbov-dialogtitle' }, t('authTitle')),
            h('button', { type: 'button', className: 'dsh-wbov-btn', onClick: props.onClose }, t('authClose'))
          ),
          h('p', { className: 'dsh-wbov-dialogintro' }, t('authIntro')),
          error ? h('p', { className: 'dsh-wbov-error', role: 'alert' }, error) : null,
          notice ? h('p', { className: 'dsh-wbov-notice', role: 'status' }, notice) : null,
          h('div', { className: 'dsh-wbov-authrows' }, items.map((item) =>
            h('div', { className: 'dsh-wbov-authrow', key: item.id },
              h('span', { className: 'dsh-wbov-authname' },
                h('span', { className: 'dsh-wbov-dot', style: { backgroundColor: colorOfClient(item.id) } }),
                item.label
              ),
              h('span', {
                className: 'dsh-wbov-authstate', 'data-ok': item.authorized ? 'true' : 'false'
              }, item.authorized ? t('authAuthorized') : t('authPending')),
              h('div', { className: 'dsh-wbov-authbtns' },
                h('a', {
                  className: 'dsh-wbov-btn dsh-wbov-link', href: item.loginUrl,
                  target: '_blank', rel: 'noopener noreferrer'
                }, t('authOpen')),
                item.authorized
                  ? h('button', {
                      type: 'button', className: 'dsh-wbov-btn', disabled: Boolean(busy),
                      onClick: () => post(REVOKE_ROUTE, { source: item.id }, item.id, t('authRevoked'))
                    }, busy === item.id ? t('authWorking') : t('authRevoke'))
                  : h('button', {
                      type: 'button', className: 'dsh-wbov-btn dsh-wbov-primary', disabled: Boolean(busy),
                      onClick: () => post(BEGIN_ROUTE, { source: item.id, confirm: true }, item.id, t('authDone'))
                    }, busy === item.id ? t('authWorking') : t('authConfirm'))
              ),
              item.authorized && item.authorizedAt
                ? h('span', { style: { flex: '1 1 100%', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
                    t('authAuthorizedAt'), ' ', fmtTime(item.authorizedAt, localeId))
                : null
            )
          ))
        )
      );
    }

    function colorOfClient(id) {
      return { doubao: '#ff7a45', kimi: '#2f54eb', qwen: '#7c5cff' }[id] || '#8c8c8c';
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(LOCALE_NS);
        const softGet = (key) => {
          try { return ctx.get(key); } catch { return undefined; }
        };
        const backToConversation = () => {
          const layout = softGet('layout');
          if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(null);
        };
        dict.zh.dshCount = 'DSH';
        dict.zh.workbuddyCount = 'WorkBuddy';
        dict.en.dshCount = 'DSH';
        dict.en.workbuddyCount = 'WorkBuddy';
        return ctx.effect(() => {
          const disposers = [];
          disposers.push(ctx.locale.register(LOCALE_NS, 'zh', dict.zh));
          disposers.push(ctx.locale.register(LOCALE_NS, 'en', dict.en));
          disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 2,
            label: () => t('title')
          }, Icon)));
          disposers.push(ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            inject: () => ({
              backToConversation,
              t,
              localeId: ctx.locale.getLocale().active
            })
          }, OverviewPage)));
          return () => {
            const layout = softGet('layout');
            if (layout && typeof layout.getSelectedPanel === 'function'
              && layout.getSelectedPanel() === PANEL_ID) {
              layout.selectPanel(null);
            }
            for (const dispose of disposers) {
              try { dispose(); } catch { /* keep unloading */ }
            }
          };
        });
      }
    };
  }
});
