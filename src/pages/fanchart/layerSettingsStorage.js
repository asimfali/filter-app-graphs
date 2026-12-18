import { defaultLayerSettings, normalizeLayerSettings } from './chartConfig'

// Глобальные настройки слоёв пользователя (толщина, цвет, префиксы/суффиксы,
// порядок и т.д.). Храним в localStorage, чтобы «один раз настроил и забыл» —
// настройки применяются ко всем графикам и переживают перезагрузку страницы.
export const LAYER_SETTINGS_STORAGE_KEY = 'fanchart_layer_settings_v1'

export function loadStoredLayerSettings() {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(LAYER_SETTINGS_STORAGE_KEY)
    if (!raw) return null
    return normalizeLayerSettings(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveStoredLayerSettings(settings) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      LAYER_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalizeLayerSettings(settings)),
    )
  } catch {
    // localStorage может быть недоступен/переполнен — не ломаем редактор.
  }
}

export function getGlobalLayerSettings() {
  return loadStoredLayerSettings() ?? defaultLayerSettings()
}
