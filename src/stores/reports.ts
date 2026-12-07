import { defineStore } from 'pinia';
import { computed, reactive, ref, toRaw, watch } from 'vue';
import { PaddleAdapter } from '../services/ocr';
import { fingerprint, processFile } from '../services/pipeline';
import { refreshDerived } from '../services/quality';
import { db, loadLocalFiles, saveFile } from '../services/storage';
import { loadFocusSelection, saveFocusSelection } from '../services/trend-focus';
import type { FileRecord, Indicator, MedicalReport } from '../services/types';

export const useReportsStore = defineStore('reports', () => {
  const files = ref<FileRecord[]>([]);
  const selectedId = ref('');
  const busy = ref(false);
  const error = ref('');
  const notice = ref('');
  const storageDirectory = ref('');
  const storageReady = ref(false);
  const ocrModel = ref<'v5' | 'v6'>('v6');
  const forced = ref(false);
  const selectedFocus = ref<string[]>(loadFocusSelection());
  let controller: AbortController | undefined;

  const current = computed(() => files.value.find(f => f.id === selectedId.value));
  const indicators = computed(() => current.value?.reports.flatMap(r => r.indicators) ?? []);
  const abnormal = computed(() => indicators.value.filter(i => ['high', 'low', 'abnormal'].includes(i.abnormalStatus)).length);

  watch(selectedFocus, value => {
    try {
      saveFocusSelection(value);
    } catch {
      notice.value = '关注指标设置无法保存，请检查浏览器本地存储权限。';
    }
  }, { deep: true });

  function toggleFocus(id: string, selected: boolean) {
    selectedFocus.value = selected
      ? [...new Set([...selectedFocus.value, id])]
      : selectedFocus.value.filter(value => value !== id);
  }

  async function init() {
    try {
      const loaded = await loadLocalFiles();
      for (const f of loaded.files) {
        if (f.status === 'processing') f.status = 'partial';
      }
      files.value = loaded.files;
      storageDirectory.value = loaded.directory;
      if (loaded.migrated) notice.value = `已迁移 ${loaded.migrated} 份浏览器报告到本地磁盘；旧数据保留。`;
      selectFile(files.value[0]?.id ?? '');
      storageReady.value = true;
      return true;
    } catch (e) {
      error.value = '本地数据库不可用：' + String(e);
      return false;
    }
  }

  async function persist(f: FileRecord) {
    try {
      await saveFile(toRaw(f));
      return true;
    } catch (e) {
      error.value = '本地保存失败，请先导出 JSON 备份。' + String(e);
      return false;
    }
  }

  function selectFile(id: string) {
    selectedId.value = id;
  }

  async function addFiles(list: FileList | File[] | null): Promise<FileRecord[]> {
    const added: FileRecord[] = [];
    if (!list || busy.value || !storageReady.value) return added;
    error.value = '';

    for (const file of Array.from(list)) {
      if (!/\.pdf$/i.test(file.name)) {
        error.value = '当前仅支持 PDF 文件';
        continue;
      }
      try {
        const hash = await fingerprint(file);
        if (files.value.some(f => f.fileHash === hash)) {
          notice.value = `已跳过重复文件：${file.name}`;
          continue;
        }
        const f = reactive<FileRecord>({
          id: crypto.randomUUID(),
          fileName: file.name,
          fileHash: hash,
          fileSize: file.size,
          pageCount: 0,
          importedAt: new Date().toISOString(),
          status: 'pending',
          pages: [],
          reports: [],
          warnings: [],
          elapsedMs: 0,
          blob: file,
          edits: [],
        });
        if (await persist(f)) {
          files.value.push(f);
          selectFile(f.id);
          added.push(f);
        }
      } catch (e) {
        error.value = '文件导入失败：' + String(e);
      }
    }
    return added;
  }

  async function run(batch = false, providedTargets?: FileRecord[]) {
    if (busy.value) return;
    const targets = providedTargets ?? (batch
      ? files.value.filter(f => ['pending', 'failed', 'cancelled'].includes(f.status))
      : current.value ? [current.value] : []);
    if (!targets.length) return;
    if (targets.some(f => f.edits.length) && !confirm('重新解析将替换当前校对结果。请先导出备份，确定继续？')) return;

    const model = ocrModel.value;
    const engine = new PaddleAdapter(model);
    const runController = new AbortController();
    controller = runController;
    busy.value = true;
    error.value = '';
    try {
      for (const f of targets) {
        if (runController.signal.aborted) break;
        selectFile(f.id);
        f.edits = [];
        await processFile(f, runController.signal, () => {}, forced.value, model, engine);
        await persist(f);
      }
    } finally {
      try {
        await engine.dispose();
      } finally {
        controller = undefined;
        busy.value = false;
      }
    }
  }

  function abortRun() {
    controller?.abort();
  }

  async function remove(f: FileRecord) {
    if (busy.value || !confirm(`删除 ${f.fileName} 及其本地识别结果？`)) return;
    await db.files.delete(f.id);
    files.value = files.value.filter(x => x.id !== f.id);
    if (selectedId.value === f.id) selectFile(files.value[0]?.id ?? '');
  }

  async function clear() {
    if (busy.value || !confirm('清除本应用保存的全部 PDF 和识别结果？不会删除你最初选择的源文件。')) return;
    await db.files.clear();
    files.value = [];
    selectFile('');
  }

  function commitIndicatorEdit(reportId: string, indicator: Indicator, before: Indicator | null) {
    const f = current.value;
    const report = f?.reports.find(r => r.id === reportId);
    if (!f || !report) return;

    refreshDerived(indicator);
    delete indicator.reviewedAt;
    delete indicator.reviewedSnapshot;
    indicator.reviewStatus = 'corrected';
    const index = report.indicators.findIndex(i => i.id === indicator.id);
    if (index >= 0) report.indicators[index] = indicator;
    else report.indicators.push(indicator);

    if (before) {
      f.edits.push({
        at: new Date().toISOString(),
        indicatorId: indicator.id,
        before,
        after: JSON.parse(JSON.stringify(indicator)),
      });
    } else {
      indicator.warnings.push('人工补录，来源区域尚未框选');
    }
    return persist(f);
  }

  async function updateChecks() {
    const f = current.value;
    if (!f || busy.value) return;
    let repaired = 0;
    for (const indicator of indicators.value) {
      const previousValue = indicator.numericValue;
      refreshDerived(indicator);
      if (previousValue === undefined && indicator.numericValue !== undefined) repaired++;
    }
    await persist(f);
    notice.value = `数据检查已更新；补充 ${repaired} 项结构化数值。已保留原始文字，原始数值未改写。`;
  }

  async function deleteIndicator(i: Indicator) {
    const f = current.value;
    const report = f?.reports.find(r => r.id === i.reportId);
    if (!f || !report || !confirm('删除这项识别记录？原始 OCR 文字仍会保留。')) return;
    report.indicators = report.indicators.filter(x => x.id !== i.id);
    report.warnings.push(`已人工删除一项识别记录，时间 ${new Date().toISOString()}`);
    await persist(f);
  }

  async function updateReportMeta(report: MedicalReport, isDateChange = false) {
    const f = files.value.find(f => f.id === report.fileId);
    const storedReport = f?.reports.find(r => r.id === report.id);
    if (!f || !storedReport) return;

    if (isDateChange) {
      storedReport.examinationDate = report.examinationDate;
      storedReport.dateSource = { pageIndex: storedReport.pageIndexes[0] ?? 0, textBlockIds: [], method: 'manual' };
      storedReport.reviewedAt = undefined;
      storedReport.reviewedSnapshot = undefined;
    } else {
      storedReport.reportName = report.reportName;
    }
    await persist(f);
  }

  return {
    files, selectedId, busy, error, notice, storageDirectory, storageReady,
    ocrModel, forced, selectedFocus, current, indicators, abnormal,
    init, persist, selectFile, addFiles, run, abortRun, remove, clear,
    toggleFocus, commitIndicatorEdit, updateChecks, deleteIndicator, updateReportMeta,
  };
});
