import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db/db';
import { LoanAccountService } from '../services/loanAccountService';
import { InventoryService } from '../services/inventoryService';
import { BillingService } from '../services/billingService';
import { WALK_IN_CUSTOMER_ID, WALK_IN_CUSTOMER_RECORD } from '../types';

describe('Compounding Loan Wallet, EMI Deduction & Rotation Tracker', () => {
  beforeEach(async () => {
    localStorage.setItem('kirana_active_shop_id', 'test_loan_shop');
    localStorage.setItem('kirana_active_business_type', 'KIRANA_RETAIL');
    await db.loan_accounts.clear();
    await db.loan_wallet_transactions.clear();
    await db.products.clear();
    await db.inventory_logs.clear();
    await db.inventory_lots.clear();
    await db.sale_item_lot_allocations.clear();
    await db.sales_invoices.clear();
    await db.sale_items.clear();
    await db.customers.clear();
    await db.customers.put({ ...WALK_IN_CUSTOMER_RECORD, shop_id: 'test_loan_shop' });
  });

  it('tracks opening, material purchases, full sale recovery (cost+profit), EMI payment, and rotation count', async () => {
    // 1. Create ₹30,000 Loan Account
    const loan = await LoanAccountService.create({
      name: 'Laghu Udyog Loan',
      lender_name: 'SBI',
      principal_amount: 30000,
      emi_or_daily_target: 2600,
      stock_sale_priority: 'LOAN_STOCK_FIRST',
    });

    let report = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(report.totals.totalWalletBalance).toBe(30000);

    // 2. Purchase ₹6,000 of Sugar from Loan Wallet (150 kg @ ₹40)
    const sugar = await InventoryService.createProduct({
      name: 'Sugar (Sakhar)',
      short_code: 'SGR',
      category: 'Groceries',
      unit_type: 'KG_LOOSE',
      purchase_price: 40,
      selling_price: 48,
      mrp: 50,
      current_stock: 0,
      low_stock_threshold: 10,
      is_quick_tap: true,
    });

    await InventoryService.restock({
      productId: sugar.id,
      qty: 150,
      unitCost: 40,
      loanAccountId: loan.id,
      notes: 'Initial sugar batch from Loan Wallet',
    });

    report = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(report.totals.totalLoanAllocatedToStock).toBe(6000);
    expect(report.totals.totalWalletBalance).toBe(24000); // 30000 - 6000

    // 3. Sell all 150 kg Sugar for ₹7,200 (₹6,000 cost + ₹1,200 profit)
    const refreshedSugar = (await db.products.get(sugar.id))!;
    await BillingService.executeCheckout({
      customerId: WALK_IN_CUSTOMER_ID,
      items: [
        {
          product: refreshedSugar,
          qty: 150,
          unit_selling_price: 48,
          unit_purchase_cost: 40,
          line_total: 7200,
        },
      ],
      subtotalAmount: 7200,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 7200,
      udhariAdded: 0,
    });

    // Full ₹7,200 returns to Loan Wallet -> 24000 + 7200 = 31200
    report = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(report.totals.totalWalletBalance).toBe(31200);
    expect(report.totals.totalNetProfit).toBe(1200);

    // 4. Pay ₹2,600 Monthly EMI from Loan Wallet -> 31200 - 2600 = 28600
    await LoanAccountService.recordRepayment(loan.id, 2600, {
      notes: 'Month 1 EMI',
    });

    report = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(report.totals.totalEmiPaid).toBe(2600);
    expect(report.totals.totalWalletBalance).toBe(28600);

    // 5. Re-purchase ₹24,000 of Sunflower Oil from remaining Loan Wallet -> 28600 - 24000 = 4600
    const oil = await InventoryService.createProduct({
      name: 'Sunflower Oil 1L',
      short_code: 'OIL',
      category: 'Groceries',
      unit_type: 'PCS',
      purchase_price: 120,
      selling_price: 140,
      mrp: 150,
      current_stock: 0,
      low_stock_threshold: 10,
      is_quick_tap: true,
    });

    await InventoryService.restock({
      productId: oil.id,
      qty: 200,
      unitCost: 120,
      loanAccountId: loan.id,
      notes: 'Re-invested recovered loan wallet funds',
    });

    report = await LoanAccountService.getLoanFundedInventoryReport({ loanAccountId: loan.id });
    expect(report.totals.totalLoanAllocatedToStock).toBe(30000); // 6000 + 24000
    expect(report.totals.totalRotationCount).toBe(1); // 30000 / 30000 = 1.0x
    expect(report.totals.totalWalletBalance).toBe(4600); // 28600 - 24000
    expect(report.walletTransactions.length).toBe(5); // OPENING, PURCHASE, SALE, EMI, PURCHASE
  });
});
