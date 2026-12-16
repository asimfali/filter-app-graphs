/* eslint-disable react/prop-types */
import { useState } from 'react'
import FanChartEditor from '../../components/common/FanChartEditor'
import ConfirmModal from '../../components/common/ConfirmModal'
import NetworkCurvePanel from '../../components/fanchart/NetworkCurvePanel'
import AxisSettingsPanel from '../../components/fanchart/AxisSettingsPanel'
import CreateChartModal from '../../components/fanchart/CreateChartModal'
import AddCurveModal from '../../components/fanchart/AddCurveModal'
import FanChartLegend from '../../components/fanchart/FanChartLegend'
import LayersPanel from '../../components/fanchart/LayersPanel'
import CurvesPanel from '../../components/fanchart/CurvesPanel'
import AnnotationsPanel from '../../components/fanchart/AnnotationsPanel'
import BackgroundPanel from '../../components/fanchart/BackgroundPanel'
import TracingPanel from '../../components/fanchart/TracingPanel'
import PointInspector from '../../components/fanchart/PointInspector'
import DuplicateChartModal from '../../components/fanchart/DuplicateChartModal'
import ChartInfoModal from '../../components/fanchart/ChartInfoModal'
import { selectionApi } from '../../api/selection'
import { getPrimaryAxes } from './chartMath'

export default function FanChartEditorPanel({ editor }) {
  const [showDuplicate, setShowDuplicate] = useState(false)
  const [showChartInfo, setShowChartInfo] = useState(false)
  const [snapEnabled, setSnapEnabled] = useState(false)

  const selectedCurve = editor.selectedPoint
    ? (editor.chartData || []).find(c => String(c.id) === String(editor.selectedPoint.curveId))
    : null
  const selectedPointData = selectedCurve && editor.selectedPoint
    ? selectedCurve.points?.[editor.selectedPoint.pointIndex]
    : null
  const selectedLayerLocked = selectedCurve
    ? editor.layerSettings.layers?.[selectedCurve.curve_type]?.locked === true
    : false

  const activeCurve = (editor.chartData || []).find(
    c => String(c.id) === String(editor.activeCurveId),
  )
  const { xAxis: primaryXAxis, yAxis: primaryYAxis } = getPrimaryAxes(editor.axes)
  const primaryScaleType = primaryYAxis?.scale_type ?? primaryXAxis?.scale_type ?? 'log'

  const handleAxisApply = (updates) => {
    if (updates.axes) editor.setAxes(updates.axes)
    editor.setSelectedChart(prev => ({ ...prev, ...updates }))
    if (!String(editor.selectedChart.id).startsWith('new_')) {
      const payload = {
        x_min: updates.x_min,
        x_max: updates.x_max,
        y_min: updates.y_min,
        y_max: updates.y_max,
        scale_type: updates.scale_type,
        x_label: updates.x_label,
        y_label: updates.y_label,
        x_scale_factor: updates.x_scale_factor ?? 1.0,
        y_scale_factor: updates.y_scale_factor ?? 1.0,
        display_factor_x: updates.display_factor_x ?? 1.0,
        display_factor_y: updates.display_factor_y ?? 1.0,
        axes: updates.axes,
        // curves не передаём — бэкенд не трогает кривые
      }
      selectionApi.fanChartSave(editor.selectedChart.id, payload)
    }
  }

  const handleAxisApplyAll = (updates) => {
    // Применяем метаданные ко всем графикам в списке
    editor.charts.forEach(chart => {
      if (String(chart.id).startsWith('new_')) return
      selectionApi.fanChartSave(chart.id, {
        x_min: updates.x_min,
        x_max: updates.x_max,
        y_min: updates.y_min,
        y_max: updates.y_max,
        scale_type: updates.scale_type,
        x_label: updates.x_label,
        y_label: updates.y_label,
        x_scale_factor: updates.x_scale_factor ?? 1.0,
        y_scale_factor: updates.y_scale_factor ?? 1.0,
        display_factor_x: updates.display_factor_x ?? 1.0,
        display_factor_y: updates.display_factor_y ?? 1.0,
        axes: updates.axes,
        // curves не передаём
      })
    })
    if (updates.axes) editor.setAxes(updates.axes)
    editor.setSelectedChart(prev => ({ ...prev, ...updates }))
  }

  return (
    <>
      {/* Поиск */}
      <div className="flex gap-2">
        <input
          value={editor.productId}
          onChange={e => editor.setProductId(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && editor.handleSearch()}
          placeholder="Название изделия или External ID (напр. ВО-3.5)"
          className="flex-1 text-sm rounded-lg border border-gray-200 dark:border-gray-700
                 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white
                 px-4 py-2 focus:outline-none focus:border-blue-500"
        />
        <button onClick={editor.handleSearch} disabled={editor.loading}
          className="text-sm bg-blue-600 hover:bg-blue-700 text-white
                 px-4 py-2 rounded-lg disabled:opacity-50 transition-colors">
          {editor.loading ? '...' : 'Найти'}
        </button>
        <button onClick={() => editor.setShowCreateChart(true)}
          className="text-sm bg-neutral-700 hover:bg-neutral-600 text-white
                 px-4 py-2 rounded-lg transition-colors">
          + Новый график
        </button>
      </div>

      {editor.selectedChart && editor.mode === 'edit' && (
        <div className="space-y-2">
          <BackgroundPanel
            image={editor.backgroundImage}
            calibration={editor.backgroundCalibration}
            uploading={editor.backgroundUploading}
            show={editor.showBackground}
            setShow={editor.setShowBackground}
            opacity={editor.backgroundOpacity}
            setOpacity={editor.setBackgroundOpacity}
            axes={editor.axes}
            onUpload={editor.handleBackgroundUpload}
            onDelete={editor.handleBackgroundDelete}
            onCalibrationApply={editor.applyCalibration}
          />
          <TracingPanel
            image={editor.backgroundImage}
            calibration={editor.backgroundCalibration}
            traceMode={editor.traceMode}
            setTraceMode={editor.setTraceMode}
            anchors={editor.traceAnchors}
            setAnchors={editor.setTraceAnchors}
            preview={editor.tracePreview}
            setPreview={editor.setTracePreview}
            activeCurveId={editor.activeCurveId}
            activeCurveLabel={activeCurve?.label}
            activeLayerType={activeCurve?.curve_type ?? editor.activeLayer}
            onSelectLayer={editor.setActiveLayer}
            axes={editor.axes}
            onApplyPoints={editor.handleApplyTracePoints}
          />
        </div>
      )}

      <div ref={editor.containerRef} className="flex gap-6 items-start">
        {/* Список графиков */}
        {editor.charts.length > 0 && (
          <div className="w-56 shrink-0 flex flex-col" style={{ maxHeight: 'calc(100vh - 200px)' }}>
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400
                uppercase tracking-wide px-1 mb-2 shrink-0">
              {editor.isRecentList ? 'Последние графики' : 'Графики'} ({editor.charts.length})
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {editor.charts.map(chart => (
                <button key={chart.id} onClick={() => editor.handleSelectChart(chart)}
                  className={`w-full text-left px-4 py-3 rounded-lg border transition-colors
        ${editor.selectedChart?.id === chart.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:border-blue-300'
                    }`}
                >
                  {chart.product_external_id && (
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 truncate">
                      {chart.product_external_id}
                    </div>
                  )}
                  <div className="text-sm font-medium">
                    D = {chart.d_ratio} D<sub>ном</sub>
                  </div>
                  <div className="text-xs text-gray-400 mt-0.5">t = {chart.temperature}°C</div>
                  {chart.source_page && (
                    <div className="text-xs text-gray-400">стр. {chart.source_page}</div>
                  )}
                </button>
              ))}
            </div>
            <button onClick={() => editor.setShowCreateChart(true)}
              className="mt-2 shrink-0 w-full text-sm text-blue-600 dark:text-blue-400
             border border-dashed border-blue-300 dark:border-blue-700
             rounded-lg px-4 py-2.5 hover:bg-blue-50 dark:hover:bg-blue-900/10
             transition-colors">
              + Добавить график
            </button>
          </div>
        )}

        {/* Область графика */}
        {editor.chartData !== null && (
          <div className="flex-1 space-y-4 min-w-0">
            {/* Тулбар */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-sm text-gray-600 dark:text-gray-400">
                {editor.selectedChart?.product_external_id && (
                  <span className="mr-2 font-medium text-gray-800 dark:text-gray-200">
                    {editor.selectedChart.product_external_id}
                  </span>
                )}
                D = {editor.selectedChart?.d_ratio} D<sub>ном</sub>,
                t = {editor.selectedChart?.temperature}°C
                {editor.selectedChart?.rpm != null && (
                  <span className="ml-2">n = {editor.selectedChart.rpm} об/мин</span>
                )}
                {editor.scaleType === 'log' && (
                  <span className="ml-2 text-xs text-gray-400">(лог. шкала)</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {editor.mode === 'edit' && (
                  <button onClick={() => editor.setShowAddCurve(true)}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white
                           px-3 py-1.5 rounded-lg transition-colors">
                    + Кривая
                  </button>
                )}
                {editor.mode === 'edit' && (
                  <button
                    onClick={() => editor.setShowSaveConfirm(true)}
                    disabled={editor.saving}
                    className={`text-xs px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50
      ${editor.saveStatus === 'ok'
                        ? 'bg-emerald-600 text-white'
                        : editor.saveStatus === 'error'
                          ? 'bg-red-600 text-white'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                  >
                    {editor.saving ? 'Сохранение...' : editor.saveStatus === 'ok' ? '✓ Сохранено' : 'Сохранить'}
                  </button>
                )}
                {editor.mode === 'edit' && editor.selectedChart?.id
                  && !String(editor.selectedChart.id).startsWith('new_') && (
                  <button
                    onClick={() => setShowDuplicate(true)}
                    disabled={editor.duplicating}
                    className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                      text-gray-600 dark:text-gray-300 hover:border-blue-400 disabled:opacity-50"
                    title="Сохранить как копию графика (со всеми кривыми, подложкой, осями и выносками)"
                  >
                    Сохранить как копию
                  </button>
                )}
                {editor.mode === 'edit' && editor.activeCurveId && (
                  <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
                    {[['move', '✥ Двигать'], ['add', '+ Точка'], ['pan', '✋ Сдвиг']].map(([val, label]) => (
                      <button key={val} onClick={() => editor.setEditTool(val)}
                        className={`px-3 py-1 rounded text-xs transition-colors
      ${editor.editTool === val
                            ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
                            : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                          }`}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {editor.mode === 'edit' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={editor.undo}
                      disabled={!editor.canUndo}
                      title="Отменить (undo)"
                      className="px-2 py-1.5 text-xs rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40"
                    >↶</button>
                    <button
                      type="button"
                      onClick={editor.redo}
                      disabled={!editor.canRedo}
                      title="Повторить (redo)"
                      className="px-2 py-1.5 text-xs rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 disabled:opacity-40"
                    >↷</button>
                    <label className="flex items-center gap-1 text-[11px] text-gray-500 px-1">
                      <input
                        type="checkbox"
                        checked={snapEnabled}
                        onChange={e => setSnapEnabled(e.target.checked)}
                      />
                      привязка
                    </label>
                  </div>
                )}
                <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
                  {['view', 'edit'].map(m => (
                    <button key={m} onClick={() => editor.setMode(m)}
                      className={`px-3 py-1 rounded text-xs transition-colors
                    ${editor.mode === m
                          ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
                          : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                        }`}>
                      {m === 'view' ? 'Просмотр' : 'Редактор'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowChartInfo(true)}
                    className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700
                      text-gray-500 dark:text-gray-400 hover:border-blue-400 transition-colors"
                    title="Название графика и параметры (D/Dном, температура, обороты, страница)"
                  >
                    ✎ Параметры
                  </button>
                  <button
                    onClick={() => editor.setShowAxisSettings(v => !v)}
                    className={`text-xs px-3 py-1.5 rounded-lg border transition-colors
    ${editor.showAxisSettings
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                        : 'border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400'
                      }`}
                  >
                    ⚙ Оси
                  </button>
                </div>
              </div>
            </div>

            {editor.showAxisSettings && editor.selectedChart && (
              <AxisSettingsPanel
                chart={editor.selectedChart}
                axes={editor.axes}
                layerSettings={editor.layerSettings}
                onApply={handleAxisApply}
                onApplyAll={handleAxisApplyAll}
              />
            )}

            {/* Слои, кривые, выноски */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              <LayersPanel
                layerSettings={editor.layerSettings}
                activeLayer={editor.activeLayer}
                onSelectLayer={editor.setActiveLayer}
                onChange={(next) => editor.setLayerSettings(next)}
                curves={editor.chartData || []}
              />
              <CurvesPanel
                curves={editor.chartData || []}
                activeLayer={editor.activeLayer}
                activeCurveId={editor.activeCurveId}
                layerSettings={editor.layerSettings}
                clipboard={editor.curveClipboard}
                onSelectCurve={editor.handleSelectCurve}
                onCurveUpdate={editor.handleCurveUpdate}
                onCopyCurve={editor.handleCopyCurve}
                onPasteCurve={editor.pasteCurveFromClipboard}
                onDuplicateCurve={editor.handleDuplicateCurve}
                onDeleteCurve={editor.handleDeleteCurve}
                onAddCurve={() => editor.setShowAddCurve(true)}
                onSelectLayer={editor.setActiveLayer}
              />
              <AnnotationsPanel
                annotations={editor.annotations}
                curves={editor.chartData || []}
                onAdd={() => editor.addAnnotation()}
                onUpdate={editor.updateAnnotation}
                onDelete={editor.deleteAnnotation}
              />
            </div>

            {selectedPointData && selectedCurve && editor.selectedPoint && !selectedLayerLocked && (
              <PointInspector
                point={selectedPointData}
                pointIndex={editor.selectedPoint.pointIndex}
                curveLabel={selectedCurve.label}
                onUpdate={(patch) => editor.handleUpdatePoint(
                  editor.selectedPoint.curveId,
                  editor.selectedPoint.pointIndex,
                  patch,
                )}
                onDelete={() => editor.handleDeletePoint(
                  editor.selectedPoint.curveId,
                  editor.selectedPoint.pointIndex,
                )}
                onClose={() => editor.setSelectedPoint(null)}
              />
            )}

            <div ref={editor.chartBoxRef} style={{ height: editor.chartHeight, minHeight: 400, overflow: 'hidden' }}>
              <FanChartEditor
                width={editor.chartWidth}
                height={editor.chartHeight}
                curves={editor.allCurves}
                editable={editor.mode === 'edit'}
                xDomain={editor.xDomain}
                yDomain={editor.yDomain}
                scaleType={editor.scaleType}
                onChange={editor.handleCurvesChange}
                activeCurveId={editor.mode === 'edit' ? editor.activeCurveId : null}
                editTool={editor.mode === 'edit' ? editor.editTool : 'move'}
                onAddPoint={editor.handleAddPoint}
                onInsertPoint={editor.mode === 'edit' ? editor.handleInsertPoint : null}
                operatingPoint={editor.operatingPoint}
                xLabel={editor.selectedChart?.x_label ?? 'Q, тыс.м³/ч'}
                yLabel={editor.selectedChart?.y_label ?? 'Pv, Па'}
                axes={editor.axes}
                layerSettings={editor.layerSettings}
                activeLayer={editor.activeLayer}
                annotations={editor.annotations}
                onUpdateAnnotation={(id, patch) => editor.updateAnnotation(id, patch, { record: false })}
                onBeforeEdit={editor.recordHistory}
                snapEnabled={snapEnabled}
                selectedPoint={editor.mode === 'edit' ? editor.selectedPoint : null}
                onSelectPoint={editor.mode === 'edit' ? editor.handleSelectPoint : null}
                backgroundImage={editor.backgroundImage}
                backgroundCalibration={editor.backgroundCalibration}
                backgroundVisible={editor.mode === 'edit' && editor.showBackground}
                backgroundOpacity={editor.backgroundOpacity}
                traceMode={editor.mode === 'edit' && editor.traceMode}
                traceAnchors={editor.traceAnchors}
                tracePreview={editor.tracePreview}
                onTraceClick={(pt) => editor.setTraceAnchors(prev => [...prev, pt])}
                chartKey={editor.selectedChart?.id}
              />
            </div>

            {editor.chartData !== null && (
              <NetworkCurvePanel
                xDomain={editor.xDomain}
                chartId={editor.selectedChart?.id}
                onNetworkCurve={editor.setNetworkCurve}
                onOperatingPoint={editor.setOperatingPoint}
                scaleType={primaryScaleType}
                xLabel={editor.selectedChart?.x_label ?? 'Q, тыс.м³/ч'}
                yLabel={editor.selectedChart?.y_label ?? 'Pv, Па'}
                xScaleFactor={editor.selectedChart?.x_scale_factor ?? 1.0}
                yScaleFactor={editor.selectedChart?.y_scale_factor ?? 1.0}
              />
            )}

            {editor.showSaveConfirm && (
              <ConfirmModal
                message="Сохранить изменения графика? Это перезапишет все кривые и точки. А также подписи"
                danger={false}
                onConfirm={() => {
                  editor.setShowSaveConfirm(false)
                  editor.handleSave()
                }}
                onCancel={() => editor.setShowSaveConfirm(false)}
              />
            )}

            {editor.chartData.length > 0 && <FanChartLegend curves={editor.chartData} />}

            {/* Подсказка если кривых нет */}
            {editor.chartData.length === 0 && editor.mode === 'edit' && (
              <div className="text-center py-8 text-sm text-gray-400 border-2 border-dashed
                          border-gray-200 dark:border-gray-700 rounded-xl">
                График пустой — добавьте первую кривую
              </div>
            )}
          </div>
        )}
      </div>

      {/* Модалки */}
      {editor.showCreateChart && (
        <CreateChartModal
          productExternalId={editor.productId}
          onCreated={editor.handleChartCreated}
          onClose={() => editor.setShowCreateChart(false)}
        />
      )}
      {editor.showAddCurve && (
        <AddCurveModal
          defaultCurveType={editor.activeLayer}
          onAdd={editor.handleCurveAdded}
          onClose={() => editor.setShowAddCurve(false)}
        />
      )}
      {showChartInfo && editor.selectedChart && (
        <ChartInfoModal
          chart={editor.selectedChart}
          onSave={(patch) => {
            editor.setSelectedChart(prev => (prev ? { ...prev, ...patch } : prev))
            editor.setCharts(prev => prev.map(c => (
              String(c.id) === String(editor.selectedChart.id) ? { ...c, ...patch } : c
            )))
          }}
          onClose={() => setShowChartInfo(false)}
        />
      )}
      {showDuplicate && editor.selectedChart && (
        <DuplicateChartModal
          chart={editor.selectedChart}
          loading={editor.duplicating}
          onConfirm={async (payload) => {
            const res = await editor.handleDuplicateChart(payload)
            if (res.ok) setShowDuplicate(false)
            return res
          }}
          onClose={() => setShowDuplicate(false)}
        />
      )}
    </>
  )
}