# ExpenseIQ — Smart Expense Tracker

A full-featured expense tracking application built with Flask + SQLite + vanilla JS.

## Features

- **Dashboard** — Income / Expense / Balance stats, daily cash-flow bar chart, category donut chart, recent transactions
- **Transactions** — Full CRUD, search, filter by category/type, pagination
- **Calendar** — Monthly calendar showing daily income/expense; click any day for details
- **Budgets** — Set per-category monthly budgets with progress bars and over-budget alerts
- **Analytics** — All-time stats, 6-month trend chart, income vs expense, per-category breakdown
- **16 pre-loaded categories** — Food, Transport, Shopping, Entertainment, Healthcare, Housing, Education, Travel, Utilities, Subscriptions, Fitness, Savings, Investments, Groceries, Income, Other
- **SQLite** — Zero-configuration, file-based database (expenses.db auto-created on first run)

## Setup

```bash
# 1. Navigate into the folder
cd expense_tracker

# 2. (Optional) create a virtual environment
python3 -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Run
python app.py
```

Then open **http://localhost:5000** in your browser.

## Project Structure

```
expense_tracker/
├── app.py                  ← Flask app + all API routes + DB init
├── expenses.db             ← SQLite DB (auto-created)
├── requirements.txt
├── templates/
│   └── index.html          ← Single-page app shell
└── static/
    ├── css/style.css
    └── js/app.js
```

## API Endpoints

| Method | URL | Description |
|--------|-----|-------------|
| GET    | /api/transactions | List (filter: month, category, type, search, limit, offset) |
| POST   | /api/transactions | Add new |
| PUT    | /api/transactions/:id | Update |
| DELETE | /api/transactions/:id | Delete |
| GET    | /api/summary?month=YYYY-MM | Stats, charts data |
| GET    | /api/calendar/:year/:month | Per-day totals |
| GET    | /api/budgets?month=YYYY-MM | List budgets with spent |
| POST   | /api/budgets | Set/update budget |
| DELETE | /api/budgets/:id | Remove budget |
| GET    | /api/categories | Category list |