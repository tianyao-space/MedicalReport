# 架构

`src/services/pdf.ts` 使用 PDF.js 逐页提取文本和坐标、渲染图片。有效文本层需要足够文字并包含报告表头特征；不足时进入 OCR。当前针对中文检验报告，不把页码和水印当成有效文本层。

`ocr.ts` 实现独立 OcrEngine 接口，调用官方 PaddleOCR.create 和 predict，真实返回 score、poly。坐标统一为渲染画布像素，预览覆盖层按页面宽高比例映射。WASM、模型、Worker 均在本地，单线程 Worker 不要求 WebGPU。

`parser.ts` 注册医院解析器。按医院名称和表头匹配；重建左右分区、按 Y 聚类行、按 X 确定列，拆分 OCR 合并表头。保留 rawValue/rawUnit/rawReferenceRange/rawFlag，结构化 numericValue 和 comparator 独立。字典只做精确别名，不推断数值。

`pipeline.ts` 按页调度，支持 AbortSignal、进度、失败和重试。报告编号完整匹配时才合并跨页报告，PDF 文件、页面和报告分别建模。取消在当前推理结束后生效，下一页不再执行。每页画布及时释放，OCR 和 PDF 文档在 finally 中释放。

`storage.ts` 通过同源本机 API 调用 `server/local-storage.mjs`，将 PDF 写入 data/reports，将元信息、报告、文字块和修改前后快照写入 SQLite。浏览器仅在一次性旧数据迁移时读取 Dexie，不再向 IndexedDB 保存报告。SQLite 使用 WAL、FULL 同步及参数绑定；PDF 校验 SHA-256 后写入临时文件并原子重命名。API 只服务本机同源页面，data 目录禁止直接通过开发服务读取。医疗数据不会写入普通 console 日志。界面把原始异常标识和范围计算结果分开展示；没有箭头时保留未知，不伪装为正常。

`App.vue` 提供文件列表、原件预览、结果表格、原始 OCR、JSON 和日志；桌面三栏，窄屏上下布局。`vite.config.ts` 的本地运行库中间件解决 ORT 动态 import 被 Vite 对 public 文件的变换拦截问题；生产预览不依赖 ORT 中间件，但必须运行本地存储中间件，不能仅将 dist 放到静态服务器。

当前新增 Dashboard.vue 正式概览、趋势和报告列表，使用 dashboard.ts 汇总真实记录，TrendChart.vue 按真实日期绘制直线，支持键盘与点击回溯原件；App.vue 保留校对工作台，使用 hash 导航。上传自动调用顺序解析。

PWA、Excel 历史值导入、其他医院和加密备份仍待后续实现。

## 0.2.0 识别增强

默认 PP-OCRv6 small，支持设置切回 v5 mobile。`PaddleAdapter.refineFooter` 围绕真实采样/报告页脚行定位局部区域，以较低检测阈值重读小字；结果存入 ParsedPage.refinementBlocks。结构化检测值保持首轮来源，检验日期使用 primary / footer-refinement / manual 来源标记，并检查日期合法性和多值冲突。

报告文件保存 ocrModel，便于解释速度和效果差异。OCR 与结构化解析分别计时；局部重识别计入 OCR 时间。原始单位和名称不因字典或常识被替换。


## 2026-12-06 日期明细和直接展示

新增 ExaminationTimeline/ExaminationDetail 与 examination-timeline.ts，按上传报告的实际检查日期和独立报告实体生成目录。顶栏导航与指标总览参照用户图，正式趋势切换到 availableIndicators，不再要求人工确认。旧审批入口仅保留历史兼容；规则与验证见 app-pages.md。
