// Host half of dsh-online-workspace: a Typert Remote service (`onlineWorkspace`)
// that the web UI's settings row calls. All heavy work — OAuth browser login,
// git repo management, session sync — happens here in the backend process.
//
// Plain-JS equivalent of TypertRemoteService + @Remote() decorators (see the
// same technique in @dsh-external/dsh-skin-center): a synthetic decorator
// context collects initializers that mark the prototype methods.

import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import * as git from './git.js';
import * as oauth from './oauth.js';
import { projectKey } from './keys.js';

const CONFIG_FILE = 'online-workspace.json';

function dshHome() {
  return process.env.DSH_HOME || '.';
}

function configPath() {
  return join(dshHome(), CONFIG_FILE);
}

function readConfig() {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  mkdirSync(dshHome(), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(next, null, 2) + '\n');
  return next;
}

function repoNameFor(dir, preferred) {
  if (preferred) return preferred.replace(/[^\w.-]/g, '-');
  const base = (dir.trim().replace(/[\\/]+$/, '').split(/[\\/]/).pop()) || 'dsh-online-workspace';
  return base.replace(/[^\w.-]/g, '-') || 'dsh-online-workspace';
}

function sanitizeForDialog(s) {
  return String(s == null ? '' : s);
}

function sanitizeUrl(u) {
  if (!u) return u;
  try {
    const p = new URL(u);
    p.username = '';
    p.password = '';
    return p.href.replace(/\/$/, '');
  } catch {
    return u;
  }
}

const REMOTE_INITIALIZERS = [];
// 默认 5 分钟；测试可用 DSH_OW_AUTO_SYNC_MS 覆盖
const AUTO_SYNC_INTERVAL_MS = Number(process.env.DSH_OW_AUTO_SYNC_MS) || 5 * 60 * 1000;

class OnlineWorkspaceGateway extends TypertRemoteService {
  static inject = [];

  constructor(ctx) {
    super(ctx, 'onlineWorkspace');
    for (const initializer of REMOTE_INITIALIZERS) initializer.call(this);
    // 自动同步：已连接时每 5 分钟把工作区变更（含会话）推送到远端。
    // 用全局定时器（host 运行在真实 Node 环境），ctx.on('dispose') 时清理。
    this._autoSync = setInterval(() => {
      this.syncNow().catch(() => {});
    }, AUTO_SYNC_INTERVAL_MS);
    if (typeof this._autoSync.unref === 'function') this._autoSync.unref();
    ctx.on?.('dispose', () => {
      clearInterval(this._autoSync);
    });
  }

  /** @returns {{provider?:string, connected:boolean, workspaceDir?:string, remoteWeb?:string, lastSyncAt?:string|null, hasCredentials:boolean, githubClientId?:string, giteeClientId?:string, repoName?:string, private?:boolean}} */
  getConfig() {
    const cfg = readConfig();
    return {
      provider: cfg.provider || null,
      connected: !!cfg.token,
      workspaceDir: cfg.workspaceDir || null,
      remoteWeb: cfg.remoteWeb || null,
      lastSyncAt: cfg.lastSyncAt || null,
      hasCredentials: cfg.provider === 'gitee' ? !!(cfg.giteeClientId && cfg.giteeClientSecret) : !!cfg.githubClientId,
      githubClientId: cfg.githubClientId || '',
      giteeClientId: cfg.giteeClientId || '',
      repoName: cfg.repoName || '',
      private: cfg.private !== false,
    };
  }

  /** @param {object} cfg {provider, githubClientId, giteeClientId, giteeClientSecret, workspaceDir, repoName, private} */
  saveConfig(cfg) {
    const patch = {
      provider: sanitizeForDialog(cfg.provider),
      githubClientId: sanitizeForDialog(cfg.githubClientId),
      giteeClientId: sanitizeForDialog(cfg.giteeClientId),
      workspaceDir: sanitizeForDialog(cfg.workspaceDir),
      repoName: sanitizeForDialog(cfg.repoName),
      private: cfg.private !== false,
    };
    // 留空则保留已保存的 Secret（避免覆盖）
    if (cfg.giteeClientSecret) patch.giteeClientSecret = sanitizeForDialog(cfg.giteeClientSecret);
    writeConfig(patch);
    return { ok: true };
  }

  /** OAuth browser login + remote repo creation + first sync. */
  async connect() {
    const cfg = readConfig();
    if (cfg.provider === 'gitee') {
      if (!cfg.giteeClientId || !cfg.giteeClientSecret) return { ok: false, error: '缺少 Gitee Client ID / Secret' };
    } else if (!cfg.githubClientId) {
      return { ok: false, error: '缺少 GitHub Client ID' };
    }
    let token;
    try {
      if (cfg.provider === 'github') {
        token = await oauth.githubDeviceFlow(cfg.githubClientId, (msg) => {
          this.ctx.emit?.('online-workspace/progress', { message: msg });
        });
      } else {
        token = await oauth.giteeAuthCodeFlow(cfg.giteeClientId, cfg.giteeClientSecret, (msg) => {
          this.ctx.emit?.('online-workspace/progress', { message: msg });
        });
      }
    } catch (err) {
      return { ok: false, error: `登录失败：${err.message}` };
    }
    writeConfig({ token });
    const cfg2 = readConfig();
    const workspaceDir = cfg2.workspaceDir;
    if (!workspaceDir) return { ok: false, error: '未设置工作区目录' };

    try {
      const repoName = repoNameFor(workspaceDir, cfg2.repoName);
      const { url, web } = await oauth.createRemoteRepo(cfg2.provider, token, repoName, cfg2.private !== false);
      writeConfig({ remoteUrl: url, remoteWeb: web, repoName });
      await git.ensureRepo(workspaceDir);
      await git.setRemote(workspaceDir, url);
      await this.syncNow();
      return { ok: true, remote: web || url };
    } catch (err) {
      return { ok: false, error: `连接后同步失败：${err.message}` };
    }
  }

  /** Commit + push (pull first), sessions in/out. */
  async syncNow() {
    const cfg = readConfig();
    if (!cfg.token || !cfg.workspaceDir) return { ok: false, error: '未连接' };
    try {
      const dir = cfg.workspaceDir;
      await git.ensureRepo(dir);

      // Sessions in: $DSH_HOME/sessions/<projectKey(dir)> -> <dir>/.dsh/sessions
      const srcSessions = join(dshHome(), 'sessions', projectKey(dir));
      const dstSessions = join(dir, '.dsh', 'sessions');
      if (existsSync(srcSessions)) {
        mkdirSync(join(dir, '.dsh'), { recursive: true });
        cpSync(srcSessions, dstSessions, { recursive: true });
      }

      const branch = await git.currentBranch(dir);
      const pulled = await git.pull(dir, branch);
      if (!pulled.ok) {
        this.ctx.emit?.('online-workspace/status', { warning: `pull: ${pulled.error}` });
      }
      const res = await git.commitAndPush(dir, branch, `sync ${new Date().toISOString()}`);
      writeConfig({ lastSyncAt: new Date().toISOString() });
      return { ok: true, pushed: res.pushed, changed: res.changedCount };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  /** @returns {{provider?:string, workspaceDir?:string, remote?:string|null, changed:number, lastCommit?:string|null, lastSyncAt?:string|null, connected:boolean}} */
  async getStatus() {
    const cfg = readConfig();
    if (!cfg.token || !cfg.workspaceDir) {
      return { provider: cfg.provider || null, connected: false, workspaceDir: cfg.workspaceDir || null, changed: 0, lastCommit: null, lastSyncAt: cfg.lastSyncAt || null, remote: null };
    }
    const st = await git.status(cfg.workspaceDir);
    return {
      provider: cfg.provider || null,
      connected: true,
      workspaceDir: cfg.workspaceDir,
      remote: cfg.remoteWeb || sanitizeUrl(st.remote) || null,
      changed: st.error ? -1 : st.changed,
      lastCommit: st.lastCommit || null,
      lastSyncAt: cfg.lastSyncAt || null,
      error: st.error || null,
    };
  }

  /** Pull remote sessions back into this machine's DSH home. */
  async pull() {
    const cfg = readConfig();
    if (!cfg.token || !cfg.workspaceDir) return { ok: false, error: '未连接' };
    try {
      const dir = cfg.workspaceDir;
      const branch = await git.currentBranch(dir);
      const pulled = await git.pull(dir, branch);
      if (!pulled.ok) return { ok: false, error: pulled.error };
      // Sessions out: <dir>/.dsh/sessions -> $DSH_HOME/sessions/<projectKey(dir)>
      const srcSessions = join(dir, '.dsh', 'sessions');
      const dstSessions = join(dshHome(), 'sessions', projectKey(dir));
      if (existsSync(srcSessions)) {
        mkdirSync(dstSessions, { recursive: true });
        cpSync(srcSessions, dstSessions, { recursive: true });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

for (const method of ['getConfig', 'saveConfig', 'connect', 'syncNow', 'getStatus', 'pull']) {
  Remote(method)('unused', {
    kind: 'method',
    name: method,
    static: false,
    private: false,
    addInitializer(fn) {
      REMOTE_INITIALIZERS.push(fn);
    },
  });
}

export { OnlineWorkspaceGateway, OnlineWorkspaceGateway as default };
