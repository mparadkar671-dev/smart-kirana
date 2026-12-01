-- ==============================================================================
-- 🏦 SMART KIRANA: LOAN SYSTEM & LOAN-FUNDED INVENTORY SUPABASE MIGRATION
-- Execute this script in Supabase Studio -> SQL Editor
-- Project: https://supabase.com/dashboard/project/oyolyrptcfbudnwlxyyq/sql
-- ==============================================================================

-- 1. Create public.loan_accounts Table
CREATE TABLE IF NOT EXISTS public.loan_accounts (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL DEFAULT 'current_shop',
    user_id TEXT,
    name TEXT NOT NULL,                                  -- e.g. "Mudra Loan", "Bank of Maharashtra CC"
    lender_name TEXT NOT NULL,                           -- e.g. "State Bank of India", "Private Financier"
    principal_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,-- Sanctioned loan amount
    interest_rate_pct NUMERIC(5,2) DEFAULT 0.00,         -- Annual or monthly interest %
    emi_or_daily_target NUMERIC(10,2) DEFAULT 0.00,      -- Daily set-aside or monthly EMI
    amount_repaid NUMERIC(12,2) NOT NULL DEFAULT 0.00,   -- Cumulative repayments made
    status TEXT NOT NULL DEFAULT 'ACTIVE',               -- 'ACTIVE' | 'CLOSED' | 'DEFAULTED'
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Add Loan-Tracking Columns to Existing Tables (Idempotent: ADD COLUMN IF NOT EXISTS)

-- A. products: Link product purchase to loan account
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS loan_account_id TEXT REFERENCES public.loan_accounts(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS is_loan_funded BOOLEAN DEFAULT FALSE;

-- B. sale_items: Track loan origin for each sold item line
ALTER TABLE public.sale_items 
ADD COLUMN IF NOT EXISTS loan_account_id TEXT,
ADD COLUMN IF NOT EXISTS is_loan_funded BOOLEAN DEFAULT FALSE;

-- C. inventory_logs: Audit trail of stock in/out funded by loan
ALTER TABLE public.inventory_logs 
ADD COLUMN IF NOT EXISTS loan_account_id TEXT,
ADD COLUMN IF NOT EXISTS is_loan_funded BOOLEAN DEFAULT FALSE;

-- D. expenses_and_drawings: Track expenses or repayments funded by loan
ALTER TABLE public.expenses_and_drawings 
ADD COLUMN IF NOT EXISTS loan_account_id TEXT,
ADD COLUMN IF NOT EXISTS is_loan_funded BOOLEAN DEFAULT FALSE;

-- 3. Enable RLS & Permissive Access for Multi-Device Sync
ALTER TABLE public.loan_accounts ENABLE ROW LEVEL SECURITY;

DO $$ 
BEGIN
    DROP POLICY IF EXISTS "Allow all for authenticated and anon users on loan_accounts" ON public.loan_accounts;
    CREATE POLICY "Allow all for authenticated and anon users on loan_accounts"
    ON public.loan_accounts
    FOR ALL
    TO public, anon, authenticated
    USING (true)
    WITH CHECK (true);
END $$;

-- 4. Create public.inventory_lots Table (FIFO Stock Tranches: Own Capital vs Loan)
CREATE TABLE IF NOT EXISTS public.inventory_lots (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL DEFAULT 'current_shop',
    user_id TEXT,
    product_id TEXT NOT NULL,
    funding_source TEXT NOT NULL DEFAULT 'OWN_CAPITAL', -- 'OWN_CAPITAL' | 'LOAN'
    loan_account_id TEXT REFERENCES public.loan_accounts(id) ON DELETE SET NULL,
    initial_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
    remaining_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
    unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    supplier_name TEXT,
    reference_log_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Create public.sale_item_lot_allocations Table (Exact FIFO Sale-to-Lot Attribution)
CREATE TABLE IF NOT EXISTS public.sale_item_lot_allocations (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL DEFAULT 'current_shop',
    user_id TEXT,
    sale_item_id TEXT NOT NULL,
    invoice_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    lot_id TEXT NOT NULL,
    funding_source TEXT NOT NULL DEFAULT 'OWN_CAPITAL', -- 'OWN_CAPITAL' | 'LOAN'
    loan_account_id TEXT,
    qty_allocated NUMERIC(12,3) NOT NULL DEFAULT 0,
    unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    unit_selling_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    revenue_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    cogs_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Enable RLS & Permissive Access for Multi-Device Sync
ALTER TABLE public.inventory_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_item_lot_allocations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Allow all for authenticated and anon users on inventory_lots" ON public.inventory_lots;
    CREATE POLICY "Allow all for authenticated and anon users on inventory_lots"
    ON public.inventory_lots FOR ALL TO public, anon, authenticated USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Allow all for authenticated and anon users on sale_item_lot_allocations" ON public.sale_item_lot_allocations;
    CREATE POLICY "Allow all for authenticated and anon users on sale_item_lot_allocations"
    ON public.sale_item_lot_allocations FOR ALL TO public, anon, authenticated USING (true) WITH CHECK (true);
END $$;

-- 7. Enable Supabase Realtime for loan_accounts, inventory_lots, sale_item_lot_allocations
DO $$
BEGIN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.loan_accounts; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory_lots; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sale_item_lot_allocations; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

-- 8. Verification Notice
SELECT 'Loan tables, FIFO inventory_lots, and sale_item_lot_allocations successfully configured in Supabase!' AS status;

