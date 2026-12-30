/**
 * Client half of dsh-workbuddy-session-overview.
 *
 * Registers one sidebar navigation row and one keyed main-area page showing a
 * unified, filterable list of DSH and WorkBuddy sessions served by the Host
 * route /plugins/dsh-workbuddy-session-overview/sessions.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workbuddy-session-overview',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback } = React;

    const PANEL_ID = 'dsh-workbuddy-session-overview';
    const ROUTE = '/plugins/dsh-workbuddy-session-overview/sessions';
    const LOCALE_NS = 'dsh-workbuddy-session-overview';

    const dict = {
      zh: {
        title: '会话总览',
        subtitle: 'DSH 与 WorkBuddy 本地会话记录的统一视图',
        refresh: '刷新',
        loading: '加载中…',
        back: '返回对话',
        dshCount: 'DSH',
        workbuddyCount: 'WorkBuddy',
        shownCount: '当前显示',
        loadFailed: '读取失败：',
        partialUnavailable: '部分数据源不可用：',
        searchPlaceholder: '搜索标题、目录、状态或 ID…',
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
        created: '创建'
      },
      en: {
        title: 'Session Overview',
        subtitle: 'Unified view of local DSH and WorkBuddy sessions',
        refresh: 'Refresh',
        loading: 'Loading…',
        back: 'Back to conversation',
        dshCount: 'DSH',
        workbuddyCount: 'WorkBuddy',
        shownCount: 'Shown',
        loadFailed: 'Failed to load: ',
        partialUnavailable: 'Some sources are unavailable: ',
        searchPlaceholder: 'Search title, directory, status or ID…',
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
        created: 'Created'
      }
    };

    const routeUrl = () => {
      try {
        return new URL(ROUTE.slice(1), document.baseURI).href;
      } catch {
        return ROUTE;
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
      '.dsh-wbov-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px;}',
      '.dsh-wbov-input,.dsh-wbov-select{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:7px 10px;}',
      '.dsh-wbov-input{flex:1 1 220px;min-width:180px;}',
      '.dsh-wbov-tabs{display:inline-flex;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);}',
      '.dsh-wbov-tab{appearance:none;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:5px 10px;cursor:pointer;}',
      '.dsh-wbov-tab[data-active="true"]{background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-weight:600;}',
      '.dsh-wbov-error,.dsh-wbov-warn{margin:0 0 12px;padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px;}',
      '.dsh-wbov-warn{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-wbov-empty{padding:36px 16px;text-align:center;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;}',
      '.dsh-wbov-list{display:flex;flex-direction:column;gap:8px;}',
      '.dsh-wbov-row{padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);}',
      '.dsh-wbov-row:hover{border-color:var(--dsw-alias-border-l2);}',
      '.dsh-wbov-rowhead{display:flex;align-items:center;gap:8px;min-width:0;}',
      '.dsh-wbov-badge{flex:none;border-radius:5px;padding:2px 7px;font-size:11px;font-weight:600;letter-spacing:.02em;}',
      '.dsh-wbov-badge[data-source="dsh"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);border:1px solid var(--dsw-alias-border-l2);}',
      '.dsh-wbov-badge[data-source="workbuddy"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-wbov-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:13px;}',
      '.dsh-wbov-copy{flex:none;}',
      '.dsh-wbov-meta{margin-top:7px;display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--dsw-alias-label-secondary);font-size:11px;}',
      '.dsh-wbov-preview{margin-top:7px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}',
      '.dsh-wbov-path{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;}'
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
      if (!ms) return '—';
      try {
        return new Date(ms).toLocaleString(localeId || undefined, { hour12: false });
      } catch {
        return String(ms);
      }
    }

    function OverviewPage(props) {
      const t = props.t;
      const localeId = props.localeId;
      const [data, setData] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState('');
      const [filter, setFilter] = useState('all');
      const [query, setQuery] = useState('');
      const [sort, setSort] = useState('updated');
      const [copied, setCopied] = useState('');

      const load = useCallback(async (signal) => {
        setLoading(true);
        setError('');
        try {
          const res = await fetch(routeUrl(), { credentials: 'same-origin', signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const payload = await res.json();
          setData(payload);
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

      const dsh = (data && data.dsh) || [];
      const workbuddy = (data && data.workbuddy) || [];
      const errors = (data && data.errors) || [];

      const rows = useMemo(() => {
        const all = filter === 'dsh' ? dsh.map((r) => ({ ...r, source: 'dsh' }))
          : filter === 'workbuddy' ? workbuddy.map((r) => ({ ...r, source: 'workbuddy' }))
            : [...dsh, ...workbuddy];
        const q = query.trim().toLowerCase();
        const matched = q ? all.filter((r) => [r.title, r.cwd, r.id, r.status, r.model]
          .some((v) => String(v || '').toLowerCase().includes(q))) : all;
        return matched.sort((a, b) => {
          if (sort === 'created') return (b.createdAt || 0) - (a.createdAt || 0);
          if (sort === 'title') return String(a.title).localeCompare(String(b.title), localeId || 'en');
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
      }, [dsh, workbuddy, filter, query, sort, localeId]);

      const onCopy = async (id) => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(id);
            setCopied(id);
            setTimeout(() => setCopied((cur) => (cur === id ? '' : cur)), 1500);
          }
        } catch { /* clipboard unavailable */ }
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
          h('span', { className: 'dsh-wbov-chip' }, t('dshCount'), ' ', h('strong', null, dsh.length)),
          h('span', { className: 'dsh-wbov-chip' }, t('workbuddyCount'), ' ', h('strong', null, workbuddy.length)),
          h('span', { className: 'dsh-wbov-chip' }, t('shownCount'), ' ', h('strong', null, rows.length))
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
            [['all', t('all')], ['dsh', t('dshCount')], ['workbuddy', t('workbuddyCount')]].map(([key, label]) =>
              h('button', {
                key, type: 'button', className: 'dsh-wbov-tab',
                'data-active': filter === key ? 'true' : 'false',
                onClick: () => setFilter(key)
              }, label)
            )
          ),
          h('select', {
            className: 'dsh-wbov-select', value: sort,
            onChange: (e) => setSort(e.target.value), 'aria-label': t('sortLabel')
          },
            h('option', { value: 'updated' }, t('sortUpdated')),
            h('option', { value: 'created' }, t('sortCreated')),
            h('option', { value: 'title' }, t('sortTitle'))
          )
        ),
        !loading && rows.length === 0
          ? h('div', { className: 'dsh-wbov-empty' }, t('empty'))
          : h('div', { className: 'dsh-wbov-list' }, rows.map((r) =>
            h('div', { className: 'dsh-wbov-row', key: `${r.source}:${r.id}` },
              h('div', { className: 'dsh-wbov-rowhead' },
                h('span', { className: 'dsh-wbov-badge', 'data-source': r.source },
                  r.source === 'dsh' ? t('dshCount') : t('workbuddyCount')
                ),
                h('span', { className: 'dsh-wbov-name', title: r.title }, r.title),
                h('button', {
                  type: 'button', className: 'dsh-wbov-btn dsh-wbov-copy',
                  onClick: () => onCopy(r.id)
                }, copied === r.id ? t('copied') : t('copyId'))
              ),
              h('div', { className: 'dsh-wbov-meta' },
                h('span', null, t('updated'), ' ', fmtTime(r.updatedAt, localeId)),
                h('span', null, t('created'), ' ', fmtTime(r.createdAt, localeId)),
                r.source === 'dsh'
                  ? h('span', null, `${r.turns || 0} turns · ${r.steps || 0} steps${r.tokens ? ` · ${r.tokens} tokens` : ''}`)
                  : h('span', null, [r.status, r.mode, r.model].filter(Boolean).join(' · ') || '—'),
                r.cwd ? h('span', { className: 'dsh-wbov-path', title: r.cwd }, r.cwd) : null
              ),
              r.preview ? h('div', { className: 'dsh-wbov-preview' }, r.preview) : null
            )
          ))
      );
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
