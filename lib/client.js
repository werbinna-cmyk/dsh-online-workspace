// Client half of dsh-online-workspace: a "在线工作区" preference row in the web
// GUI's General settings (settings.general.item). The row shows connection
// status, holds a small settings form (provider, OAuth client ids, workspace
// directory, repo name) and drives the host's `onlineWorkspace` remote
// (OAuth login, git sync, status, pull).

window.__ModuleLoader__.load({
  id: '@dsh-external/dsh-online-workspace',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    var react_jsx_runtime = require('react/jsx-runtime');
    var react = require('react');

    // Client-side Remote descriptors for the host gateway. The web app's
    // `remote` service only materializes namespaces it has a strict descriptor
    // for; duck-typed passthrough schemas keep validation permissive.
    var passthrough = { parse: function (v) { return v; } };
    var descriptors = [];
    function desc(method, parameters) {
      return {
        id: '@dsh-external/dsh-online-workspace#onlineWorkspace/' + method,
        service: 'onlineWorkspace',
        namespace: 'onlineWorkspace',
        method: method,
        invocation: { kind: 'direct' },
        parameters: parameters || [],
        result: { mode: 'strict', typeSymbol: '@dsh-external/dsh-online-workspace#onlineWorkspace/' + method + ':result', schema: passthrough },
        sourceLocation: { file: 'lib/index.js', line: 1, column: 1 },
      };
    }
    function param(name) {
      return { name: name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol: '@dsh-external/dsh-online-workspace#p:' + name, schema: passthrough } };
    }
    var ONLINE_WORKSPACE_REMOTE = {
      package: '@dsh-external/dsh-online-workspace',
      descriptors: [
        desc('getConfig'),
        desc('saveConfig', [param('cfg')]),
        desc('connect'),
        desc('syncNow'),
        desc('getStatus'),
        desc('pull'),
      ],
    };

    var ROW = { display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px 4px' };
    var TITLE = { fontSize: '14px', fontWeight: '600', color: 'var(--dsw-alias-label-primary, #e6edf3)' };
    var META = { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, #8b949e)', lineHeight: 1.6, whiteSpace: 'pre-wrap' };
    var STATUS = { fontSize: '12px', color: 'var(--dsw-alias-label-caption, #8b949e)', minHeight: '16px' };
    var FORM = { display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l2, #30363d)', borderRadius: '8px', marginTop: '2px' };
    var FLABEL = { fontSize: '12px', color: 'var(--dsw-alias-label-secondary, #c9d1d9)', marginBottom: '2px' };
    var FINPUT = {
      width: '100%', boxSizing: 'border-box', padding: '5px 8px', fontSize: '13px',
      background: 'var(--dsw-alias-field-fill, #0d1117)', color: 'var(--dsw-alias-label-primary, #e6edf3)',
      border: '1px solid var(--dsw-alias-border-l2, #30363d)', borderRadius: '6px',
    };
    function fieldStyle() { return { display: 'flex', flexDirection: 'column', gap: '2px' }; }
    function btnRow() { return { display: 'flex', gap: '8px', flexWrap: 'wrap' }; }
    function btnStyle(disabled) {
      return {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l2, #30363d)',
        background: 'var(--dsw-alias-button-elevated-fill, #161b22)',
        color: 'var(--dsw-alias-label-primary, #e6edf3)',
        borderRadius: '8px',
        padding: '5px 12px',
        fontSize: '13px',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.65 : 1,
      };
    }

    function OnlineWorkspaceRow(props) {
      var getRemote = props.getRemote;
      var state = react.useState(null);
      var cfg = state[0];
      var setCfg = state[1];
      var busy = react.useState(false);
      var isBusy = busy[0];
      var setBusy = busy[1];
      var status = react.useState('');
      var statusText = status[0];
      var setStatus = status[1];
      var settingsOpen = react.useState(false);
      var showSettings = settingsOpen[0];
      var setShowSettings = settingsOpen[1];
      var form = react.useState({ provider: 'github', githubClientId: '', giteeClientId: '', giteeClientSecret: '', workspaceDir: '', repoName: '', private: true });
      var formState = form[0];
      var setForm = form[1];

      function upd(key, value) {
        var next = {};
        for (var k in formState) next[k] = formState[k];
        next[key] = value;
        setForm(next);
      }

      var load = function (msg) {
        var ns = getRemote();
        if (!ns) {
          setTimeout(function () { load(msg); }, 150);
          return;
        }
        Promise.all([ns.getConfig(), ns.getStatus()])
          .then(function (res) {
            if (!res[0].ok || !res[1].ok) {
              setStatus('状态加载失败');
              return;
            }
            setCfg({ config: res[0].value, status: res[1].value });
            if (msg) setStatus(msg);
          })
          .catch(function (err) {
            setStatus('加载失败：' + (err && err.message ? err.message : err));
          });
      };

      react.useEffect(function () {
        load('');
        return function () {};
      }, []);

      function call(method, doneMsg, args) {
        var ns = getRemote();
        if (!ns || isBusy) return;
        setBusy(true);
        setStatus('处理中…');
        var p = args && args.length ? ns[method].apply(ns, args) : ns[method]();
        p.then(function (res) {
          if (res && res.ok) {
            setStatus(doneMsg || '完成');
            load('');
          } else {
            setStatus((res && res.error) || '失败');
          }
        })
          .catch(function (err) {
            setStatus('失败：' + (err && err.message ? err.message : err));
          })
          .finally(function () {
            setBusy(false);
          });
      }

      function toggleSettings() {
        var opening = !showSettings;
        setShowSettings(opening);
        if (opening && cfg && cfg.config) {
          setForm({
            provider: cfg.config.provider || 'github',
            githubClientId: cfg.config.githubClientId || '',
            giteeClientId: cfg.config.giteeClientId || '',
            giteeClientSecret: '',
            workspaceDir: cfg.config.workspaceDir || '',
            repoName: cfg.config.repoName || '',
            private: cfg.config.private !== false,
          });
        }
      }

      function saveSettings() {
        var payload = {
          provider: formState.provider,
          githubClientId: formState.githubClientId,
          giteeClientId: formState.giteeClientId,
          workspaceDir: formState.workspaceDir,
          repoName: formState.repoName,
          private: formState.private,
        };
        // 留空则不清除已保存的 Secret
        if (formState.giteeClientSecret) payload.giteeClientSecret = formState.giteeClientSecret;
        call('saveConfig', '设置已保存', [payload]);
      }

      function input(key, placeholder) {
        return react_jsx_runtime.jsx('input', {
          style: FINPUT,
          value: formState[key],
          placeholder: placeholder || '',
          spellCheck: false,
          onChange: function (e) { upd(key, e.target.value); },
        });
      }

      var summary = '未连接';
      if (cfg && cfg.config && cfg.config.connected) {
        summary = (cfg.config.provider === 'github' ? 'GitHub' : 'Gitee') + ' 已连接';
        if (cfg.status) {
          summary += '\n工作区：' + (cfg.status.workspaceDir || '');
          summary += '\n远端：' + (cfg.status.remote || '(无)');
          if (cfg.status.lastSyncAt) summary += '\n上次同步：' + new Date(cfg.status.lastSyncAt).toLocaleString();
        }
      }

      var settingsForm = null;
      if (showSettings) {
        settingsForm = react_jsx_runtime.jsx('div', {
          style: FORM,
          children: [
            react_jsx_runtime.jsx('div', {
              style: fieldStyle(),
              children: [
                react_jsx_runtime.jsx('div', { style: FLABEL, children: '平台' }),
                react_jsx_runtime.jsx('select', {
                  style: FINPUT,
                  value: formState.provider,
                  onChange: function (e) { upd('provider', e.target.value); },
                  children: [
                    react_jsx_runtime.jsx('option', { value: 'github', children: 'GitHub' }),
                    react_jsx_runtime.jsx('option', { value: 'gitee', children: 'Gitee' }),
                  ],
                }),
              ],
            }),
            react_jsx_runtime.jsx('div', { style: fieldStyle(), children: [react_jsx_runtime.jsx('div', { style: FLABEL, children: 'GitHub OAuth App Client ID' }), input('githubClientId', 'GitHub → Settings → Developer settings → OAuth Apps')] }),
            react_jsx_runtime.jsx('div', { style: fieldStyle(), children: [react_jsx_runtime.jsx('div', { style: FLABEL, children: 'Gitee Client ID' }), input('giteeClientId')] }),
            react_jsx_runtime.jsx('div', { style: fieldStyle(), children: [react_jsx_runtime.jsx('div', { style: FLABEL, children: 'Gitee Client Secret' }), input('giteeClientSecret', '留空则保持已保存的值')] }),
            react_jsx_runtime.jsx('div', { style: fieldStyle(), children: [react_jsx_runtime.jsx('div', { style: FLABEL, children: '工作区目录（绝对路径）' }), input('workspaceDir', '/Users/you/my-workspace')] }),
            react_jsx_runtime.jsx('div', { style: fieldStyle(), children: [react_jsx_runtime.jsx('div', { style: FLABEL, children: '远端仓库名（可选，默认取目录名）' }), input('repoName')] }),
            react_jsx_runtime.jsx('div', {
              style: { display: 'flex', alignItems: 'center', gap: '6px' },
              children: [
                react_jsx_runtime.jsx('input', {
                  type: 'checkbox',
                  checked: formState.private,
                  onChange: function (e) { upd('private', e.target.checked); },
                }),
                react_jsx_runtime.jsx('div', { style: FLABEL, children: '私有仓库' }),
              ],
            }),
            react_jsx_runtime.jsx('div', {
              style: btnRow(),
              children: [
                react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(isBusy), disabled: isBusy, children: '保存设置', onClick: saveSettings }),
                react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(false), children: '收起', onClick: function () { setShowSettings(false); } }),
              ],
            }),
          ],
        });
      }

      return react_jsx_runtime.jsx('div', {
        style: ROW,
        children: [
          react_jsx_runtime.jsx('div', { style: TITLE, children: '在线工作区' }),
          react_jsx_runtime.jsx('div', { style: META, children: summary }),
          react_jsx_runtime.jsx('div', {
            style: btnRow(),
            children: [
              react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(isBusy), disabled: isBusy, children: '同步设置', onClick: toggleSettings }),
              react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(isBusy), disabled: isBusy, children: '连接 / 切换账号', onClick: function () { call('connect', '已连接'); } }),
              react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(isBusy), disabled: isBusy, children: '立即同步', onClick: function () { call('syncNow', '已同步'); } }),
              react_jsx_runtime.jsx('button', { type: 'button', style: btnStyle(isBusy), disabled: isBusy, children: '拉取', onClick: function () { call('pull', '已拉取'); } }),
            ],
          }),
          settingsForm,
          statusText ? react_jsx_runtime.jsx('div', { style: STATUS, children: statusText }) : null,
        ],
      });
    }

    function apply(ctx) {
      var mounted = ctx.remote.$mount(ONLINE_WORKSPACE_REMOTE);
      ctx.effect(function () {
        var disposed = false;
        mounted.then(function (dispose) {
          if (disposed && typeof dispose === 'function') dispose();
        });
        return function () {
          disposed = true;
        };
      }, 'dsh-online-workspace: remote descriptors');
      ctx.slots.inject('settings.general.item', function () {
        return ctx.slots.register(
          {
            name: 'settings.general.item',
            id: 'online-workspace',
            order: 25,
            inject: function () {
              return {
                getRemote: function () {
                  return ctx.get('remote.onlineWorkspace');
                },
              };
            },
          },
          OnlineWorkspaceRow,
        );
      });
    }

    var inject = ['slots', 'remote'];

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
