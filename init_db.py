"""
Creates and fills the SQLite database (company.db).

Run once before starting the app:
    python init_db.py

Running it again resets the database to the same sample data
(random.seed keeps the numbers identical every time).
"""
import os
import random
import sqlite3

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "company.db")

BRANCHES = [
    # (branch_name, country, employees_count)
    ("Cairo Branch", "Egypt", 45),
    ("Dubai Branch", "UAE", 60),
    ("London Branch", "UK", 55),
    ("New York Branch", "USA", 75),
    ("Tokyo Branch", "Japan", 65),
]

PRODUCTS = [
    # (product_name, category, unit_price, unit_cost)
    ("Smartphones", "Electronics", 800, 500),
    ("Laptops", "Electronics", 1400, 950),
    ("Smartwatches", "Accessories", 250, 120),
    ("Wireless Chargers", "Accessories", 60, 20),
    ("Smart TVs", "Home Appliances", 1100, 750),
    ("Robot Vacuums", "Home Appliances", 450, 280),
]

MONTHS = [(1, "Jan"), (2, "Feb"), (3, "Mar"), (4, "Apr"), (5, "May"), (6, "Jun"),
          (7, "Jul"), (8, "Aug"), (9, "Sep"), (10, "Oct"), (11, "Nov"), (12, "Dec")]

BRANCH_MULTIPLIER = {1: 0.9, 2: 1.2, 3: 1.1, 4: 1.5, 5: 1.3}
YEAR_GROWTH = {2025: 1.0, 2026: 1.18}


def create_tables(cur):
    cur.executescript("""
        DROP TABLE IF EXISTS sales;
        DROP TABLE IF EXISTS products;
        DROP TABLE IF EXISTS branches;

        CREATE TABLE branches (
            branch_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            branch_name     TEXT NOT NULL,
            country         TEXT NOT NULL,
            employees_count INTEGER NOT NULL
        );

        CREATE TABLE products (
            product_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            product_name TEXT NOT NULL,
            category     TEXT NOT NULL,
            unit_price   REAL NOT NULL,
            unit_cost    REAL NOT NULL
        );

        CREATE TABLE sales (
            sale_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            branch_id     INTEGER NOT NULL,
            product_id    INTEGER NOT NULL,
            year          INTEGER NOT NULL,
            month_num     INTEGER NOT NULL,
            month_name    TEXT NOT NULL,
            quantity_sold INTEGER NOT NULL,
            revenue       REAL NOT NULL,
            profit        REAL NOT NULL,
            FOREIGN KEY (branch_id)  REFERENCES branches (branch_id),
            FOREIGN KEY (product_id) REFERENCES products (product_id)
        );

        CREATE INDEX idx_sales_branch  ON sales (branch_id);
        CREATE INDEX idx_sales_product ON sales (product_id);
        CREATE INDEX idx_sales_year    ON sales (year);
    """)


def generate_sales():
    random.seed(42)
    records = []
    for year in (2025, 2026):
        for branch_id in range(1, len(BRANCHES) + 1):
            for month_num, month_name in MONTHS:
                seasonal = 1.35 if month_num in (11, 12) else 1.0
                for product_id, (_, _, price, cost) in enumerate(PRODUCTS, start=1):
                    base_qty = random.randint(15, 55)
                    qty = int(base_qty * BRANCH_MULTIPLIER[branch_id] * YEAR_GROWTH[year] * seasonal)
                    records.append((
                        branch_id, product_id, year, month_num, month_name,
                        qty, round(qty * price, 2), round(qty * (price - cost), 2),
                    ))
    return records


def main():
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()
    create_tables(cur)

    cur.executemany(
        "INSERT INTO branches (branch_name, country, employees_count) VALUES (?, ?, ?)",
        BRANCHES)
    cur.executemany(
        "INSERT INTO products (product_name, category, unit_price, unit_cost) VALUES (?, ?, ?, ?)",
        PRODUCTS)
    cur.executemany(
        """INSERT INTO sales (branch_id, product_id, year, month_num, month_name,
                              quantity_sold, revenue, profit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        generate_sales())

    con.commit()
    con.close()
    print(f"Database created and filled: {DB_PATH}")


if __name__ == "__main__":
    main()
