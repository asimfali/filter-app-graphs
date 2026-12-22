/* eslint-disable react/prop-types */
import { useState } from 'react'
import { can, PERM } from 'portal-core'
import { selectionApi } from '../../api/selection'
import useFanChartData from './useFanChartData'
import useCombinedFanChart from './useCombinedFanChart'
import FanChartEditorPanel from './FanChartEditorPanel'
import CombinedTab from './CombinedTab'
import ConfirmModal from '../../components/common/ConfirmModal'
import UnsavedChangesModal from '../../components/fanchart/UnsavedChangesModal'
import useFilterOptions from './useFilterOptions'

export default function FanChartPage({ user = null }) {
  const [activeTab, setActiveTab] = useState('editor')
  const editor = useFanChartData()
  const combined = useCombinedFanChart()
  const { filterOptions, filterOptionsLoading, reloadFilterOptions } = useFilterOptions()
  const canWriteFilters = !user
    || can(user, 'page.graph.write')
    || can(user, PERM.PAGE_GRAPH_READ)

  const handleCurveClick = (curveId) => {
    // Найти chart по curve_id среди selectedCurves
    const curve = combined.selectedCurves?.find(c => c.id === curveId)
    if (!curve) return

    // Найти chart_id из данных подбора
    const found = [
      ...(combined.lastSelection?.above || []),
      ...(combined.lastSelection?.below || []),
    ].find(r => r.curve_id === curveId)
    if (!found) return

    const loadChart = (chart) => {
      setActiveTab('editor')
      editor.handleSelectChart(chart)
      if (combined.lastQRef && combined.lastPvRef) {
        editor.setPendingNetwork({ q: combined.lastQRef, pv: combined.lastPvRef })
      }
    }

    const existing = editor.charts.find(c => c.id === found.chart_id)
    if (existing) {
      loadChart(existing)
    } else {
      selectionApi.fanChartDetail(found.chart_id).then(({ ok, data }) => {
        if (!ok) return
        const newChart = { ...data, id: found.chart_id }
        editor.setCharts(prev => [...prev, newChart])
        loadChart(newChart)
      })
    }
  }

  return (
    <div className="px-6 space-y-6 w-full">
      <div>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
          Аэродинамические характеристики
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Просмотр и редактирование графиков вентиляторов
        </p>
      </div>

      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg w-fit">
        {[['editor', 'Редактор'], ['combined', 'Все графики']].map(([tab, label]) => (
          <button key={tab}
            onClick={() => {
              if (tab === activeTab) return
              if (activeTab === 'editor') {
                editor.requestDirtyGuard(
                  () => setActiveTab(tab),
                  'Сохранить изменения перед выходом из редактора?',
                )
              } else {
                setActiveTab(tab)
              }
            }}
            className={`px-4 py-1.5 rounded text-sm transition-colors
            ${activeTab === tab
                ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-medium'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
              }`}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'combined' && (
        <CombinedTab
          combined={combined}
          editorSelectedChart={editor.selectedChart}
          onCurveClick={handleCurveClick}
          filterOptions={filterOptions}
          filterOptionsLoading={filterOptionsLoading}
        />
      )}

      {activeTab === 'editor' && (
        <FanChartEditorPanel
          editor={editor}
          canWrite={canWriteFilters}
          filterOptions={filterOptions}
          filterOptionsLoading={filterOptionsLoading}
          reloadFilterOptions={reloadFilterOptions}
        />
      )}

      {editor.chartData !== null && editor.selectedChart
        && !editor.pendingDirtyAction && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2">
          {editor.isDirty && (
            <span className="text-[11px] px-2 py-1 rounded-lg shadow border
              border-amber-300 bg-amber-50 text-amber-800
              dark:border-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
              Есть несохранённые изменения
            </span>
          )}
          <button
            type="button"
            onClick={() => editor.setShowSaveConfirm(true)}
            disabled={editor.saving}
            title="Сохранить график"
            className={`text-sm px-5 py-2.5 rounded-xl shadow-lg transition-colors disabled:opacity-50
              ${editor.saveStatus === 'ok'
                ? 'bg-emerald-600 text-white'
                : editor.saveStatus === 'error'
                  ? 'bg-red-600 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'}`}
          >
            {editor.saving ? 'Сохранение...' : editor.saveStatus === 'ok' ? '✓ Сохранено' : 'Сохранить'}
          </button>
        </div>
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

      {editor.pendingDirtyAction && (
        <UnsavedChangesModal
          message={editor.pendingDirtyAction.message}
          saving={editor.saving}
          onSave={editor.confirmDirtySave}
          onLeave={editor.leaveDirtyAction}
          onCancel={editor.cancelDirtyAction}
        />
      )}
    </div>
  )
}
