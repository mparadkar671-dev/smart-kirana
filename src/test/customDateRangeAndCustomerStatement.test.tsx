import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../db/db';
import { ReportsService } from '../services/reportsService';
import { ReportsView } from '../components/reports/ReportsView';
import { Customer, Product, SalesInvoice, SaleItem, KhataTransaction, ShopProfile } from '../types';

const mockProfile: ShopProfile = {
  id: 'current_shop',
  shop_id: 'current_shop',
  shop_name: 'Laxmi Vatsalya General Store',
  owner_name: 'Pandurang Paradkar',
  phone: '9404380326',
  upi_vpa: '9404380326@upi',
  address: 'Main Market',
  gst_footer_note: 'Thank you!',
  updated_at: new Date().toISOString(),
};

describe('Custom Date Range & Customer Purchase/Udhar Statement Suite', () => {
  beforeEach(async () => {
    await db.clearAllRecordsToEmpty();
    await db.initializeDatabase({ seedDemo: false });
  });

  it('1. Filters customer date-wise product purchases, selling prices, and totals accurately in custom date range', async () => {
    const cust: Customer = {
      id: 'cust-monthly-1',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      name: 'Suresh Kulkarni',
      phone: '9822001122',
      credit_limit: 5000,
      current_udhari_balance: 360,
      created_at: '2026-11-01T10:00:00.000Z',
    };
    await db.customers.add(cust);

    const prod: Product = {
      id: 'prod-rice-1',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      name: 'Kolam Rice',
      short_code: 'KR1',
      barcode: '2001000000012',
      category: 'Grains & Staples',
      unit_type: 'KG_LOOSE',
      purchase_price: 50,
      selling_price: 60,
      mrp: 65,
      current_stock: 50,
      low_stock_threshold: 5,
      last_supplier_name: 'General Wholesaler',
      is_quick_tap: false,
      updated_at: '2026-11-01T10:00:00.000Z',
    };
    await db.products.add(prod);

    // Invoice 1: Nov 05 (INSIDE range Nov 01 - Nov 30)
    const inv1: SalesInvoice = {
      id: 'inv-nov-05',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_number: 'INV-20261105-001',
      customer_id: cust.id,
      subtotal_amount: 300,
      discount_roundoff: 0,
      grand_total: 300,
      total_cogs: 250,
      payment_mode: 'UDHARI_FULL',
      amount_paid_now: 0,
      udhari_added: 300,
      status: 'COMPLETED',
      created_at: '2026-11-05T11:30:00.000Z',
    };
    const si1: SaleItem = {
      id: 'si-nov-05',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_id: inv1.id,
      product_id: prod.id,
      product_name_snapshot: 'Kolam Rice',
      qty: 5,
      unit_selling_price: 60,
      unit_purchase_cost: 50,
      line_total: 300,
    };

    // Invoice 2: Nov 20 (INSIDE range Nov 01 - Nov 30)
    const inv2: SalesInvoice = {
      id: 'inv-nov-20',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_number: 'INV-20261120-002',
      customer_id: cust.id,
      subtotal_amount: 180,
      discount_roundoff: 0,
      grand_total: 180,
      total_cogs: 150,
      payment_mode: 'UDHARI_FULL',
      amount_paid_now: 0,
      udhari_added: 180,
      status: 'COMPLETED',
      created_at: '2026-11-20T16:15:00.000Z',
    };
    const si2: SaleItem = {
      id: 'si-nov-20',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_id: inv2.id,
      product_id: prod.id,
      product_name_snapshot: 'Kolam Rice',
      qty: 3,
      unit_selling_price: 60,
      unit_purchase_cost: 50,
      line_total: 180,
    };

    // Invoice 3: Dec 02 (OUTSIDE Nov 01 - Nov 30 range)
    const inv3: SalesInvoice = {
      id: 'inv-dec-02',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_number: 'INV-20261202-003',
      customer_id: cust.id,
      subtotal_amount: 120,
      discount_roundoff: 0,
      grand_total: 120,
      total_cogs: 100,
      payment_mode: 'UDHARI_FULL',
      amount_paid_now: 0,
      udhari_added: 120,
      status: 'COMPLETED',
      created_at: '2026-12-02T09:00:00.000Z',
    };
    const si3: SaleItem = {
      id: 'si-dec-02',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      invoice_id: inv3.id,
      product_id: prod.id,
      product_name_snapshot: 'Kolam Rice',
      qty: 2,
      unit_selling_price: 60,
      unit_purchase_cost: 50,
      line_total: 120,
    };

    const jamaNov: KhataTransaction = {
      id: 'tx-jama-nov',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      customer_id: cust.id,
      entry_type: 'CREDIT_JAMA_RECEIVED',
      amount: 120,
      payment_channel: 'CASH',
      running_balance_after: 360,
      notes: 'Part payment',
      created_at: '2026-11-25T18:00:00.000Z',
    };

    await db.sales_invoices.bulkAdd([inv1, inv2, inv3]);
    await db.sale_items.bulkAdd([si1, si2, si3]);
    await db.khata_transactions.add(jamaNov);

    const stmt = await ReportsService.getCustomerPurchaseStatementData(cust.id, {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });

    expect(stmt.invoiceCount).toBe(2);
    expect(stmt.items.length).toBe(2);
    expect(stmt.totalPurchasedAmount).toBe(480); // 300 + 180 (excludes Dec 02)
    expect(stmt.totalUdhariAddedInPeriod).toBe(480);
    expect(stmt.totalJamaPaidInPeriod).toBe(120);
    expect(stmt.periodNetPayable).toBe(360);
    expect(stmt.currentTotalUdhariBalance).toBe(360);

    // Export Excel & PDF buffers cleanly
    const exportRes = await ReportsService.generateCustomerPurchaseStatementReport(mockProfile, cust.id, {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });
    expect(exportRes.xlsxBuffer.byteLength).toBeGreaterThan(0);
    expect(exportRes.pdfBuffer.byteLength).toBeGreaterThan(0);
  });

  it('2. ReportsView shows Custom Date Range picker and Tab 11 Customer Statement', async () => {
    const cust: Customer = {
      id: 'cust-ui-1',
      shop_id: 'current_shop',
      business_type: 'KIRANA_RETAIL',
      name: 'Anita Joshi',
      phone: '9876500001',
      credit_limit: 2000,
      current_udhari_balance: 250,
      created_at: '2026-11-01T10:00:00.000Z',
    };
    await db.customers.add(cust);

    render(<ReportsView shopProfile={mockProfile} />);

    // Click "Custom" date preset
    const customBtn = screen.getByTestId('date-preset-custom');
    fireEvent.click(customBtn);

    expect(await screen.findByTestId('custom-date-range-inputs')).toBeInTheDocument();
    expect(screen.getByTestId('custom-start-date-input')).toBeInTheDocument();
    expect(screen.getByTestId('custom-end-date-input')).toBeInTheDocument();

    // Switch to Tabular Audit Register & Tab 11 Customer Statement
    fireEvent.click(screen.getByTestId('view-mode-tabular'));
    const custStmtTab = await screen.findByTestId('report-tab-customer_statement');
    fireEvent.click(custStmtTab);

    await waitFor(() => {
      expect(screen.getByTestId('customer-statement-container')).toBeInTheDocument();
      expect(screen.getByTestId('statement-customer-select')).toBeInTheDocument();
    });
  });
});
