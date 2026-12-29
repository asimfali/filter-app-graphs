// Урезанная копия filter-app/src/api/selection.js — только методы fan-charts*,
// которые использует страница "Графики". Остальные методы (proposals, calculate,
// config, dxf-import) относятся к странице "Подбор" и остались в filter-app,
// см. filter-app/src/status/FANCHART_EXTRACTION_PLAN.md.
import { apiFetch } from 'portal-core';

const BASE = '/api/v1/selection';

function buildQuery(params) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value == null || value === '') return;
        if (Array.isArray(value)) {
            if (value.length) search.set(key, value.join(','));
        } else {
            search.set(key, String(value));
        }
    });
    const qs = search.toString();
    return qs ? `?${qs}` : '';
}

export const selectionApi = {
    async fanCharts(productExternalId = '', valueIds = null) {
        const qs = buildQuery({
            product: productExternalId,
            value_ids: Array.isArray(valueIds) && valueIds.length ? valueIds : null,
        });
        const res = await apiFetch(`${BASE}/fan-charts/${qs}`);
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartFilterOptions() {
        const res = await apiFetch(`${BASE}/fan-charts/filter-options/`);
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartFilters(chartId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/filters/`);
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartAddFilter(chartId, filterId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/filters/`, {
            method: 'POST',
            body: JSON.stringify({ filter_id: filterId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartRemoveFilter(chartId, filterId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/filters/${filterId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok, data: res.status !== 204 ? await res.json() : {} };
    },

    async autoBindChartFilters(chartId, options = {}) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/auto-filters/`, {
            method: 'POST',
            body: JSON.stringify(options),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async autoBindAllChartFilters(options = {}) {
        const res = await apiFetch(`${BASE}/fan-charts/auto-filters/`, {
            method: 'POST',
            body: JSON.stringify(options),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartDelete(chartId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/`, {
            method: 'DELETE',
        });
        let data = {};
        if (res.status !== 204) {
            try { data = await res.json(); } catch { data = {}; }
        }
        return { ok: res.ok, data };
    },

    async fanChartDetail(chartId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartCreate(payload) {
        const res = await apiFetch(`${BASE}/fan-charts/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartSave(chartId, payload) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/save/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartOperatingPoint(chartId, qRef, pvRef, curveId = null) {
        const body = { q_ref: qRef, pv_ref: pvRef };
        if (curveId) body.curve_id = curveId;
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/operating-point/`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartCombined(product = '', valueIds = null) {
        const qs = buildQuery({
            product,
            value_ids: Array.isArray(valueIds) && valueIds.length ? valueIds : null,
        });
        const res = await apiFetch(`${BASE}/fan-charts/combined/${qs}`);
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartSelect(qRef, pvRef, productFilter = '', nAbove = 3, nBelow = 0, qMax = null, pvMax = null) {
        const body = {
            q_ref: qRef,
            pv_ref: pvRef,
            product_filter: productFilter,
            n_above: nAbove,
            n_below: nBelow,
            include_curves: true,
        };
        if (qMax != null) body.q_max = qMax;
        if (pvMax != null) body.pv_max = pvMax;
        const res = await apiFetch(`${BASE}/fan-charts/select/`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartDuplicate(chartId, payload = {}) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/duplicate/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartUploadBackground(chartId, file) {
        const form = new FormData();
        form.append('image', file);
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/background/`, {
            method: 'POST',
            body: form,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async fanChartDeleteBackground(chartId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/background/`, {
            method: 'DELETE',
        });
        return { ok: res.ok, data: await res.json() };
    },

    // Справочник назначений стилей (редактор/печать/каталог/сайт/пользовательские).
    async fanChartStylePurposes(params = {}) {
        const qs = buildQuery(params)
        const res = await apiFetch(`${BASE}/fan-chart-style-purposes/${qs}`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStylePurposeCreate(payload) {
        const res = await apiFetch(`${BASE}/fan-chart-style-purposes/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStylePurposeUpdate(purposeId, payload) {
        const res = await apiFetch(`${BASE}/fan-chart-style-purposes/${purposeId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStylePurposeDelete(purposeId, { force = false } = {}) {
        const qs = force ? '?force=1' : ''
        const res = await apiFetch(`${BASE}/fan-chart-style-purposes/${purposeId}/${qs}`, {
            method: 'DELETE',
        })
        let data = {}
        if (res.status !== 204) {
            try { data = await res.json(); } catch { data = {}; }
        }
        return { ok: res.ok, data }
    },

    // Справочник слоёв графиков и пресеты оформления слоёв.
    async fanChartLayers(params = {}) {
        const qs = buildQuery(params)
        const res = await apiFetch(`${BASE}/fan-chart-layers/${qs}`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayer(layerId) {
        const res = await apiFetch(`${BASE}/fan-chart-layers/${layerId}/`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerCreate(payload) {
        const res = await apiFetch(`${BASE}/fan-chart-layers/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerUpdate(layerId, payload) {
        const res = await apiFetch(`${BASE}/fan-chart-layers/${layerId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerDelete(layerId, { force = false } = {}) {
        const qs = force ? '?force=1' : ''
        const res = await apiFetch(`${BASE}/fan-chart-layers/${layerId}/${qs}`, {
            method: 'DELETE',
        })
        let data = {}
        if (res.status !== 204) {
            try { data = await res.json(); } catch { data = {}; }
        }
        return { ok: res.ok, data }
    },

    async fanChartLayerPresets(params = {}) {
        const qs = buildQuery(params)
        const res = await apiFetch(`${BASE}/fan-chart-layer-presets/${qs}`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerPresetCreate(payload) {
        const res = await apiFetch(`${BASE}/fan-chart-layer-presets/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerPresetUpdate(presetId, payload) {
        const res = await apiFetch(`${BASE}/fan-chart-layer-presets/${presetId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartLayerPresetDelete(presetId) {
        const res = await apiFetch(`${BASE}/fan-chart-layer-presets/${presetId}/`, {
            method: 'DELETE',
        })
        let data = {}
        if (res.status !== 204) {
            try { data = await res.json(); } catch { data = {}; }
        }
        return { ok: res.ok, data }
    },

    // Стили оформления графиков (пресеты) и привязки графика к пресетам.
    async fanChartStyles(params = {}) {
        const qs = buildQuery(params)
        const res = await apiFetch(`${BASE}/fan-chart-styles/${qs}`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStyle(presetId) {
        const res = await apiFetch(`${BASE}/fan-chart-styles/${presetId}/`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStyleCreate(payload) {
        const res = await apiFetch(`${BASE}/fan-chart-styles/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStyleUpdate(presetId, payload) {
        const res = await apiFetch(`${BASE}/fan-chart-styles/${presetId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStyleDelete(presetId) {
        const res = await apiFetch(`${BASE}/fan-chart-styles/${presetId}/`, {
            method: 'DELETE',
        })
        let data = {}
        if (res.status !== 204) {
            try { data = await res.json(); } catch { data = {}; }
        }
        return { ok: res.ok, data }
    },

    async fanChartStyleApply(presetId, { chartIds = [], purpose = 'universal' } = {}) {
        const res = await apiFetch(`${BASE}/fan-chart-styles/${presetId}/apply/`, {
            method: 'POST',
            body: JSON.stringify({ chart_ids: chartIds, purpose }),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartStylesLinks(chartId) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/styles/`)
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartSetStylesLinks(chartId, links) {
        const res = await apiFetch(`${BASE}/fan-charts/${chartId}/styles/`, {
            method: 'PATCH',
            body: JSON.stringify({ links }),
        })
        return { ok: res.ok, data: await res.json() }
    },

    async fanChartExportPdfCmyk(imageBlob, { dpi = 300, filename = 'graph' } = {}) {
        const form = new FormData();
        form.append('image', imageBlob, `${filename}.png`);
        form.append('dpi', String(dpi));
        form.append('filename', filename);
        const res = await apiFetch(`${BASE}/fan-charts/export-pdf-cmyk/`, {
            method: 'POST',
            body: form,
        });
        if (!res.ok) {
            let data = null;
            try { data = await res.json(); } catch { data = null; }
            return { ok: false, status: res.status, data };
        }
        return { ok: true, blob: await res.blob() };
    },

    async fanChartOcr(imageUrl, region = null) {
        if (!imageUrl) return { ok: false, data: null };
        try {
            let blob;
            if (String(imageUrl).startsWith('blob:')) {
                const imgRes = await fetch(imageUrl);
                if (!imgRes.ok) return { ok: false, data: { error: { code: 'IMAGE_FETCH_FAILED' } } };
                blob = await imgRes.blob();
            } else {
                const imgRes = await apiFetch(imageUrl);
                if (!imgRes.ok) return { ok: false, data: { error: { code: 'IMAGE_FETCH_FAILED' } } };
                blob = await imgRes.blob();
            }
            const form = new FormData();
            form.append('image', blob, blob.name || 'background.png');
            if (Array.isArray(region) && region.length === 4 && region.every(Number.isFinite)) {
                form.append('region', region.map(v => Math.round(v)).join(','));
            }
            const res = await apiFetch(`${BASE}/fan-charts/ocr/`, {
                method: 'POST',
                body: form,
            });
            let data = null;
            try { data = await res.json(); } catch { data = null; }
            return { ok: res.ok, status: res.status, data };
        } catch (e) {
            return { ok: false, status: 0, data: { error: { code: 'OCR_REQUEST_FAILED', message: e?.message } } };
        }
    },
};
