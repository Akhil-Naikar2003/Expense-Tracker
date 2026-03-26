from flask import Flask, render_template, request, jsonify, redirect, url_for
import sqlite3
import os
from datetime import datetime, date
import calendar
import json

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), 'expenses.db')

CATEGORIES = [
    {"name": "Food & Dining", "icon": "🍔", "color": "#FF6B6B"},
    {"name": "Transportation", "icon": "🚗", "color": "#4ECDC4"},
    {"name": "Shopping", "icon": "🛍️", "color": "#45B7D1"},
    {"name": "Entertainment", "icon": "🎮", "color": "#96CEB4"},
    {"name": "Healthcare", "icon": "💊", "color": "#FFEAA7"},
    {"name": "Housing", "icon": "🏠", "color": "#DDA0DD"},
    {"name": "Education", "icon": "📚", "color": "#98D8C8"},
    {"name": "Travel", "icon": "✈️", "color": "#F7DC6F"},
    {"name": "Utilities", "icon": "💡", "color": "#82E0AA"},
    {"name": "Subscriptions", "icon": "📱", "color": "#AED6F1"},
    {"name": "Fitness", "icon": "💪", "color": "#F1948A"},
    {"name": "Savings", "icon": "💰", "color": "#A9DFBF"},
    {"name": "Investments", "icon": "📈", "color": "#FAD7A0"},
    {"name": "Groceries", "icon": "🛒", "color": "#D2B4DE"},
    {"name": "Income", "icon": "💵", "color": "#58D68D"},
    {"name": "Other", "icon": "📦", "color": "#BDC3C7"},
]

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            amount REAL NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('expense','income')),
            category TEXT NOT NULL,
            date TEXT NOT NULL,
            note TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    ''')
    c.execute('''
        CREATE TABLE IF NOT EXISTS budgets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL UNIQUE,
            monthly_limit REAL NOT NULL,
            month TEXT NOT NULL
        )
    ''')
    conn.commit()
    conn.close()

# ── Routes ────────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return render_template('index.html', categories=CATEGORIES)

# ── Transactions ──────────────────────────────────────────────────────────────

@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    conn = get_db()
    c = conn.cursor()

    month  = request.args.get('month')   # YYYY-MM
    year   = request.args.get('year')    # YYYY
    cat    = request.args.get('category')
    type_  = request.args.get('type')
    search = request.args.get('search')
    limit  = request.args.get('limit', 50, type=int)
    offset = request.args.get('offset', 0, type=int)

    query  = "SELECT * FROM transactions WHERE 1=1"
    params = []

    if month:
        query += " AND strftime('%Y-%m', date) = ?"
        params.append(month)
    if year:
        query += " AND strftime('%Y', date) = ?"
        params.append(year)
    if cat:
        query += " AND category = ?"
        params.append(cat)
    if type_:
        query += " AND type = ?"
        params.append(type_)
    if search:
        query += " AND (title LIKE ? OR note LIKE ?)"
        params += [f'%{search}%', f'%{search}%']

    # count
    count_row = c.execute(f"SELECT COUNT(*) FROM ({query})", params).fetchone()
    total = count_row[0]

    query += " ORDER BY date DESC, created_at DESC LIMIT ? OFFSET ?"
    params += [limit, offset]

    rows = c.execute(query, params).fetchall()
    conn.close()
    return jsonify({"total": total, "transactions": [dict(r) for r in rows]})


@app.route('/api/transactions', methods=['POST'])
def add_transaction():
    data = request.json
    required = ['title', 'amount', 'type', 'category', 'date']
    for f in required:
        if not data.get(f):
            return jsonify({"error": f"'{f}' is required"}), 400
    try:
        amount = float(data['amount'])
        if amount <= 0:
            raise ValueError
    except ValueError:
        return jsonify({"error": "Amount must be a positive number"}), 400

    conn = get_db()
    c = conn.cursor()
    c.execute(
        "INSERT INTO transactions (title, amount, type, category, date, note) VALUES (?,?,?,?,?,?)",
        (data['title'], amount, data['type'], data['category'], data['date'], data.get('note',''))
    )
    new_id = c.lastrowid
    conn.commit()
    row = c.execute("SELECT * FROM transactions WHERE id=?", (new_id,)).fetchone()
    conn.close()
    return jsonify(dict(row)), 201


@app.route('/api/transactions/<int:tid>', methods=['PUT'])
def update_transaction(tid):
    data = request.json
    conn = get_db()
    c = conn.cursor()
    existing = c.execute("SELECT * FROM transactions WHERE id=?", (tid,)).fetchone()
    if not existing:
        conn.close()
        return jsonify({"error": "Not found"}), 404

    fields = ['title','amount','type','category','date','note']
    updates = {f: data.get(f, existing[f]) for f in fields}
    c.execute(
        "UPDATE transactions SET title=?, amount=?, type=?, category=?, date=?, note=? WHERE id=?",
        (*updates.values(), tid)
    )
    conn.commit()
    row = c.execute("SELECT * FROM transactions WHERE id=?", (tid,)).fetchone()
    conn.close()
    return jsonify(dict(row))


@app.route('/api/transactions/<int:tid>', methods=['DELETE'])
def delete_transaction(tid):
    conn = get_db()
    c = conn.cursor()
    existing = c.execute("SELECT id FROM transactions WHERE id=?", (tid,)).fetchone()
    if not existing:
        conn.close()
        return jsonify({"error": "Not found"}), 404
    c.execute("DELETE FROM transactions WHERE id=?", (tid,))
    conn.commit()
    conn.close()
    return jsonify({"message": "Deleted"})

# ── Summary / Stats ───────────────────────────────────────────────────────────

@app.route('/api/summary', methods=['GET'])
def get_summary():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    conn = get_db()
    c = conn.cursor()

    # totals this month
    row = c.execute("""
        SELECT
            SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) as total_income,
            SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as total_expense,
            COUNT(*) as total_count
        FROM transactions
        WHERE strftime('%Y-%m', date) = ?
    """, (month,)).fetchone()

    # by category (expenses only)
    cats = c.execute("""
        SELECT category,
               SUM(amount) as total,
               COUNT(*) as count
        FROM transactions
        WHERE type='expense' AND strftime('%Y-%m', date) = ?
        GROUP BY category
        ORDER BY total DESC
    """, (month,)).fetchall()

    # daily totals for chart
    daily = c.execute("""
        SELECT date,
               SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) as income,
               SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as expense
        FROM transactions
        WHERE strftime('%Y-%m', date) = ?
        GROUP BY date
        ORDER BY date
    """, (month,)).fetchall()

    # last 6 months trend
    trend = c.execute("""
        SELECT strftime('%Y-%m', date) as m,
               SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) as income,
               SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as expense
        FROM transactions
        GROUP BY m
        ORDER BY m DESC
        LIMIT 6
    """).fetchall()

    # all-time stats
    alltime = c.execute("""
        SELECT
            SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) as total_income,
            SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as total_expense,
            COUNT(*) as total_count,
            MIN(date) as first_date
        FROM transactions
    """).fetchone()

    conn.close()

    cat_list = [dict(r) for r in cats]
    # attach icon/color from CATEGORIES
    cat_map = {c['name']: c for c in CATEGORIES}
    for cat in cat_list:
        meta = cat_map.get(cat['category'], {})
        cat['icon']  = meta.get('icon', '📦')
        cat['color'] = meta.get('color', '#BDC3C7')

    return jsonify({
        "month": month,
        "total_income":  round(row['total_income']  or 0, 2),
        "total_expense": round(row['total_expense'] or 0, 2),
        "total_count":   row['total_count'] or 0,
        "balance":       round((row['total_income'] or 0) - (row['total_expense'] or 0), 2),
        "by_category":   cat_list,
        "daily":         [dict(r) for r in daily],
        "trend":         [dict(r) for r in reversed(trend)],
        "alltime": {
            "income":     round(alltime['total_income']  or 0, 2),
            "expense":    round(alltime['total_expense'] or 0, 2),
            "count":      alltime['total_count'] or 0,
            "first_date": alltime['first_date'],
        }
    })


@app.route('/api/calendar/<int:year>/<int:month>', methods=['GET'])
def get_calendar(year, month):
    month_str = f"{year:04d}-{month:02d}"
    conn = get_db()
    c = conn.cursor()
    rows = c.execute("""
        SELECT date,
               SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) as income,
               SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as expense,
               COUNT(*) as count
        FROM transactions
        WHERE strftime('%Y-%m', date) = ?
        GROUP BY date
    """, (month_str,)).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/categories', methods=['GET'])
def get_categories():
    return jsonify(CATEGORIES)


# ── Budgets ───────────────────────────────────────────────────────────────────

@app.route('/api/budgets', methods=['GET'])
def get_budgets():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    conn = get_db()
    c = conn.cursor()
    budgets = c.execute("SELECT * FROM budgets WHERE month=?", (month,)).fetchall()
    # spent per category this month
    spent = c.execute("""
        SELECT category, SUM(amount) as spent
        FROM transactions
        WHERE type='expense' AND strftime('%Y-%m', date) = ?
        GROUP BY category
    """, (month,)).fetchall()
    conn.close()

    spent_map = {r['category']: r['spent'] for r in spent}
    result = []
    for b in budgets:
        bd = dict(b)
        bd['spent'] = round(spent_map.get(b['category'], 0), 2)
        bd['remaining'] = round(b['monthly_limit'] - bd['spent'], 2)
        bd['pct'] = round((bd['spent'] / b['monthly_limit']) * 100, 1) if b['monthly_limit'] > 0 else 0
        result.append(bd)
    return jsonify(result)


@app.route('/api/budgets', methods=['POST'])
def set_budget():
    data = request.json
    month = data.get('month', datetime.now().strftime('%Y-%m'))
    conn = get_db()
    c = conn.cursor()
    c.execute("""
        INSERT INTO budgets (category, monthly_limit, month)
        VALUES (?,?,?)
        ON CONFLICT(category) DO UPDATE SET monthly_limit=excluded.monthly_limit, month=excluded.month
    """, (data['category'], float(data['limit']), month))
    conn.commit()
    conn.close()
    return jsonify({"message": "Budget set"})


@app.route('/api/budgets/<int:bid>', methods=['DELETE'])
def delete_budget(bid):
    conn = get_db()
    c = conn.cursor()
    c.execute("DELETE FROM budgets WHERE id=?", (bid,))
    conn.commit()
    conn.close()
    return jsonify({"message": "Deleted"})


if __name__ == '__main__':
    init_db()
    app.run(debug=True, port=5000)