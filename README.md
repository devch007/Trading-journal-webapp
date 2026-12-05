# TradeX

A trading journal that actually helps you improve.

Most journals just store trades. TradeX is built to show you **what you're doing wrong** and help you fix it.

---

## Why I built this

I realized most traders don’t fail because of strategy —  
they fail because of **execution, discipline, and lack of feedback**.

There was no clean, fast tool that focused on that.

So I built TradeX.

---

## What it does

- Log trades with structured data  
- Track performance (PnL, win rate, RR)  
- Identify patterns in wins and losses  
- Keep you accountable to your own rules  

Simple idea:  
> If you can measure it properly, you can improve it.

---

## Core Features

- 📊 Trade journaling (clean + fast input)
- 🟠 Futures journal (ES / NQ / MES / MNQ / CL / GC …): tick-accurate P&L, R-multiples, daily plan & review, and edge intelligence (session, setup, hour, day-of-week, R distribution, mistake tax)
- 📈 Performance analytics
- 🧠 Psychology tracking (discipline, mistakes)
- ⚡ Minimal UI (no clutter, just focus)

---

## Tech Stack

- TypeScript  
- React  
- Node.js  
- MongoDB  
- Tailwind  

---

## Running locally

```bash
npm install
npm run dev
```

### Database setup (Supabase)

The Futures journal uses two tables, `futures_trades` and `futures_daily_journal`.
Run `supabase/migrations/20261205_futures_journal.sql` once in the Supabase SQL editor
(it creates the tables, indexes, row-level-security policies and realtime publication).

```bash
npm run dev
