# dsh-online-workspace

DeepSeek Harness 的「在线工作区」插件：把工作区目录（文件、资源、代码）与该工作区
对应的 DSH 会话/上下文自动同步到 **GitHub 或 Gitee**，换台电脑装同一插件、连接同一
平台即可拉取，实现跨设备无缝流转。

## 功能

- Web 设置 → 通用设置 新增「在线工作区」行：连接状态、远端、上次同步时间
  - 「同步设置」表单：平台（GitHub/Gitee）、OAuth 客户端信息、工作区目录、远端仓库名、私有开关
- **OAuth 浏览器登录**：
  - GitHub：device flow（只需 OAuth App 的 Client ID，浏览器打开
    `github.com/login/device` 输入代码即登录）
  - Gitee：授权码模式（本地回调，需 Client ID + Secret）
- **自动同步**：工作区目录成为 git 仓库（自动 `.gitignore`）；该工作区的 DSH
  会话/上下文拷贝到 `工作区/.dsh/sessions/`；已连接时每 5 分钟自动推送一次，
  「立即同步」/「拉取」可手动触发
- 远端仓库自动创建（可私有），令牌存于 `$DSH_HOME/online-workspace.json`

## 安装

```sh
git clone https://github.com/werbinna-cmyk/dsh-online-workspace
cd <harness>
dsh plugin --profile web add ../dsh-online-workspace
```

加载即生效：Web 设置 → 通用设置 → 在线工作区。

## 使用

1. 打开 Web 设置 → 通用设置 → 在线工作区 → 「同步设置」：
   选择平台（GitHub/Gitee），填入 OAuth 客户端信息（GitHub 只需 Client ID；
   Gitee 需 Client ID + Secret）和工作区目录（绝对路径），点「保存设置」。
2. 点「连接 / 切换账号」→ 浏览器登录（GitHub 输入 device code 授权；
   Gitee 会打开授权页）。登录后自动创建远端仓库并完成首次同步。
3. 之后自动同步每 5 分钟一次；也可随时「立即同步」手动推送、「拉取」拉回。
4. 换机：安装同一插件，填同一平台与工作区目录 → 「连接」→ 「拉取」即可取回
   全部会话与文件。

> 注意：令牌与 Gitee Client Secret 存于 `$DSH_HOME/online-workspace.json`；同步
> 目标是你的远端仓库，勿将含敏感信息的工作区指向公开仓库。Windows 需安装
> Git for Windows（`git` 在 PATH）。

## 结构

```
dsh-online-workspace/
├── package.json          # @dsh-external/dsh-online-workspace（dsh.client 清单 + bundle patch）
├── cordis.patch.yml      # 插入行 dsh-online-workspace
└── lib/
    ├── index.js          # host：onlineWorkspace Typert Remote（OAuth/git/会话同步 + 5 分钟自动同步）
    ├── client.js         # client：设置面板「在线工作区」行（状态 + 同步设置表单）
    ├── git.js            # git 操作封装
    ├── oauth.js          # GitHub device flow / Gitee 授权码 + 远端建仓
    └── keys.js           # DSH 会话目录 projectKey 编码
```

## 许可

MIT
