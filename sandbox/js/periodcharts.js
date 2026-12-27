// The interactive Week, Month and Year charts. The data comes from bin/user/periodcharts.py.
// Times in the data are station wall-clock time written as UTC, so everything here is formatted as UTC.
(function () {
    const HOUR = 3600000, DAY = 24 * HOUR;
    const panel = document.getElementById("periodCharts");
    const hint = document.getElementById("chartHint");
    const resetButton = document.getElementById("resetZoom");
    const canDrag = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let periodCharts = [];
    let data;
    let zoomed = false;

    function text(ms, options) {
        return new Date(ms).toLocaleString("en-GB", Object.assign({ timeZone: "UTC" }, options));
    }

    function spanText(from, to) {
        const date = { weekday: "short", day: "numeric", month: "short" };
        const length = to - from;
        if (length > 2 * DAY) {
            return text(from, { day: "numeric", month: "short" }) + " to " + text(to - 1, { day: "numeric", month: "short", year: "numeric" });
        }
        if (length > 20 * HOUR) {
            return text(from, Object.assign({ year: "numeric" }, date));
        }
        const clock = { hour: "2-digit", minute: "2-digit" };
        return text(from, date) + ", " + text(from, clock) + " to " + text(to, clock);
    }

    function withUnit(value, series, unit) {
        if (value === null || value === undefined) {
            return "-";
        }
        const number = value.toLocaleString("en-GB", { minimumFractionDigits: series.decimals, maximumFractionDigits: series.decimals });
        return number + (/^[°%]/.test(unit) || unit === "" ? "" : " ") + unit;
    }

    function nightAreas(night) {
        const areas = [];
        const shade = (darkness) => "rgba(17,17,17," + (0.1 * darkness).toFixed(3) + ")";
        for (let i = 0; i + 1 < night.length; i++) {
            areas.push([{
                xAxis: night[i][0],
                itemStyle: { color: { type: "linear", x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: shade(night[i][1]) }, { offset: 1, color: shade(night[i + 1][1]) }] } }
            }, { xAxis: night[i + 1][0] }]);
        }
        return areas;
    }

    // A bar drawn across the exact days it covers. ECharts' own bars would stretch the time axis.
    function drawBar(params, api) {
        const top = api.coord([api.value(2), api.value(1)]);
        const bottom = api.coord([api.value(3), 0]);
        const gap = (bottom[0] - top[0]) * 0.06;
        const bar = { x: top[0] + gap, y: top[1], width: bottom[0] - top[0] - 2 * gap, height: bottom[1] - top[1] };
        const area = params.coordSys;
        const shape = echarts.graphic.clipRectByRect(bar, { x: area.x, y: area.y, width: area.width, height: area.height });
        return shape && { type: "rect", shape: shape, style: { fill: api.visual("color") } };
    }

    function chartOption(chart) {
        const series = chart.series.map((s) => ({
            name: s.name,
            type: chart.type === "bar" ? "custom" : chart.type,
            renderItem: drawBar,
            encode: { x: 0, y: 1 },
            data: s.data.map((d) => [(d[0] + d[1]) / 2, d[2], d[0], d[1]]),
            showSymbol: chart.type === "scatter",
            symbol: "circle",
            symbolSize: 4,
            lineStyle: { width: 2 }
        }));
        if (data.night.length > 0) {
            series[0].markArea = { silent: true, data: nightAreas(data.night) };
        }
        return {
            useUTC: true,
            textStyle: { fontSize: 10 },
            color: chart.series.map((s) => s.color),
            legend: { data: chart.series.map((s) => chart.type === "bar" ? { name: s.name, icon: "roundRect" } : { name: s.name }), top: 4, selectedMode: chart.series.length > 1 },
            grid: { left: 50, right: 20, top: 58, bottom: 34 },
            tooltip: {
                trigger: "axis",
                confine: true,
                axisPointer: { type: "line" },
                formatter: function (points) {
                    const lines = points.map((p) => "<div style='display:flex;justify-content:space-between;gap:12px'><span>" + p.marker + p.seriesName + "</span><b>"
                        + withUnit(p.data[1], chart.series[p.seriesIndex], chart.unit) + "</b></div>");
                    return "<div style='font-size:11px'>" + spanText(points[0].data[2], points[0].data[3]) + "</div>" + lines.join("");
                }
            },
            xAxis: { type: "time", min: data.start, max: data.end, splitLine: { show: true }, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { hideOverlap: true } },
            yAxis: Object.assign({ type: "value", name: chart.unit, scale: true, nameTextStyle: { fontWeight: "bold" } }, chart.axis),
            series: series
        };
    }

    // Zooming one chart zooms them all to the same dates
    function zoomAll(start, end) {
        zoomed = start > data.start || end < data.end;
        for (const chart of periodCharts) {
            chart.setOption({ xAxis: { min: start, max: end } });
        }
        resetButton.hidden = !zoomed;
    }

    function draw() {
        periodCharts.forEach((chart) => chart.dispose());
        panel.textContent = "";
        // Add every box before drawing, so that each chart starts at its final width
        const elements = data.charts.map(function (config) {
            const element = document.createElement("div");
            element.className = "chart";
            element.setAttribute("role", "img");
            element.setAttribute("aria-label", "Chart: " + config.series.map((s) => s.name).join(" and "));
            panel.appendChild(element);
            return element;
        });
        periodCharts = data.charts.map(function (config, i) {
            const element = elements[i];
            const chart = echarts.init(element, null, { locale: "EN" });
            chart.setOption(chartOption(config));
            if (canDrag) {
                enableDrag(element, chart);
            }
            return chart;
        });
        hint.hidden = !canDrag;
        resetButton.hidden = true;
        zoomed = false;
    }

    function enableDrag(element, chart) {
        let from = null;
        const band = document.createElement("div");
        band.className = "zoomBand";
        band.hidden = true;
        element.appendChild(band);
        const left = () => element.getBoundingClientRect().left;
        const inside = (x) => {
            const range = chart.getModel().getComponent("xAxis").axis.getGlobalExtent();
            return Math.min(Math.max(x, range[0]), range[1]);
        };
        element.addEventListener("mousedown", function (event) {
            if (event.button === 0 && chart.containPixel("grid", [event.offsetX, event.offsetY])) {
                from = inside(event.clientX - left());
                event.preventDefault();
            }
        });
        window.addEventListener("mousemove", function (event) {
            if (from !== null) {
                const to = inside(event.clientX - left());
                band.hidden = Math.abs(to - from) < 5;
                band.style.left = Math.min(from, to) + "px";
                band.style.width = Math.abs(to - from) + "px";
            }
        });
        window.addEventListener("mouseup", function (event) {
            if (from === null) {
                return;
            }
            const to = inside(event.clientX - left());
            const times = [from, to].map((x) => chart.convertFromPixel({ xAxisIndex: 0 }, x)).sort((a, b) => a - b);
            const wide = Math.abs(to - from) >= 5;
            from = null;
            band.hidden = true;
            if (wide) {
                zoomAll(times[0], times[1]);
            }
        });
        element.addEventListener("dblclick", () => zoomAll(data.start, data.end));
    }

    function load() {
        return fetch(panel.dataset.source + "?t=" + Date.now()).then((response) => {
            if (!response.ok) {
                throw new Error("HTTP " + response.status);
            }
            return response.json();
        }).then(function (fresh) {
            if (data === undefined || (fresh.updated !== data.updated && !zoomed)) {
                data = fresh;
                draw();
            }
        });
    }

    resetButton.addEventListener("click", () => zoomAll(data.start, data.end));
    window.addEventListener("resize", () => periodCharts.forEach((chart) => chart.resize()));
    load().catch(function (error) {
        panel.textContent = "The charts could not be loaded. Please try again in a few minutes.";
        console.error(error);
    });
    setInterval(() => load().catch((error) => console.error(error)), 5 * 60000);
})();
