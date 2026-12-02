import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../db/db';
import { LoanAccountService } from '../services/loanAccountService';
import { InventoryService } from '../services/inventoryService';
import { BillingService } from '../services/billingService';
import { ReportsService } from '../services/reportsService';
import { cloudSyncService } from '../services/cloudSyncService';
import { WALK_IN_CUSTOMER_ID } from '../types';
import { DEFAULT_SHOP_PROFILE } from '../db/seed';
import { StockAdjustmentModal } from '../components/inventory/StockAdjustmentModal';
import { ReportsView } from '../components/reports/ReportsView';

describe('Loan-Funded Stock Purchase, Sales, P&L & Daily Money Set-Aside Suite', () => {
  beforeEach(async () => {
    vi.spyOn(cloudSyncService, 'syncAllToCloud').mockResolvedValue({
      success: true,
      pushedCount: 0,
      errors: [],
    });
    vi.spyOn(cloudSyncService, 'syncProduct').mockResolvedValue(undefined);
    localStorage.clear();
    await db.clearAllRecordsToEmpty();
  });

  it('1. Creates Loan Accounts, links Product Restock (Stock In ++) to a selected Loan Amount, and tracks separate Purchase, Sale, Profit & Daily Set-Aside Money', async () => {
    // 1. Create two Loan Accounts (e.g., Mudra Loan ₹50,000 & Wholesaler Credit ₹20,000)
    const mudraLoan = await LoanAccountService.create({
      name: 'Mudra Loan ₹50,000',
      lender_name: 'State Bank of India',
      principal_amount: 50000,
    });
    const traderLoan = await LoanAccountService.create({
      name: 'APMC Mandi Credit ₹20,000',
      lender_name: 'Rameshwar Grain Trader',
      principal_amount: 20000,
    });

    const loans = await LoanAccountService.getAll();
    expect(loans.length).toBe(2);

    // 2. Create a product (Toor Dal) initially with 0 stock, then Restock 20 kg @ ₹140/kg using Mudra Loan
    const toorDal = await InventoryService.createProduct({
      name: 'तूर डाळ (Toor Dal)',
      short_code: 'TD1',
      category: 'Grains & Pulses',
      unit_type: 'KG_LOOSE',
      purchase_price: 140,
      selling_price: 165,
      mrp: 175,
      current_stock: 0,
      low_stock_threshold: 2,
      is_quick_tap: true,
    });

    await InventoryService.restock({
      productId: toorDal.id,
      qty: 20, // 20 kg * 140 = ₹2,800 from Mudra Loan
      unitCost: 140,
      supplierName: 'APMC Dal Mill',
      loanAccountId: mudraLoan.id,
      notes: 'Purchased 20kg Toor Dal from Mudra Loan',
    });

    // 3. Create another product (Fortune Oil) directly funded by Trader Loan (10 Packs @ ₹130 = ₹1,300)
    const oil = await InventoryService.createProduct({
      name: 'Fortune Sunlite Oil 1L',
      short_code: 'FO1',
      category: 'Oil & Ghee',
      unit_type: 'PACK',
      purchase_price: 130,
      selling_price: 150,
      mrp: 160,
      current_stock: 10,
      low_stock_threshold: 3,
      loan_account_id: traderLoan.id,
      is_quick_tap: true,
    });

    // 4. Create an Own-Capital product (Parle-G) NOT funded by any loan
    const parleG = await InventoryService.createProduct({
      name: 'Parle-G Biscuit',
      short_code: 'PG5',
      category: 'Biscuits & Snacks',
      unit_type: 'PCS',
      purchase_price: 4,
      selling_price: 5,
      mrp: 5,
      current_stock: 50,
      low_stock_threshold: 10,
      is_quick_tap: true,
    });

    // 5. Execute POS Sale Today:
    // - 5 kg Toor Dal @ ₹165 = ₹825 revenue, COGS (Loan Principal) = 5 * 140 = ₹700, Net Profit = ₹125
    // - 2 Packs Fortune Oil @ ₹150 = ₹300 revenue, COGS (Loan Principal) = 2 * 130 = ₹260, Net Profit = ₹40
    // - 10 pcs Parle-G (Own Capital) @ ₹5 = ₹50 (MUST NOT appear in Loan Report)
    const updatedToorDal = (await db.products.get(toorDal.id))!;
    const updatedOil = (await db.products.get(oil.id))!;

    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: updatedToorDal,
          qty: 5,
          unit_selling_price: 165,
          unit_purchase_cost: 140,
          line_total: 825,
        },
        {
          product: updatedOil,
          qty: 2,
          unit_selling_price: 150,
          unit_purchase_cost: 130,
          line_total: 300,
        },
        {
          product: parleG,
          qty: 10,
          unit_selling_price: 5,
          unit_purchase_cost: 4,
          line_total: 50,
        },
      ],
      subtotalAmount: 1175,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 1175,
      udhariAdded: 0,
    });

    // 6. Query Loan-Funded Inventory & Daily Set-Aside Report (All Loans)
    const reportAll = await LoanAccountService.getLoanFundedInventoryReport();

    // Only the 2 loan-funded products must be included (Parle-G is excluded)
    expect(reportAll.productRows.length).toBe(2);
    expect(reportAll.categorySummary.length).toBe(2);

    // Total Loan Purchased: 2800 (Toor Dal) + 1300 (Oil) = ₹4,100
    expect(reportAll.totals.totalLoanAllocatedToStock).toBe(4100);

    // Total Loan Product Sales Revenue: 825 + 300 = ₹1,125
    expect(reportAll.totals.totalSalesRevenue).toBe(1125);

    // Total Principal to Separate Today (COGS of sold loan items): 700 + 260 = ₹960
    expect(reportAll.totals.todayTotalPrincipalToSeparate).toBe(960);

    // Total Net Profit on Loan Products: 125 + 40 = ₹165
    expect(reportAll.totals.totalNetProfit).toBe(165);
    expect(reportAll.totals.todayTotalProfitFromLoanStock).toBe(165);

    // 7. Filter by Mudra Loan only
    const mudraOnly = await LoanAccountService.getLoanFundedInventoryReport({
      loanAccountId: mudraLoan.id,
    });
    expect(mudraOnly.productRows.length).toBe(1);
    expect(mudraOnly.productRows[0].productName).toContain('Toor Dal');
    expect(mudraOnly.totals.todayTotalPrincipalToSeparate).toBe(700);
    expect(mudraOnly.totals.totalNetProfit).toBe(125);

    // 8. Verify Standard Vyapar Excel & PDF Report Generation for Loan Stock
    const exported = await ReportsService.generateLoanInventoryReport(DEFAULT_SHOP_PROFILE);
    expect(exported.pdfBuffer.byteLength).toBeGreaterThan(500);
    expect(exported.xlsxBuffer.byteLength).toBeGreaterThan(500);
  });

  it('2. StockAdjustmentModal allows selecting "Yes (From Loan Amount)", inline-adding a Loan Account, and restocking under that loan', async () => {
    const prod = await InventoryService.createProduct({
      name: 'कोलम तांदूळ (Kolam Rice)',
      short_code: 'KR1',
      category: 'Grains & Pulses',
      unit_type: 'KG_LOOSE',
      purchase_price: 54,
      selling_price: 64,
      mrp: 70,
      current_stock: 10,
      low_stock_threshold: 2,
      is_quick_tap: true,
    });

    const onAdjusted = vi.fn();
    const onClose = vi.fn();

    render(
      <StockAdjustmentModal
        isOpen={true}
        onClose={onClose}
        product={prod}
        mode="STOCK_IN"
        onAdjusted={onAdjusted}
      />
    );

    // Switch to "🏦 Yes (From Loan Amount)"
    fireEvent.click(screen.getByTestId('restock-loan-mode-loan'));

    // Open inline "+ New Loan" form inside Stock In modal
    fireEvent.click(screen.getByTestId('restock-toggle-inline-loan-btn'));
    fireEvent.change(screen.getByTestId('restock-inline-loan-name'), {
      target: { value: 'SBI CC Loan ₹1 Lakh' },
    });
    fireEvent.change(screen.getByTestId('restock-inline-loan-lender'), {
      target: { value: 'SBI Branch' },
    });
    fireEvent.change(screen.getByTestId('restock-inline-loan-principal'), {
      target: { value: '100000' },
    });
    fireEvent.click(screen.getByTestId('restock-save-inline-loan-btn'));

    // Wait for the newly created loan account to be auto-selected in dropdown
    const selectEl = (await screen.findByTestId('restock-loan-account-select')) as HTMLSelectElement;
    await vi.waitFor(() => {
      expect(selectEl.value).toMatch(/^loan-/);
    });

    // Submit the Stock In form
    const confirmBtn = screen.getByText(/Confirm Stock In/i);
    fireEvent.click(confirmBtn);

    await vi.waitFor(() => {
      expect(onAdjusted).toHaveBeenCalled();
    });

    const updatedProd = await db.products.get(prod.id);
    expect(updatedProd?.loan_account_id).toBe(selectEl.value);
  });

  it('3. ReportsView renders Tab 10 "🏦 Loan Stock & Daily Set-Aside" with Daily Money Separation box, Categorical Report, and Product P&L', async () => {
    const loan = await LoanAccountService.create({
      name: 'Bajaj Business Loan',
      lender_name: 'Bajaj Finserv',
      principal_amount: 30000,
    });

    const prod = await InventoryService.createProduct({
      name: 'शेंगदाणे (Groundnuts)',
      short_code: 'GN1',
      category: 'Grains & Pulses',
      unit_type: 'KG_LOOSE',
      purchase_price: 110,
      selling_price: 130,
      mrp: 140,
      current_stock: 20,
      low_stock_threshold: 2,
      loan_account_id: loan.id,
      is_quick_tap: true,
    });

    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: prod,
          qty: 3, // 3 kg * 130 = ₹390 sales, COGS = 3 * 110 = ₹330, Profit = ₹60
          unit_selling_price: 130,
          unit_purchase_cost: 110,
          line_total: 390,
        },
      ],
      subtotalAmount: 390,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 390,
      udhariAdded: 0,
    });

    render(<ReportsView shopProfile={DEFAULT_SHOP_PROFILE} />);

    // Switch to Tabular Audit Register view
    fireEvent.click(screen.getByTestId('view-mode-tabular'));

    // Click Tab 10: Loan Stock & Daily Set-Aside
    const loanTabBtn = await screen.findByTestId('report-tab-loans');
    fireEvent.click(loanTabBtn);

    const container = await screen.findByTestId('loan-inventory-report-container');
    expect(container).toBeInTheDocument();

    // Verify Today's Principal to Separate (₹330.00), Today's Sales (₹390.00), and Today's Net Profit (₹60.00)
    expect(screen.getByTestId('loan-today-principal-to-separate').textContent).toContain('330.00');
    expect(screen.getByTestId('loan-today-sales-revenue').textContent).toContain('390.00');
    expect(screen.getByTestId('loan-today-net-profit').textContent).toContain('60.00');
  });

  it('4. FIFO Inventory Lots: Existing own-capital stock is NOT mixed into loan stock and sells FIRST before loan stock', async () => {
    const loan = await LoanAccountService.create({
      name: 'Laghu Udyog Loan',
      lender_name: 'SBI',
      principal_amount: 30000,
    });

    // Product already has 14 kg of OWN_CAPITAL shelf stock at ₹8/kg
    const prod = await InventoryService.createProduct({
      name: 'Dandi Salt 1kg',
      short_code: 'DS1',
      category: 'Spices & Masalas',
      unit_type: 'KG_LOOSE',
      purchase_price: 8,
      selling_price: 15,
      mrp: 16,
      current_stock: 14,
      low_stock_threshold: 2,
      is_quick_tap: true,
    });

    // Restock +20 kg funded by Loan at ₹11/kg
    const restockRes = await InventoryService.restock({
      productId: prod.id,
      qty: 20,
      unitCost: 11,
      loanAccountId: loan.id,
      reasonType: 'PURCHASE_IN',
    });
    expect(restockRes.product.current_stock).toBe(34);

    // Report BEFORE any sale: remaining loan stock MUST be 20 (NOT 34!)
    const reportBefore = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportBefore.productRows).toHaveLength(1);
    expect(reportBefore.productRows[0].purchasedQtyFromLoan).toBe(20);
    expect(reportBefore.productRows[0].currentStock).toBe(20);
    expect(reportBefore.totals.totalSalesRevenue).toBe(0);

    // Sell 10 kg -> comes 100% from existing 14 kg OWN_CAPITAL stock -> Loan Sales MUST remain ₹0
    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: restockRes.product,
          qty: 10,
          unit_selling_price: 15,
          unit_purchase_cost: 11,
          line_total: 150,
        },
      ],
      subtotalAmount: 150,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 150,
      udhariAdded: 0,
    });

    const reportAfterOwnSale = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportAfterOwnSale.productRows[0].currentStock).toBe(20);
    expect(reportAfterOwnSale.totals.totalSalesRevenue).toBe(0);
    expect(reportAfterOwnSale.totals.todayTotalPrincipalToSeparate).toBe(0);

    // Sell 6 kg -> clears remaining 4 kg OWN_CAPITAL + takes 2 kg from LOAN lot!
    const refreshedProd = (await db.products.get(prod.id))!;
    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: refreshedProd,
          qty: 6,
          unit_selling_price: 15,
          unit_purchase_cost: 11,
          line_total: 90,
        },
      ],
      subtotalAmount: 90,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 90,
      udhariAdded: 0,
    });

    const reportAfterSplitSale = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportAfterSplitSale.productRows[0].currentStock).toBe(18); // 20 - 2
    expect(reportAfterSplitSale.productRows[0].totalQtySold).toBe(2);
    expect(reportAfterSplitSale.totals.totalSalesRevenue).toBe(30); // 2 * 15
    expect(reportAfterSplitSale.totals.totalPrincipalRecoveredFromSales).toBe(22); // 2 * 11
    expect(reportAfterSplitSale.totals.totalNetProfit).toBe(8);
    expect(reportAfterSplitSale.totals.todayTotalPrincipalToSeparate).toBe(22);
    expect(reportAfterSplitSale.totals.todayTotalRevenueFromLoanStock).toBe(30);
  });

  it('5. Multi-device WebSocket handleRealtimePayload syncs loan_accounts, inventory_lots, and sale_item_lot_allocations into Dexie', async () => {
    const { cloudSyncService } = await import('../services/cloudSyncService');
    const nowIso = new Date().toISOString();

    await cloudSyncService.handleRealtimePayload({
      table: 'loan_accounts',
      eventType: 'INSERT',
      new: {
        id: 'loan-ws-1',
        shop_id: 'current_shop',
        name: 'Mudra Sync Loan',
        lender_name: 'Bank of Baroda',
        principal_amount: 50000,
        amount_repaid: 0,
        status: 'ACTIVE',
        created_at: nowIso,
      },
    });

    await cloudSyncService.handleRealtimePayload({
      table: 'inventory_lots',
      eventType: 'INSERT',
      new: {
        id: 'lot-ws-1',
        shop_id: 'current_shop',
        product_id: 'prod-ws-1',
        funding_source: 'LOAN',
        loan_account_id: 'loan-ws-1',
        initial_qty: 10,
        remaining_qty: 8,
        unit_cost: 100,
        created_at: nowIso,
      },
    });

    await cloudSyncService.handleRealtimePayload({
      table: 'sale_item_lot_allocations',
      eventType: 'INSERT',
      new: {
        id: 'alloc-ws-1',
        shop_id: 'current_shop',
        sale_item_id: 'si-ws-1',
        invoice_id: 'inv-ws-1',
        product_id: 'prod-ws-1',
        lot_id: 'lot-ws-1',
        funding_source: 'LOAN',
        loan_account_id: 'loan-ws-1',
        qty_allocated: 2,
        unit_cost: 100,
        unit_selling_price: 125,
        revenue_amount: 250,
        cogs_amount: 200,
        created_at: nowIso,
      },
    });

    const syncedLoan = await db.loan_accounts.get('loan-ws-1');
    const syncedLot = await db.inventory_lots.get('lot-ws-1');
    const syncedAlloc = await db.sale_item_lot_allocations.get('alloc-ws-1');

    expect(syncedLoan?.name).toBe('Mudra Sync Loan');
    expect(syncedLoan?.is_active).toBe(true);
    expect(syncedLot?.remaining_qty).toBe(8);
    expect(syncedLot?.loan_account_id).toBe('loan-ws-1');
    expect(syncedAlloc?.revenue_amount).toBe(250);
    expect(syncedAlloc?.cogs_amount).toBe(200);
  });

  it('6. Edit Loan Sale Priority (LOAN_STOCK_FIRST vs OWN_STOCK_FIRST), Rotating Capital Cash Box, and Monthly EMI Repayment', async () => {
    const loan = await LoanAccountService.create({
      name: 'EMI Working Capital Loan',
      lender_name: 'HDFC Bank',
      principal_amount: 10000,
      emi_or_daily_target: 2000,
      stock_sale_priority: 'LOAN_STOCK_FIRST',
    });

    // Product starts with 10 units of OWN_CAPITAL stock at ₹50
    const prod = await InventoryService.createProduct({
      name: 'Fortune Oil 1L',
      short_code: 'FO1',
      category: 'Oils & Ghee',
      unit_type: 'PCS',
      purchase_price: 50,
      selling_price: 100,
      mrp: 110,
      current_stock: 10,
      low_stock_threshold: 2,
      is_quick_tap: true,
    });

    // Restock +10 units funded by Loan at ₹60 (total loan stock = ₹600)
    const restocked = await InventoryService.restock({
      productId: prod.id,
      qty: 10,
      unitCost: 60,
      loanAccountId: loan.id,
      reasonType: 'PURCHASE_IN',
    });

    // Sell 4 units -> because priority is LOAN_STOCK_FIRST, all 4 units come from LOAN lot!
    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: restocked.product,
          qty: 4,
          unit_selling_price: 100,
          unit_purchase_cost: 60,
          line_total: 400,
        },
      ],
      subtotalAmount: 400,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 400,
      udhariAdded: 0,
    });

    const reportAfterSale = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportAfterSale.productRows[0].currentStock).toBe(6); // 10 - 4
    expect(reportAfterSale.totals.totalPrincipalRecoveredFromSales).toBe(240); // 4 * 60
    expect(reportAfterSale.loanAccounts[0].currentStockValuationAtCost).toBe(360); // 6 * 60
    // Cash in Loan Box = 10000 - 360 - 0 = 9640
    expect(reportAfterSale.loanAccounts[0].cashInLoanBox).toBe(9640);

    // Pay Monthly EMI ₹2000 & switch priority to OWN_STOCK_FIRST via update()
    await LoanAccountService.recordRepayment(loan.id, 2000);
    await LoanAccountService.update(loan.id, { stock_sale_priority: 'OWN_STOCK_FIRST' });

    const reportAfterEmi = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportAfterEmi.loanAccounts[0].remainingLoanToRepay).toBe(8000);
    expect(reportAfterEmi.loanAccounts[0].cashInLoanBox).toBe(7640); // 8000 - 360
    expect(reportAfterEmi.loanAccounts[0].loanAccount.stock_sale_priority).toBe('OWN_STOCK_FIRST');

    // Next sale of 3 units MUST now come from OWN_CAPITAL lot first!
    const refreshedProd = (await db.products.get(prod.id))!;
    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: refreshedProd,
          qty: 3,
          unit_selling_price: 100,
          unit_purchase_cost: 50,
          line_total: 300,
        },
      ],
      subtotalAmount: 300,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 300,
      udhariAdded: 0,
    });

    const reportAfterOwnSale = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(reportAfterOwnSale.productRows[0].currentStock).toBe(6); // Loan stock untouched!
  });

  it('7. Deleting a Loan Account requires Owner PIN in ReportsView and unlinks products cleanly', async () => {
    const loan = await LoanAccountService.create({
      name: 'Temp Test Loan',
      lender_name: 'SBI',
      principal_amount: 5000,
    });
    const prod = await InventoryService.createProduct({
      name: 'Linked Tea 250g',
      short_code: 'LT250',
      category: 'Beverages',
      unit_type: 'PCS',
      purchase_price: 80,
      selling_price: 100,
      mrp: 105,
      current_stock: 5,
      low_stock_threshold: 1,
      is_quick_tap: false,
      loan_account_id: loan.id,
      is_loan_funded: true,
    });

    render(<ReportsView />);
    fireEvent.click(screen.getByTestId('view-mode-tabular'));
    fireEvent.click(await screen.findByTestId('report-tab-loans'));

    await waitFor(() => {
      expect(screen.getByTestId(`delete-loan-btn-${loan.id}`)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId(`delete-loan-btn-${loan.id}`));
    expect(screen.getByTestId('delete-loan-pin-modal')).toBeInTheDocument();

    // Wrong PIN does NOT delete
    fireEvent.change(screen.getByTestId('delete-loan-pin-input'), { target: { value: '9999' } });
    fireEvent.click(screen.getByTestId('confirm-delete-loan-pin-btn'));
    await waitFor(() => {
      expect(screen.getByText(/Invalid.*PIN/i)).toBeInTheDocument();
    });
    expect(await db.loan_accounts.get(loan.id)).toBeTruthy();

    // Valid default Owner PIN (1234) deletes and unlinks product
    fireEvent.change(screen.getByTestId('delete-loan-pin-input'), { target: { value: '1234' } });
    fireEvent.click(screen.getByTestId('confirm-delete-loan-pin-btn'));
    await waitFor(async () => {
      expect(await db.loan_accounts.get(loan.id)).toBeUndefined();
    });

    const unlinkedProd = await db.products.get(prod.id);
    expect(unlinkedProd?.loan_account_id).toBeNull();
    expect(unlinkedProd?.is_loan_funded).toBe(false);
  });
});
