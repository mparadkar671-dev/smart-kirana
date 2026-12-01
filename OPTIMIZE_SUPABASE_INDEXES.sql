-- ==============================================================================
-- SMART KIRANA: SUPABASE PERFORMANCE INDEXES & DELTA-SYNC TIMESTAMPS
-- Execute this idempotent script in Supabase Studio -> SQL Editor
-- ==============================================================================

-- 1. Add updated_at to mutable tables that previously only had created_at
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.daily_galla_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Auto-update updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_customers_updated_at') THEN
        CREATE TRIGGER trg_customers_updated_at
        BEFORE UPDATE ON public.customers
        FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sales_invoices_updated_at') THEN
        CREATE TRIGGER trg_sales_invoices_updated_at
        BEFORE UPDATE ON public.sales_invoices
        FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_daily_galla_sessions_updated_at') THEN
        CREATE TRIGGER trg_daily_galla_sessions_updated_at
        BEFORE UPDATE ON public.daily_galla_sessions
        FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
    END IF;
END $$;

-- 3. Composite Indexes for Fast Delta Sync & Multi-Tenant Queries
CREATE INDEX IF NOT EXISTS idx_products_shop_updated ON public.products(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_loan_accounts_shop_updated ON public.loan_accounts(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_inventory_lots_shop_updated ON public.inventory_lots(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_inventory_lots_shop_product ON public.inventory_lots(shop_id, product_id);
CREATE INDEX IF NOT EXISTS idx_sale_allocs_shop_created ON public.sale_item_lot_allocations(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_invoices_shop_created ON public.sales_invoices(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sale_items_shop_created ON public.sale_items(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_shop_created ON public.inventory_logs(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_khata_tx_shop_created ON public.khata_transactions(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_expenses_shop_created ON public.expenses_and_drawings(shop_id, created_at);

SELECT 'Supabase performance indexes and updated_at triggers configured!' AS status;
