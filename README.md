# Ledger — Minimalistic Bill Vault, Splitter & Spend Analysis PWA

A clean, minimalistic Progressive Web App (PWA) for uploading and storing bills, splitting expenses (Splitwise-style), and analyzing your spend.

## Features
- **Bill & Receipt Vault**: Upload receipt images or PDFs, store them securely in Supabase Storage (or locally in Demo Mode), and view them anytime.
- **AI Receipt Parsing + Manual Entry**: Automatically extracts title, merchant, amount, currency, date, and category from uploaded receipts via Gemini (`parse-receipt` Supabase Edge Function or browser API key fallback), with seamless manual entry when there's no receipt.
- **Splitwise-style Splitting**: Create groups, add friends, split bills equally, by exact amounts, or by percentages, view simplified "who owes whom" balances, and settle up in one click.
- **Spend Analysis**: Track your personal share vs. total group spend, monthly spend trends, and category breakdowns.
- **Installable PWA**: Works offline for cached views and installs cleanly on iOS, Android, and desktop.

## Quick Start (Local Demo Mode)
```bash
npm install
npm run dev
```
Without `.env` configured, Ledger runs in **Local Demo Mode** with sample data stored in your browser.

## Connect Supabase Cloud Backend
1. Create a free project at [supabase.com](https://supabase.com).
2. Run [supabase/schema.sql](supabase/schema.sql) in the Supabase SQL Editor (creates tables, RLS policies, and the `receipts` storage bucket).
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. (Optional) Deploy the AI receipt parser Edge Function:
   ```bash
   supabase functions deploy parse-receipt
   supabase secrets set GEMINI_API_KEY=your_gemini_api_key
   ```
   Alternatively, paste a Gemini API key in **Settings** inside the app.
