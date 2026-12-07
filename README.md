# 愈见 · 个人医疗报告管理

当前版本已接通健康概览、关键指标趋势、报告列表与原件编辑：Vue 3 / TypeScript / Vite / Element Plus / PDF.js / PaddleOCR.js / SQLite。本机 Node 服务负责落盘保存，没有云 OCR，不向外部服务器上传报告。解析结果保留原件来源与识别提示，可随时对照原件编辑。

## 运行

```sh
cd /Users/tianyao/fty/MedicalReport
npm install
npm run setup:assets
npm run dev
```

需要 Node.js 24（使用内置 SQLite）。打开终端显示的本机地址，通常是 http://127.0.0.1:5173 。当前机器已安装依赖和下载模型，直接 `npm run dev` 即可。首次安装时需要联网获取依赖和官方模型；之后识别过程仅使用本地资源。不要直接双击 index.html。

```sh
npm test
npm run build
npm run preview
```

从当前项目根目录启动开发服务器，再在另一个终端运行真实报告测试：

```sh
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm run benchmark
# 浏览器测试必须使用独立临时数据目录，另开终端启动：
# MEDICAL_REPORT_DATA_DIR=/private/tmp/medicalreport-browser-test npm run preview -- --port 4183 --strictPort --bypass-lock
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' TEST_URL=http://127.0.0.1:4183 npm run test:browser
npm run evaluate
```

对照快速模型可设置 `OCR_MODEL=v5`，用 `RESULT_DIR=private/experiments/fast` 保存到独立目录；比较该目录时同样给 evaluate 设置 RESULT_DIR。

Windows/Linux 设置 `CHROME_PATH` 为本机 Chrome 可执行文件；也可安装 Playwright 浏览器并省略此变量。`TEST_URL` 指定独立测试实例地址；浏览器测试拒绝对真实 data 目录执行。benchmark 使用开发服务器内的 TypeScript 模块，浏览器界面测试同时支持开发和生产构建。

## 使用

1. 上传 PDF 后自动进行本地解析，并写入本地 PDF 文件夹与 SQLite。
2. 左侧按实际检查日期展开检查明细；同一 PDF 中不同检查分别列出。
3. 首页查看指标总览、关键指标最近结果与历次值；点击检查或历史值回看原件。
4. 解析后直接显示趋势，无需逐项确认。不同单位、方法、医院及标本分开；阈值不作为精确点。
5. 在“原件与编辑”中修改识别错误、检查识别提示或导出 JSON；没有已核对/待核对流程。
6. 日期无法识别时单独归组，不用上传时间代替。

导出 JSON 不包含原 PDF 二进制，不等同于完整原件备份。清除浏览器数据不会删除这些磁盘文件。完整备份请先停止本地服务，再复制整个 `data/` 文件夹；目前尚无完整备份恢复界面。重新解析会替换校对结果，界面会先提示。批量按钮只处理待解析、失败和取消的文件。

## 隐私与资源

真实 PDF、人工基准、OCR 输出、截图位于根目录 PDF 或 `private/`，已被 `.gitignore` 排除。模型位于 `public/models/`，WASM 位于 `public/runtime/`，运行时不会回退到 CDN。不要把包含报告的项目目录部署为公共文件服务器。

OCR 使用官方 `@paddleocr/paddleocr-js@0.4.2`，默认 PP-OCRv6 small 增强识别，另可选择 PP-OCRv5 mobile 快速模式；均使用单线程 WASM Worker。缺少检验日期时按实际页脚位置局部重识别，并单独保留原始文字和来源。SDK 中的 OpenCV 与 Worker 体积较大，构建时有依赖体积警告，浏览器推理和生产构建均已实测。

详见 docs/architecture.md、docs/parser-development.md、docs/benchmark-results.md、docs/known-issues.md。

数据放行规则及其实际限制详见 docs/quality-control.md。

单位别名与 OCR 候选的处理规则见 docs/unit-mapping.md；原始单位始终保留，当前不做数值换算。

正式首页展示最近检查、归档报告、核对进度和关注指标的最近结果。默认 16 项重点、81 项表内指标可选，可点击“管理指标”调整。点击指标进入趋势页：仅已核对精确数值连线，单位/医院/方法/标本不同分开，点击点可定位原 PDF 页与区域；待核对和阈值/定性结果保留原文。报告列表支持搜索和状态筛选。Excel 历史数值尚未导入。详见 docs/trend-focus.md、docs/app-pages.md。

本地存储和旧浏览器数据迁移详见 docs/local-storage.md。

正式页面浏览器验证：在独立临时资料库运行 `CHROME_PATH=本机Chrome路径 TEST_URL=http://127.0.0.1:4185 node scripts/check-dashboard.mjs`；脚本会清空该测试库并加入合成数据，拒绝使用真实 data 目录。
