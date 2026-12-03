import React, { useState, useEffect } from 'react';
import { ShopProfile, SalesInvoice, PaymentMode, Customer, SaleItem, Product, LoanAccount, LoanStockSalePriority } from '../../types';
import { db } from '../../db/db';
import { ReportsService, DateFilterRange } from '../../services/reportsService';
import { LoanAccountService, LoanInventoryReportData, LoanAccountSummaryRow } from '../../services/loanAccountService';
import { InventoryService } from '../../services/inventoryService';
import { SecurityAuditService } from '../../services/securityAuditService';
import { GallaService } from '../../services/gallaService';
import { ReceiptModal } from '../pos/ReceiptModal';
import { SalesReturnModal } from '../pos/SalesReturnModal';
import { CustomerPassbookDrawer } from '../khata/CustomerPassbookDrawer';
import { RestockAlertsView } from '../inventory/RestockAlertsView';
import {
  TimeWiseProfitTrendChart,
  ProductMarginDistributionChart,
  KhataAgingDistributionChart,
  StockCapitalDistributionChart,
  GallaAndTaxOverview,
} from './ReportsDashboardCharts';
import { formatINR } from '../../utils/math';
import {
  BarChart3,
  FileSpreadsheet,
  Download,
  Calendar,
  DollarSign,
  TrendingUp,
  ShoppingBag,
  Users,
  Package,
  Layers,
  RotateCcw,
  AlertTriangle,
  Eye,
  Trash2,
  X,
  Clock,
  Truck,
  Receipt,
  FileText,
  Send,
  CheckCircle,
  HelpCircle,
  Landmark,
  Plus,
  Sparkles,
  Coins,
  HeartHandshake,
  Edit3,
  ShieldAlert,
  Lock,
} from 'lucide-react';

interface ReportsViewProps {
  shopProfile?: ShopProfile | null;
  onDataChanged?: () => void;
}

export type ReportTab =
  | 'pnl'
  | 'products'
  | 'udhari'
  | 'inventory'
  | 'reorder'
  | 'galla'
  | 'returns'
  | 'tax'
  | 'invoices'
  | 'loans'
  | 'customer_statement';

export type DatePreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'THIS_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_YEAR'
  | 'ALL'
  | 'CUSTOM';

function downloadFileBlob(buffer: ArrayBuffer | Uint8Array, filename: string, mimeType: string) {
  const blob = new Blob([buffer as any], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ReportsView: React.FC<ReportsViewProps> = ({ shopProfile, onDataChanged }) => {
  const toLocalYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const [activeTab, setActiveTab] = useState<ReportTab>('pnl');
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => toLocalYmd(new Date()));
  const [isLoading, setIsLoading] = useState(false);

  // Customer Custom Date Range Statement States
  const [allCustomersList, setAllCustomersList] = useState<Customer[]>([]);
  const [selectedStatementCustomerId, setSelectedStatementCustomerId] = useState<string>('');
  const [customerStatementData, setCustomerStatementData] = useState<any>(null);

  // 7 Standardized Reports Data States
  const [pnlData, setPnlData] = useState<any>(null);
  const [productsData, setProductsData] = useState<any[]>([]);
  const [udhariData, setUdhariData] = useState<any>(null);
  const [inventoryData, setInventoryData] = useState<any>(null);
  const [reorderData, setReorderData] = useState<any>(null);
  const [allStoreProducts, setAllStoreProducts] = useState<Product[]>([]);
  const [gallaData, setGallaData] = useState<any>(null);
  const [returnsData, setReturnsData] = useState<any>(null);
  const [taxData, setTaxData] = useState<any>(null);
  const [invoicesData, setInvoicesData] = useState<SalesInvoice[]>([]);
  const [loanReportData, setLoanReportData] = useState<LoanInventoryReportData | null>(null);
  const [selectedLoanFilterId, setSelectedLoanFilterId] = useState<string>('ALL');
  const [showAddLoanForm, setShowAddLoanForm] = useState<boolean>(false);
  const [newLoanTitle, setNewLoanTitle] = useState<string>('');
  const [newLoanLender, setNewLoanLender] = useState<string>('');
  const [newLoanAmount, setNewLoanAmount] = useState<number>(0);
  const [newLoanEmi, setNewLoanEmi] = useState<number>(0);
  const [newLoanInterest, setNewLoanInterest] = useState<number>(0);
  const [newLoanPriority, setNewLoanPriority] = useState<LoanStockSalePriority>('OWN_STOCK_FIRST');

  // Edit Loan Account Modal State
  const [editingLoan, setEditingLoan] = useState<LoanAccount | null>(null);
  const [editLoanName, setEditLoanName] = useState<string>('');
  const [editLoanLender, setEditLoanLender] = useState<string>('');
  const [editLoanPrincipal, setEditLoanPrincipal] = useState<number>(0);
  const [editLoanEmi, setEditLoanEmi] = useState<number>(0);
  const [editLoanInterest, setEditLoanInterest] = useState<number>(0);
  const [editLoanRepaid, setEditLoanRepaid] = useState<number>(0);
  const [editLoanPriority, setEditLoanPriority] = useState<LoanStockSalePriority>('OWN_STOCK_FIRST');
  const [editLoanNotes, setEditLoanNotes] = useState<string>('');
  const [isSavingEditLoan, setIsSavingEditLoan] = useState<boolean>(false);
  const [editLoanError, setEditLoanError] = useState<string | null>(null);

  // Pay EMI / Custom Repayment Modal State
  const [repayLoanTarget, setRepayLoanTarget] = useState<LoanAccountSummaryRow | null>(null);
  const [repayAmount, setRepayAmount] = useState<number>(0);
  const [isRecordingRepay, setIsRecordingRepay] = useState<boolean>(false);
  const [repayError, setRepayError] = useState<string | null>(null);

  // Buy Material from Loan Wallet Modal State
  const [showBuyFromLoanModal, setShowBuyFromLoanModal] = useState<boolean>(false);
  const [buyLoanId, setBuyLoanId] = useState<string>('');
  const [buyProductId, setBuyProductId] = useState<string>('');
  const [buyQty, setBuyQty] = useState<number>(1);
  const [buyUnitCost, setBuyUnitCost] = useState<number>(0);
  const [buyNotes, setBuyNotes] = useState<string>('');
  const [isBuyingFromLoan, setIsBuyingFromLoan] = useState<boolean>(false);
  const [buyLoanError, setBuyLoanError] = useState<string | null>(null);

  // Owner PIN Authentication Modal for Loan Deletion
  const [deleteLoanAuthTarget, setDeleteLoanAuthTarget] = useState<LoanAccount | null>(null);
  const [deleteLoanPin, setDeleteLoanPin] = useState<string>('');
  const [deleteLoanPinError, setDeleteLoanPinError] = useState<string | null>(null);
  const [isDeletingLoan, setIsDeletingLoan] = useState<boolean>(false);

  // Invoices Multi-Select & Actions
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [isBulkVoiding, setIsBulkVoiding] = useState(false);

  // View Receipt Slip Modal State
  const [viewReceiptInvoice, setViewReceiptInvoice] = useState<SalesInvoice | null>(null);
  const [viewReceiptItems, setViewReceiptItems] = useState<SaleItem[]>([]);
  const [viewReceiptCustomer, setViewReceiptCustomer] = useState<Customer | null>(null);

  // Sales Return & Credit Note Modal State (Iteration 3)
  const [returnInvoice, setReturnInvoice] = useState<SalesInvoice | null>(null);

  // Graphical Dashboard vs Tabular Audit Register Switcher
  const [viewMode, setViewMode] = useState<'dashboard' | 'tabular'>('dashboard');

  // Customer Passbook / Detailed Pending Bills Drawer State
  const [passbookCustomer, setPassbookCustomer] = useState<Customer | null>(null);
  const [isPassbookOpen, setIsPassbookOpen] = useState(false);
  const [passbookInitialTab, setPassbookInitialTab] = useState<'ledger' | 'bills'>('bills');

  const defaultProfile: ShopProfile = shopProfile || {
    id: 'current_shop',
    shop_name: 'Smart Kirana & General Store',
    owner_name: 'Store Owner',
    phone: '9876543210',
    upi_vpa: 'kirana@upi',
    address: 'Main Market Road',
    gst_footer_note: '',
    updated_at: new Date().toISOString(),
  };

  const getDateRange = (): DateFilterRange | undefined => {
    if (datePreset === 'ALL') return undefined;

    const toLocalDateStr = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const now = new Date();
    const todayStr = toLocalDateStr(now);

    if (datePreset === 'TODAY') {
      return { startDate: todayStr, endDate: todayStr };
    }
    if (datePreset === 'YESTERDAY') {
      const y = toLocalDateStr(new Date(Date.now() - 86400000));
      return { startDate: y, endDate: y };
    }
    if (datePreset === 'THIS_WEEK') {
      const w = toLocalDateStr(new Date(Date.now() - 7 * 86400000));
      return { startDate: w, endDate: todayStr };
    }
    if (datePreset === 'THIS_MONTH') {
      const m = toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), 1));
      return { startDate: m, endDate: todayStr };
    }
    if (datePreset === 'THIS_QUARTER') {
      const q = toLocalDateStr(new Date(Date.now() - 90 * 86400000));
      return { startDate: q, endDate: todayStr };
    }
    if (datePreset === 'THIS_YEAR') {
      const yr = toLocalDateStr(new Date(now.getFullYear(), 0, 1));
      return { startDate: yr, endDate: todayStr };
    }
    if (datePreset === 'CUSTOM') {
      return {
        startDate: customStartDate || todayStr,
        endDate: customEndDate || todayStr,
      };
    }
    return undefined;
  };

  useEffect(() => {
    loadAllReports();
  }, [datePreset, customStartDate, customEndDate, activeTab, viewMode, selectedLoanFilterId, selectedStatementCustomerId]);

  // Dynamically refresh reports whenever local Dexie DB or multi-device WebSocket/REST sync updates data
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleDbUpdated = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadAllReports();
      }, 250);
    };
    window.addEventListener('kirana-db-updated', handleDbUpdated);
    return () => {
      window.removeEventListener('kirana-db-updated', handleDbUpdated);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [datePreset, customStartDate, customEndDate, activeTab, viewMode, selectedLoanFilterId, selectedStatementCustomerId]);

  const loadAllReports = async () => {
    setIsLoading(true);
    const range = getDateRange();

    try {
      if (viewMode === 'dashboard') {
        const [pnl, udh, invVal, gal, tx, loanRep] = await Promise.all([
          ReportsService.getProfitAndLossData(range),
          ReportsService.getCustomerKhataAgingData(),
          ReportsService.getStockValuationAndDeadStockData(),
          ReportsService.getDailyGallaShiftAuditData(range),
          ReportsService.getHsnTaxSummaryData(range),
          ReportsService.getLoanInventoryReportData(range, selectedLoanFilterId),
        ]);
        setPnlData(pnl);
        setProductsData(pnl.itemWise || []);
        setUdhariData(udh);
        setInventoryData(invVal);
        setGallaData(gal);
        setTaxData(tx);
        setLoanReportData(loanRep);
      } else {
        if (activeTab === 'pnl' || activeTab === 'products') {
          const pnl = await ReportsService.getProfitAndLossData(range);
          setPnlData(pnl);
          setProductsData(pnl.itemWise || []);
        } else if (activeTab === 'udhari') {
          const udh = await ReportsService.getCustomerKhataAgingData();
          setUdhariData(udh);
        } else if (activeTab === 'inventory') {
          const invVal = await ReportsService.getStockValuationAndDeadStockData();
          setInventoryData(invVal);
        } else if (activeTab === 'reorder') {
          const [reord, prods] = await Promise.all([
            ReportsService.getSmartWholesalerReorderData(),
            db.products.toArray(),
          ]);
          setReorderData(reord);
          setAllStoreProducts(prods);
        } else if (activeTab === 'galla') {
          const gal = await ReportsService.getDailyGallaShiftAuditData(range);
          setGallaData(gal);
        } else if (activeTab === 'returns') {
          const ret = await ReportsService.getSalesReturnAndStockAdjustmentData(range);
          setReturnsData(ret);
        } else if (activeTab === 'tax') {
          const tx = await ReportsService.getHsnTaxSummaryData(range);
          setTaxData(tx);
        } else if (activeTab === 'invoices') {
          const invs = await ReportsService.getBillRegisterData(range);
          setInvoicesData(invs);
        } else if (activeTab === 'loans') {
          const loanRep = await ReportsService.getLoanInventoryReportData(range, selectedLoanFilterId);
          setLoanReportData(loanRep);
        } else if (activeTab === 'customer_statement') {
          const custs = await db.customers.toArray();
          const nonWalkIn = custs
            .filter((c) => c.id !== '0000-WALK-IN')
            .sort((a, b) => (b.current_udhari_balance || 0) - (a.current_udhari_balance || 0));
          setAllCustomersList(nonWalkIn);
          const targetCustId = selectedStatementCustomerId || nonWalkIn[0]?.id || '';
          if (!selectedStatementCustomerId && targetCustId) {
            setSelectedStatementCustomerId(targetCustId);
          }
          if (targetCustId) {
            const stmt = await ReportsService.getCustomerPurchaseStatementData(targetCustId, range);
            setCustomerStatementData(stmt);
          } else {
            setCustomerStatementData(null);
          }
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Download Master 7-Sheet Vyapar Excel Workbook
  const handleDownloadMasterExcel = async () => {
    try {
      const range = getDateRange();
      const xlsxBuffer = await ReportsService.generateVyaparMasterExcelPack(defaultProfile, range);
      const dateStr = new Date().toISOString().split('T')[0];
      downloadFileBlob(
        xlsxBuffer,
        `Vyapar_Master_Pack_7_Sheets_${dateStr}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (err: any) {
      alert(`Master Excel generation failed: ${err.message}`);
    }
  };

  // Download Tab-Specific Formatted Excel (.xlsx)
  const handleExportCurrentExcel = async () => {
    const range = getDateRange();
    const dateStr = new Date().toISOString().split('T')[0];
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    try {
      if (activeTab === 'pnl' || activeTab === 'products') {
        const res = await ReportsService.generateProfitAndLossReport(defaultProfile, range);
        downloadFileBlob(res.xlsxBuffer, `Profit_Loss_Report_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'udhari') {
        const res = await ReportsService.generateCustomerKhataAgingReport(defaultProfile);
        downloadFileBlob(res.xlsxBuffer, `Khata_Aging_Recovery_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'inventory') {
        const res = await ReportsService.generateStockValuationReport(defaultProfile);
        downloadFileBlob(res.xlsxBuffer, `Stock_Valuation_DeadStock_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'reorder') {
        const res = await ReportsService.generateWholesalerReorderReport(defaultProfile);
        downloadFileBlob(res.xlsxBuffer, `Wholesaler_Reorder_Sheet_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'galla') {
        const res = await ReportsService.generateGallaAuditReport(defaultProfile, range);
        downloadFileBlob(res.xlsxBuffer, `Galla_CashFlow_Audit_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'returns') {
        const res = await ReportsService.generateSalesReturnAuditReport(defaultProfile, range);
        downloadFileBlob(res.xlsxBuffer, `Returns_Adjustments_Audit_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'tax') {
        const res = await ReportsService.generateHsnTaxSummaryReport(defaultProfile, range);
        downloadFileBlob(res.xlsxBuffer, `HSN_GST_Tax_Summary_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'invoices') {
        const res = await ReportsService.generateBillRegisterReport(defaultProfile, range);
        downloadFileBlob(res.xlsxBuffer, `Daily_Bill_Register_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'loans') {
        const res = await ReportsService.generateLoanInventoryReport(defaultProfile, range, selectedLoanFilterId);
        downloadFileBlob(res.xlsxBuffer, `Loan_Stock_Sales_PnL_Report_${dateStr}.xlsx`, mime);
      } else if (activeTab === 'customer_statement') {
        if (!selectedStatementCustomerId) {
          alert('Please select a customer first.');
          return;
        }
        const res = await ReportsService.generateCustomerPurchaseStatementReport(
          defaultProfile,
          selectedStatementCustomerId,
          range
        );
        const custSlug = (res.data.customer?.name || 'Customer').replace(/\s+/g, '_');
        downloadFileBlob(res.xlsxBuffer, `Customer_Statement_${custSlug}_${dateStr}.xlsx`, mime);
      }
    } catch (err: any) {
      alert(`Excel export failed: ${err.message}`);
    }
  };

  // Export PDF Trigger
  const handleExportPdf = async () => {
    const range = getDateRange();
    const dateStr = new Date().toISOString().split('T')[0];
    const mime = 'application/pdf';

    try {
      let res: { pdfBuffer: ArrayBuffer };
      if (activeTab === 'pnl' || activeTab === 'products') {
        res = await ReportsService.generateProfitAndLossReport(defaultProfile, range);
        downloadFileBlob(res.pdfBuffer, `Profit_Loss_${dateStr}.pdf`, mime);
      } else if (activeTab === 'udhari') {
        res = await ReportsService.generateCustomerKhataAgingReport(defaultProfile);
        downloadFileBlob(res.pdfBuffer, `Khata_Aging_${dateStr}.pdf`, mime);
      } else if (activeTab === 'inventory') {
        res = await ReportsService.generateStockValuationReport(defaultProfile);
        downloadFileBlob(res.pdfBuffer, `Stock_Valuation_${dateStr}.pdf`, mime);
      } else if (activeTab === 'reorder') {
        res = await ReportsService.generateWholesalerReorderReport(defaultProfile);
        downloadFileBlob(res.pdfBuffer, `Wholesaler_Reorder_${dateStr}.pdf`, mime);
      } else if (activeTab === 'galla') {
        res = await ReportsService.generateGallaAuditReport(defaultProfile, range);
        downloadFileBlob(res.pdfBuffer, `Galla_Audit_${dateStr}.pdf`, mime);
      } else if (activeTab === 'returns') {
        res = await ReportsService.generateSalesReturnAuditReport(defaultProfile, range);
        downloadFileBlob(res.pdfBuffer, `Returns_Audit_${dateStr}.pdf`, mime);
      } else if (activeTab === 'tax') {
        res = await ReportsService.generateHsnTaxSummaryReport(defaultProfile, range);
        downloadFileBlob(res.pdfBuffer, `HSN_Tax_Summary_${dateStr}.pdf`, mime);
      } else if (activeTab === 'invoices') {
        res = await ReportsService.generateBillRegisterReport(defaultProfile, range);
        downloadFileBlob(res.pdfBuffer, `Bill_Register_${dateStr}.pdf`, mime);
      } else if (activeTab === 'loans') {
        res = await ReportsService.generateLoanInventoryReport(defaultProfile, range, selectedLoanFilterId);
        downloadFileBlob(res.pdfBuffer, `Loan_Stock_Sales_PnL_${dateStr}.pdf`, mime);
      } else if (activeTab === 'customer_statement') {
        if (!selectedStatementCustomerId) {
          alert('Please select a customer first.');
          return;
        }
        const stmtRes = await ReportsService.generateCustomerPurchaseStatementReport(
          defaultProfile,
          selectedStatementCustomerId,
          range
        );
        const custSlug = (stmtRes.data.customer?.name || 'Customer').replace(/\s+/g, '_');
        downloadFileBlob(stmtRes.pdfBuffer, `Customer_Statement_${custSlug}_${dateStr}.pdf`, mime);
      }
    } catch (err: any) {
      alert(`PDF export failed: ${err.message}`);
    }
  };

  // Void Invoice Action
  const handleVoidInvoice = async (inv: SalesInvoice) => {
    if (
      window.confirm(
        `Are you sure you want to VOID invoice ${inv.invoice_number}? This will restore product stock and reverse any added Udhari.`
      )
    ) {
      await GallaService.voidInvoice(inv.id);
      await loadAllReports();
      if (onDataChanged) onDataChanged();
    }
  };

  const handleToggleSelectAllInvoices = () => {
    if (selectedInvoiceIds.size === invoicesData.length && invoicesData.length > 0) {
      setSelectedInvoiceIds(new Set());
    } else {
      setSelectedInvoiceIds(new Set(invoicesData.map((inv) => inv.id)));
    }
  };

  const handleToggleSelectInvoice = (invId: string) => {
    const next = new Set(selectedInvoiceIds);
    if (next.has(invId)) {
      next.delete(invId);
    } else {
      next.add(invId);
    }
    setSelectedInvoiceIds(next);
  };

  const handleBulkVoidInvoices = async () => {
    if (selectedInvoiceIds.size === 0) return;
    if (
      !window.confirm(
        `Are you sure you want to VOID ${selectedInvoiceIds.size} selected invoices? This will restore product stock and reverse any added Udhari.`
      )
    ) {
      return;
    }

    setIsBulkVoiding(true);
    try {
      await GallaService.bulkVoidInvoices(Array.from(selectedInvoiceIds));
      setSelectedInvoiceIds(new Set());
      await loadAllReports();
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      alert(`Bulk void failed: ${err.message}`);
    } finally {
      setIsBulkVoiding(false);
    }
  };

  const handleViewSlip = async (inv: SalesInvoice) => {
    const items = await db.sale_items.where({ invoice_id: inv.id }).toArray();
    let cust: Customer | null = null;
    if (inv.customer_id) {
      cust = (await db.customers.get(inv.customer_id)) || null;
    }
    setViewReceiptItems(items);
    setViewReceiptCustomer(cust);
    setViewReceiptInvoice(inv);
  };

  const handleReturnCompleted = async () => {
    setReturnInvoice(null);
    await loadAllReports();
    if (onDataChanged) onDataChanged();
  };

  // 1-Click WhatsApp payment reminder generator
  const sendWhatsAppReminder = (customer: any) => {
    const text = encodeURIComponent(
      `Namaste ${customer.name} ji, this is a friendly reminder from ${defaultProfile.shop_name}. Your outstanding Khata balance is ${formatINR(customer.balance)}. Kindly pay via UPI to ${defaultProfile.upi_vpa}. Thank you!`
    );
    window.open(`https://wa.me/91${customer.phone}?text=${text}`, '_blank');
  };

  const handleOpenCustomerBills = async (customerId: string) => {
    const cust = await db.customers.get(customerId);
    if (cust) {
      setPassbookCustomer(cust);
      setPassbookInitialTab('bills');
      setIsPassbookOpen(true);
    }
  };

  const getDatePresetLabel = (): string => {
    switch (datePreset) {
      case 'TODAY':
        return 'Today';
      case 'YESTERDAY':
        return 'Yesterday';
      case 'THIS_WEEK':
        return 'Past 7 Days';
      case 'THIS_MONTH':
        return 'This Month';
      case 'THIS_QUARTER':
        return 'Past 90 Days (Quarter)';
      case 'THIS_YEAR':
        return 'This Year';
      case 'ALL':
        return 'All Time';
      case 'CUSTOM':
        return `${customStartDate} to ${customEndDate}`;
      default:
        return 'Selected Period';
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Top Header & Master Vyapar Excel Download */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs transition-colors">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Vyapar Accounting &amp; Business Intelligence Suite
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            7 Standardized Reports: True Net Profit, Khata Aging, Dead-Stock, 14-Day Velocity, Galla Drawer &amp; HSN GST
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {/* Master 7-Sheet Excel Workbook Button */}
          <button
            type="button"
            onClick={handleDownloadMasterExcel}
            className="flex-1 sm:flex-initial px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
            title="Download all 7 Vyapar reports in a single multi-sheet .xlsx file"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Master 7-Sheet Excel</span>
          </button>

          {/* Current Tab Formatted Excel (.xlsx) */}
          <button
            type="button"
            onClick={handleExportCurrentExcel}
            className="flex-1 sm:flex-initial px-3 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
            title="Download active report in formatted Excel with store header & totals"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Export Excel</span>
          </button>

          {/* Current Tab Formatted PDF */}
          <button
            type="button"
            data-testid="export-pdf-btn"
            onClick={handleExportPdf}
            className="flex-1 sm:flex-initial px-3.5 py-2.5 bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
          >
            <FileText className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Business Scope Indicator Banner */}
      <div
        data-testid="reports-business-scope-banner"
        className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-950/25 border-blue-500/40 text-blue-200"
      >
        <div className="flex items-center gap-2.5">
          <span className="text-xl shrink-0">🏪</span>
          <div>
            <div className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-2">
              <span>🏪 Kirana Retail Store Financial Suite</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold border bg-blue-500/20 text-blue-300 border-blue-500/50">
                Kirana Retail POS (KRN)
              </span>
            </div>
            <p className="text-[11px] opacity-80 mt-0.5">
              All figures, bills (KRN-), FMCG inventory valuation, customer Udhari aging, GST taxes, and Vyapar profits below belong strictly to Kirana Retail.
            </p>
          </div>
        </div>
      </div>

      {/* View Mode Toggle & Date Range Presets */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        {/* View Mode Switcher */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold" data-testid="reports-view-mode-toggle">
          <button
            type="button"
            data-testid="view-mode-dashboard"
            onClick={() => setViewMode('dashboard')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
              viewMode === 'dashboard'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>📊 Graphical Dashboard</span>
          </button>
          <button
            type="button"
            data-testid="view-mode-tabular"
            onClick={() => setViewMode('tabular')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
              viewMode === 'tabular'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>📋 Tabular Audit Register</span>
          </button>
        </div>

        {/* Date Filter Segmented Switcher & Custom Date Range */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs flex-wrap" data-testid="date-preset-filter">
            <Calendar className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5" />
            {[
              { id: 'TODAY' as DatePreset, label: 'Today' },
              { id: 'YESTERDAY' as DatePreset, label: 'Yesterday' },
              { id: 'THIS_WEEK' as DatePreset, label: 'Week' },
              { id: 'THIS_MONTH' as DatePreset, label: 'Month' },
              { id: 'THIS_QUARTER' as DatePreset, label: 'Quarter' },
              { id: 'THIS_YEAR' as DatePreset, label: 'Year' },
              { id: 'ALL' as DatePreset, label: 'All' },
              { id: 'CUSTOM' as DatePreset, label: 'Custom' },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                data-testid={`date-preset-${btn.id.toLowerCase()}`}
                onClick={() => setDatePreset(btn.id)}
                className={`px-2.5 py-1 rounded-lg font-bold transition ${
                  datePreset === btn.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {datePreset === 'CUSTOM' && (
            <div
              data-testid="custom-date-range-inputs"
              className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 px-2.5 py-1 rounded-xl text-xs shadow-2xs"
            >
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">From:</span>
              <input
                type="date"
                data-testid="custom-start-date-input"
                value={customStartDate}
                max={customEndDate || undefined}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none"
              />
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">To:</span>
              <input
                type="date"
                data-testid="custom-end-date-input"
                value={customEndDate}
                min={customStartDate || undefined}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          GRAPHICAL VISUAL DASHBOARD SUITE
          ========================================================================= */}
      {viewMode === 'dashboard' && (
        <div className="space-y-5" data-testid="graphical-dashboard-container">
          {/* Executive Overview KPI Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Sales Revenue
              </span>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1" data-testid="dash-sales-revenue">
                {formatINR(pnlData?.salesRevenue || 0)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">{pnlData?.invoiceCount || 0} Bills ({getDatePresetLabel()})</p>
            </div>

            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">
                True Net Profit
              </span>
              <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1" data-testid="dash-net-profit">
                {formatINR(pnlData?.trueNetProfit || 0)}
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                {pnlData?.salesRevenue > 0
                  ? `${((pnlData.trueNetProfit / pnlData.salesRevenue) * 100).toFixed(1)}% margin`
                  : '0.0% margin'}
              </p>
            </div>

            <div className="bg-red-50/70 dark:bg-red-950/30 p-4 rounded-2xl border border-red-200 dark:border-red-800 shadow-2xs">
              <span className="text-[11px] font-bold text-red-800 dark:text-red-400 uppercase">
                Market Khata Debt
              </span>
              <p className="text-xl font-black text-[#dc2626] dark:text-red-400 mt-1" data-testid="dash-market-debt">
                {formatINR(udhariData?.totalOutstanding || 0)}
              </p>
              <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                {udhariData?.highRiskCount || 0} Overdue accounts (&gt;30d)
              </p>
            </div>

            <div className="bg-purple-50/70 dark:bg-purple-950/30 p-4 rounded-2xl border border-purple-200 dark:border-purple-800 shadow-2xs">
              <span className="text-[11px] font-bold text-purple-800 dark:text-purple-400 uppercase">
                Dead-Stock Exposure
              </span>
              <p className="text-xl font-black text-purple-900 dark:text-purple-300 mt-1" data-testid="dash-dead-stock">
                {formatINR(inventoryData?.totalDeadStockValuation || 0)}
              </p>
              <p className="text-[10px] text-purple-600 dark:text-purple-400 mt-0.5">
                {inventoryData?.deadStockCount || 0} items dormant 45+ days
              </p>
            </div>
          </div>

          {/* Quick Banner for Today's Loan Money Separation in Dashboard */}
          {loanReportData && (loanReportData.loanAccounts.length > 0 || loanReportData.productRows.length > 0) && (
            <div className="bg-gradient-to-r from-purple-700 to-indigo-800 text-white p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
                  <Landmark className="w-4 h-4" />
                  <span>🏦 Today&apos;s Loan Stock Cash Separation (Daily Set-Aside)</span>
                </div>
                <p className="text-xs text-purple-100">
                  Separate <strong className="text-amber-300">{formatINR(loanReportData.totals.todayTotalPrincipalToSeparate)}</strong> principal (from {formatINR(loanReportData.totals.todayTotalRevenueFromLoanStock)} today&apos;s loan item sales, Net Profit: <strong className="text-emerald-300">{formatINR(loanReportData.totals.todayTotalProfitFromLoanStock)}</strong>).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewMode('tabular');
                  setActiveTab('loans');
                }}
                className="px-3.5 py-2 bg-white text-purple-900 hover:bg-purple-50 rounded-xl text-xs font-extrabold shrink-0 transition shadow-xs"
              >
                Open Loan Stock &amp; Set-Aside Report →
              </button>
            </div>
          )}

          {/* Time-Wise Sales & True Profit Trend Chart */}
          <TimeWiseProfitTrendChart
            billWiseInvoices={pnlData?.billWise}
            dateRangeLabel={getDatePresetLabel()}
          />

          {/* Two-Column Visual Grid: Product Margins & Khata Aging Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ProductMarginDistributionChart items={productsData} />
            <KhataAgingDistributionChart
              totalOutstanding={udhariData?.totalOutstanding}
              totalIn0to15={udhariData?.totalIn0to15}
              totalIn16to30={udhariData?.totalIn16to30}
              totalInAbove30={udhariData?.totalInAbove30}
              highRiskCount={udhariData?.highRiskCount}
            />
          </div>

          {/* Two-Column Visual Grid: Inventory Working Capital & Galla/Tax Flow */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <StockCapitalDistributionChart
              items={inventoryData?.items}
              totalLockedCapital={inventoryData?.totalLockedCapital}
              totalDeadStockValuation={inventoryData?.totalDeadStockValuation}
              deadStockCount={inventoryData?.deadStockCount}
            />
            <GallaAndTaxOverview
              totalExpectedCash={gallaData?.totalExpectedCash}
              totalActualCash={gallaData?.totalActualCash}
              totalDiscrepancy={gallaData?.totalDiscrepancy}
              taxBreakdown={taxData?.breakdown}
            />
          </div>
        </div>
      )}

      {/* Tab Navigation for Tabular Audit Register */}
      {viewMode === 'tabular' && (
        <div className="flex items-center gap-1.5 overflow-x-auto w-full pb-1 border-b border-slate-200 dark:border-slate-800" data-testid="report-tabs">
          {[
            { id: 'pnl' as ReportTab, label: '1. P&L & Margins', icon: TrendingUp },
            { id: 'products' as ReportTab, label: '2. Product Performance', icon: ShoppingBag },
            { id: 'udhari' as ReportTab, label: '3. Khata Aging', icon: Users },
            { id: 'inventory' as ReportTab, label: '4. Stock & Dead Stock', icon: Package },
            { id: 'reorder' as ReportTab, label: '5. Wholesaler Reorder', icon: Truck },
            { id: 'galla' as ReportTab, label: '6. Galla & Cash Flow', icon: DollarSign },
            { id: 'returns' as ReportTab, label: '7. Returns & Audit', icon: RotateCcw },
            { id: 'tax' as ReportTab, label: '8. HSN & GST Tax', icon: Receipt },
            { id: 'invoices' as ReportTab, label: '9. Bill Register', icon: Layers },
            { id: 'loans' as ReportTab, label: '10. 🏦 Loan Stock & Daily Set-Aside', icon: Landmark },
            { id: 'customer_statement' as ReportTab, label: '11. 🧾 Customer Statement', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`report-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* =========================================================================
          TAB 1: PROFIT & LOSS STATEMENT (REQ-14.1 & REQ-21)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'pnl' && pnlData && (
        <div className="space-y-4" data-testid="pnl-container">
          {/* Time-Wise Sales & True Profit Trend Chart */}
          <TimeWiseProfitTrendChart
            billWiseInvoices={pnlData?.billWise}
            dateRangeLabel={getDatePresetLabel()}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Sales Revenue</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1" data-testid="pnl-sales-revenue">
                {formatINR(pnlData.salesRevenue)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">{pnlData.invoiceCount} Invoices</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Wholesale COGS</span>
              <p className="text-xl font-bold text-slate-700 dark:text-slate-300 mt-1" data-testid="pnl-cogs">
                {formatINR(pnlData.cogs)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Inventory purchase cost</p>
            </div>

            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">Gross Profit</span>
              <p className="text-xl font-extrabold text-[#16a34a] dark:text-emerald-400 mt-1" data-testid="pnl-gross-profit">
                {formatINR(pnlData.grossProfit)}
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-500">Revenue - COGS</p>
            </div>

            <div className="bg-blue-50/70 dark:bg-blue-950/30 p-4 rounded-2xl border border-blue-200 dark:border-blue-800 shadow-2xs">
              <span className="text-[11px] font-bold text-blue-800 dark:text-blue-400 uppercase">TRUE NET PROFIT</span>
              <p className="text-xl font-extrabold text-blue-900 dark:text-blue-300 mt-1" data-testid="pnl-true-net-profit">
                {formatINR(pnlData.trueNetProfit)}
              </p>
              <p className="text-[10px] text-blue-700 dark:text-blue-400">After shop expenses &amp; damage</p>
            </div>
          </div>

          {/* Breakdown Table & Home-Use Isolation Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                Operational Deductions Breakdown
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-800/50">
                  <span className="text-slate-600 dark:text-slate-400">Shop Operating Expenses (Rent, Elec, Bags):</span>
                  <span className="font-bold text-red-600 dark:text-red-400" data-testid="pnl-shop-expenses">
                    -{formatINR(pnlData.shopOperatingExpenses)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-800/50">
                  <span className="text-slate-600 dark:text-slate-400">Damage / Expired Stock Loss:</span>
                  <span className="font-bold text-red-600 dark:text-red-400" data-testid="pnl-damage-loss">
                    -{formatINR(pnlData.damageLoss)}
                  </span>
                </div>
                <div className="flex justify-between py-1 pt-2 font-bold text-slate-900 dark:text-white">
                  <span>Net P&amp;L Formula:</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    Gross ({formatINR(pnlData.grossProfit)}) - Deductions ({formatINR(pnlData.shopOperatingExpenses + pnlData.damageLoss)})
                  </span>
                </div>
              </div>
            </div>

            {/* Home Self-Use Isolation Card (REQ-20) */}
            <div className="bg-orange-50/70 dark:bg-orange-950/30 p-5 rounded-2xl border border-orange-200 dark:border-orange-800 shadow-2xs space-y-2">
              <h3 className="font-bold text-sm text-orange-900 dark:text-orange-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                Home / Personal Consumption Isolation (REQ-20)
              </h3>
              <p className="text-xs text-orange-800 dark:text-orange-300/80 leading-relaxed">
                Items taken by shop owner for personal household consumption are valued at wholesale cost and isolated from shop COGS to ensure true retail profit margins are not diluted.
              </p>
              <div className="pt-2 flex justify-between items-center text-xs border-t border-orange-200 dark:border-orange-800/60">
                <span className="font-semibold text-orange-900 dark:text-orange-200">Total Home Groceries Valuated:</span>
                <span className="text-base font-extrabold text-orange-950 dark:text-orange-300" data-testid="pnl-home-use">
                  {formatINR(pnlData.homeSelfUseValuation)}
                </span>
              </div>
            </div>
          </div>

          {/* Capital Investment & Family Support Cards (when present) */}
          {(pnlData.initialInvestment > 0 || pnlData.homeFamilyExpenses > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-amber-50/70 dark:bg-amber-950/30 p-5 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-2xs space-y-2">
                <h3 className="font-bold text-sm text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Initial Capital Investment (Utensils, Machinery, Setup)
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300/80 leading-relaxed">
                  Total capital invested in business equipment and infrastructure. Separated from operating expenses to reflect true running costs.
                </p>
                <div className="pt-2 flex justify-between items-center text-xs border-t border-amber-200 dark:border-amber-800/60">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">Total Capital Investment:</span>
                  <span className="text-base font-extrabold text-amber-950 dark:text-amber-300" data-testid="pnl-initial-investment">
                    {formatINR(pnlData.initialInvestment)}
                  </span>
                </div>
              </div>

              <div className="bg-purple-50/70 dark:bg-purple-950/30 p-5 rounded-2xl border border-purple-200 dark:border-purple-800 shadow-2xs space-y-2">
                <h3 className="font-bold text-sm text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                  <HeartHandshake className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  Home &amp; Family Support Paid from Business
                </h3>
                <p className="text-xs text-purple-800 dark:text-purple-300/80 leading-relaxed">
                  Household expenses and personal drawings supported directly by business income.
                </p>
                <div className="pt-2 flex justify-between items-center text-xs border-t border-purple-200 dark:border-purple-800/60">
                  <span className="font-semibold text-purple-900 dark:text-purple-200">Total Home/Family Drawings:</span>
                  <span className="text-base font-extrabold text-purple-950 dark:text-purple-300" data-testid="pnl-home-family">
                    {formatINR(pnlData.homeFamilyExpenses)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 2: PRODUCT-WISE MARGIN REPORT (REQ-14.2)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'products' && (
        <div className="space-y-4" data-testid="products-report-container">
          <ProductMarginDistributionChart items={productsData} />

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                <tr>
                  <th className="p-3">Product Name</th>
                  <th className="p-3 text-right">Units Sold</th>
                  <th className="p-3 text-right">Revenue</th>
                  <th className="p-3 text-right">COGS</th>
                  <th className="p-3 text-right">Profit Generated</th>
                  <th className="p-3 text-center">Margin %</th>
                  <th className="p-3 text-right">Remaining Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {productsData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-400 dark:text-slate-500">
                      No product sales recorded in this period.
                    </td>
                  </tr>
                ) : (
                  productsData.map((p, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{p.name}</td>
                      <td className="p-3 text-right font-bold text-slate-700 dark:text-slate-300">
                        {p.qtySold} {p.unitType}
                      </td>
                      <td className="p-3 text-right font-medium text-slate-900 dark:text-slate-100">
                        {formatINR(p.revenue)}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-500 dark:text-slate-400">
                        {formatINR(p.cogs)}
                      </td>
                      <td className="p-3 text-right font-bold text-[#16a34a] dark:text-emerald-400">
                        {formatINR(p.profit)}
                      </td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          {p.marginPct}%
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {p.currentStock} {p.unitType}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* =========================================================================
          TAB 3: CUSTOMER KHATA AGING & RECOVERY (0-15d, 16-30d, >30d) (REQ-14.3)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'udhari' && udhariData && (
        <div className="space-y-4" data-testid="udhari-report-container">
          {/* Khata Credit Aging Donut Chart */}
          <KhataAgingDistributionChart
            totalOutstanding={udhariData?.totalOutstanding}
            totalIn0to15={udhariData?.totalIn0to15}
            totalIn16to30={udhariData?.totalIn16to30}
            totalInAbove30={udhariData?.totalInAbove30}
            highRiskCount={udhariData?.highRiskCount}
          />
          {/* Risk Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Total Outstanding</span>
              <p className="text-xl font-extrabold text-red-600 dark:text-red-400 mt-1">
                {formatINR(udhariData.totalOutstanding)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">{udhariData.customers.length} Accounts</p>
            </div>
            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">0-15 Days (Safe)</span>
              <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {formatINR(udhariData.totalIn0to15)}
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-500">Current billing cycle</p>
            </div>
            <div className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase">16-30 Days (Follow-up)</span>
              <p className="text-xl font-extrabold text-amber-700 dark:text-amber-300 mt-1">
                {formatINR(udhariData.totalIn16to30)}
              </p>
              <p className="text-[10px] text-amber-600 dark:text-amber-500">Moderate risk</p>
            </div>
            <div className="bg-red-50/70 dark:bg-red-950/30 p-4 rounded-2xl border border-red-200 dark:border-red-800 shadow-2xs">
              <span className="text-[11px] font-bold text-red-800 dark:text-red-400 uppercase">&gt; 30 Days (Critical)</span>
              <p className="text-xl font-extrabold text-red-700 dark:text-red-300 mt-1">
                {formatINR(udhariData.totalInAbove30)}
              </p>
              <p className="text-[10px] text-red-600 dark:text-red-400">{udhariData.highRiskCount} High-risk accounts</p>
            </div>
          </div>

          {/* Aging Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Customer</th>
                    <th className="p-3">WhatsApp Phone</th>
                    <th className="p-3 text-right">Credit Limit</th>
                    <th className="p-3 text-right">Pending Udhari</th>
                    <th className="p-3 text-center">Aging</th>
                    <th className="p-3 text-center">Risk Bracket</th>
                    <th className="p-3 text-center">Recovery Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {udhariData.customers.map((c: any, idx: number) => {
                    const isHigh = c.recoveryStatus === 'CRITICAL_OVERDUE';
                    const isMed = c.recoveryStatus === 'FOLLOW_UP';
                    return (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{c.name}</td>
                        <td className="p-3 font-mono text-slate-600 dark:text-slate-400">{c.phone}</td>
                        <td className="p-3 text-right text-slate-500 dark:text-slate-400">{formatINR(c.creditLimit)}</td>
                        <td className="p-3 text-right font-extrabold text-red-600 dark:text-red-400">
                          {formatINR(c.balance)}
                        </td>
                        <td className="p-3 text-center text-slate-700 dark:text-slate-300 font-bold">
                          {c.agingDays}d
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              isHigh
                                ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                                : isMed
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            {c.riskBucket}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`view-bills-btn-${c.id}`}
                              onClick={() => handleOpenCustomerBills(c.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 rounded-lg text-[10px] font-bold transition border border-amber-200 dark:border-amber-800 shadow-2xs"
                              title="View Customer's Detailed Unpaid Bills & Line Items"
                            >
                              <span>🧾 View Bills</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => sendWhatsAppReminder(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold transition shadow-2xs"
                            >
                              <Send className="w-3 h-3" />
                              <span>Remind</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 4: STOCK VALUATION & DEAD-STOCK (45+ DAYS) (REQ-14.5)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'inventory' && inventoryData && (
        <div className="space-y-4" data-testid="inventory-report-container">
          {/* Stock Capital & Dead Stock Allocation Chart */}
          <StockCapitalDistributionChart
            items={inventoryData?.items}
            totalLockedCapital={inventoryData?.totalLockedCapital}
            totalDeadStockValuation={inventoryData?.totalDeadStockValuation}
            deadStockCount={inventoryData?.deadStockCount}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Locked Capital</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {formatINR(inventoryData.totalLockedCapital)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">At wholesale cost price</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Shelf Retail Value</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {formatINR(inventoryData.totalRetailValue)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Estimated selling value</p>
            </div>
            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">Potential Margin</span>
              <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {formatINR(inventoryData.potentialGrossMargin)}
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-500">Total unrealized profit</p>
            </div>
            <div className="bg-red-50/70 dark:bg-red-950/30 p-4 rounded-2xl border border-red-200 dark:border-red-800 shadow-2xs">
              <span className="text-[11px] font-bold text-red-800 dark:text-red-400 uppercase">Dead Stock Locked</span>
              <p className="text-xl font-extrabold text-red-700 dark:text-red-300 mt-1">
                {formatINR(inventoryData.totalDeadStockValuation)}
              </p>
              <p className="text-[10px] text-red-600 dark:text-red-400">{inventoryData.deadStockCount} items (0 sales in 45+ days)</p>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Product Name</th>
                    <th className="p-3">Category</th>
                    <th className="p-3 text-right">Current Stock</th>
                    <th className="p-3 text-right">Cost Price</th>
                    <th className="p-3 text-right">Selling Price</th>
                    <th className="p-3 text-right">Locked Capital</th>
                    <th className="p-3 text-center">Last Sale</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inventoryData.items.map((it: any, idx: number) => (
                    <tr key={idx} className={it.isDeadStock ? 'bg-red-50/40 dark:bg-red-950/20' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'}>
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{it.name}</td>
                      <td className="p-3 text-slate-500 dark:text-slate-400">{it.category}</td>
                      <td className="p-3 text-right font-mono font-bold text-slate-700 dark:text-slate-300">
                        {it.currentStock} {it.unitType}
                      </td>
                      <td className="p-3 text-right text-slate-500 dark:text-slate-400">{formatINR(it.purchasePrice)}</td>
                      <td className="p-3 text-right text-slate-700 dark:text-slate-300">{formatINR(it.sellingPrice)}</td>
                      <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                        {formatINR(it.stockCost)}
                      </td>
                      <td className="p-3 text-center text-slate-600 dark:text-slate-400">
                        {it.lastSoldDate ? `${it.daysSinceLastSale}d ago` : 'Never'}
                      </td>
                      <td className="p-3 text-center">
                        {it.isDeadStock ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 flex items-center justify-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-red-600" />
                            <span>Dead Stock</span>
                          </span>
                        ) : it.movementStatus === 'SLOW_MOVING' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            Slow Moving
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 5: SMART WHOLESALER REORDER SHEET (14-Day Velocity)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'reorder' && reorderData && (
        <div className="space-y-5" data-testid="reorder-report-container">
          {/* Wholesaler Directory & Direct WhatsApp Purchase Orders */}
          <RestockAlertsView
            products={allStoreProducts}
            shopProfile={defaultProfile}
            onRefresh={loadAllReports}
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase">Items to Reorder</span>
              <p className="text-xl font-extrabold text-amber-800 dark:text-amber-300 mt-1">
                {reorderData.totalItemsNeedingReorder}
              </p>
              <p className="text-[10px] text-amber-700 dark:text-amber-500">Under threshold or &lt; 7d runway</p>
            </div>
            <div className="bg-blue-50/70 dark:bg-blue-950/30 p-4 rounded-2xl border border-blue-200 dark:border-blue-800 shadow-2xs">
              <span className="text-[11px] font-bold text-blue-800 dark:text-blue-400 uppercase">Estimated Restock Budget</span>
              <p className="text-xl font-extrabold text-blue-800 dark:text-blue-300 mt-1">
                {formatINR(reorderData.totalEstimatedBudget)}
              </p>
              <p className="text-[10px] text-blue-700 dark:text-blue-400">At wholesale purchase prices</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Algorithm</span>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1 leading-snug">
                14-Day Velocity × 14-Day Safety Buffer + Low Stock Margin
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Product Name</th>
                    <th className="p-3">Supplier / Mandi</th>
                    <th className="p-3 text-right">Stock</th>
                    <th className="p-3 text-right">Velocity</th>
                    <th className="p-3 text-center">Runway</th>
                    <th className="p-3 text-right font-bold text-blue-600">Suggested Reorder</th>
                    <th className="p-3 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reorderData.items.map((it: any, idx: number) => (
                    <tr key={idx} className={it.needsReorder ? 'bg-amber-50/30 dark:bg-amber-950/20' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'}>
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{it.name}</td>
                      <td className="p-3 text-slate-500 dark:text-slate-400">{it.supplierName}</td>
                      <td className="p-3 text-right font-mono font-bold text-slate-700 dark:text-slate-300">
                        {it.currentStock} {it.unitType}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {it.velocityPerDay}/d
                      </td>
                      <td className="p-3 text-center font-bold">
                        {it.daysOfStockLeft === 999 ? (
                          <span className="text-slate-400">Adequate</span>
                        ) : it.daysOfStockLeft <= 7 ? (
                          <span className="text-red-600 dark:text-red-400">{it.daysOfStockLeft}d left</span>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">{it.daysOfStockLeft}d left</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-bold text-blue-700 dark:text-blue-400">
                        {it.needsReorder ? `${it.suggestedReorderQty} ${it.unitType}` : '-'}
                      </td>
                      <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                        {it.needsReorder ? formatINR(it.estimatedCost) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 6: DAILY GALLA SHIFT & CASH RECONCILIATION
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'galla' && gallaData && (
        <div className="space-y-4" data-testid="galla-report-container">
          {/* Galla Drawer Cash Overview */}
          <GallaAndTaxOverview
            totalExpectedCash={gallaData?.totalExpectedCash}
            totalActualCash={gallaData?.totalActualCash}
            totalDiscrepancy={gallaData?.totalDiscrepancy}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Cash Sales In</span>
              <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                +{formatINR(gallaData.totalCashSales)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Counter cash billing</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Khata Cash Recovered</span>
              <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                +{formatINR(gallaData.totalUdhariRecovered)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Customer repayments</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Cash Expenses Out</span>
              <p className="text-xl font-bold text-red-600 dark:text-red-400 mt-1">
                -{formatINR(gallaData.totalExpensesOut)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Galla cash paid</p>
            </div>
            <div className="bg-blue-50/70 dark:bg-blue-950/30 p-4 rounded-2xl border border-blue-200 dark:border-blue-800 shadow-2xs">
              <span className="text-[11px] font-bold text-blue-800 dark:text-blue-400 uppercase">Net Discrepancy</span>
              <p className="text-xl font-extrabold text-blue-900 dark:text-blue-300 mt-1">
                {formatINR(gallaData.totalDiscrepancy)}
              </p>
              <p className="text-[10px] text-blue-700 dark:text-blue-400">Total tally variance</p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Shift Date</th>
                    <th className="p-3 text-right">Opening Float</th>
                    <th className="p-3 text-right">Cash Sales</th>
                    <th className="p-3 text-right">Udhari In</th>
                    <th className="p-3 text-right">Expenses Out</th>
                    <th className="p-3 text-right">Expected Drawer</th>
                    <th className="p-3 text-right">Actual Counted</th>
                    <th className="p-3 text-center">Tally Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {gallaData.sessions.map((s: any, idx: number) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{s.sessionDate}</td>
                      <td className="p-3 text-right text-slate-600 dark:text-slate-400">{formatINR(s.openingCash)}</td>
                      <td className="p-3 text-right text-emerald-600 font-bold">{formatINR(s.cashSales)}</td>
                      <td className="p-3 text-right text-emerald-600 font-bold">{formatINR(s.cashRecovered)}</td>
                      <td className="p-3 text-right text-red-600 font-bold">{formatINR(s.expensesOut)}</td>
                      <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">{formatINR(s.expectedClosing)}</td>
                      <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                        {s.actualCounted !== null ? formatINR(s.actualCounted) : 'OPEN'}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            s.tallyStatus.includes('TALLY')
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : s.tallyStatus.includes('SHORTAGE')
                              ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          }`}
                        >
                          {s.tallyStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 7: SALES RETURN & STOCK ADJUSTMENT AUDIT LOG
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'returns' && returnsData && (
        <div className="space-y-4" data-testid="returns-report-container">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div className="bg-red-50/70 dark:bg-red-950/30 p-4 rounded-2xl border border-red-200 dark:border-red-800 shadow-2xs">
              <span className="text-[11px] font-bold text-red-800 dark:text-red-400 uppercase">Credit Notes Issued</span>
              <p className="text-xl font-extrabold text-red-700 dark:text-red-300 mt-1">
                {returnsData.totalReturnsCount} Bills
              </p>
              <p className="text-[10px] text-red-600 dark:text-red-400">Total refunded: {formatINR(returnsData.totalReturnsAmount)}</p>
            </div>
            <div className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase">Damage &amp; Expired Loss</span>
              <p className="text-xl font-extrabold text-amber-800 dark:text-amber-300 mt-1">
                {formatINR(returnsData.totalDamageLoss)}
              </p>
              <p className="text-[10px] text-amber-700 dark:text-amber-500">Unsalable inventory written off</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Stock Integrity</span>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1 leading-snug">
                All returns automatically write RETURN_IN logs to restore item counts.
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Type</th>
                    <th className="p-3">CN # / Product</th>
                    <th className="p-3">Bill Ref / Notes</th>
                    <th className="p-3">Customer / Reason</th>
                    <th className="p-3 text-right">Adjustment Qty</th>
                    <th className="p-3 text-right">Impact Amount</th>
                    <th className="p-3 text-center">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {returnsData.returns.length === 0 && returnsData.adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 dark:text-slate-500">
                        No returns or stock adjustments recorded in this period.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {returnsData.returns.map((r: any, idx: number) => (
                        <tr key={`ret-${idx}`} className="bg-red-50/20 dark:bg-red-950/10">
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                              Credit Note
                            </span>
                          </td>
                          <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{r.creditNoteNumber}</td>
                          <td className="p-3 font-mono text-slate-600 dark:text-slate-400">{r.invoiceNumber}</td>
                          <td className="p-3 text-slate-700 dark:text-slate-300">
                            {r.customerName} ({r.returnReason})
                          </td>
                          <td className="p-3 text-right font-mono text-slate-400">-</td>
                          <td className="p-3 text-right font-bold text-red-600 dark:text-red-400">
                            -{formatINR(r.amount)}
                          </td>
                          <td className="p-3 text-center text-slate-500">{new Date(r.date).toLocaleDateString('en-IN')}</td>
                        </tr>
                      ))}
                      {returnsData.adjustments.map((a: any, idx: number) => (
                        <tr key={`adj-${idx}`} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                              {a.reasonType}
                            </span>
                          </td>
                          <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{a.productName}</td>
                          <td className="p-3 text-slate-500 dark:text-slate-400">{a.notes || '-'}</td>
                          <td className="p-3 text-slate-600 dark:text-slate-400">{a.reasonType}</td>
                          <td className="p-3 text-right font-mono font-bold text-slate-700 dark:text-slate-300">{a.changeQty}</td>
                          <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                            {formatINR(a.impactCost)}
                          </td>
                          <td className="p-3 text-center text-slate-500">{new Date(a.createdAt).toLocaleDateString('en-IN')}</td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 8: HSN & GST TAX SUMMARY SHEET
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'tax' && taxData && (
        <div className="space-y-4" data-testid="tax-report-container">
          {/* GST Tax Slabs Breakdown Chart */}
          <GallaAndTaxOverview taxBreakdown={taxData?.breakdown} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Taxable Sales</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {formatINR(taxData.totalTaxableTurnover)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">Excluding tax</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">CGST (Central)</span>
              <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                {formatINR(taxData.totalCgst)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">50% central tax</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">SGST (State)</span>
              <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                {formatINR(taxData.totalSgst)}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">50% state tax</p>
            </div>
            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">Total GST Liability</span>
              <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {formatINR(taxData.totalGstAmount)}
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-500">Total tax collected</p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">HSN Code</th>
                    <th className="p-3">Product Category</th>
                    <th className="p-3 text-center">GST Slab</th>
                    <th className="p-3 text-right">Taxable Turnover</th>
                    <th className="p-3 text-right">CGST</th>
                    <th className="p-3 text-right">SGST</th>
                    <th className="p-3 text-right font-bold text-blue-600">Total GST</th>
                    <th className="p-3 text-right font-bold">Gross Invoiced Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {taxData.hsnCategories.map((c: any, idx: number) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100">{c.hsn}</td>
                      <td className="p-3 font-medium text-slate-700 dark:text-slate-300">{c.category}</td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {c.gstRate}%
                        </span>
                      </td>
                      <td className="p-3 text-right font-medium text-slate-900 dark:text-slate-100">{formatINR(c.taxableSales)}</td>
                      <td className="p-3 text-right text-slate-600 dark:text-slate-400">{formatINR(c.cgst)}</td>
                      <td className="p-3 text-right text-slate-600 dark:text-slate-400">{formatINR(c.sgst)}</td>
                      <td className="p-3 text-right font-bold text-blue-600 dark:text-blue-400">{formatINR(c.totalGst)}</td>
                      <td className="p-3 text-right font-extrabold text-slate-900 dark:text-slate-100">{formatINR(c.grossTurnover)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 9: DAILY BILL REGISTER & VOID / RETURN ACTION (REQ-14.4 & REQ-34 / AT-09)
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'invoices' && (
        <div className="space-y-3" data-testid="invoices-report-container">
          {/* Bulk Invoices Action Bar */}
          {selectedInvoiceIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-red-50 dark:bg-slate-800 border-2 border-red-500 rounded-2xl shadow-sm">
              <span className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-xs font-bold">
                {selectedInvoiceIds.size} Invoices Selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBulkVoiding}
                  onClick={handleBulkVoidInvoices}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Bulk Void Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedInvoiceIds(new Set())}
                  className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  title="Deselect All"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={invoicesData.length > 0 && selectedInvoiceIds.size === invoicesData.length}
                        onChange={handleToggleSelectAllInvoices}
                        className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                      />
                    </th>
                    <th className="p-3">Invoice Number</th>
                    <th className="p-3">Date &amp; Time</th>
                    <th className="p-3">Payment Mode</th>
                    <th className="p-3 text-right">Grand Total</th>
                    <th className="p-3 text-right">Paid Now</th>
                    <th className="p-3 text-right">Udhari Added</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invoicesData.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-400 dark:text-slate-500">
                        No sales invoices found for this date preset.
                      </td>
                    </tr>
                  ) : (
                    invoicesData.map((inv) => {
                      const isSelected = selectedInvoiceIds.has(inv.id);
                      return (
                        <tr
                          key={inv.id}
                          className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/40 ${
                            isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <td className="p-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectInvoice(inv.id)}
                              className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                            />
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                            {inv.invoice_number}
                          </td>
                          <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {new Date(inv.created_at).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="p-3 font-semibold text-slate-700 dark:text-slate-300">
                            {inv.payment_mode}
                          </td>
                          <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                            {formatINR(inv.grand_total)}
                          </td>
                          <td className="p-3 text-right font-medium text-emerald-600 dark:text-emerald-400">
                            {formatINR(inv.amount_paid_now)}
                          </td>
                          <td className="p-3 text-right font-medium text-red-600 dark:text-red-400">
                            {inv.udhari_added > 0 ? formatINR(inv.udhari_added) : '-'}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                inv.status === 'COMPLETED'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : inv.status === 'RETURNED'
                                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                                  : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                              }`}
                            >
                              {inv.status === 'RETURNED'
                                ? `RETURNED (${inv.credit_note_number || 'CN'})`
                                : inv.status}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {/* View Receipt */}
                              <button
                                type="button"
                                onClick={() => handleViewSlip(inv)}
                                className="p-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950 rounded-lg transition"
                                title="View Receipt Slip"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {/* Return / Revise Bill (Iteration 3) */}
                              {inv.status === 'COMPLETED' && (
                                <button
                                  type="button"
                                  onClick={() => setReturnInvoice(inv)}
                                  className="px-2 py-0.5 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-md text-[10px] font-bold transition flex items-center gap-1"
                                  title="Return Items or Revise Bill via Credit Note"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Return / Revise</span>
                                </button>
                              )}

                              {/* Void Invoice (REQ-34) */}
                              {inv.status === 'COMPLETED' && (
                                <button
                                  type="button"
                                  onClick={() => handleVoidInvoice(inv)}
                                  className="p-1 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 rounded-lg transition"
                                  title="Void Invoice"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 10: LOAN-FUNDED INVENTORY, PURCHASE, SALES, P&L & DAILY SET-ASIDE
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'loans' && loanReportData && (
        <div className="space-y-5" data-testid="loan-inventory-report-container">
          {/* Top Loan Filter Bar & Add New Loan Button */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-purple-50/70 dark:bg-purple-950/30 p-4 rounded-2xl border border-purple-200 dark:border-purple-800">
            <div>
              <h3 className="text-sm font-extrabold text-purple-950 dark:text-purple-200 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>Loan-Funded Material Purchase, Sales, P&amp;L &amp; Daily Set-Aside Register</span>
              </h3>
              <p className="text-xs text-purple-700 dark:text-purple-300 mt-0.5">
                Track products purchased from loan amounts, view categorical P&amp;L, and separate daily cash for loan repayment whenever loan-funded products are sold.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                data-testid="report-loan-account-filter"
                value={selectedLoanFilterId}
                onChange={(e) => setSelectedLoanFilterId(e.target.value)}
                className="px-3 py-2 bg-white dark:bg-slate-900 border border-purple-300 dark:border-purple-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
              >
                <option value="ALL">All Loan Accounts ({loanReportData.loanAccounts.length})</option>
                {loanReportData.loanAccounts.map((l) => (
                  <option key={l.loanAccount.id} value={l.loanAccount.id}>
                    {l.loanAccount.name} ({l.loanAccount.lender_name})
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="report-buy-from-loan-wallet-btn"
                onClick={async () => {
                  const defaultLoan = loanReportData.loanAccounts[0]?.loanAccount.id || '';
                  let prodsList = allStoreProducts;
                  if (prodsList.length === 0) {
                    prodsList = await db.products.toArray();
                    setAllStoreProducts(prodsList);
                  }
                  const defaultProd = prodsList[0];
                  setBuyLoanId(defaultLoan);
                  setBuyProductId(defaultProd?.id || '');
                  setBuyQty(1);
                  setBuyUnitCost(defaultProd?.purchase_price || 0);
                  setBuyNotes('');
                  setBuyLoanError(null);
                  setShowBuyFromLoanModal(true);
                }}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-2xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Buy Material from Loan Wallet</span>
              </button>
              <button
                type="button"
                data-testid="report-add-loan-toggle-btn"
                onClick={() => setShowAddLoanForm(!showAddLoanForm)}
                className="px-3 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-2xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddLoanForm ? 'Cancel' : '+ Add Loan Account'}</span>
              </button>
            </div>
          </div>

          {/* Inline Add New Loan Form in Reports */}
          {showAddLoanForm && (
            <div
              data-testid="report-add-loan-form"
              className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-purple-300 dark:border-purple-800 space-y-3"
            >
              <div className="text-xs font-bold text-purple-900 dark:text-purple-300">
                Create New Loan Account / Credit Line
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <input
                  type="text"
                  data-testid="report-new-loan-name"
                  value={newLoanTitle}
                  onChange={(e) => setNewLoanTitle(e.target.value)}
                  placeholder="Loan Title (e.g. Mudra Loan ₹50,000) *"
                  className="px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  data-testid="report-new-loan-lender"
                  value={newLoanLender}
                  onChange={(e) => setNewLoanLender(e.target.value)}
                  placeholder="Bank / Lender (e.g. SBI / Bajaj)"
                  className="px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min="1"
                  data-testid="report-new-loan-amount"
                  value={newLoanAmount || ''}
                  onChange={(e) => setNewLoanAmount(parseFloat(e.target.value) || 0)}
                  placeholder="Sanctioned Loan (₹) *"
                  className="px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min="0"
                  data-testid="report-new-loan-emi"
                  value={newLoanEmi || ''}
                  onChange={(e) => setNewLoanEmi(parseFloat(e.target.value) || 0)}
                  placeholder="Monthly EMI Target (₹)"
                  className="px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs text-slate-900 dark:text-white"
                />
                <select
                  data-testid="report-new-loan-priority"
                  value={newLoanPriority}
                  onChange={(e) => setNewLoanPriority(e.target.value as LoanStockSalePriority)}
                  className="px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                  title="Which stock sells first when billing?"
                >
                  <option value="OWN_STOCK_FIRST">Priority: Own Stock First</option>
                  <option value="LOAN_STOCK_FIRST">Priority: Loan Stock First</option>
                </select>
                <button
                  type="button"
                  data-testid="report-save-loan-btn"
                  onClick={async () => {
                    if (!newLoanTitle.trim() || newLoanAmount <= 0) {
                      alert('Please enter Loan Title and a valid Loan Amount');
                      return;
                    }
                    await LoanAccountService.create({
                      name: newLoanTitle.trim(),
                      lender_name: newLoanLender.trim() || 'Bank / Lender',
                      principal_amount: newLoanAmount,
                      emi_or_daily_target: newLoanEmi || 0,
                      interest_rate_pct: newLoanInterest || 0,
                      stock_sale_priority: newLoanPriority,
                    });
                    setNewLoanTitle('');
                    setNewLoanLender('');
                    setNewLoanAmount(0);
                    setNewLoanEmi(0);
                    setNewLoanInterest(0);
                    setNewLoanPriority('OWN_STOCK_FIRST');
                    setShowAddLoanForm(false);
                    await loadAllReports();
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition"
                >
                  Save Loan Account
                </button>
              </div>
            </div>
          )}

          {/* Daily Loan Money Separation Highlight Card + KPI Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {/* TODAY'S DAILY SEPARATION BOX (Most critical requirement) */}
            <div className="lg:col-span-2 bg-gradient-to-br from-purple-700 to-indigo-800 text-white p-4 rounded-2xl shadow-md space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-200">
                  🏦 Today&apos;s Loan Money to Separate (Daily Set-Aside)
                </span>
                <span className="px-2 py-0.5 bg-white/15 rounded-full text-[10px] font-bold">
                  From Today&apos;s Sales
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="bg-white/10 p-2.5 rounded-xl">
                  <div className="text-[10px] text-purple-200">Principal (COGS) to Separate</div>
                  <div
                    className="text-lg font-black text-amber-300 mt-0.5"
                    data-testid="loan-today-principal-to-separate"
                  >
                    {formatINR(loanReportData.totals.todayTotalPrincipalToSeparate)}
                  </div>
                </div>
                <div className="bg-white/10 p-2.5 rounded-xl">
                  <div className="text-[10px] text-purple-200">Today&apos;s Loan Item Sales</div>
                  <div
                    className="text-lg font-black text-white mt-0.5"
                    data-testid="loan-today-sales-revenue"
                  >
                    {formatINR(loanReportData.totals.todayTotalRevenueFromLoanStock)}
                  </div>
                </div>
                <div className="bg-white/10 p-2.5 rounded-xl">
                  <div className="text-[10px] text-purple-200">Today&apos;s Net Profit</div>
                  <div
                    className="text-lg font-black text-emerald-300 mt-0.5"
                    data-testid="loan-today-net-profit"
                  >
                    {formatINR(loanReportData.totals.todayTotalProfitFromLoanStock)}
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-purple-200">
                Keep <strong>{formatINR(loanReportData.totals.todayTotalPrincipalToSeparate)}</strong> aside from today&apos;s Galla cash to repay the loan principal of sold loan-funded items.
              </p>
            </div>

            <div className="bg-gradient-to-br from-emerald-700 to-teal-800 text-white p-4 rounded-2xl shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-emerald-100 uppercase">
                🏦 Live Loan Wallet Balance
              </span>
              <p
                className="text-2xl font-black text-white mt-1"
                data-testid="loan-wallet-balance"
              >
                {formatINR(loanReportData.totals.totalWalletBalance)}
              </p>
              <p className="text-[10px] text-emerald-100">
                🔄 Rotated: <strong data-testid="loan-rotation-count">{loanReportData.totals.totalRotationCount}×</strong> • EMI Paid: <strong>{formatINR(loanReportData.totals.totalEmiPaid)}</strong>
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Loan Stock Purchased
              </span>
              <p
                className="text-xl font-black text-slate-900 dark:text-white mt-1"
                data-testid="loan-total-purchased"
              >
                {formatINR(loanReportData.totals.totalLoanAllocatedToStock)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Remaining Stock at Cost: {formatINR(loanReportData.totals.totalStockRemainingAtCost)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Loan Product Sales
              </span>
              <p
                className="text-xl font-black text-blue-700 dark:text-blue-400 mt-1"
                data-testid="loan-total-sales"
              >
                {formatINR(loanReportData.totals.totalSalesRevenue)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Principal Recovered: {formatINR(loanReportData.totals.totalPrincipalRecoveredFromSales)}
              </p>
            </div>

            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">
                Loan Stock Net Profit
              </span>
              <p
                className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1"
                data-testid="loan-total-profit"
              >
                {formatINR(loanReportData.totals.totalNetProfit)}
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                Sales Revenue minus Loan COGS
              </p>
            </div>
          </div>

          {/* 1. Loan Account-Wise Summary & Daily Set-Aside Repayment Tracker */}
          {loanReportData.loanAccounts.length > 0 && (
            <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-2xl p-3.5 text-xs text-indigo-950 dark:text-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <strong>🔄 Rotating Loan Capital &amp; Monthly EMI Formula:</strong>{' '}
                <span>
                  <strong>Loan Cash Box</strong> ({formatINR(loanReportData.totals.totalLoanCashInBox)}) +{' '}
                  <strong>Unsold Loan Stock</strong> ({formatINR(loanReportData.totals.totalStockRemainingAtCost)}) ={' '}
                  <strong>Fixed Remaining Target</strong> ({formatINR(loanReportData.totals.totalRemainingToRepay)}).
                  When loan stock sells out and you restock using that recovered money, select{' '}
                  <strong>Yes (From Loan Amount)</strong> in Restock — your Loan Cash Box moves into Stock while your EMI target stays exact.
                </span>
              </div>
            </div>
          )}

          {loanReportData.loanAccounts.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                  1. Loan Account Summary &amp; Repayment Status
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-semibold">
                    <tr>
                      <th className="p-3">Loan Account &amp; Sale Priority</th>
                      <th className="p-3 text-right">Sanctioned / Remaining</th>
                      <th className="p-3 text-right">Loan Cash Box</th>
                      <th className="p-3 text-right">Stock Left (Cost)</th>
                      <th className="p-3 text-right">Sales Revenue</th>
                      <th className="p-3 text-right">Principal Recovered</th>
                      <th className="p-3 text-right">Net Profit</th>
                      <th className="p-3 text-right">Today Separate (COGS)</th>
                      <th className="p-3 text-center">EMI / Edit / Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {loanReportData.loanAccounts.map((acc) => {
                      const priority = acc.loanAccount.stock_sale_priority || 'OWN_STOCK_FIRST';
                      return (
                        <tr key={acc.loanAccount.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white">{acc.loanAccount.name}</div>
                            <div className="text-[10px] text-slate-500">
                              {acc.loanAccount.lender_name} • {acc.linkedProductsCount} Products
                              {acc.loanAccount.emi_or_daily_target ? ` • EMI: ${formatINR(acc.loanAccount.emi_or_daily_target)}/mo` : ''}
                            </div>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold ${
                                priority === 'LOAN_STOCK_FIRST'
                                  ? 'bg-purple-100 dark:bg-purple-900/50 text-purple-800 dark:text-purple-200'
                                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              }`}
                            >
                              {priority === 'LOAN_STOCK_FIRST' ? '⚡ Loan Stock Sells First' : '🛡️ Own Stock Sells First'}
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {formatINR(acc.loanAccount.principal_amount)}
                            </div>
                            <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Left: {formatINR(acc.remainingLoanToRepay)}
                            </div>
                            <div className="w-20 ml-auto mt-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full"
                                style={{ width: `${acc.repaymentProgressPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            <div className="font-bold text-indigo-700 dark:text-indigo-300">
                              {formatINR(acc.cashInLoanBox)}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              Ready to Restock / EMI
                            </div>
                          </td>
                          <td className="p-3 text-right text-slate-600 dark:text-slate-400">
                            <div>{formatINR(acc.currentStockValuationAtCost)}</div>
                            <div className="text-[9px] text-slate-400">
                              Bought: {formatINR(acc.totalPurchasedFromLoan)}
                            </div>
                          </td>
                          <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                            {formatINR(acc.totalSalesRevenue)}
                          </td>
                          <td className="p-3 text-right font-semibold text-blue-700 dark:text-blue-400">
                            {formatINR(acc.totalPrincipalRecoveredViaSales)}
                          </td>
                          <td className="p-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            {formatINR(acc.totalNetProfitGenerated)}
                          </td>
                          <td className="p-3 text-right font-extrabold text-purple-700 dark:text-purple-300">
                            {formatINR(acc.todayPrincipalToSetAside)}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex flex-col items-center gap-1.5">
                              <span className="text-[10px] text-slate-500">
                                Repaid: {formatINR(acc.loanAccount.amount_repaid || 0)} ({acc.repaymentProgressPct}%)
                              </span>
                              <div className="flex flex-wrap items-center justify-center gap-1">
                                <button
                                  type="button"
                                  data-testid={`pay-emi-btn-${acc.loanAccount.id}`}
                                  onClick={() => {
                                    setRepayLoanTarget(acc);
                                    setRepayAmount(
                                      acc.loanAccount.emi_or_daily_target && acc.loanAccount.emi_or_daily_target > 0
                                        ? acc.loanAccount.emi_or_daily_target
                                        : acc.todayPrincipalToSetAside > 0
                                        ? acc.todayPrincipalToSetAside
                                        : 0
                                    );
                                    setRepayError(null);
                                  }}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold transition"
                                >
                                  Pay EMI / Repay
                                </button>
                                <button
                                  type="button"
                                  data-testid={`edit-loan-btn-${acc.loanAccount.id}`}
                                  onClick={() => {
                                    setEditingLoan(acc.loanAccount);
                                    setEditLoanName(acc.loanAccount.name);
                                    setEditLoanLender(acc.loanAccount.lender_name);
                                    setEditLoanPrincipal(acc.loanAccount.principal_amount);
                                    setEditLoanEmi(acc.loanAccount.emi_or_daily_target || 0);
                                    setEditLoanInterest(acc.loanAccount.interest_rate_pct || 0);
                                    setEditLoanRepaid(acc.loanAccount.amount_repaid || 0);
                                    setEditLoanPriority(acc.loanAccount.stock_sale_priority || 'OWN_STOCK_FIRST');
                                    setEditLoanNotes(acc.loanAccount.notes || '');
                                    setEditLoanError(null);
                                  }}
                                  className="px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              </div>
                              {acc.todayPrincipalToSetAside > 0 && (
                                <button
                                  type="button"
                                  data-testid={`set-aside-today-btn-${acc.loanAccount.id}`}
                                  onClick={async () => {
                                    await LoanAccountService.recordRepayment(
                                      acc.loanAccount.id,
                                      acc.todayPrincipalToSetAside
                                    );
                                    await loadAllReports();
                                  }}
                                  className="px-2 py-1 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-[10px] font-bold transition"
                                >
                                  + Set Aside Today ({formatINR(acc.todayPrincipalToSetAside)})
                                </button>
                              )}
                              <button
                                type="button"
                                data-testid={`delete-loan-btn-${acc.loanAccount.id}`}
                                onClick={() => {
                                  setDeleteLoanAuthTarget(acc.loanAccount);
                                  setDeleteLoanPin('');
                                  setDeleteLoanPinError(null);
                                }}
                                className="px-2 py-0.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded text-[10px] font-semibold transition flex items-center gap-1"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                <span>Delete Loan</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. Categorical Breakdown of Loan-Funded Products */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                2. Categorical Report of Loan-Funded Products (Purchase, Sales, Profit &amp; Daily Set-Aside)
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs" data-testid="loan-category-breakdown-table">
                <thead className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Category</th>
                    <th className="p-3 text-center">Items</th>
                    <th className="p-3 text-right">Purchased (Loan)</th>
                    <th className="p-3 text-right">Stock Left (Cost)</th>
                    <th className="p-3 text-right">Sales Revenue</th>
                    <th className="p-3 text-right">Principal Recovered (COGS)</th>
                    <th className="p-3 text-right">Net Profit</th>
                    <th className="p-3 text-right">Today Separate (COGS)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loanReportData.categorySummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400">
                        No loan-funded product categories yet. Mark a product or stock-in batch as &ldquo;From Loan Amount&rdquo; in Inventory Master.
                      </td>
                    </tr>
                  ) : (
                    loanReportData.categorySummary.map((cat, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-bold text-slate-900 dark:text-white">{cat.category}</td>
                        <td className="p-3 text-center font-semibold text-slate-600 dark:text-slate-300">
                          {cat.productsCount}
                        </td>
                        <td className="p-3 text-right text-purple-700 dark:text-purple-300 font-medium">
                          {formatINR(cat.purchasedCostFromLoan)}
                        </td>
                        <td className="p-3 text-right text-slate-600 dark:text-slate-400">
                          {formatINR(cat.currentStockCost)}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                          {formatINR(cat.salesRevenue)}
                        </td>
                        <td className="p-3 text-right font-mono text-blue-700 dark:text-blue-400">
                          {formatINR(cat.cogsRecovered)}
                        </td>
                        <td className="p-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatINR(cat.netProfit)}
                        </td>
                        <td className="p-3 text-right font-extrabold text-purple-700 dark:text-purple-300">
                          {formatINR(cat.todayPrincipalToSetAside)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Product-Wise Detailed Loan Stock Purchase, Sale, P&L & Daily Money Separation Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                3. Product-Wise Loan Material Purchase, Sales, Profit &amp; Daily Set-Aside Insights
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs" data-testid="loan-product-wise-table">
                <thead className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Product &amp; Category</th>
                    <th className="p-3">Loan Account</th>
                    <th className="p-3 text-right">Loan Purchased</th>
                    <th className="p-3 text-right">Remaining Stock</th>
                    <th className="p-3 text-right">Units Sold</th>
                    <th className="p-3 text-right">Sales Revenue</th>
                    <th className="p-3 text-right">Principal (COGS)</th>
                    <th className="p-3 text-right">Net Profit</th>
                    <th className="p-3 text-right">Today Sold &amp; Set-Aside</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loanReportData.productRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-400">
                        No products marked under a Loan Account yet.
                      </td>
                    </tr>
                  ) : (
                    loanReportData.productRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3">
                          <div className="font-bold text-slate-900 dark:text-white">{row.productName}</div>
                          <div className="text-[10px] text-slate-500">{row.category}</div>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 font-bold text-[10px]">
                            🏦 {row.loanAccountName}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatINR(row.totalPurchaseCostFromLoan)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {row.purchasedQtyFromLoan} {row.unitType}
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-mono font-bold text-slate-700 dark:text-slate-300">
                            {row.currentStock} {row.unitType}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Cost: {formatINR(row.currentStockCostValuation)}
                          </div>
                        </td>
                        <td className="p-3 text-right font-bold text-slate-800 dark:text-slate-200">
                          {row.totalQtySold} {row.unitType}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                          {formatINR(row.totalSalesRevenue)}
                        </td>
                        <td className="p-3 text-right font-mono text-blue-700 dark:text-blue-400">
                          {formatINR(row.totalSalesCogs)}
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-bold text-emerald-600 dark:text-emerald-400">
                            {formatINR(row.totalNetProfit)}
                          </div>
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-500">
                            {row.profitMarginPct}% margin
                          </div>
                        </td>
                        <td className="p-3 text-right bg-purple-50/40 dark:bg-purple-950/20">
                          <div className="font-extrabold text-purple-700 dark:text-purple-300">
                            Separate: {formatINR(row.todayPrincipalCogsToSeparate)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Sold today: {row.todayQtySold} {row.unitType} ({formatINR(row.todaySalesRevenue)})
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. LOAN WALLET UTILIZATION, RE-PURCHASE & EMI LEDGER */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                4. Loan Wallet Utilization, Material Re-Purchase &amp; EMI Ledger ({loanReportData.walletTransactions.length})
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 text-[11px] font-bold uppercase text-slate-500">
                    <th className="p-3">Date</th>
                    <th className="p-3">Entry Type</th>
                    <th className="p-3">Product / Description</th>
                    <th className="p-3 text-right">Credit (+ Wallet)</th>
                    <th className="p-3 text-right">Debit (− Wallet)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loanReportData.walletTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        No Loan Wallet entries yet. Use &ldquo;Buy Material from Loan Wallet&rdquo; or &ldquo;Pay EMI / Repay&rdquo; to track every rupee.
                      </td>
                    </tr>
                  ) : (
                    loanReportData.walletTransactions.map((tx) => {
                      const isCredit = tx.tx_type === 'LOAN_OPENING' || tx.tx_type === 'LOAN_SALE_RECOVERY';
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{tx.tx_date}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                tx.tx_type === 'LOAN_OPENING'
                                  ? 'bg-purple-100 text-purple-800'
                                  : tx.tx_type === 'LOAN_SALE_RECOVERY'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.tx_type === 'MATERIAL_PURCHASE'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {tx.tx_type}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {tx.product_name_snapshot ? `${tx.product_name_snapshot}${tx.qty ? ` × ${tx.qty}` : ''}` : tx.notes || tx.tx_type}
                            </div>
                            {tx.product_name_snapshot && tx.notes && (
                              <div className="text-[11px] text-slate-500">{tx.notes}</div>
                            )}
                          </td>
                          <td className="p-3 text-right font-extrabold text-emerald-600">
                            {isCredit ? `+${formatINR(tx.amount)}` : '—'}
                          </td>
                          <td className="p-3 text-right font-extrabold text-rose-600">
                            {!isCredit ? `-${formatINR(tx.amount)}` : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 11: CUSTOMER CUSTOM DATE RANGE PURCHASE & UDHAR SETTLEMENT STATEMENT
          ========================================================================= */}
      {viewMode === 'tabular' && activeTab === 'customer_statement' && (
        <div className="space-y-4" data-testid="customer-statement-container">
          {/* Customer Picker & Period Banner */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Customer Date-Wise Purchase &amp; Udhar Settlement Statement</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Select a customer and date range ({getDatePresetLabel()}) to view itemized purchases, selling prices, and total payable amount. Use Export PDF / Excel above to share directly with the customer.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                data-testid="statement-customer-select"
                value={selectedStatementCustomerId}
                onChange={(e) => setSelectedStatementCustomerId(e.target.value)}
                className="w-full sm:w-72 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {allCustomersList.length === 0 ? (
                  <option value="">No registered customers found</option>
                ) : (
                  allCustomersList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}) — Due: {formatINR(c.current_udhari_balance || 0)}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {customerStatementData && (
            <>
              {/* 4 Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    Purchases in Period
                  </span>
                  <p className="text-xl font-bold text-slate-900 dark:text-white mt-1" data-testid="stmt-total-purchased">
                    {formatINR(customerStatementData.totalPurchasedAmount)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {customerStatementData.invoiceCount} Bills • {customerStatementData.items.length} Items
                  </p>
                </div>

                <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs">
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">
                    Paid in Period
                  </span>
                  <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1" data-testid="stmt-total-paid">
                    {formatINR(customerStatementData.totalPaidAtCounter + customerStatementData.totalJamaPaidInPeriod)}
                  </p>
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-500">
                    Counter: {formatINR(customerStatementData.totalPaidAtCounter)} + Jama: {formatINR(customerStatementData.totalJamaPaidInPeriod)}
                  </p>
                </div>

                <div className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-2xs">
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase">
                    Period Net Udhar
                  </span>
                  <p className="text-xl font-bold text-amber-700 dark:text-amber-300 mt-1" data-testid="stmt-period-net">
                    {formatINR(customerStatementData.periodNetPayable)}
                  </p>
                  <p className="text-[10px] text-amber-600 dark:text-amber-500">
                    Udhar Added ({formatINR(customerStatementData.totalUdhariAddedInPeriod)}) − Jama
                  </p>
                </div>

                <div className="bg-red-50/70 dark:bg-red-950/30 p-4 rounded-2xl border border-red-200 dark:border-red-800 shadow-2xs">
                  <span className="text-[11px] font-bold text-red-800 dark:text-red-400 uppercase">
                    Total Payable Due
                  </span>
                  <p className="text-xl font-extrabold text-red-700 dark:text-red-300 mt-1" data-testid="stmt-current-due">
                    {formatINR(customerStatementData.currentTotalUdhariBalance)}
                  </p>
                  <p className="text-[10px] text-red-600 dark:text-red-400">
                    Current total Udhar balance
                  </p>
                </div>
              </div>

              {/* Date-Wise Itemized Purchase Table */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                    Date-Wise Product Purchases ({customerStatementData.dateRangeStr})
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {customerStatementData.customer?.name} ({customerStatementData.customer?.phone})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs" data-testid="customer-statement-table">
                    <thead className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Bill #</th>
                        <th className="p-3">Product Purchased</th>
                        <th className="p-3 text-right">Qty</th>
                        <th className="p-3 text-right">Selling Price</th>
                        <th className="p-3 text-right">Total Amount</th>
                        <th className="p-3 text-center">Payment Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {customerStatementData.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-slate-400">
                            No product purchases recorded for this customer in the selected date range ({customerStatementData.dateRangeStr}).
                          </td>
                        </tr>
                      ) : (
                        customerStatementData.items.map((row: any) => (
                          <tr key={row.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                            <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{row.date}</td>
                            <td className="p-3 font-mono text-blue-700 dark:text-blue-400 font-semibold">{row.invoiceNumber}</td>
                            <td className="p-3 font-bold text-slate-900 dark:text-white">{row.productName}</td>
                            <td className="p-3 text-right font-semibold text-slate-700 dark:text-slate-300">{row.qty}</td>
                            <td className="p-3 text-right text-slate-600 dark:text-slate-400">{formatINR(row.unitSellingPrice)}</td>
                            <td className="p-3 text-right font-bold text-slate-900 dark:text-white">{formatINR(row.lineTotal)}</td>
                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                {row.paymentMode}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {customerStatementData.items.length > 0 && (
                      <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
                        <tr>
                          <td colSpan={5} className="p-3 text-right uppercase text-xs">
                            Total Purchased in Period ({customerStatementData.dateRangeStr}):
                          </td>
                          <td className="p-3 text-right text-sm text-blue-700 dark:text-blue-300">
                            {formatINR(customerStatementData.totalPurchasedAmount)}
                          </td>
                          <td className="p-3 text-center text-[11px] text-red-600 dark:text-red-400">
                            Due: {formatINR(customerStatementData.currentTotalUdhariBalance)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* View Receipt Slip Modal */}
      {viewReceiptInvoice && (
        <ReceiptModal
          isOpen={!!viewReceiptInvoice}
          invoice={viewReceiptInvoice}
          items={viewReceiptItems}
          customer={viewReceiptCustomer}
          profile={defaultProfile}
          onClose={() => setViewReceiptInvoice(null)}
        />
      )}

      {/* Sales Return / Credit Note & Re-Bill Modal (Iteration 3) */}
      {returnInvoice && (
        <SalesReturnModal
          isOpen={!!returnInvoice}
          invoice={returnInvoice}
          onClose={() => setReturnInvoice(null)}
          onSuccess={handleReturnCompleted}
        />
      )}

      {/* Customer Detailed Pending Bills & Passbook Drawer */}
      <CustomerPassbookDrawer
        isOpen={isPassbookOpen}
        onClose={() => setIsPassbookOpen(false)}
        customer={passbookCustomer}
        shopProfile={defaultProfile}
        initialTab={passbookInitialTab}
        onDataChanged={() => {
          loadAllReports();
          if (onDataChanged) onDataChanged();
        }}
      />

      {/* Edit Loan Account Modal */}
      {editingLoan && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="edit-loan-modal"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 bg-purple-50 dark:bg-purple-950/40 border-b border-purple-200 dark:border-purple-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Edit Loan Account &amp; Stock Sale Priority
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingLoan(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {editLoanError && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 font-semibold">
                  {editLoanError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Loan Title *
                  </label>
                  <input
                    type="text"
                    data-testid="edit-loan-name-input"
                    value={editLoanName}
                    onChange={(e) => setEditLoanName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Bank / Lender Name
                  </label>
                  <input
                    type="text"
                    data-testid="edit-loan-lender-input"
                    value={editLoanLender}
                    onChange={(e) => setEditLoanLender(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Sanctioned Principal (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    data-testid="edit-loan-principal-input"
                    value={editLoanPrincipal || ''}
                    onChange={(e) => setEditLoanPrincipal(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Monthly EMI Target (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    data-testid="edit-loan-emi-input"
                    value={editLoanEmi || ''}
                    onChange={(e) => setEditLoanEmi(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Interest Rate (% p.a.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={editLoanInterest || ''}
                    onChange={(e) => setEditLoanInterest(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Total Repaid So Far (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    data-testid="edit-loan-repaid-input"
                    value={editLoanRepaid}
                    onChange={(e) => setEditLoanRepaid(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  POS Billing Stock Sale Priority
                </label>
                <select
                  data-testid="edit-loan-priority-select"
                  value={editLoanPriority}
                  onChange={(e) => setEditLoanPriority(e.target.value as LoanStockSalePriority)}
                  className="w-full px-3 py-2 border border-purple-300 dark:border-purple-700 bg-purple-50/50 dark:bg-slate-800 rounded-xl font-bold text-slate-900 dark:text-white"
                >
                  <option value="OWN_STOCK_FIRST">
                    Existing / Own Stock Sells First, then Loan Stock (Recommended)
                  </option>
                  <option value="LOAN_STOCK_FIRST">
                    Loan Stock Sells First (Recover EMI Capital Faster), then Own Stock
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Notes / EMI Due Date Reminder
                </label>
                <input
                  type="text"
                  value={editLoanNotes}
                  onChange={(e) => setEditLoanNotes(e.target.value)}
                  placeholder="e.g. EMI ₹5,000 due on 5th of every month"
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLoan(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="save-edit-loan-btn"
                  disabled={isSavingEditLoan}
                  onClick={async () => {
                    if (!editLoanName.trim() || editLoanPrincipal <= 0) {
                      setEditLoanError('Loan Title and Principal (> ₹0) are required.');
                      return;
                    }
                    setIsSavingEditLoan(true);
                    setEditLoanError(null);
                    try {
                      await LoanAccountService.update(editingLoan.id, {
                        name: editLoanName.trim(),
                        lender_name: editLoanLender.trim() || 'Bank / Lender',
                        principal_amount: editLoanPrincipal,
                        emi_or_daily_target: editLoanEmi,
                        interest_rate_pct: editLoanInterest,
                        amount_repaid: editLoanRepaid,
                        stock_sale_priority: editLoanPriority,
                        notes: editLoanNotes,
                      });
                      setEditingLoan(null);
                      await loadAllReports();
                    } catch (err) {
                      setEditLoanError(err instanceof Error ? err.message : 'Failed to update loan account');
                    } finally {
                      setIsSavingEditLoan(false);
                    }
                  }}
                  className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold transition disabled:opacity-50"
                >
                  {isSavingEditLoan ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pay EMI / Record Custom Loan Repayment Modal */}
      {repayLoanTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="pay-emi-modal"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Pay Monthly EMI / Record Repayment
              </h3>
              <button
                type="button"
                onClick={() => setRepayLoanTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">{repayLoanTarget.loanAccount.name}</div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Cash in Loan Box:</span>
                  <strong className="text-indigo-700 dark:text-indigo-300">{formatINR(repayLoanTarget.cashInLoanBox)}</strong>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Remaining Loan Target:</span>
                  <strong className="text-amber-600 dark:text-amber-400">{formatINR(repayLoanTarget.remainingLoanToRepay)}</strong>
                </div>
              </div>

              {repayError && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 font-semibold">
                  {repayError}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  EMI / Repayment Amount (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  data-testid="pay-emi-amount-input"
                  value={repayAmount || ''}
                  onChange={(e) => setRepayAmount(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-sm font-bold text-slate-900 dark:text-white"
                  autoFocus
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {repayLoanTarget.loanAccount.emi_or_daily_target && repayLoanTarget.loanAccount.emi_or_daily_target > 0 ? (
                    <button
                      type="button"
                      onClick={() => setRepayAmount(repayLoanTarget.loanAccount.emi_or_daily_target || 0)}
                      className="px-2 py-1 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 rounded-lg text-[10px] font-bold"
                    >
                      Monthly EMI ({formatINR(repayLoanTarget.loanAccount.emi_or_daily_target)})
                    </button>
                  ) : null}
                  {repayLoanTarget.todayPrincipalToSetAside > 0 && (
                    <button
                      type="button"
                      onClick={() => setRepayAmount(repayLoanTarget.todayPrincipalToSetAside)}
                      className="px-2 py-1 bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300 rounded-lg text-[10px] font-bold"
                    >
                      Today&apos;s COGS ({formatINR(repayLoanTarget.todayPrincipalToSetAside)})
                    </button>
                  )}
                  {repayLoanTarget.cashInLoanBox > 0 && (
                    <button
                      type="button"
                      onClick={() => setRepayAmount(repayLoanTarget.cashInLoanBox)}
                      className="px-2 py-1 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 rounded-lg text-[10px] font-bold"
                    >
                      Full Loan Box ({formatINR(repayLoanTarget.cashInLoanBox)})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRepayLoanTarget(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-pay-emi-btn"
                  disabled={isRecordingRepay}
                  onClick={async () => {
                    if (!repayAmount || repayAmount <= 0) {
                      setRepayError('Enter a valid repayment amount (> ₹0).');
                      return;
                    }
                    setIsRecordingRepay(true);
                    setRepayError(null);
                    try {
                      await LoanAccountService.recordRepayment(repayLoanTarget.loanAccount.id, repayAmount);
                      setRepayLoanTarget(null);
                      await loadAllReports();
                    } catch (err) {
                      setRepayError(err instanceof Error ? err.message : 'Failed to record repayment');
                    } finally {
                      setIsRecordingRepay(false);
                    }
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition disabled:opacity-50"
                >
                  {isRecordingRepay ? 'Recording...' : 'Confirm Repayment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Buy Material from Loan Wallet Modal */}
      {showBuyFromLoanModal && loanReportData && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="buy-from-loan-wallet-modal"
            className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
          >
            <div className="p-4 bg-emerald-700 text-white flex items-center justify-between">
              <span className="font-bold text-sm">🔄 Buy Material from Loan Wallet</span>
              <button
                type="button"
                onClick={() => setShowBuyFromLoanModal(false)}
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {buyLoanError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 font-semibold">
                  {buyLoanError}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Loan Account *</label>
                <select
                  data-testid="buy-loan-select"
                  value={buyLoanId}
                  onChange={(e) => setBuyLoanId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl font-semibold text-slate-900 dark:text-white"
                >
                  {loanReportData.loanAccounts.map((row) => (
                    <option key={row.loanAccount.id} value={row.loanAccount.id}>
                      {row.loanAccount.name} (Wallet: {formatINR(row.walletBalance)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Product to Purchase *</label>
                <select
                  data-testid="buy-product-select"
                  value={buyProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setBuyProductId(pid);
                    const p = allStoreProducts.find((x) => x.id === pid);
                    if (p) setBuyUnitCost(p.purchase_price || 0);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl font-semibold text-slate-900 dark:text-white"
                >
                  {allStoreProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Stock: {p.current_stock} {p.unit_type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    data-testid="buy-qty-input"
                    value={buyQty || ''}
                    onChange={(e) => setBuyQty(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Unit Purchase Cost (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    data-testid="buy-cost-input"
                    value={buyUnitCost || ''}
                    onChange={(e) => setBuyUnitCost(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl flex justify-between font-bold text-emerald-800 dark:text-emerald-300">
                <span>Total Deducted from Loan Wallet:</span>
                <span>{formatINR((buyQty || 0) * (buyUnitCost || 0))}</span>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={buyNotes}
                  onChange={(e) => setBuyNotes(e.target.value)}
                  placeholder="e.g. Re-purchased from loan wallet balance"
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBuyFromLoanModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-buy-from-loan-btn"
                  disabled={isBuyingFromLoan}
                  onClick={async () => {
                    if (!buyLoanId || !buyProductId || buyQty <= 0 || buyUnitCost <= 0) {
                      setBuyLoanError('Select loan, product, valid quantity and unit cost (> ₹0).');
                      return;
                    }
                    setIsBuyingFromLoan(true);
                    setBuyLoanError(null);
                    try {
                      await InventoryService.restock({
                        productId: buyProductId,
                        qty: buyQty,
                        unitCost: buyUnitCost,
                        loanAccountId: buyLoanId,
                        notes: buyNotes.trim() || 'Material purchased from Loan Wallet',
                      });
                      setShowBuyFromLoanModal(false);
                      await loadAllReports();
                    } catch (err) {
                      setBuyLoanError(err instanceof Error ? err.message : 'Purchase failed');
                    } finally {
                      setIsBuyingFromLoan(false);
                    }
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold disabled:opacity-50"
                >
                  {isBuyingFromLoan ? 'Saving...' : 'Confirm Purchase from Wallet'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Security PIN Authentication Modal for Loan Account Deletion */}
      {deleteLoanAuthTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            data-testid="delete-loan-pin-modal"
            className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden"
          >
            <div className="px-5 py-4 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Delete Loan Account?
                </h3>
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  Owner PIN required to prevent accidental deletion
                </p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                You are permanently deleting <strong>{deleteLoanAuthTarget.name}</strong> ({deleteLoanAuthTarget.lender_name}). Linked products will be unlinked from this loan.
              </p>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Enter Owner Security PIN (Default: 1234)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  data-testid="delete-loan-pin-input"
                  value={deleteLoanPin}
                  onChange={(e) => {
                    setDeleteLoanPin(e.target.value);
                    setDeleteLoanPinError(null);
                  }}
                  placeholder="Enter Owner PIN"
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl text-sm font-bold tracking-widest text-slate-900 dark:text-white"
                  autoFocus
                />
                {deleteLoanPinError && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                    {deleteLoanPinError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteLoanAuthTarget(null);
                    setDeleteLoanPin('');
                    setDeleteLoanPinError(null);
                  }}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-delete-loan-pin-btn"
                  disabled={isDeletingLoan || !deleteLoanPin.trim()}
                  onClick={async () => {
                    setIsDeletingLoan(true);
                    setDeleteLoanPinError(null);
                    try {
                      const authRes = await SecurityAuditService.verifyManagerPin(deleteLoanPin.trim(), {
                        actionSummary: `Authorized permanent deletion of loan account: ${deleteLoanAuthTarget.name}`,
                      });
                      if (!authRes.valid) {
                        setDeleteLoanPinError(authRes.message || 'Invalid Owner Security PIN.');
                        setIsDeletingLoan(false);
                        return;
                      }
                      await LoanAccountService.delete(deleteLoanAuthTarget.id);
                      setDeleteLoanAuthTarget(null);
                      setDeleteLoanPin('');
                      await loadAllReports();
                    } catch (err) {
                      setDeleteLoanPinError(err instanceof Error ? err.message : 'Failed to delete loan account');
                    } finally {
                      setIsDeletingLoan(false);
                    }
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold transition disabled:opacity-50"
                >
                  {isDeletingLoan ? 'Deleting...' : 'Verify & Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
