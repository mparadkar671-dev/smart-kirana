import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db, kiranaDb, performCleanSlateV3IfNeeded } from '../db/db';
import { InventoryView } from '../components/inventory/InventoryView';
import { InventoryService } from '../services/inventoryService';
import { BillingService } from '../services/billingService';
import { KhataService } from '../services/khataService';
import { GallaService } from '../services/gallaService';
import { cloudSyncService } from '../services/cloudSyncService';

describe('Owner-Only CRUD, Manager Spectator Mode & 12-Hour Auto-Push Verification', () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.clearAllRecordsToEmpty();
    await db.initializeDatabase({ seedDemo: false });
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('1. Fresh device clean slate starts with 0 sample/fake products', async () => {
    localStorage.removeItem('clean_slate_kirana_pure_done');
    await performCleanSlateV3IfNeeded();
    const count = await kiranaDb.products.count();
    expect(count).toBe(0);
  });

  it('2. OWNER can create products, restock, bill, and manage galla normally', async () => {
    localStorage.setItem('kirana_active_user_role', 'OWNER');

    const prod = await InventoryService.createProduct({
      name: 'Manual Owner Sugar',
      short_code: 'MOS1',
      category: 'Grains & Staples',
      unit_type: 'KG_LOOSE',
      purchase_price: 40,
      selling_price: 46,
      mrp: 50,
      current_stock: 20,
      low_stock_threshold: 5,
      is_quick_tap: false,
    });

    expect(prod.id).toBeDefined();
    expect(await db.products.count()).toBe(1);

    const checkout = await BillingService.executeCheckout({
      customerId: '0000-WALK-IN',
      items: [
        {
          product: prod,
          qty: 2,
          unit_selling_price: 46,
          unit_purchase_cost: 40,
          line_total: 92,
        },
      ],
      subtotalAmount: 92,
      discountRoundoff: 0,
      paymentMode: 'CASH',
      amountPaidNow: 92,
      udhariAdded: 0,
    });

    expect(checkout.invoice.grand_total).toBe(92);
    const updatedProd = await db.products.get(prod.id);
    expect(updatedProd?.current_stock).toBe(18);
  });

  it('3. MANAGER (Spectator) is strictly blocked from all CRUD operations & cloud Push', async () => {
    // First Owner adds a real product
    localStorage.setItem('kirana_active_user_role', 'OWNER');
    const prod = await InventoryService.createProduct({
      name: 'Owner Real Rice',
      short_code: 'ORR1',
      category: 'Grains & Staples',
      unit_type: 'KG_LOOSE',
      purchase_price: 55,
      selling_price: 65,
      mrp: 70,
      current_stock: 10,
      low_stock_threshold: 2,
      is_quick_tap: false,
    });

    // Switch to MANAGER (Spectator)
    localStorage.setItem('kirana_active_user_role', 'MANAGER');

    await expect(
      InventoryService.createProduct({
        name: 'Illegal Manager Item',
        short_code: 'IMI1',
        category: 'General',
        unit_type: 'PCS',
        purchase_price: 10,
        selling_price: 15,
        mrp: 15,
        current_stock: 5,
        low_stock_threshold: 1,
        is_quick_tap: false,
      })
    ).rejects.toThrow(/Spectator Mode/i);

    await expect(InventoryService.updateProduct(prod.id, { selling_price: 99 })).rejects.toThrow(/Spectator Mode/i);
    await expect(InventoryService.bulkDeleteProducts([prod.id])).rejects.toThrow(/Spectator Mode/i);
    await expect(InventoryService.restock({ productId: prod.id, qty: 5 })).rejects.toThrow(/Spectator Mode/i);
    await expect(
      BillingService.executeCheckout({
        customerId: '0000-WALK-IN',
        items: [{ product: prod, qty: 1, unit_selling_price: 65, unit_purchase_cost: 55, line_total: 65 }],
        subtotalAmount: 65,
        discountRoundoff: 0,
        paymentMode: 'CASH',
        amountPaidNow: 65,
        udhariAdded: 0,
      })
    ).rejects.toThrow(/Spectator Mode/i);

    await expect(
      KhataService.recordJamaPayment({ customerId: 'cust-1', amount: 100, paymentChannel: 'CASH' })
    ).rejects.toThrow(/Spectator Mode/i);

    await expect(GallaService.setOpeningCash('2026-12-01', 1000)).rejects.toThrow(/Spectator Mode/i);

    const pushRes = await cloudSyncService.syncAllToCloud();
    expect(pushRes.success).toBe(false);
    expect(pushRes.errors[0]).toMatch(/Spectator Mode/i);

    // Confirm original Owner product was untouched
    const intact = await db.products.get(prod.id);
    expect(intact?.selling_price).toBe(65);
    expect(intact?.current_stock).toBe(10);
  });

  it('4. 12-hour safety auto-push triggers ONLY after 12 hours for OWNER when online', async () => {
    const syncSpy = vi.spyOn(cloudSyncService, 'syncAllToCloud').mockResolvedValue({
      success: true,
      pushedCount: 1,
      errors: [],
    });

    // Simulate non-test environment behavior for checkAndRun12HourAutoPush by checking logic directly
    vi.spyOn(cloudSyncService as any, 'isTestEnv', 'get').mockReturnValue(false);

    localStorage.setItem('kirana_active_user_role', 'OWNER');

    // Case A: Last sync was 2 hours ago -> should NOT auto-push
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    localStorage.setItem('kirana_last_cloud_sync', twoHoursAgo);
    await cloudSyncService.checkAndRun12HourAutoPush();
    expect(syncSpy).not.toHaveBeenCalled();

    // Case B: Last sync was 13 hours ago, but user is MANAGER -> should NOT auto-push
    const thirteenHoursAgo = new Date(Date.now() - 13 * 60 * 60 * 1000).toISOString();
    localStorage.setItem('kirana_last_cloud_sync', thirteenHoursAgo);
    localStorage.setItem('kirana_active_user_role', 'MANAGER');
    await cloudSyncService.checkAndRun12HourAutoPush();
    expect(syncSpy).not.toHaveBeenCalled();

    // Case C: Last sync was 13 hours ago, user is OWNER, device online -> MUST auto-push
    localStorage.setItem('kirana_active_user_role', 'OWNER');
    await cloudSyncService.checkAndRun12HourAutoPush();
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('5. Deleting a product requires Owner PIN authentication and queues permanent DELETE in sync_outbox', async () => {
    localStorage.setItem('kirana_active_user_role', 'OWNER');
    const prod = await InventoryService.createProduct({
      name: 'Protected Salt',
      short_code: 'PRS1',
      category: 'Grains & Staples',
      unit_type: 'PCS',
      purchase_price: 18,
      selling_price: 22,
      mrp: 25,
      current_stock: 15,
      low_stock_threshold: 3,
      is_quick_tap: false,
    });

    render(<InventoryView products={[prod]} />);

    // Click Delete icon on the product row
    const deleteBtn = screen.getByTitle('Delete Product');
    fireEvent.click(deleteBtn);

    // Owner PIN modal opens
    const pinInput = await screen.findByTestId('delete-product-pin-input');
    const confirmBtn = screen.getByTestId('confirm-delete-product-btn');

    // Wrong PIN -> blocked
    fireEvent.change(pinInput, { target: { value: '9999' } });
    fireEvent.click(confirmBtn);

    const errBanner = await screen.findByTestId('delete-product-pin-error');
    expect(errBanner).toBeInTheDocument();
    expect(await db.products.get(prod.id)).toBeDefined();

    // Valid default PIN (1234) -> deleted locally & DELETE queued in sync_outbox for Supabase
    fireEvent.change(pinInput, { target: { value: '1234' } });
    fireEvent.click(confirmBtn);

    await waitFor(async () => {
      expect(await db.products.get(prod.id)).toBeUndefined();
    });

    const pendingDeletes = await db.sync_outbox
      .where('table_name')
      .equals('products')
      .filter((item) => item.operation === 'DELETE' && item.payload?.id === prod.id && item.status === 'PENDING')
      .toArray();
    expect(pendingDeletes.length).toBe(1);
  });
});
