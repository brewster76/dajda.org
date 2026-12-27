// The interactive Week, Month and Year charts. The data comes from bin/user/periodcharts.py.
// Times in the data are station wall-clock time written as UTC, so everything here is formatted as UTC.
(function () {
    const HOUR = 3600000, DAY = 24 * HOUR;
    const panel = document.getElementById("periodCharts");
    const hint = document.getElementById("chartHint");
    const resetButton = document.getElementById("resetZoom");
    const canDrag = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
    const BLUES = ["#b5d3ee", "#6ea8db", "#2c6fae", "#12355b"]; // light to dark: slow to fast
    const INK = "#1f2d3a", MUTED = "#5d6b78", LINE = "#e1e7ec";
    let periodCharts = []; // the charts with a time axis, which zoom together
    let windCharts = [];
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
        if (series.name === "Wind Direction") {
            return COMPASS[Math.round(value / 22.5) % 16] + " (" + value + "°)";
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

    function percent(value) {
        return value > 0 && value < 1 ? "under 1%" : Math.round(value) + "%";
    }

    function cardTitle(title, subtitle) {
        return {
            text: title, subtext: subtitle, left: "center", top: 2, itemGap: 4,
            textStyle: { fontSize: 12, fontWeight: "normal", color: INK }, subtextStyle: { fontSize: 11, color: MUTED }
        };
    }

    function roseOption(chart) {
        const bands = chart.bands.map((limit, i) => (i === 0 ? "Under " + limit : chart.bands[i - 1] + " to " + limit) + " " + chart.unit);
        bands.push(chart.bands[chart.bands.length - 1] + " " + chart.unit + " or more");
        const totals = COMPASS.map((_, i) => chart.data.reduce((sum, band) => sum + band[i], 0));
        const days = Math.round((data.end - data.start) / DAY);
        return {
            textStyle: { fontSize: 10 },
            color: BLUES,
            title: cardTitle("Where the wind came from, past " + (days > 100 ? days / 7 + " weeks" : days + " days"),
                "Most often " + COMPASS[totals.indexOf(Math.max(...totals))] + ", calm " + percent(chart.calm) + " of the time"),
            legend: {
                left: "center", bottom: 6, itemWidth: 12, itemHeight: 10, itemGap: 9, icon: "roundRect", selectedMode: false, data: bands,
                formatter: (name) => name === bands[bands.length - 1] ? name : name.replace(" " + chart.unit, "")
            },
            polar: { center: ["50%", "53%"], radius: "66%" },
            // Turned by half a spoke, so that north points straight up
            angleAxis: {
                type: "category", data: COMPASS, startAngle: 90 + 360 / 32, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } },
                axisLabel: { interval: 0, color: INK, fontSize: 11, formatter: (name) => name.length < 3 ? name : "" }
            },
            radiusAxis: {
                max: Math.max(1, Math.ceil(Math.max(...totals))), interval: Math.max(...totals) > 25 ? 10 : 5, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: LINE } }, z: 5,
                axisLabel: { color: MUTED, fontSize: 9, formatter: (value) => value === 0 || value % 5 !== 0 ? "" : value + "%" }
            },
            tooltip: {
                trigger: "axis", confine: true, axisPointer: { type: "shadow" },
                formatter: function (points) {
                    const lines = points.slice().reverse().map((p) => "<div style='display:flex;justify-content:space-between;gap:12px'><span>" + p.marker + p.seriesName
                        + "</span><b>" + percent(p.value) + "</b></div>");
                    return "<div>From " + points[0].name + " <b>" + percent(totals[points[0].dataIndex]) + "</b> of the time</div>" + lines.join("");
                }
            },
            series: bands.map((name, i) => ({
                name: name, type: "bar", coordinateSystem: "polar", stack: "wind", data: chart.data[i], barCategoryGap: "12%",
                itemStyle: { borderColor: "#fff", borderWidth: 0.5 }
            }))
        };
    }

    function monthsOption(chart) {
        const highest = Math.max(...chart.data.map((d) => d[2]));
        const month = (options) => chart.months.map((ms) => text(ms, options));
        const longNames = month({ month: "long", year: "numeric" });
        return {
            textStyle: { fontSize: 10 },
            title: cardTitle("Where the wind came from, by month", "Darker means more often"),
            grid: { left: 36, right: 16, top: 52, bottom: 62 },
            // Rows run from north at the top, clockwise
            xAxis: { type: "category", data: month({ month: "short" }).map((name) => name.slice(0, 3)), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { interval: 0, color: INK, fontSize: 10 } },
            yAxis: { type: "category", data: POINTS.map((_, i) => COMPASS[2 * i]), inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: INK, fontSize: 11 } },
            visualMap: {
                min: 0, max: Math.ceil(highest / 5) * 5, orient: "horizontal", left: "center", bottom: 6, itemWidth: 10, itemHeight: 110, calculable: false,
                text: [Math.ceil(highest / 5) * 5 + "% of the time", "0%"], textStyle: { color: MUTED, fontSize: 10 }, inRange: { color: ["#f4f8fc"].concat(BLUES) }
            },
            tooltip: { confine: true, formatter: (p) => longNames[p.data[0]] + "<br>From the " + POINTS[p.data[1]] + " <b>" + percent(p.data[2]) + "</b> of the time" },
            series: [{ type: "heatmap", data: chart.data.filter((d) => d[2] !== null), itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 4 } }]
        };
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
            yAxis: Object.assign({ type: "value", name: chart.unit, scale: true, nameTextStyle: { fontWeight: "bold" } }, chart.axis,
                chart.type === "scatter" ? { name: "", axisLabel: { color: INK, fontSize: 11, formatter: (value) => COMPASS[value / 22.5 % 16] } } : {}),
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
        periodCharts.concat(windCharts).forEach((chart) => chart.dispose());
        periodCharts = [];
        windCharts = [];
        panel.textContent = "";
        // Add every box before drawing, so that each chart starts at its final width
        const elements = data.charts.map(function (config, i) {
            const element = document.createElement("div");
            // A wind rose needs more height, and so does a chart that shares its row
            const next = data.charts[i + 1];
            const tall = !config.series || (i % 2 === 0 && next !== undefined && !next.series);
            element.className = tall ? "chart tall" : "chart";
            element.setAttribute("role", "img");
            element.setAttribute("aria-label", "Chart: " + (config.series ? config.series.map((s) => s.name).join(" and ") : "Where the wind came from"));
            panel.appendChild(element);
            return element;
        });
        data.charts.forEach(function (config, i) {
            const element = elements[i];
            const chart = echarts.init(element, null, { locale: "EN" });
            if (config.type === "rose" || config.type === "months") {
                chart.setOption(config.type === "rose" ? roseOption(config) : monthsOption(config));
                windCharts.push(chart);
                return;
            }
            chart.setOption(chartOption(config));
            if (canDrag) {
                enableDrag(element, chart);
            }
            periodCharts.push(chart);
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
    window.addEventListener("resize", () => periodCharts.concat(windCharts).forEach((chart) => chart.resize()));
    load().catch(function (error) {
        panel.textContent = "The charts could not be loaded. Please try again in a few minutes.";
        console.error(error);
    });
    setInterval(() => load().catch((error) => console.error(error)), 5 * 60000);
})();
