import { useCallback, useEffect, useState } from 'react'
import { selectionApi } from '../../api/selection'
import { normalizeFilterOptions } from './filterTags'

// Оси и значения, которые реально встречаются в фильтрах активных графиков.
// Используется для панелей фильтрации на «Все графики» и в списке редактора.
export default function useFilterOptions() {
  const [filterOptions, setFilterOptions] = useState([])
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(false)

  const reloadFilterOptions = useCallback(async () => {
    if (typeof selectionApi.fanChartFilterOptions !== 'function') return
    setFilterOptionsLoading(true)
    try {
      const res = await selectionApi.fanChartFilterOptions()
      if (!res?.ok) return
      const data = res.data?.data ?? res.data
      setFilterOptions(normalizeFilterOptions(data?.axes))
    } catch {
      // Панель фильтров просто останется пустой — редактор графиков работает.
    } finally {
      setFilterOptionsLoading(false)
    }
  }, [])

  useEffect(() => {
    reloadFilterOptions()
  }, [reloadFilterOptions])

  return { filterOptions, filterOptionsLoading, reloadFilterOptions }
}
