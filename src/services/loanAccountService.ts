import { db } from '../db/db';
import {
  LoanAccount,
  LoanStockSalePriority,
  LoanWalletTransaction,
  LoanWalletTransactionType,
  Product,
  InventoryLog,
  SaleItem,
  SalesInvoice,
} from '../types';
import { roundCurrency, roundQty } from '../utils/math';
import { cloudSyncService } from './cloudSyncService';

export interface CreateLoanAccountInput {
  name: string;
  lender_name: string;
  principal_amount: number;
  interest_rate_pct?: number;
  emi_or_daily_target?: number;
  amount_repaid?: number;
  stock_sale_priority?: LoanStockSalePriority;
  notes?: string;
}

export interface LoanProductPerformanceRow {
  productId: string;
  productName: string;
  category: string;
  unitType: string;
  loanAccountId: string;
  loanAccountName: string;
  lenderName: string;
  // Purchases from Loan Capital
  purchasedQtyFromLoan: number;
  totalPurchaseCostFromLoan: number;
  // Current Remaining Stock
  currentStock: number;
  currentStockCostValuation: number;
  currentStockRetailValuation: number;
  // Sales & Profit
  totalQtySold: number;
  totalSalesRevenue: number;
  totalSalesCogs: number;
  totalNetProfit: number;
  profitMarginPct: number;
  // Today's Separate Collection Box (Daily Set-Aside)
  todayQtySold: number;
  todaySalesRevenue: number;
  todayPrincipalCogsToSeparate: number;
  todayNetProfit: number;
}

export interface LoanAccountSummaryRow {
  loanAccount: LoanAccount;
  linkedProductsCount: number;
  totalPurchasedFromLoan: number;
  unallocatedLoanBalance: number;
  cashInLoanBox: number;
  totalCapitalPool: number;
  repaymentProgressPct: number;
  currentStockValuationAtCost: number;
  currentStockValuationAtRetail: number;
  totalSalesRevenue: number;
  totalPrincipalRecoveredViaSales: number;
  totalNetProfitGenerated: number;
  // Today's Daily Separation Box
  todaySalesRevenue: number;
  todayPrincipalToSetAside: number;
  todayProfitEarned: number;
  remainingLoanToRepay: number;
  // Compounding Loan Wallet Metrics
  walletBalance: number;
  totalEmiPaid: number;
  rotationCount: number;
}

export interface LoanInventoryReportData {
  loanAccounts: LoanAccountSummaryRow[];
  productRows: LoanProductPerformanceRow[];
  walletTransactions: LoanWalletTransaction[];
  categorySummary: {
    category: string;
    productsCount: number;
    purchasedCostFromLoan: number;
    currentStockCost: number;
    salesRevenue: number;
    cogsRecovered: number;
    netProfit: number;
    todayRevenueToSetAside: number;
    todayPrincipalToSetAside: number;
  }[];
  totals: {
    totalLoanSanctioned: number;
    totalLoanAllocatedToStock: number;
    totalStockRemainingAtCost: number;
    totalLoanCashInBox: number;
    totalAmountRepaid: number;
    totalRemainingToRepay: number;
    totalSalesRevenue: number;
    totalPrincipalRecoveredFromSales: number;
    totalNetProfit: number;
    todayTotalRevenueFromLoanStock: number;
    todayTotalPrincipalToSeparate: number;
    todayTotalProfitFromLoanStock: number;
    totalWalletBalance: number;
    totalRotationCount: number;
    totalEmiPaid: number;
  };
}

export class LoanAccountService {
  static getActiveShopId(): string {
    if (typeof localStorage !== 'undefined') {
      return (
        localStorage.getItem('kirana_active_shop_id') ||
        localStorage.getItem('smart_kirana_shop_id') ||
        'current_shop'
      );
    }
    return 'current_shop';
  }

  static getStoredSalePriority(loanId: string): LoanStockSalePriority {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(`kirana_loan_sale_priority_${loanId}`);
      if (val === 'LOAN_STOCK_FIRST' || val === 'OWN_STOCK_FIRST') {
        return val;
      }
    }
    return 'OWN_STOCK_FIRST';
  }

  static setStoredSalePriority(loanId: string, priority: LoanStockSalePriority): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`kirana_loan_sale_priority_${loanId}`, priority);
    }
  }

  /**
   * Returns all active loan accounts for the current shop
   */
  static async getAll(shopId?: string): Promise<LoanAccount[]> {
    const targetShopId = shopId || this.getActiveShopId();
    const all = await db.loan_accounts.toArray();
    return all
      .filter(
        (l) =>
          (!l.shop_id || l.shop_id === targetShopId || l.shop_id === 'current_shop') &&
          l.is_active !== false
      )
      .map((l) => ({
        ...l,
        stock_sale_priority: l.stock_sale_priority || this.getStoredSalePriority(l.id),
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  /**
   * Creates a new Loan Account in local Dexie and syncs to cloud outbox
   */
  static async create(input: CreateLoanAccountInput): Promise<LoanAccount> {
    if (!input.name.trim()) {
      throw new Error('Loan Name / Title is required (e.g., Mudra Loan ₹50,000)');
    }
    if (input.principal_amount <= 0) {
      throw new Error('Loan Principal Amount must be greater than ₹0');
    }

    const shopId = this.getActiveShopId();
    const now = new Date().toISOString();
    const priority: LoanStockSalePriority = input.stock_sale_priority || 'OWN_STOCK_FIRST';
    const loan: LoanAccount = {
      id: `loan-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      shop_id: shopId,
      name: input.name.trim(),
      lender_name: input.lender_name?.trim() || 'Bank / Microfinance Lender',
      principal_amount: roundCurrency(input.principal_amount),
      interest_rate_pct: input.interest_rate_pct ? Number(input.interest_rate_pct) : 0,
      emi_or_daily_target: input.emi_or_daily_target ? roundCurrency(input.emi_or_daily_target) : 0,
      amount_repaid: roundCurrency(input.amount_repaid || 0),
      stock_sale_priority: priority,
      is_active: true,
      notes: input.notes?.trim() || '',
      created_at: now,
      updated_at: now,
    };
    this.setStoredSalePriority(loan.id, priority);

    const openingTx: LoanWalletTransaction = {
      id: `lwt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      shop_id: shopId,
      loan_account_id: loan.id,
      tx_type: 'LOAN_OPENING',
      amount: loan.principal_amount,
      tx_date: now.slice(0, 10),
      notes: `Sanctioned loan credited: ${loan.name}`,
      created_at: now,
    };

    await db.transaction('rw', [db.loan_accounts, db.loan_wallet_transactions, db.sync_outbox], async () => {
      await db.loan_accounts.add(loan);
      await db.loan_wallet_transactions.add(openingTx);
      await db.queueSync(
        {
          table_name: 'loan_accounts',
          operation: 'INSERT',
          payload: loan as unknown as Record<string, unknown>,
          shop_id: shopId,
        },
        db.sync_outbox
      );
    });

    cloudSyncService.syncLoanAccount?.(loan);
    cloudSyncService.flushOutbox().catch(() => {});
    return loan;
  }

  /**
   * Updates an existing Loan Account (including recording loan repayment)
   */
  static async update(id: string, updates: Partial<CreateLoanAccountInput & { is_active?: boolean }>): Promise<void> {
    const existing = await db.loan_accounts.get(id);
    if (!existing) throw new Error(`Loan account not found: ${id}`);

    const patched: Partial<LoanAccount> = {
      ...updates,
      updated_at: new Date().toISOString(),
    };
    if (updates.name !== undefined) {
      patched.name = updates.name.trim() || existing.name;
    }
    if (updates.lender_name !== undefined) {
      patched.lender_name = updates.lender_name.trim() || 'Bank / Microfinance Lender';
    }
    if (updates.notes !== undefined) {
      patched.notes = updates.notes.trim();
    }
    if (updates.principal_amount !== undefined) {
      patched.principal_amount = roundCurrency(updates.principal_amount);
    }
    if (updates.emi_or_daily_target !== undefined) {
      patched.emi_or_daily_target = roundCurrency(updates.emi_or_daily_target);
    }
    if (updates.interest_rate_pct !== undefined) {
      patched.interest_rate_pct = Number(updates.interest_rate_pct) || 0;
    }
    if (updates.amount_repaid !== undefined) {
      patched.amount_repaid = roundCurrency(updates.amount_repaid);
    }
    if (updates.stock_sale_priority !== undefined) {
      patched.stock_sale_priority = updates.stock_sale_priority;
      this.setStoredSalePriority(id, updates.stock_sale_priority);
    }

    await db.transaction('rw', [db.loan_accounts, db.sync_outbox], async () => {
      await db.loan_accounts.update(id, patched);
      await db.queueSync(
        {
          table_name: 'loan_accounts',
          operation: 'UPDATE',
          payload: { id, ...patched },
          shop_id: existing.shop_id || 'current_shop',
        },
        db.sync_outbox
      );
    });

    const updated = await db.loan_accounts.get(id);
    if (updated) {
      cloudSyncService.syncLoanAccount?.(updated);
      cloudSyncService.flushOutbox().catch(() => {});
    }
  }

  /**
   * Records an explicit Loan Wallet Ledger entry (MATERIAL_PURCHASE, LOAN_SALE_RECOVERY, EMI_PAYMENT)
   */
  static async recordWalletTransaction(input: {
    loanAccountId: string;
    txType: LoanWalletTransactionType;
    amount: number;
    productId?: string | null;
    productName?: string;
    qty?: number;
    invoiceId?: string | null;
    principalComponent?: number;
    interestComponent?: number;
    txDate?: string;
    notes?: string;
  }): Promise<LoanWalletTransaction> {
    const cleanAmt = roundCurrency(Math.abs(input.amount));
    if (cleanAmt <= 0) throw new Error('Wallet transaction amount must be greater than ₹0');

    const shopId = this.getActiveShopId();
    const now = new Date().toISOString();
    const tx: LoanWalletTransaction = {
      id: `lwt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      shop_id: shopId,
      loan_account_id: input.loanAccountId,
      tx_type: input.txType,
      amount: cleanAmt,
      product_id: input.productId || null,
      product_name_snapshot: input.productName,
      qty: input.qty,
      invoice_id: input.invoiceId || null,
      principal_component: input.principalComponent,
      interest_component: input.interestComponent,
      tx_date: (input.txDate || now.slice(0, 10)).slice(0, 10),
      notes: input.notes?.trim() || undefined,
      created_at: now,
    };

    await db.loan_wallet_transactions.put(tx);
    return tx;
  }

  /**
   * Records a daily or periodic EMI / repayment toward a Loan Account and deducts from Loan Wallet
   */
  static async recordRepayment(
    loanId: string,
    repaymentAmount: number,
    options?: {
      principalComponent?: number;
      interestComponent?: number;
      txDate?: string;
      notes?: string;
    }
  ): Promise<LoanAccount> {
    if (repaymentAmount <= 0) throw new Error('Repayment amount must be positive');
    const existing = await db.loan_accounts.get(loanId);
    if (!existing) throw new Error('Loan account not found');

    const principalPaid =
      options?.principalComponent !== undefined
        ? roundCurrency(options.principalComponent)
        : roundCurrency(repaymentAmount);
    const nextRepaid = roundCurrency((existing.amount_repaid || 0) + principalPaid);
    await this.update(loanId, { amount_repaid: nextRepaid });

    await this.recordWalletTransaction({
      loanAccountId: loanId,
      txType: 'EMI_PAYMENT',
      amount: roundCurrency(repaymentAmount),
      principalComponent: principalPaid,
      interestComponent: roundCurrency(options?.interestComponent || 0),
      txDate: options?.txDate,
      notes: options?.notes || `EMI / Loan Repayment (${existing.name})`,
    });

    return (await db.loan_accounts.get(loanId))!;
  }

  /**
   * Deletes a Loan Account and unlinks any products referencing it
   */
  static async delete(id: string): Promise<void> {
    const existing = await db.loan_accounts.get(id);
    const shopId = existing?.shop_id || this.getActiveShopId();
    const nowIso = new Date().toISOString();

    await db.transaction('rw', [db.loan_accounts, db.products, db.sync_outbox], async () => {
      const linkedProducts = await db.products.where('loan_account_id').equals(id).toArray();
      for (const prod of linkedProducts) {
        const updates = {
          loan_account_id: null,
          is_loan_funded: false,
          updated_at: nowIso,
        };
        await db.products.update(prod.id, updates);
        await db.queueSync(
          {
            table_name: 'products',
            operation: 'UPDATE',
            payload: { id: prod.id, ...updates },
            shop_id: prod.shop_id || shopId,
          },
          db.sync_outbox
        );
      }

      await db.loan_accounts.delete(id);
      await db.queueSync(
        {
          table_name: 'loan_accounts',
          operation: 'DELETE',
          payload: { id },
          shop_id: shopId,
        },
        db.sync_outbox
      );
    });
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`kirana_loan_sale_priority_${id}`);
    }
    cloudSyncService.deleteLoanAccount?.(id);
    cloudSyncService.flushOutbox().catch(() => {});
  }

  /**
   * Generates comprehensive Vyapar-style Loan-Funded Inventory, Purchase, Sales, Profit & Daily Set-Aside Report
   */
  static async getLoanFundedInventoryReport(params?: {
    loanAccountId?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<LoanInventoryReportData> {
    const [allLoans, allProducts, allLogs, allInvoices, allSaleItems, allLots, allLotAllocations, allWalletTxs] = await Promise.all([
      this.getAll(),
      db.products.toArray(),
      db.inventory_logs.toArray(),
      db.sales_invoices.toArray(),
      db.sale_items.toArray(),
      db.inventory_lots.toArray(),
      db.sale_item_lot_allocations.toArray(),
      db.loan_wallet_transactions.toArray().catch(() => [] as LoanWalletTransaction[]),
    ]);

    const loanMap = new Map<string, LoanAccount>(allLoans.map((l) => [l.id, l]));
    const toLocalDateStr = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayLocalStr = toLocalDateStr(new Date());

    const isDateInRange = (isoDate: string): boolean => {
      if (!params?.startDate && !params?.endDate) return true;
      const t = new Date(isoDate).getTime();
      const start = params.startDate ? new Date(`${params.startDate}T00:00:00`).getTime() : 0;
      const end = params.endDate ? new Date(`${params.endDate}T23:59:59.999`).getTime() : Infinity;
      return t >= start && t <= end;
    };

    const completedInvoices = allInvoices.filter((inv) => inv.status === 'COMPLETED');
    const completedInvoiceMap = new Map<string, SalesInvoice>(
      completedInvoices.map((inv) => [inv.id, inv])
    );

    // Determine which products are loan-funded (via product.loan_account_id, PURCHASE_IN logs, or LOAN inventory_lots)
    const productLoanMap = new Map<string, string>();
    for (const p of allProducts) {
      if (p.loan_account_id) {
        productLoanMap.set(p.id, p.loan_account_id);
      }
    }
    for (const log of allLogs) {
      if (log.loan_account_id && log.reason_type === 'PURCHASE_IN') {
        productLoanMap.set(log.product_id, log.loan_account_id);
      }
    }
    for (const lot of allLots) {
      if (lot.funding_source === 'LOAN' && lot.loan_account_id) {
        productLoanMap.set(lot.product_id, lot.loan_account_id);
      }
    }

    const productMap = new Map<string, Product>(allProducts.map((p) => [p.id, p]));

    // Filter by selected loanAccountId if requested
    const targetLoanFilter =
      params?.loanAccountId && params.loanAccountId !== 'ALL' ? params.loanAccountId : null;

    // Aggregate Purchases from Loan Capital per Product
    const purchaseAggByProduct = new Map<string, { qty: number; totalCost: number; loanId: string }>();
    for (const log of allLogs) {
      if (log.reason_type !== 'PURCHASE_IN' || log.change_qty <= 0) continue;
      if (!isDateInRange(log.created_at)) continue;

      const prod = productMap.get(log.product_id);
      const effectiveLoanId = log.loan_account_id || prod?.loan_account_id || null;
      if (!effectiveLoanId) continue;
      if (targetLoanFilter && effectiveLoanId !== targetLoanFilter) continue;

      const prev = purchaseAggByProduct.get(log.product_id) || {
        qty: 0,
        totalCost: 0,
        loanId: effectiveLoanId,
      };
      const qty = roundQty(log.change_qty);
      const cost = roundCurrency(qty * log.unit_cost_at_time);
      prev.qty = roundQty(prev.qty + qty);
      prev.totalCost = roundCurrency(prev.totalCost + cost);
      purchaseAggByProduct.set(log.product_id, prev);
    }

    // Aggregate Sales (Period + Today's Daily Separation Box) per Product
    const salesAggByProduct = new Map<
      string,
      {
        qtySold: number;
        revenue: number;
        cogs: number;
        todayQty: number;
        todayRevenue: number;
        todayCogs: number;
      }
    >();

    const allocatedSaleItemIds = new Set(allLotAllocations.map((a) => a.sale_item_id));

    // 1. Exact FIFO Lot Allocations (strictly counts ONLY loan-funded lot units sold)
    for (const alloc of allLotAllocations) {
      if (alloc.funding_source !== 'LOAN' || !alloc.loan_account_id) continue;
      if (targetLoanFilter && alloc.loan_account_id !== targetLoanFilter) continue;

      const inv = completedInvoiceMap.get(alloc.invoice_id);
      if (!inv) continue;

      const isToday = toLocalDateStr(new Date(inv.created_at)) === todayLocalStr;
      const inRange = isDateInRange(inv.created_at);
      if (!inRange && !isToday) continue;

      const prev = salesAggByProduct.get(alloc.product_id) || {
        qtySold: 0,
        revenue: 0,
        cogs: 0,
        todayQty: 0,
        todayRevenue: 0,
        todayCogs: 0,
      };

      if (inRange) {
        prev.qtySold = roundQty(prev.qtySold + alloc.qty_allocated);
        prev.revenue = roundCurrency(prev.revenue + alloc.revenue_amount);
        prev.cogs = roundCurrency(prev.cogs + alloc.cogs_amount);
      }
      if (isToday) {
        prev.todayQty = roundQty(prev.todayQty + alloc.qty_allocated);
        prev.todayRevenue = roundCurrency(prev.todayRevenue + alloc.revenue_amount);
        prev.todayCogs = roundCurrency(prev.todayCogs + alloc.cogs_amount);
      }

      salesAggByProduct.set(alloc.product_id, prev);
    }

    // 2. Legacy fallback for sale_items recorded before inventory_lots existed
    for (const item of allSaleItems) {
      if (allocatedSaleItemIds.has(item.id)) continue;
      const inv = completedInvoiceMap.get(item.invoice_id);
      if (!inv) continue;

      const prod = productMap.get(item.product_id);
      const effectiveLoanId =
        item.loan_account_id || prod?.loan_account_id || productLoanMap.get(item.product_id) || null;
      if (!effectiveLoanId) continue;
      if (targetLoanFilter && effectiveLoanId !== targetLoanFilter) continue;

      const isToday = toLocalDateStr(new Date(inv.created_at)) === todayLocalStr;
      const inRange = isDateInRange(inv.created_at);
      if (!inRange && !isToday) continue;

      const prev = salesAggByProduct.get(item.product_id) || {
        qtySold: 0,
        revenue: 0,
        cogs: 0,
        todayQty: 0,
        todayRevenue: 0,
        todayCogs: 0,
      };

      const itemCogs = roundCurrency(item.qty * item.unit_purchase_cost);
      if (inRange) {
        prev.qtySold = roundQty(prev.qtySold + item.qty);
        prev.revenue = roundCurrency(prev.revenue + item.line_total);
        prev.cogs = roundCurrency(prev.cogs + itemCogs);
      }
      if (isToday) {
        prev.todayQty = roundQty(prev.todayQty + item.qty);
        prev.todayRevenue = roundCurrency(prev.todayRevenue + item.line_total);
        prev.todayCogs = roundCurrency(prev.todayCogs + itemCogs);
      }

      salesAggByProduct.set(item.product_id, prev);
    }

    // Group active LOAN lots per product so remaining stock reflects ONLY loan-funded stock (never own-capital shelf stock)
    const loanLotsByProduct = new Map<string, typeof allLots>();
    for (const lot of allLots) {
      if (lot.funding_source !== 'LOAN' || !lot.loan_account_id) continue;
      if (targetLoanFilter && lot.loan_account_id !== targetLoanFilter) continue;
      const list = loanLotsByProduct.get(lot.product_id) || [];
      list.push(lot);
      loanLotsByProduct.set(lot.product_id, list);
    }

    // Build Product Performance Rows
    const productRows: LoanProductPerformanceRow[] = [];
    for (const prod of allProducts) {
      const loanId = prod.loan_account_id || productLoanMap.get(prod.id);
      if (!loanId) continue;
      if (targetLoanFilter && loanId !== targetLoanFilter) continue;

      const loanAcc = loanMap.get(loanId);
      const purch = purchaseAggByProduct.get(prod.id) || {
        qty: 0,
        totalCost: 0,
        loanId,
      };
      const sales = salesAggByProduct.get(prod.id) || {
        qtySold: 0,
        revenue: 0,
        cogs: 0,
        todayQty: 0,
        todayRevenue: 0,
        todayCogs: 0,
      };

      const prodLoanLots = loanLotsByProduct.get(prod.id) || [];
      const hasLoanLots = prodLoanLots.length > 0;
      const purchasedQtyFromLoan = hasLoanLots
        ? roundQty(
            prodLoanLots
              .filter((l) => isDateInRange(l.created_at))
              .reduce((s, l) => s + Math.max(0, Number(l.initial_qty) || 0), 0)
          )
        : purch.qty;
      const totalPurchaseCostFromLoan = hasLoanLots
        ? roundCurrency(
            prodLoanLots
              .filter((l) => isDateInRange(l.created_at))
              .reduce((s, l) => s + Math.max(0, Number(l.initial_qty) || 0) * Number(l.unit_cost || 0), 0)
          )
        : purch.totalCost;
      const remainingLoanQty = hasLoanLots
        ? roundQty(prodLoanLots.reduce((s, l) => s + Math.max(0, Number(l.remaining_qty) || 0), 0))
        : prod.current_stock;
      const remainingLoanCost = hasLoanLots
        ? roundCurrency(prodLoanLots.reduce((s, l) => s + Math.max(0, Number(l.remaining_qty) || 0) * Number(l.unit_cost || 0), 0))
        : roundCurrency(prod.current_stock * prod.purchase_price);
      const remainingLoanRetail = roundCurrency(remainingLoanQty * prod.selling_price);

      const netProfit = roundCurrency(sales.revenue - sales.cogs);
      const marginPct = sales.revenue > 0 ? Math.round((netProfit / sales.revenue) * 1000) / 10 : 0;
      const todayProfit = roundCurrency(sales.todayRevenue - sales.todayCogs);

      productRows.push({
        productId: prod.id,
        productName: prod.name,
        category: prod.category || 'General',
        unitType: prod.unit_type,
        loanAccountId: loanId,
        loanAccountName: loanAcc?.name || 'Loan Account',
        lenderName: loanAcc?.lender_name || 'Lender',
        purchasedQtyFromLoan,
        totalPurchaseCostFromLoan,
        currentStock: remainingLoanQty,
        currentStockCostValuation: remainingLoanCost,
        currentStockRetailValuation: remainingLoanRetail,
        totalQtySold: sales.qtySold,
        totalSalesRevenue: sales.revenue,
        totalSalesCogs: sales.cogs,
        totalNetProfit: netProfit,
        profitMarginPct: marginPct,
        todayQtySold: sales.todayQty,
        todaySalesRevenue: sales.todayRevenue,
        todayPrincipalCogsToSeparate: sales.todayCogs,
        todayNetProfit: todayProfit,
      });
    }

    // Build Loan Account Summary Rows
    const filteredLoans = targetLoanFilter
      ? allLoans.filter((l) => l.id === targetLoanFilter)
      : allLoans;

    const loanAccounts: LoanAccountSummaryRow[] = filteredLoans.map((loan) => {
      const rowsForLoan = productRows.filter((r) => r.loanAccountId === loan.id);
      const totalPurchasedFromLoan = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.totalPurchaseCostFromLoan, 0)
      );
      const currentStockValuationAtCost = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.currentStockCostValuation, 0)
      );
      const currentStockValuationAtRetail = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.currentStockRetailValuation, 0)
      );
      const totalSalesRevenue = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.totalSalesRevenue, 0)
      );
      const totalPrincipalRecoveredViaSales = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.totalSalesCogs, 0)
      );
      const totalNetProfitGenerated = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.totalNetProfit, 0)
      );
      const todaySalesRevenue = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.todaySalesRevenue, 0)
      );
      const todayPrincipalToSetAside = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.todayPrincipalCogsToSeparate, 0)
      );
      const todayProfitEarned = roundCurrency(
        rowsForLoan.reduce((s, r) => s + r.todayNetProfit, 0)
      );

      const amountRepaid = roundCurrency(loan.amount_repaid || 0);
      const remainingLoanToRepay = roundCurrency(Math.max(0, loan.principal_amount - amountRepaid));
      // Rotating Loan Capital Box: Cash currently available in the loan box (unspent + recovered via sales - restocked - repaid)
      const cashInLoanBox = roundCurrency(
        Math.max(0, remainingLoanToRepay - currentStockValuationAtCost)
      );
      const repaymentProgressPct =
        loan.principal_amount > 0
          ? Math.min(100, Math.round((amountRepaid / loan.principal_amount) * 1000) / 10)
          : 0;

      // Compounding Loan Wallet Balance:
      // Credits: Principal Opening + Full Loan Sales (Cost + Profit)
      // Debits: Material Purchases + EMI Payments
      const loanTxs = allWalletTxs.filter((t) => t.loan_account_id === loan.id);
      const hasLedgerOpening = loanTxs.some((t) => t.tx_type === 'LOAN_OPENING');
      const totalEmiFromLedger = roundCurrency(
        loanTxs.filter((t) => t.tx_type === 'EMI_PAYMENT').reduce((s, t) => s + t.amount, 0)
      );
      const totalEmiPaid = totalEmiFromLedger > 0 ? totalEmiFromLedger : amountRepaid;

      let walletBalance: number;
      if (hasLedgerOpening) {
        const credits = loanTxs
          .filter((t) => t.tx_type === 'LOAN_OPENING' || t.tx_type === 'LOAN_SALE_RECOVERY')
          .reduce((s, t) => s + t.amount, 0);
        const debits = loanTxs
          .filter((t) => t.tx_type === 'MATERIAL_PURCHASE' || t.tx_type === 'EMI_PAYMENT')
          .reduce((s, t) => s + t.amount, 0);
        walletBalance = roundCurrency(Math.max(0, credits - debits));
      } else {
        // Backward-compatible calculation for loans created before wallet ledger
        walletBalance = roundCurrency(
          Math.max(0, loan.principal_amount + totalSalesRevenue - totalPurchasedFromLoan - totalEmiPaid)
        );
      }

      const rotationCount =
        loan.principal_amount > 0
          ? Math.round((totalPurchasedFromLoan / loan.principal_amount) * 100) / 100
          : 0;

      return {
        loanAccount: loan,
        linkedProductsCount: rowsForLoan.length,
        totalPurchasedFromLoan,
        unallocatedLoanBalance: roundCurrency(
          Math.max(0, loan.principal_amount - totalPurchasedFromLoan)
        ),
        cashInLoanBox,
        totalCapitalPool: remainingLoanToRepay,
        repaymentProgressPct,
        currentStockValuationAtCost,
        currentStockValuationAtRetail,
        totalSalesRevenue,
        totalPrincipalRecoveredViaSales,
        totalNetProfitGenerated,
        todaySalesRevenue,
        todayPrincipalToSetAside,
        todayProfitEarned,
        remainingLoanToRepay,
        walletBalance,
        totalEmiPaid,
        rotationCount,
      };
    });

    // Build Categorical Breakdown of Loan-Funded Products
    const catMap = new Map<
      string,
      {
        category: string;
        productsCount: number;
        purchasedCostFromLoan: number;
        currentStockCost: number;
        salesRevenue: number;
        cogsRecovered: number;
        netProfit: number;
        todayRevenueToSetAside: number;
        todayPrincipalToSetAside: number;
      }
    >();

    for (const r of productRows) {
      const existing = catMap.get(r.category) || {
        category: r.category,
        productsCount: 0,
        purchasedCostFromLoan: 0,
        currentStockCost: 0,
        salesRevenue: 0,
        cogsRecovered: 0,
        netProfit: 0,
        todayRevenueToSetAside: 0,
        todayPrincipalToSetAside: 0,
      };
      existing.productsCount += 1;
      existing.purchasedCostFromLoan = roundCurrency(
        existing.purchasedCostFromLoan + r.totalPurchaseCostFromLoan
      );
      existing.currentStockCost = roundCurrency(
        existing.currentStockCost + r.currentStockCostValuation
      );
      existing.salesRevenue = roundCurrency(existing.salesRevenue + r.totalSalesRevenue);
      existing.cogsRecovered = roundCurrency(existing.cogsRecovered + r.totalSalesCogs);
      existing.netProfit = roundCurrency(existing.netProfit + r.totalNetProfit);
      existing.todayRevenueToSetAside = roundCurrency(
        existing.todayRevenueToSetAside + r.todaySalesRevenue
      );
      existing.todayPrincipalToSetAside = roundCurrency(
        existing.todayPrincipalToSetAside + r.todayPrincipalCogsToSeparate
      );
      catMap.set(r.category, existing);
    }

    const categorySummary = Array.from(catMap.values()).sort(
      (a, b) => b.salesRevenue - a.salesRevenue
    );

    const totals = {
      totalLoanSanctioned: roundCurrency(
        filteredLoans.reduce((s, l) => s + l.principal_amount, 0)
      ),
      totalLoanAllocatedToStock: roundCurrency(
        productRows.reduce((s, r) => s + r.totalPurchaseCostFromLoan, 0)
      ),
      totalStockRemainingAtCost: roundCurrency(
        productRows.reduce((s, r) => s + r.currentStockCostValuation, 0)
      ),
      totalLoanCashInBox: roundCurrency(
        loanAccounts.reduce((s, l) => s + l.cashInLoanBox, 0)
      ),
      totalAmountRepaid: roundCurrency(
        filteredLoans.reduce((s, l) => s + (l.amount_repaid || 0), 0)
      ),
      totalRemainingToRepay: roundCurrency(
        loanAccounts.reduce((s, l) => s + l.remainingLoanToRepay, 0)
      ),
      totalSalesRevenue: roundCurrency(productRows.reduce((s, r) => s + r.totalSalesRevenue, 0)),
      totalPrincipalRecoveredFromSales: roundCurrency(
        productRows.reduce((s, r) => s + r.totalSalesCogs, 0)
      ),
      totalNetProfit: roundCurrency(productRows.reduce((s, r) => s + r.totalNetProfit, 0)),
      todayTotalRevenueFromLoanStock: roundCurrency(
        productRows.reduce((s, r) => s + r.todaySalesRevenue, 0)
      ),
      todayTotalPrincipalToSeparate: roundCurrency(
        productRows.reduce((s, r) => s + r.todayPrincipalCogsToSeparate, 0)
      ),
      todayTotalProfitFromLoanStock: roundCurrency(
        productRows.reduce((s, r) => s + r.todayNetProfit, 0)
      ),
      totalWalletBalance: roundCurrency(
        loanAccounts.reduce((s, l) => s + l.walletBalance, 0)
      ),
      totalRotationCount:
        filteredLoans.reduce((s, l) => s + l.principal_amount, 0) > 0
          ? Math.round(
              (productRows.reduce((s, r) => s + r.totalPurchaseCostFromLoan, 0) /
                filteredLoans.reduce((s, l) => s + l.principal_amount, 0)) *
                100
            ) / 100
          : 0,
      totalEmiPaid: roundCurrency(
        loanAccounts.reduce((s, l) => s + l.totalEmiPaid, 0)
      ),
    };

    const walletTransactions = allWalletTxs
      .filter((t) => !targetLoanFilter || t.loan_account_id === targetLoanFilter)
      .filter((t) => isDateInRange(t.created_at || `${t.tx_date}T12:00:00`))
      .sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.created_at.localeCompare(a.created_at));

    return {
      loanAccounts,
      productRows,
      walletTransactions,
      categorySummary,
      totals,
    };
  }
}

