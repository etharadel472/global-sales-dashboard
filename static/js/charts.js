/* Dashboard charts (amCharts 5). Every chart reads the same filters and refreshes together. */
am5.ready(function () {

    // ------------------------------------------------------------ helpers
    const C = {
        blue: 0x2980b9, blueLight: 0x6dd5fa,
        teal: 0x16a085, tealLight: 0x7ee8c8,
        orange: 0xf39c12, green: 0x27ae60,
        purple: 0x8e44ad, pink: 0xe84393, violet: 0x6c5ce7
    };

    const allRoots = [];

    function makeRoot(id) {
        const root = am5.Root.new(id);
        root.setThemes([am5themes_Animated.new(root)]);
        root.numberFormatter.set("numberFormat", "#,###");
        allRoots.push(root);
        return root;
    }

    function getFilters(includeYear = true) {
        const p = new URLSearchParams();
        p.set("branch", document.getElementById("branchFilter").value);
        if (includeYear) {
            p.set("year", document.querySelector('input[name="yearFilter"]:checked').value);
        }
        const cats = Array.from(document.querySelectorAll(".catFilter:checked")).map(c => c.value);
        p.set("categories", cats.join(","));
        return p.toString();
    }

    async function getJSON(url, includeYear = true) {
        const res = await fetch(`${url}?${getFilters(includeYear)}`);
        if (!res.ok) throw new Error(`${url} failed (${res.status})`);
        return res.json();
    }

    function money(n) {
        return "$" + Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
    }

    function axisTitle(root, text, rotation) {
        return am5.Label.new(root, {
            text: text, fontWeight: "600", fontSize: 13,
            rotation: rotation || 0, x: am5.p50, y: am5.p50,
            centerX: am5.p50, centerY: am5.p50
        });
    }

    // ------------------------------------------------------------ KPI cards
    async function updateKPIs() {
        const d = await getJSON("/api/kpis");
        document.getElementById("kpiRevenue").textContent = money(d.total_revenue);
        document.getElementById("kpiProfit").textContent = money(d.total_profit);
        document.getElementById("kpiMargin").textContent = d.profit_margin + "%";
        document.getElementById("kpiTopBranch").textContent = d.top_branch;
        document.getElementById("kpiBranches").textContent = d.active_branches;
    }

    // ------------------------------------------- Chart 1: revenue & profit by branch
    const branchRoot = makeRoot("branchChart");
    const branchChart = branchRoot.container.children.push(am5xy.XYChart.new(branchRoot, {
        panX: false, panY: false, wheelX: "none", wheelY: "none", layout: branchRoot.verticalLayout
    }));

    const branchXRenderer = am5xy.AxisRendererX.new(branchRoot, { minGridDistance: 20 });
    branchXRenderer.labels.template.setAll({
        fontSize: 12,
        oversizedBehavior: "wrap",
        maxWidth: 75,
        textAlign: "center"
    });

    const branchX = branchChart.xAxes.push(am5xy.CategoryAxis.new(branchRoot, {
        categoryField: "branch_name",
        renderer: branchXRenderer
    }));
    const branchY = branchChart.yAxes.push(am5xy.ValueAxis.new(branchRoot, {
        min: 0, renderer: am5xy.AxisRendererY.new(branchRoot, {})
    }));

    const branchXTitle = axisTitle(branchRoot, "Branch Name");
    branchXTitle.set("paddingTop", 10);
    branchX.children.push(branchXTitle);

    const branchYTitle = axisTitle(branchRoot, "Revenue ($)", -90);
    branchYTitle.set("paddingBottom", 12);
    branchY.children.unshift(branchYTitle);

    function addBranchSeries(name, field, c1, c2, tip) {
        const s = branchChart.series.push(am5xy.ColumnSeries.new(branchRoot, {
            name: name, xAxis: branchX, yAxis: branchY,
            valueYField: field, categoryXField: "branch_name",
            tooltip: am5.Tooltip.new(branchRoot, { labelText: tip })
        }));
        s.columns.template.setAll({
            cornerRadiusTL: 5, cornerRadiusTR: 5, width: am5.percent(80),
            fillGradient: am5.LinearGradient.new(branchRoot, {
                stops: [{ color: am5.color(c1) }, { color: am5.color(c2) }], rotation: 90
            })
        });
        return s;
    }
    const revenueSeries = addBranchSeries("Total Revenue", "total_revenue", C.blueLight, C.blue,
        "{categoryX}\nRevenue: ${valueY}\nEmployees: {employees_count}");
    const profitSeries = addBranchSeries("Net Profit", "total_profit", C.tealLight, C.teal,
        "{categoryX}\nProfit: ${valueY}\nShare of total profit: {profit_share}%");

    const branchLegend = branchChart.children.push(am5.Legend.new(branchRoot, {
        centerX: am5.p50, x: am5.p50
    }));
    branchLegend.data.setAll(branchChart.series.values);

    async function updateBranchChart() {
        const data = await getJSON("/api/branch-sales");
        branchX.data.setAll(data);
        revenueSeries.data.setAll(data);
        profitSeries.data.setAll(data);
    }

    // ------------------------------------------- Chart 2: monthly sales trend
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthRoot = makeRoot("monthlyChart");
    const monthChart = monthRoot.container.children.push(am5xy.XYChart.new(monthRoot, {
        panX: false, panY: false, wheelX: "none", wheelY: "none", layout: monthRoot.verticalLayout
    }));
    monthChart.set("cursor", am5xy.XYCursor.new(monthRoot, { behavior: "none" }));
    const monthX = monthChart.xAxes.push(am5xy.CategoryAxis.new(monthRoot, {
        categoryField: "month",
        renderer: am5xy.AxisRendererX.new(monthRoot, { minGridDistance: 30 })
    }));
    const monthY = monthChart.yAxes.push(am5xy.ValueAxis.new(monthRoot, {
        min: 0, renderer: am5xy.AxisRendererY.new(monthRoot, {})
    }));
    monthX.children.push(axisTitle(monthRoot, "Month"));

    const monthYTitle = axisTitle(monthRoot, "Sales Volume ($)", -90);
    monthYTitle.set("paddingBottom", 12);
    monthY.children.unshift(monthYTitle);

    monthX.data.setAll(MONTHS.map(m => ({ month: m })));

    function addLine(name, field, color) {
        const s = monthChart.series.push(am5xy.SmoothedXLineSeries.new(monthRoot, {
            name: name, xAxis: monthX, yAxis: monthY,
            valueYField: field, categoryXField: "month",
            stroke: am5.color(color), fill: am5.color(color),
            tooltip: am5.Tooltip.new(monthRoot, { labelText: "{name}\n{categoryX}: ${valueY}" })
        }));
        s.strokes.template.set("strokeWidth", 3);
        s.bullets.push(() => am5.Bullet.new(monthRoot, {
            sprite: am5.Circle.new(monthRoot, { radius: 4, fill: am5.color(color), stroke: am5.color(0xffffff), strokeWidth: 1 })
        }));
        return s;
    }
    const line2025 = addLine("2025 (previous year)", "y2025", C.orange);
    const line2026 = addLine("2026 (current year)", "y2026", C.green);

    const monthLegend = monthChart.children.push(am5.Legend.new(monthRoot, { centerX: am5.p50, x: am5.p50 }));
    monthLegend.data.setAll(monthChart.series.values);

    async function updateMonthlyChart() {
        // The year radio buttons are ignored here because this chart compares both years.
        const rows = await getJSON("/api/monthly-trends", false);
        const byMonth = {};
        MONTHS.forEach(m => { byMonth[m] = { month: m }; });
        rows.forEach(r => { byMonth[r.month_name]["y" + r.year] = r.revenue; });
        const data = MONTHS.map(m => byMonth[m]);
        line2025.data.setAll(data);
        line2026.data.setAll(data);
    }

    // ------------------------------------------- Chart 3: category donut
    const catRoot = makeRoot("categoryChart");
    const catChart = catRoot.container.children.push(am5percent.PieChart.new(catRoot, {
        layout: catRoot.horizontalLayout, innerRadius: am5.percent(58)
    }));
    const catSeries = catChart.series.push(am5percent.PieSeries.new(catRoot, {
        valueField: "total_revenue", categoryField: "category"
    }));
    catSeries.get("colors").set("colors", [
        am5.color(C.blue), am5.color(C.orange), am5.color(C.teal), am5.color(C.purple)
    ]);
    catSeries.slices.template.set("tooltipText",
        "{category}: ${value} ({valuePercentTotal.formatNumber('0.0')}%)");
    catSeries.labels.template.set("forceHidden", true);
    catSeries.ticks.template.set("forceHidden", true);

    const catCenter = catChart.seriesContainer.children.push(am5.Label.new(catRoot, {
        text: "", textAlign: "center", centerX: am5.p50, centerY: am5.p50, fontSize: 20, fontWeight: "600"
    }));
    const catLegend = catChart.children.push(am5.Legend.new(catRoot, {
        centerY: am5.p50, y: am5.p50, layout: catRoot.verticalLayout, width: 210
    }));
    catLegend.labels.template.set("text", "{category}: {valuePercentTotal.formatNumber('0.0')}%");
    catLegend.valueLabels.template.set("forceHidden", true);

    async function updateCategoryChart() {
        const data = await getJSON("/api/category-share");
        catSeries.data.setAll(data);
        catLegend.data.setAll(catSeries.dataItems);
        const total = data.reduce((sum, d) => sum + d.total_revenue, 0);
        catCenter.set("text", data.length ? "Total\n" + money(total) : "No data");
    }

    // ------------------------------------------- Chart 5: top products (horizontal bars)
    const prodRoot = makeRoot("productsChart");
    const prodChart = prodRoot.container.children.push(am5xy.XYChart.new(prodRoot, {
        panX: false, panY: false, wheelX: "none", wheelY: "none", layout: prodRoot.verticalLayout
    }));
    const prodY = prodChart.yAxes.push(am5xy.CategoryAxis.new(prodRoot, {
        categoryField: "product_name",
        renderer: am5xy.AxisRendererY.new(prodRoot, { inversed: true, minGridDistance: 20 })
    }));
    const prodX = prodChart.xAxes.push(am5xy.ValueAxis.new(prodRoot, {
        min: 0, renderer: am5xy.AxisRendererX.new(prodRoot, {})
    }));
    prodX.children.push(axisTitle(prodRoot, "Quantity Sold (units)"));
    const prodSeries = prodChart.series.push(am5xy.ColumnSeries.new(prodRoot, {
        name: "Quantity Sold", xAxis: prodX, yAxis: prodY,
        valueXField: "total_qty", categoryYField: "product_name",
        fill: am5.color(C.blue)
    }));
    prodSeries.columns.template.setAll({
        tooltipText: "{categoryY}: {valueX} units (Profit: ${total_profit})",
        cornerRadiusTR: 5, cornerRadiusBR: 5
    });
    prodSeries.columns.template.states.create("hover", { fillOpacity: 0.8 });

    async function updateProductsChart() {
        const data = await getJSON("/api/top-products");
        prodY.data.setAll(data);
        prodSeries.data.setAll(data);
    }

    // ------------------------------------------- Chart 4: scatter (created on first use)
    let scatter = null;

    function createScatter() {
        const root = makeRoot("scatterChart");
        const chart = root.container.children.push(am5xy.XYChart.new(root, {
            panX: true, panY: true, wheelX: "panX", wheelY: "zoomX",
            layout: root.verticalLayout
        }));
        const x = chart.xAxes.push(am5xy.ValueAxis.new(root, {
            min: 0, extraMax: 0.1, renderer: am5xy.AxisRendererX.new(root, {})
        }));
        const y = chart.yAxes.push(am5xy.ValueAxis.new(root, {
            min: 0, extraMax: 0.1, renderer: am5xy.AxisRendererY.new(root, {})
        }));
        x.children.push(axisTitle(root, "Quantity Sold"));
        y.children.unshift(axisTitle(root, "Total Revenue ($)", -90));

        const tiers = [
            { key: "low",  name: "Low price (under $300)",  color: C.pink },
            { key: "mid",  name: "Mid price ($300-$900)",   color: C.violet },
            { key: "high", name: "High price (over $900)",  color: C.purple }
        ];
        const series = tiers.map(t => {
            const s = chart.series.push(am5xy.LineSeries.new(root, {
                name: t.name, xAxis: x, yAxis: y, valueXField: "qty", valueYField: "revenue",
                stroke: am5.color(t.color), fill: am5.color(t.color)
            }));
            s.strokes.template.set("strokeOpacity", 0);
            s.bullets.push(() => am5.Bullet.new(root, {
                sprite: am5.Circle.new(root, {
                    radius: 9, fill: am5.color(t.color), fillOpacity: 0.8,
                    stroke: am5.color(0xffffff), strokeWidth: 1.5,
                    tooltipText: "{product_name} ({branch_name})\nQuantity: {valueX}\nRevenue: ${valueY}\nProfit: ${profit}"
                })
            }));
            return { tier: t.key, series: s };
        });

        const legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
        legend.data.setAll(chart.series.values);
        return { series };
    }

    async function updateScatter() {
        if (!document.getElementById("productAnalysis").checked) return;
        if (!scatter) scatter = createScatter();
        const data = await getJSON("/api/product-scatter");
        scatter.series.forEach(s => s.series.data.setAll(data.filter(d => d.tier === s.tier)));
    }

    // ------------------------------------------- Chart 6: World Map
    const mapRoot = makeRoot("worldMapChart");
    const mapChart = mapRoot.container.children.push(am5map.MapChart.new(mapRoot, {
        panX: "translateX",
        panY: "translateY",
        projection: am5map.geoMercator()
    }));

    const polygonSeries = mapChart.series.push(am5map.MapPolygonSeries.new(mapRoot, {
        geoJSON: am5geodata_worldLow,
        exclude: ["AQ"],
        valueField: "total_revenue",
        calculateAggregates: true
    }));

    polygonSeries.mapPolygons.template.setAll({
        tooltipText: "{name}",
        interactive: true,
        fill: am5.color(0xd8e1e8),
        stroke: am5.color(0xffffff),
        strokeWidth: 0.8
    });

    polygonSeries.mapPolygons.template.adapters.add("fill", function (fill, target) {
        const ctx = target.dataItem && target.dataItem.dataContext;
        if (ctx && ctx.branch_name) {
            return am5.color(C.blue);
        }
        return fill;
    });

    polygonSeries.mapPolygons.template.adapters.add("tooltipText", function (text, target) {
        const ctx = target.dataItem && target.dataItem.dataContext;
        if (ctx && ctx.branch_name) {
            return "{branch_name} ({name})\nRevenue: ${total_revenue}\nClick for details";
        }
        return "{name}";
    });

    polygonSeries.mapPolygons.template.states.create("hover", {
        fill: am5.color(C.orange)
    });

    polygonSeries.mapPolygons.template.events.on("click", function (ev) {
        const ctx = ev.target.dataItem && ev.target.dataItem.dataContext;
        if (!ctx || !ctx.branch_name) return;

        const box = document.getElementById("branchDetailsBox");
        box.innerHTML = `
            <h4>${ctx.branch_name} (${ctx.country})</h4>
            <p><strong>Employees:</strong> ${ctx.employees_count}</p>
            <p><strong>Total Revenue:</strong> ${money(ctx.total_revenue)}</p>
            <p><strong>Net Profit:</strong> ${money(ctx.total_profit)}</p>
            <button type="button" id="filterThisBranchBtn">Filter Dashboard by This Branch</button>
        `;

        document.getElementById("filterThisBranchBtn").addEventListener("click", () => {
            document.getElementById("branchFilter").value = ctx.branch_id;
            refreshAll();
        });
    });

    async function updateMap() {
        const data = await getJSON("/api/branch-map");
        polygonSeries.data.setAll(data);
    }

    // ------------------------------------------- wiring
    async function refreshAll() {
        try {
            await Promise.all([
                updateKPIs(), updateBranchChart(), updateMonthlyChart(),
                updateCategoryChart(), updateProductsChart(), updateScatter(), updateMap()
            ]);
        } catch (err) {
            console.error(err);
            alert("Could not load data. Did you run 'python init_db.py' first?");
        }
    }

    document.querySelectorAll(".filter-input").forEach(el =>
        el.addEventListener("change", refreshAll));

    document.getElementById("productAnalysis").addEventListener("change", e => {
        document.getElementById("scatterCard").hidden = !e.target.checked;
        updateScatter();
    });

    fetch("/api/branches")
        .then(r => r.json())
        .then(list => {
            const select = document.getElementById("branchFilter");
            list.forEach(b => {
                const opt = document.createElement("option");
                opt.value = b.branch_id;
                opt.textContent = b.branch_name;
                select.appendChild(opt);
            });
        })
        .catch(console.error)
        .finally(refreshAll);

    // ------------------------------------------- Dark / Light Mode toggle
    const themeBtn = document.getElementById("themeToggle");

    function applyTheme(isDark) {
        document.body.classList.toggle("dark", isDark);
        themeBtn.textContent = isDark ? "Light Mode" : "Dark Mode";
        localStorage.setItem("dashboardTheme", isDark ? "dark" : "light");

        const textColor = am5.color(isDark ? 0xe6edf3 : 0x1d2b3a);
        const gridColor = am5.color(isDark ? 0x334155 : 0xe3e8ee);

        allRoots.forEach(root => {
            root.interfaceColors.set("text", textColor);
            root.interfaceColors.set("grid", gridColor);
        });
        catCenter.set("fill", textColor);
    }

    themeBtn.addEventListener("click", () => {
        applyTheme(!document.body.classList.contains("dark"));
    });

    if (localStorage.getItem("dashboardTheme") === "dark") {
        applyTheme(true);
    }
});