Caret Windows Preview / Windows 测试版

安装（面向 Windows 10/11 x64；ARM 未验证）
1. 将整个 ZIP 解压到本地文件夹。不要在 ZIP 内直接运行脚本。
2. 双击 Install.cmd。需要联网；脚本通过 WinGet 按需安装 Python 3.12、Git、
   Microsoft Edge WebView2 Runtime，并从 PyPI 安装 Python 依赖。
   依赖安装器可能请求管理员权限；Caret 自身安装到当前用户目录。
3. 安装成功后，双击桌面或开始菜单的 Caret Windows Preview。
4. 在应用设置中填写自己的模型 API Key。此包不含任何个人论文、Key 或偏好。

状态与限制
- 这是源码安装式测试包，不是已签名的独立 EXE。运行时在 Windows 上安装。
- 已在 macOS 做共享代码和安装包检查；尚未在 Windows 实机安装、启动或点验。
- PDF 写作、AI 对话、偏好与历史、参考论文库、LaTeX 源码编辑/ZIP 导出可供测试。
- 暂不支持 Windows 本地 LaTeX 编译。可导出 ZIP 到 Overleaf 编译，或导入 PDF 写作。
- Overleaf 同步、文件下载和原生窗口行为尚待 Windows 实机验证。
- 不会自动同步 Mac 数据。请先在 Mac 导出项目备份，再在 Windows 导入。
  原始数据与历史应继续保留；ZIP 源码包不包含聊天和偏好历史。

文件位置
程序：%LOCALAPPDATA%\Programs\CaretWindowsPreview\<安装批次>
数据：%LOCALAPPDATA%\Draft\WindowsPreview
启动错误：数据目录下 startup-error.log
每次安装使用新目录，旧程序和数据不覆盖。更新前请关闭旧测试版。
卸载：关闭程序，删除桌面/开始菜单的快捷方式和上述程序目录。
默认保留数据目录；删除数据目录会丢失本地论文、配置及历史。

安装失败
- 请保留安装窗口中的错误文字。重跑 Install.cmd 会创建新的安装批次。
- 缺少 WinGet 时，从 Microsoft Store 安装“应用安装程序 / App Installer”。
- 也可先手动安装 64 位 Python 3.12、Git for Windows 和 WebView2 Evergreen Runtime，
  然后重新运行 Install.cmd。
- 公司策略阻止脚本运行时，请遵循设备管理要求，不要修改全局执行策略。

实现参考
https://learn.microsoft.com/en-us/windows/package-manager/winget/install
https://docs.python.org/3.12/using/windows.html
https://pywebview.flowrl.com/guide/
