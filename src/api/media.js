// Минимальная копия методов media-API, нужных редактору графиков для
// работы с общими фильтрами-тегами по осям параметров (тот же контракт,
// что у filter-app/src/api/media.js). Документы/файлы здесь не нужны.
import { apiFetch } from 'portal-core';

const BASE = '/api/v1/media';

export const mediaApi = {
    async getFormData() {
        const res = await apiFetch(`${BASE}/form-data/`);
        return { ok: res.ok, data: await res.json() };
    },

    async getFilters(axisId = null) {
        const params = axisId ? `?axis_id=${axisId}` : '';
        const res = await apiFetch(`${BASE}/filters/${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async createFilter(filterAxisId, valueIds, isExclude = false) {
        const res = await apiFetch(`${BASE}/filters/`, {
            method: 'POST',
            body: JSON.stringify({
                filter_axis_id: filterAxisId,
                value_ids: valueIds,
                is_exclude: isExclude,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async getAxisValues(axisId) {
        const res = await apiFetch(`${BASE}/values/${axisId}/`);
        return { ok: res.ok, data: await res.json() };
    },
};
