"""
Flask backend for the Global Sales & Performance Dashboard.

Start with:  python app.py
"""
import os
import sqlite3

from flask import Flask, jsonify, render_template, request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "company.db")

app = Flask(__name__)

# All queries share the same joins so every filter works everywhere.
FROM_CLAUSE = """
    FROM sales s
    JOIN branches b ON s.branch_id  = b.branch_id
    JOIN products p ON s.product_id = p.product_id
"""


def query_db(sql, params=()):
    """Run a SELECT and return a list of dicts."""
    if not os.path.exists(DB_PATH):
        raise FileNotFoundError("company.db not found. Run 'python init_db.py' first.")
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in con.execute(sql, params).fetchall()]
    finally:
        con.close()


def build_where(use_year=True):
    """
    Build a WHERE clause from the dashboard filters in the URL:
      ?branch=<id|all>&year=<2025|2026|all>&categories=<A,B,C>
    Values are always passed as SQL parameters (no string formatting of user input).
    """
    clauses, params = [], []

    branch = request.args.get("branch", "all")
    if branch.isdigit():
        clauses.append("s.branch_id = ?")
        params.append(int(branch))

    if use_year:
        year = request.args.get("year", "all")
        if year in ("2025", "2026"):
            clauses.append("s.year = ?")
            params.append(int(year))

    categories = request.args.get("categories")
    if categories is not None:  # present but empty => nothing selected
        cat_list = [c for c in categories.split(",") if c]
        if cat_list:
            clauses.append("p.category IN (%s)" % ",".join("?" * len(cat_list)))
            params.extend(cat_list)
        else:
            clauses.append("1 = 0")

    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    return where, params


def price_tier(unit_price):
    if unit_price < 300:
        return "low"
    if unit_price <= 900:
        return "mid"
    return "high"


# ---------------------------------------------------------------- pages
@app.route("/")
def index():
    return render_template("index.html")


# ----------------------------------------------------------------- API
@app.route("/api/branches")
def branches():
    return jsonify(query_db(
        "SELECT branch_id, branch_name, country, employees_count FROM branches ORDER BY branch_name"))


@app.route("/api/kpis")
def kpis():
    where, params = build_where()
    totals = query_db(f"""
        SELECT ROUND(COALESCE(SUM(s.revenue), 0), 2)  AS total_revenue,
               ROUND(COALESCE(SUM(s.profit), 0), 2)   AS total_profit,
               COUNT(DISTINCT s.branch_id)            AS active_branches
        {FROM_CLAUSE} {where}""", params)[0]

    top = query_db(f"""
        SELECT b.branch_name, SUM(s.profit) AS profit
        {FROM_CLAUSE} {where}
        GROUP BY b.branch_id ORDER BY profit DESC LIMIT 1""", params)

    revenue = totals["total_revenue"]
    totals["profit_margin"] = round(totals["total_profit"] / revenue * 100, 1) if revenue else 0
    totals["top_branch"] = top[0]["branch_name"] if top else "-"
    return jsonify(totals)


@app.route("/api/branch-sales")
def branch_sales():
    """Chart 1: revenue and profit per branch (+ share of total profit)."""
    where, params = build_where()
    rows = query_db(f"""
        SELECT b.branch_name, b.employees_count,
               ROUND(SUM(s.revenue), 2) AS total_revenue,
               ROUND(SUM(s.profit), 2)  AS total_profit
        {FROM_CLAUSE} {where}
        GROUP BY b.branch_id ORDER BY total_revenue DESC""", params)

    grand_profit = sum(r["total_profit"] for r in rows)
    for r in rows:
        r["profit_share"] = round(r["total_profit"] / grand_profit * 100, 1) if grand_profit else 0
    return jsonify(rows)


@app.route("/api/monthly-trends")
def monthly_trends():
    """Chart 2: monthly revenue, both years side by side (year filter ignored on purpose)."""
    where, params = build_where(use_year=False)
    return jsonify(query_db(f"""
        SELECT s.year, s.month_num, s.month_name, ROUND(SUM(s.revenue), 2) AS revenue
        {FROM_CLAUSE} {where}
        GROUP BY s.year, s.month_num, s.month_name
        ORDER BY s.year, s.month_num""", params))


@app.route("/api/category-share")
def category_share():
    """Chart 3: revenue per product category."""
    where, params = build_where()
    return jsonify(query_db(f"""
        SELECT p.category, ROUND(SUM(s.revenue), 2) AS total_revenue
        {FROM_CLAUSE} {where}
        GROUP BY p.category ORDER BY p.category""", params))


@app.route("/api/top-products")
def top_products():
    """Chart 5: best-selling products by quantity."""
    where, params = build_where()
    return jsonify(query_db(f"""
        SELECT p.product_name, SUM(s.quantity_sold) AS total_qty,
               ROUND(SUM(s.profit), 2) AS total_profit
        {FROM_CLAUSE} {where}
        GROUP BY p.product_id ORDER BY total_qty DESC""", params))


@app.route("/api/product-scatter")
def product_scatter():
    """Chart 4: quantity vs revenue, one point per product per branch."""
    where, params = build_where()
    rows = query_db(f"""
        SELECT p.product_name, b.branch_name, p.unit_price,
               SUM(s.quantity_sold)     AS qty,
               ROUND(SUM(s.revenue), 2) AS revenue,
               ROUND(SUM(s.profit), 2)  AS profit
        {FROM_CLAUSE} {where}
        GROUP BY b.branch_id, p.product_id""", params)
    for r in rows:
        r["tier"] = price_tier(r["unit_price"])
    return jsonify(rows)

COUNTRY_CODES = {
    "Egypt": "EG",
    "UAE": "AE",
    "UK": "GB",
    "USA": "US",
    "Japan": "JP",
}


@app.route("/api/branch-map")
def branch_map():
    """World map: branch details and filtered sales per country."""
    where, params = build_where()
    rows = query_db(f"""
        SELECT b.branch_id, b.branch_name, b.country, b.employees_count,
               ROUND(COALESCE(SUM(s.revenue), 0), 2) AS total_revenue,
               ROUND(COALESCE(SUM(s.profit), 0), 2)  AS total_profit
        FROM branches b
        LEFT JOIN sales s ON b.branch_id = s.branch_id
        LEFT JOIN products p ON s.product_id = p.product_id
        {where}
        GROUP BY b.branch_id""", params)

    for r in rows:
        r["id"] = COUNTRY_CODES.get(r["country"], "")
    return jsonify(rows)
if __name__ == "__main__":
    app.run(debug=True)
