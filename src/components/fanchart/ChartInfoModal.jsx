/* eslint-disable react/prop-types */
import { useState } from 'react'
import Modal from '../common/Modal'
import Field from './Field'
import { parseIntLocale, parseLocaleNumber } from '../../utils/localeNumber'

export default function ChartInfoModal({ chart, onSave, onClose }) {
  const [form, setForm] = useState({
    product_external_id: chart?.product_external_id ?? '',
    d_ratio: chart?.d_ratio != null ? String(chart.d_ratio) : '',
    temperature: chart?.temperature != null ? String(chart.temperature) : '',
    rpm: chart?.rpm != null ? String(chart.rpm) : '',
    source_page: chart?.source_page != null ? String(chart.source_page) : '',
  })
  const [error, setError] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = () => {
    setError(null)
    const dRatio = form.d_ratio === '' ? null : parseLocaleNumber(form.d_ratio)
    const temperature = form.temperature === '' ? null : parseLocaleNumber(form.temperature)
    const rpm = form.rpm === '' ? null : parseIntLocale(form.rpm)
    const sourcePage = form.source_page === '' ? null : parseIntLocale(form.source_page)
    if (dRatio != null && !Number.isFinite(dRatio)) {
      setError('D/Dном должно быть числом')
      return
    }
    if (temperature != null && !Number.isFinite(temperature)) {
      setError('Температура должна быть числом')
      return
    }
    if (rpm != null && !Number.isFinite(rpm)) {
      setError('Обороты должны быть числом')
      return
    }
    if (sourcePage != null && !Number.isFinite(sourcePage)) {
      setError('Страница каталога должна быть числом')
      return
    }
    onSave?.({
      product_external_id: form.product_external_id.trim(),
      ...(dRatio != null ? { d_ratio: dRatio } : {}),
      ...(temperature != null ? { temperature } : {}),
      rpm,
      source_page: sourcePage,
    })
    onClose()
  }

  return (
    <Modal title="Параметры графика" onClose={onClose} maxWidth="md">
      <div className="space-y-4">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Название/шифр изделия отображается в списке графиков и в шапке редактора.
          D/Dном, температура и страница — дополнительные подписи.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <Field
              label="Название / External ID изделия"
              value={form.product_external_id}
              onChange={v => set('product_external_id', v)}
              placeholder="напр. ВЦ 4-70-2,5 или 00000030266"
            />
          </div>
          <Field label="D/Dном" value={form.d_ratio} onChange={v => set('d_ratio', v)} />
          <Field label="Температура, °C" value={form.temperature} onChange={v => set('temperature', v)} />
          <Field label="Обороты, об/мин" value={form.rpm} onChange={v => set('rpm', v)} placeholder="необязательно" />
          <Field label="Страница каталога" value={form.source_page} onChange={v => set('source_page', v)} placeholder="необязательно" />
        </div>
        {error && <div className="text-xs text-red-600">{error}</div>}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 text-sm border border-gray-200 dark:border-gray-700
                       text-gray-600 dark:text-gray-400 px-4 py-2 rounded-lg
                       hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 text-sm bg-blue-600 hover:bg-blue-700 text-white
                       px-4 py-2 rounded-lg transition-colors"
          >
            Применить
          </button>
        </div>
      </div>
    </Modal>
  )
}
