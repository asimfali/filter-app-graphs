import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FanChartPage from '../FanChartPage';
import { selectionApi } from '../../../api/selection';

vi.mock('../../../api/selection', () => ({
    selectionApi: {
        fanCharts: vi.fn(),
        fanChartDetail: vi.fn(),
        fanChartCreate: vi.fn(),
        fanChartSave: vi.fn(),
        fanChartDelete: vi.fn(),
        fanChartOperatingPoint: vi.fn(),
        fanChartCombined: vi.fn(),
        fanChartSelect: vi.fn(),
        fanChartFilterOptions: vi.fn(),
        fanChartAddFilter: vi.fn(),
        fanChartRemoveFilter: vi.fn(),
        fanChartFilters: vi.fn(),
        autoBindChartFilters: vi.fn(),
        autoBindAllChartFilters: vi.fn(),
    },
}));
vi.mock('../../../components/common/FanChartEditor', () => ({
    default: ({ curves, xDomain, yDomain, editable, activeCurveId, editTool, onChange, onAddPoint, onCurveClick, operatingPoint }) => (
        <div
            data-testid="fan-chart-editor-stub"
            data-curves={curves.length}
            data-xdomain={JSON.stringify(xDomain)}
            data-ydomain={JSON.stringify(yDomain)}
            data-editable={String(editable)}
            data-active-curve={activeCurveId ?? ''}
            data-edit-tool={editTool}
            data-operating-points={operatingPoint ? operatingPoint.length : 0}
        >
            <button onClick={() => onChange?.(curves)}>trigger-change</button>
            <button onClick={() => onAddPoint?.(activeCurveId, { x: 1, y: 2 })}>trigger-add-point</button>
            <button onClick={() => onCurveClick?.(curves[0]?.id)}>trigger-curve-click</button>
        </div>
    ),
    CURVE_TYPE_LABELS: {
        PRESSURE: 'Давление Pv(Q)',
        EFFICIENCY: 'КПД η(Q)',
        POWER: 'Мощность Nu(Q)',
        TIP_SPEED: 'Окружная скорость u(Q)',
    },
}));

const ok = (data) => ({ ok: true, data });

const listItemWithCurves = {
    id: 1, product_external_id: 'ВО-3.5', d_ratio: 1.0, temperature: 20, source_page: 12,
    x_min: 0.3, x_max: 2, y_min: 60, y_max: 1000,
    x_scale_factor: 1, y_scale_factor: 1, display_factor_x: 1, display_factor_y: 1,
    scale_type: 'log',
    curves: [{ id: 10, curve_type: 'PRESSURE', label: 'n=2750', points: [{ x: 0.5, y: 200 }, { x: 1, y: 150 }] }],
};

const listItemNoCurves = { id: 2, product_external_id: 'ВО-3.5', d_ratio: 0.9, temperature: 20 };

beforeEach(() => {
    vi.clearAllMocks();
});
afterEach(() => {
    vi.useRealTimers();
});

async function search(user, charts) {
    selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: charts }));
    render(<FanChartPage />);
    const input = screen.getByPlaceholderText(/Название изделия или External ID/);
    await user.type(input, 'ВО-3.5');
    await user.click(screen.getByRole('button', { name: 'Найти' }));
    await waitFor(() => expect(selectionApi.fanCharts).toHaveBeenCalledWith('ВО-3.5'));
}

describe('FanChartPage — поиск и выбор графика', () => {
    it('ищет графики и рендерит список карточек', async () => {
        const user = userEvent.setup();
        await search(user, [listItemWithCurves, listItemNoCurves]);
        expect(await screen.findByText('Графики (2)')).toBeInTheDocument();
        expect(screen.getAllByText('ВО-3.5').length).toBeGreaterThan(0);
        expect(screen.getAllByText('t = 20°C').length).toBe(2);
        expect(screen.getByText('стр. 12')).toBeInTheDocument();
    });

    it('показывает rpm в карточке списка графиков, если он задан', async () => {
        const user = userEvent.setup();
        await search(user, [
            { ...listItemWithCurves, rpm: 3000, d_ratio: 1.0 },
            { ...listItemNoCurves, rpm: 1500, d_ratio: 0.9 },
            { ...listItemNoCurves, id: 3, rpm: null, d_ratio: 0.95 },
        ]);
        expect(await screen.findByText('Графики (3)')).toBeInTheDocument();
        expect(screen.getByText('n = 3000 об/мин')).toBeInTheDocument();
        expect(screen.getByText('n = 1500 об/мин')).toBeInTheDocument();
        expect(screen.getAllByText(/n = .*об\/мин/)).toHaveLength(2);
    });

    it('выбор графика из списка (уже с curves) — пересчитывает домены по scale/display factor', async () => {
        const user = userEvent.setup();
        const scaled = { ...listItemWithCurves, x_scale_factor: 1, display_factor_x: 2, y_scale_factor: 1, display_factor_y: 1 };
        await search(user, [scaled]);
        await user.click(screen.getByText(/D = 1 D/));

        const stub = await screen.findByTestId('fan-chart-editor-stub');
        // ratio.x = dFX/xSF = 2/1 = 2 → x_min*2=0.6, x_max*2=4
        expect(stub.dataset.xdomain).toBe(JSON.stringify([0.6, 4]));
        expect(stub.dataset.ydomain).toBe(JSON.stringify([60, 1000]));
        expect(stub.dataset.curves).toBe('1');
    });

    it('удаляет график только после подтверждения и убирает его из списка', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartDelete.mockResolvedValue(ok({ success: true }));
        await search(user, [listItemWithCurves, listItemNoCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');

        await user.click(screen.getByRole('button', { name: 'Удалить' }));
        expect(selectionApi.fanChartDelete).not.toHaveBeenCalled();
        expect(screen.getByText(/Удалить график «ВО-3.5»/)).toBeInTheDocument();

        await user.click(screen.getByText('Отмена'));
        expect(selectionApi.fanChartDelete).not.toHaveBeenCalled();

        await user.click(screen.getByRole('button', { name: 'Удалить' }));
        await user.click(screen.getByText('Подтвердить'));
        await waitFor(() => expect(selectionApi.fanChartDelete).toHaveBeenCalledWith(1));
        await waitFor(() => expect(screen.queryByText(/D = 1 D/)).not.toBeInTheDocument());
        expect(screen.getByText('Графики (1)')).toBeInTheDocument();
    });

    it('при ошибке удаления оставляет график в списке и показывает сообщение', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartDelete.mockResolvedValue({ ok: false, data: { error: 'Нет прав на удаление' } });
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');

        await user.click(screen.getByRole('button', { name: 'Удалить' }));
        await user.click(screen.getByText('Подтвердить'));

        expect(await screen.findByText('Нет прав на удаление')).toBeInTheDocument();
        expect(screen.getByText('Графики (1)')).toBeInTheDocument();
        expect(screen.getByTestId('fan-chart-editor-stub')).toBeInTheDocument();
    });

    it('выбор графика без curves — грузит детали (fanChartDetail), пока грузится — "Найти" в состоянии загрузки', async () => {
        const user = userEvent.setup();
        let resolveDetail;
        selectionApi.fanChartDetail.mockReturnValue(new Promise(r => { resolveDetail = r; }));
        await search(user, [listItemNoCurves]);
        await user.click(screen.getByText(/D = 0.9 D/));

        expect(selectionApi.fanChartDetail).toHaveBeenCalledWith(2);
        expect(screen.getByRole('button', { name: '...' })).toBeInTheDocument();

        resolveDetail(ok({
            id: 2, x_min: 0.3, x_max: 2, y_min: 60, y_max: 1000,
            x_scale_factor: 1, y_scale_factor: 1, display_factor_x: 1, display_factor_y: 1,
            scale_type: 'log', curves: [{ id: 20, curve_type: 'PRESSURE', label: 'c', points: [] }],
        }));
        const stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('1');
    });
});

describe('FanChartPage — создание графика и добавление кривой', () => {
    it('CreateChartModal создаёт локальный график и сразу выбирает его', async () => {
        const user = userEvent.setup();
        render(<FanChartPage />);
        await user.click(screen.getByText('+ Новый график'));
        expect(screen.getByText('Новый график')).toBeInTheDocument();

        await user.click(screen.getByText('Создать'));
        const stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('0');
        expect(screen.queryByText('Новый график')).not.toBeInTheDocument();
    });

    it('AddCurveModal: валидация метки, добавление кривой переключает activeCurveId/editTool', async () => {
        const user = userEvent.setup();
        render(<FanChartPage />);
        await user.click(screen.getByText('+ Новый график'));
        await user.click(screen.getByText('Создать'));
        await screen.findByTestId('fan-chart-editor-stub');

        // переключаемся в режим редактора (второй "Редактор" — тумблер режима, первый — вкладка)
        await user.click(screen.getAllByText('Редактор')[1]);
        await user.click(screen.getByText('+ Кривая'));

        const addBtn = screen.getByText('Добавить');
        expect(addBtn).toBeDisabled();

        await user.type(screen.getByPlaceholderText('n=2750 об/мин'), 'n=2900 об/мин');
        expect(addBtn).not.toBeDisabled();
        await user.click(addBtn);

        const stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('1');
        expect(stub.dataset.editTool).toBe('add');
        expect(stub.dataset.activeCurve).not.toBe('');
    });

    it('AddCurveModal: Enter добавляет кривую, Escape закрывает модалку', async () => {
        const user = userEvent.setup();
        render(<FanChartPage />);
        await user.click(screen.getByText('+ Новый график'));
        await user.click(screen.getByText('Создать'));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getAllByText('Редактор')[1]);

        await user.click(screen.getByText('+ Кривая'));
        await user.type(screen.getByPlaceholderText('n=2750 об/мин'), 'n1{enter}');
        expect((await screen.findByTestId('fan-chart-editor-stub')).dataset.curves).toBe('1');
        expect(screen.queryByText('Добавить кривую')).not.toBeInTheDocument();

        await user.click(screen.getByText('+ Кривая'));
        expect(screen.getByText('Добавить кривую')).toBeInTheDocument();
        await user.keyboard('{Escape}');
        expect(screen.queryByText('Добавить кривую')).not.toBeInTheDocument();
    });
});

describe('FanChartPage — сохранение', () => {
    async function gotoEditModeWithCurve(user) {
        render(<FanChartPage />);
        await user.click(screen.getByText('+ Новый график'));
        await user.click(screen.getByText('Создать'));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getAllByText('Редактор')[1]);
    }

    it('новый график: подтверждение → fanChartCreate затем fanChartSave, статус "✓ Сохранено"', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartCreate.mockResolvedValue(ok({ id: 999 }));
        selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }));
        await gotoEditModeWithCurve(user);

        await user.click(screen.getByText('Сохранить'));
        expect(screen.getByText(/Сохранить изменения графика/)).toBeInTheDocument();
        await user.click(screen.getByText('Подтвердить'));

        await waitFor(() => expect(selectionApi.fanChartCreate).toHaveBeenCalled());
        await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalledWith(999, expect.any(Object)));
        expect(await screen.findByText('✓ Сохранено')).toBeInTheDocument();
    });

    it('существующий график: сохранение сразу через fanChartSave, без fanChartCreate', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }));
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getAllByText('Редактор')[1]);

        await user.click(screen.getByText('Сохранить'));
        await user.click(screen.getByText('Подтвердить'));

        await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalledWith(1, expect.any(Object)));
        expect(selectionApi.fanChartCreate).not.toHaveBeenCalled();
    });

    it('ошибка сохранения — статус "error" (без автотекста "Сохранено")', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartSave.mockResolvedValue(ok({ success: false }));
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getAllByText('Редактор')[1]);

        await user.click(screen.getByText('Сохранить'));
        await user.click(screen.getByText('Подтвердить'));

        await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalled());
        expect(screen.queryByText('✓ Сохранено')).not.toBeInTheDocument();
    });

    it('отмена подтверждения не вызывает сохранение', async () => {
        const user = userEvent.setup();
        await gotoEditModeWithCurve(user);
        await user.click(screen.getByText('Сохранить'));
        await user.click(screen.getByText('Отмена'));
        expect(selectionApi.fanChartCreate).not.toHaveBeenCalled();
        expect(selectionApi.fanChartSave).not.toHaveBeenCalled();
    });
});

describe('FanChartPage — настройки осей', () => {
    it('⚙ Оси открывает панель; валидные значения вызывают Применить (fanChartSave без curves)', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }));
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');

        await user.click(screen.getByText('⚙ Оси'));
        expect(screen.getByText('Границы осей')).toBeInTheDocument();
        await user.click(screen.getByText('Применить'));

        await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalledWith(1, expect.objectContaining({
            x_min: 0.3, x_max: 2, y_min: 60, y_max: 1000,
        })));
        const [, payload] = selectionApi.fanChartSave.mock.calls[0];
        expect(payload.curves).toBeUndefined();
    });

    it('невалидные значения (xMin >= xMax) — Применить no-op', async () => {
        const user = userEvent.setup();
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getByText('⚙ Оси'));

        const inputs = document.querySelectorAll('input');
        const xMinInput = Array.from(inputs).find(i => i.value === '0.3');
        await user.clear(xMinInput);
        await user.type(xMinInput, '999');
        await user.click(screen.getByText('Применить'));

        expect(selectionApi.fanChartSave).not.toHaveBeenCalled();
    });

    it('«Применить ко всем» спрашивает подтверждение, копирует оформление и масштабы, не меняя диапазоны и данные', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartSave.mockResolvedValue(ok({ success: true }));
        const sourceListItem = {
            ...listItemWithCurves,
            curves: undefined,
            annotations: undefined,
        };
        const sourceDetail = {
            ...listItemWithCurves,
            x_min: 0.3,
            x_max: 2,
            y_min: 60,
            y_max: 1000,
            annotations: [{
                id: 'a-source', kind: 'annotation', text: 'Source', curve_id: 10,
                anchor: { x: 1, y: 150 }, label: { x: 1.2, y: 180 },
                color: '#00aa55', font_size: 18, show_leader: true, layer_type: 'POWER',
            }],
        };
        const second = {
            ...listItemWithCurves,
            id: 3,
            product_external_id: 'ВО-3.6',
            curves: undefined,
        };
        const targetDetail = {
            id: 3, product_external_id: 'ВО-3.6', d_ratio: 0.9, temperature: 30,
            source_page: 5, rpm: null,
            x_min: 5, x_max: 25, y_min: 400, y_max: 5000, scale_type: 'log',
            scale_ratio: 1.7,
            x_label: 'Q, own', y_label: 'Pv, own',
            x_scale_factor: 1, y_scale_factor: 1, display_factor_x: 1, display_factor_y: 1,
            axes: {
                primary_x: 'x', primary_y: 'y',
                items: [
                    { id: 'x', orientation: 'bottom', label: 'Q, own', scale_type: 'log', min: 5, max: 25, px_per_unit: 111 },
                    { id: 'y', orientation: 'left', label: 'Pv, own', scale_type: 'log', min: 400, max: 5000, px_per_unit: 222 },
                ],
                layer_axes: {},
                style: {
                    axis_line_width: 9, grid_major_width: 9, grid_minor_width: 9,
                    axis_arrow_length: 1, axis_arrow_width: 1,
                    axis_label_font_size: 9, axis_tick_font_size: 9,
                },
            },
            layer_settings: {
                order: ['POWER', 'PRESSURE'],
                layers: {
                    POWER: {
                        visible: false, locked: true, prefix: 'W=', suffix: 'W',
                        color: '#000000', opacity: 0.2, line_width: 1.1,
                        label_font_size: 7, label_line_width: 0.3,
                    },
                },
            },
            annotations: [
                {
                    id: 'a-target', kind: 'annotation', text: 'Target', curve_id: 20,
                    anchor: { x: 6, y: 500 }, label: { x: 7, y: 600 },
                    color: '#000000', font_size: 7, show_leader: true, layer_type: 'POWER',
                },
                {
                    id: 'cl-target', kind: 'curve_label', text: '', curve_id: 20,
                    anchor: { x: 6, y: 500 }, label: { x: 6.5, y: 550 },
                    color: '#000000', font_size: 7, show_leader: true, layer_type: 'POWER',
                },
            ],
            curves: [{ id: 20, curve_type: 'POWER', label: 'N', points: [] }],
            background_calibration: { keep: true },
        };
        selectionApi.fanChartDetail.mockImplementation((id) => {
            if (Number(id) === 1) return Promise.resolve(ok(sourceDetail));
            if (Number(id) === 3) return Promise.resolve(ok(targetDetail));
            return Promise.resolve({ ok: false });
        });
        await search(user, [sourceListItem, second]);
        await user.click(screen.getAllByText(/D = 1 D/)[0]);
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getByText('⚙ Оси'));

        const axisWidth = document.querySelector('[data-axis-line-width="true"]');
        const axisFont = document.querySelector('[data-axis-label-font-size="true"]');
        fireEvent.change(axisWidth, { target: { value: '4' } });
        fireEvent.change(axisFont, { target: { value: '22' } });
        await user.click(screen.getByText('Применить ко всем'));

        expect(selectionApi.fanChartSave).not.toHaveBeenCalled();
        expect(screen.getByText(/затронут работу других пользователей/)).toBeInTheDocument();

        await user.click(screen.getByText('Подтвердить'));
        await waitFor(() => expect(selectionApi.fanChartSave).toHaveBeenCalledTimes(2));
        const savedIds = selectionApi.fanChartSave.mock.calls.map(call => call[0]).sort()
        expect(savedIds).toEqual([1, 3])
        const sourceScaleCall = selectionApi.fanChartSave.mock.calls.find(call => call[0] === 1)
        const targetCall = selectionApi.fanChartSave.mock.calls.find(call => call[0] === 3)
        const sourcePayload = sourceScaleCall[1]
        const targetPayload = targetCall[1]
        // Данные целевого графика не перезаписываются.
        expect(targetPayload.x_min).toBeUndefined()
        expect(targetPayload.x_label).toBeUndefined()
        expect(targetPayload.curves).toBeUndefined()
        expect(targetPayload.background_calibration).toBeUndefined()
        // Масштабы скопированы с исходного графика.
        expect(targetPayload.scale_ratio).toBeCloseTo(sourcePayload.scale_ratio, 6)
        // Диапазоны/подписи осей у цели свои, а px_per_unit пересчитан под её диапазоны.
        const targetX = targetPayload.axes.items.find(a => a.id === 'x')
        const targetY = targetPayload.axes.items.find(a => a.id === 'y')
        expect(targetX).toMatchObject({ min: 5, max: 25, label: 'Q, own' })
        expect(targetY).toMatchObject({ min: 400, max: 5000, label: 'Pv, own' })
        expect(targetX.px_per_unit / targetY.px_per_unit).toBeCloseTo(targetPayload.scale_ratio, 5)
        // Оформление осей скопировано.
        expect(targetPayload.axes.style).toMatchObject({
            axis_line_width: 4,
            axis_label_font_size: 22,
        })
        // Оформление слоёв скопировано, а видимость/блокировка/префиксы свои.
        const targetPower = targetPayload.layer_settings.layers.POWER
        expect(targetPower).toMatchObject({
            visible: false, locked: true, prefix: 'W=', suffix: 'W',
            color: '#0072b6', opacity: 1, line_width: 2.5,
            label_font_size: 10, label_line_width: 0.75,
        })
        expect(targetPayload.layer_settings.order.slice(0, 2)).toEqual(['POWER', 'PRESSURE'])
        // Оформление выноски скопировано, текст/позиции сохранены.
        expect(targetPayload.annotations).toHaveLength(2)
        expect(targetPayload.annotations[0]).toMatchObject({
            id: 'a-target', text: 'Target', anchor: { x: 6, y: 500 },
            label: { x: 7, y: 600 }, color: '#00aa55', font_size: 18,
        })
        expect(targetPayload.annotations[1]).toMatchObject({
            id: 'cl-target', kind: 'curve_label', color: '#000000', font_size: 7,
        })
        // Текущий (исходный) график сохраняется тоже только со стилем/осями.
        const sourceCall = selectionApi.fanChartSave.mock.calls.find(call => call[0] === 1)
        expect(sourceCall[1].axes.style).toMatchObject({
            axis_line_width: 4,
            axis_label_font_size: 22,
        })
        expect(sourceCall[1].x_min).toBeUndefined()
        expect(sourceCall[1].curves).toBeUndefined()
    });
});

describe('FanChartPage — характеристика сети (редактор)', () => {
    it('построение сети добавляет кривую в редактор; "Очистить" убирает', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartOperatingPoint.mockResolvedValue(ok({ success: true, data: [{ q: 1, pv: 300, in_working_zone: true }] }));
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        let stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('1');

        const qInput = screen.getByPlaceholderText('1.5');
        const pvInput = screen.getByPlaceholderText('200');
        await user.type(qInput, '1.5');
        await user.type(pvInput, '200');
        await user.click(screen.getByText('Построить'));

        stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('2'); // + сеть
        await waitFor(() => expect(selectionApi.fanChartOperatingPoint).toHaveBeenCalledWith(1, 1.5, 200));
        expect(stub.dataset.operatingPoints).not.toBe('0');

        await user.click(screen.getByText('Очистить'));
        stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('1');
    });
});

describe('FanChartPage — вкладка "Все графики" (combined)', () => {
    it('поиск combined строит цветовую карту и передаёт кривые в редактор', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartCombined.mockResolvedValue(ok({
            success: true,
            data: {
                charts: [
                    { product_external_id: 'ВО-3.5', d_ratio: 1.0, curves: [{ id: 1, label: 'c1', points: [{ x: 1, y: 2 }] }] },
                    { product_external_id: 'ВО-3.5', d_ratio: 0.9, curves: [{ id: 2, label: 'c2', points: [{ x: 1, y: 2 }] }] },
                ],
                x_domain: [0.3, 2], y_domain: [60, 1000], scale_type: 'log',
            },
        }));
        render(<FanChartPage />);
        await user.click(screen.getByText('Все графики'));
        await user.type(screen.getByPlaceholderText(/Серия, напр/), 'ВО 4-70');
        await user.click(screen.getByText('Показать'));

        expect(await screen.findByText('2 кривых давления')).toBeInTheDocument();
        expect(screen.getByText('D = 1 D')).toBeInTheDocument();
        expect(screen.getByText('D = 0.9 D')).toBeInTheDocument();
        const stub = await screen.findByTestId('fan-chart-editor-stub');
        expect(stub.dataset.curves).toBe('2');
        expect(stub.dataset.editable).toBe('false');
    });

    it('подбор ближайших кривых (fanChartSelect) + клик по кривой грузит её график и переключает на вкладку "Редактор"', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartCombined.mockResolvedValue(ok({
            success: true,
            data: {
                charts: [{ product_external_id: 'ВО-4', d_ratio: 1.0, curves: [{ id: 1, label: 'c1', points: [{ x: 1, y: 2 }] }] }],
                x_domain: [0.3, 2], y_domain: [60, 1000], scale_type: 'log',
            },
        }));
        selectionApi.fanChartSelect.mockResolvedValue(ok({
            success: true,
            data: {
                above: [{ curve_id: 5, chart_id: 3, product_external_id: 'ВО-4', d_ratio: 1.0, curve_label: 'n=2750', curve_points: [{ x: 1, y: 2 }] }],
                below: [],
                selected: [{ q_op: 1, pv_op: 2 }],
                q_ref: 1.5, pv_ref: 200,
            },
        }));
        selectionApi.fanChartDetail.mockResolvedValue(ok({
            id: 3, x_min: 0.3, x_max: 2, y_min: 60, y_max: 1000,
            x_scale_factor: 1, y_scale_factor: 1, display_factor_x: 1, display_factor_y: 1,
            scale_type: 'log', curves: [{ id: 5, curve_type: 'PRESSURE', label: 'n=2750', points: [{ x: 1, y: 2 }] }],
        }));
        selectionApi.fanChartOperatingPoint.mockResolvedValue(ok({ success: true, data: [] }));

        render(<FanChartPage />);
        await user.click(screen.getByText('Все графики'));
        await user.type(screen.getByPlaceholderText(/Серия, напр/), 'ВО-4');
        await user.click(screen.getByText('Показать'));
        await screen.findByText('1 кривых давления');

        const qInput = screen.getByPlaceholderText('1.5');
        const pvInput = screen.getByPlaceholderText('200');
        await user.type(qInput, '1.5');
        await user.type(pvInput, '200');
        await user.click(screen.getByText('Построить'));

        await waitFor(() => expect(selectionApi.fanChartSelect).toHaveBeenCalledWith(1.5, 200, 'ВО-4', 3, 1));

        const stub = await screen.findByTestId('fan-chart-editor-stub');
        await user.click(within(stub).getByText('trigger-curve-click'));

        await waitFor(() => expect(selectionApi.fanChartDetail).toHaveBeenCalledWith(3));
        // Переключились на вкладку "Редактор" — снова виден поиск по изделию
        expect(await screen.findByPlaceholderText(/Название изделия или External ID/)).toBeInTheDocument();
    });
});

describe('FanChartPage — пустой график и легенда', () => {
    it('пустой график в режиме редактора показывает подсказку, легенда скрыта', async () => {
        const user = userEvent.setup();
        render(<FanChartPage />);
        await user.click(screen.getByText('+ Новый график'));
        await user.click(screen.getByText('Создать'));
        await screen.findByTestId('fan-chart-editor-stub');
        await user.click(screen.getAllByText('Редактор')[1]);

        expect(await screen.findByText('График пустой — добавьте первую кривую')).toBeInTheDocument();
    });

    it('при выходе из редактора с несохранёнными изменениями показывает модалку с «Сохранить» и «Оставить»', async () => {
        const user = userEvent.setup();
        await search(user, [listItemWithCurves]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');
        // Кнопка сохранения доступна и в режиме просмотра (не только в редакторе).
        expect(screen.getByText('Сохранить')).toBeInTheDocument();

        await user.click(screen.getByText('+ Выноска'));
        expect(await screen.findByText('Есть несохранённые изменения')).toBeInTheDocument();

        await user.click(screen.getByText('Все графики'));
        expect(await screen.findByText(/Сохранить изменения перед выходом из редактора/))
            .toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Оставить' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Оставить' }));
        expect(await screen.findByPlaceholderText(/Серия, напр/)).toBeInTheDocument();
    });

    it('легенда группирует кривые по типу', async () => {
        const user = userEvent.setup();
        await search(user, [{
            ...listItemWithCurves,
            curves: [
                { id: 10, curve_type: 'PRESSURE', label: 'n=2750', points: [] },
                { id: 11, curve_type: 'EFFICIENCY', label: 'КПД', points: [] },
            ],
        }]);
        await user.click(screen.getByText(/D = 1 D/));
        await screen.findByTestId('fan-chart-editor-stub');
        expect(screen.getByText('n=2750')).toBeInTheDocument();
        expect(screen.getByText('КПД')).toBeInTheDocument();
    });
});

describe('FanChartPage — фильтры-теги по осям', () => {
    const filterAxes = [{
        id: 1, name: 'Серия', code: 'TYPE',
        values: [{ id: 10, value: 'ВКП' }, { id: 11, value: 'ВКК' }],
    }];
    const filterTag = {
        id: 5,
        axis: { id: 1, name: 'Серия', code: 'TYPE' },
        values: [{ id: 10, value: 'ВКП' }],
        is_exclude: false,
        label: 'Серия ∈ [ВКП]',
    };

    it('на «Все графики» выбирает графики по чипам-тегам без текста', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartFilterOptions.mockResolvedValue(ok({ success: true, axes: filterAxes }));
        selectionApi.fanChartCombined.mockResolvedValue(ok({
            success: true,
            data: {
                charts: [{
                    product_external_id: 'ВКП-1', d_ratio: 1.0,
                    curves: [{ id: 1, label: 'c1', points: [{ x: 1, y: 2 }] }],
                }],
                x_domain: [0.3, 2], y_domain: [60, 1000], scale_type: 'log',
            },
        }));
        render(<FanChartPage user={{ permissions: ['page.graph.read'] }} />);
        await user.click(screen.getByText('Все графики'));
        const chip = await screen.findByRole('button', { name: 'ВКП' });
        await user.click(chip);

        await waitFor(() => expect(selectionApi.fanChartCombined).toHaveBeenCalledWith('', [10]));
        expect(await screen.findByText('1 кривых давления')).toBeInTheDocument();
    });

    it('в списке редактора фильтрует графики по тегам и показывает чипы на карточках', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartFilterOptions.mockResolvedValue(ok({ success: true, axes: filterAxes }));
        const taggedChart = {
            ...listItemWithCurves,
            filters: [filterTag],
        };
        selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [taggedChart] }));
        render(<FanChartPage user={{ permissions: ['page.graph.read'] }} />);

        expect(await screen.findByText('Серия: ВКП')).toBeInTheDocument();
        const chip = await screen.findByRole('button', { name: 'ВКП' });
        await user.click(chip);
        await waitFor(() => expect(selectionApi.fanCharts).toHaveBeenCalledWith('', [10]));
    });

    it('массовая автопривязка показывает итог и обновляет опции фильтров', async () => {
        const user = userEvent.setup();
        selectionApi.fanChartFilterOptions.mockResolvedValue(ok({ success: true, axes: [] }));
        selectionApi.fanCharts.mockResolvedValue(ok({ success: true, results: [] }));
        selectionApi.autoBindAllChartFilters.mockResolvedValue(ok({
            success: true,
            data: {
                updated: 2, skipped: 1, total: 3,
                unmatched: [{ product_external_id: 'ВКРДУ_11,2', reason: 'Серия не найдена' }],
            },
        }));
        render(<FanChartPage user={{ permissions: ['page.graph.read', 'page.graph.write'] }} />);
        const btn = await screen.findByRole('button', { name: 'Автопривязка осей' });
        await user.click(btn);
        await waitFor(() => expect(selectionApi.autoBindAllChartFilters).toHaveBeenCalledWith({}));
        expect(await screen.findByText(/обновлено 2, пропущено 1/)).toBeInTheDocument();
        await waitFor(() => expect(selectionApi.fanChartFilterOptions.mock.calls.length).toBeGreaterThanOrEqual(2));
    });

    it('без page.graph.write кнопки автопривязки не видны', () => {
        render(<FanChartPage user={{ permissions: ['page.graph.read'] }} />);
        expect(screen.queryByRole('button', { name: 'Автопривязка осей' })).not.toBeInTheDocument();
    });
});
