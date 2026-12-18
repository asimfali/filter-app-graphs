/* eslint-disable react/prop-types */
import { useState } from 'react'
import Modal from '../common/Modal'
import Field from './Field'
import { parseIntLocale, parseLocaleNumber } from '../../utils/localeNumber'

export default function DuplicateChartModal({ chart, loading, onConfirm, onClose }) {
  const [form, setForm] = useState({
    product_external_id: '',
    d_ratio: String(chart?.d_ratio ?? ''),
    temperature: String(chart?.temperature ?? ''),
    rpm: chart?.rpm != null ? String(chart.rpm) : '',
    source_page: chart?.source_page != null ? String(chart.source_page) : '',
  })
  const [error, setError] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async () => {
    setError(null)
    // Всегда передаём product_external_id (в т.ч. пустой), иначе бэкенд
    // унаследует исходное изделие и упрётся в unique constraint.
    const payload = { product_external_id: form.product_external_id.trim() }
    if (form.d_ratio !== '') payload.d_ratio = parseLocaleNumber(form.d_ratio)
    if (form.temperature !== '') payload.temperature = parseLocaleNumber(form.temperature)
    if (form.rpm !== '') payload.rpm = parseIntLocale(form.rpm)
    if (form.source_page !== '') payload.source_page = parseIntLocale(form.source_page)
    const res = await onConfirm(payload)
    if (res && res.ok === false) {
      const msg = res.data?.error?.message || 'Не удалось сохранить копию графика'
      setError(msg)
    }
  }

  return (
    <Modal title="Сохранить как копию графика" onClose={onClose} maxWidth="md">
      <div className="space-y-4">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Копируется текущее состояние графика, включая несохранённые изменения:
          все кривые с точками, подложка, калибровка, оси, слои и толщины линий,
          выноски и позиции подписей, настройки шрифтов. Исходный график не меняется.
          Оставьте External ID пустым, чтобы копия не конфликтовала с исходным графиком.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="External ID изделия (можно пусто)" value={form.product_external_id}
            onChange={v => set('product_external_id', v)} placeholder="напр. ВЦ 4-70" />
          <Field label="D/Dном" value={form.d_ratio} onChange={v => set('d_ratio', v)} />
          <Field label="Температура, °C" value={form.temperature} onChange={v => set('temperature', v)} />
          <Field label="Обороты, об/мин" value={form.rpm} onChange={v => set('rpm', v)} placeholder="необязательно" />
          <Field label="Страница каталога" value={form.source_page} onChange={v => set('source_page', v)} placeholder="необязательно" />
        </div>
        {error && <div className="text-xs text-red-600">{error}</div>}
        <div className="flex gap-2 pt-1">
          <button onClick={onClose}
            className="flex-1 text-sm border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 px-4 py-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800">
            Отмена
          </button>
          <button onClick={handleSubmit} disabled={loading}
            className="flex-1 text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg disabled:opacity-50">
            {loading ? 'Сохранение…' : 'Сохранить копию'}
          </button>
        </div>
      </div>
    </Modal>
  )
}