<?php

use App\Http\Controllers\Api\AssistantController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CatalogController;
use App\Http\Controllers\Api\EhdmController;
use App\Http\Controllers\Api\LiteController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\SalesController;
use App\Http\Controllers\Api\SalesOrderController;
use App\Http\Controllers\Api\SupportPortalController;
use App\Http\Controllers\Api\SupportTicketController;
use Illuminate\Support\Facades\Route;

// "Խնդրի գրանցում" on flexit.am: open to anyone, limited per IP.
Route::middleware('throttle:5,1')->post('support/tickets', [SupportTicketController::class, 'store']);
Route::middleware('throttle:30,1')->get('support/tickets/{token}', [SupportTicketController::class, 'show']);
Route::post('telegram/support/{secret}', [SupportTicketController::class, 'telegram']);
Route::post('telegram/terminal/{secret}', [\App\Http\Controllers\Api\TelegramLinkController::class, 'webhook']);
Route::middleware('auth.jwt')->prefix('telegram')->group(function (): void {
    Route::get('status', [\App\Http\Controllers\Api\TelegramLinkController::class, 'status']);
    Route::post('link', [\App\Http\Controllers\Api\TelegramLinkController::class, 'link']);
    Route::delete('link', [\App\Http\Controllers\Api\TelegramLinkController::class, 'unlink']);
});

// The customer support portal (replaces Fluent Support on flexit.am).
Route::prefix('support/portal')->group(function (): void {
    Route::middleware('throttle:10,1')->group(function (): void {
        Route::post('register', [SupportPortalController::class, 'register']);
        Route::post('login', [SupportPortalController::class, 'login']);
        Route::post('password/forgot', [SupportPortalController::class, 'forgotPassword']);
        Route::post('password/reset', [SupportPortalController::class, 'resetPassword']);
    });
    Route::get('files/{owner}/{id}/{index}', [SupportPortalController::class, 'file'])
        ->whereIn('owner', ['ticket', 'response'])->whereNumber(['id', 'index'])->name('support-portal-file');

    Route::middleware(['support.customer', 'throttle:120,1'])->group(function (): void {
        Route::post('logout', [SupportPortalController::class, 'logout']);
        Route::get('me', [SupportPortalController::class, 'me']);
        Route::put('me', [SupportPortalController::class, 'updateProfile']);
        Route::get('tickets', [SupportPortalController::class, 'tickets']);
        Route::post('tickets', [SupportPortalController::class, 'createTicket'])->middleware('throttle:10,1');
        Route::get('tickets/{id}', [SupportPortalController::class, 'showTicket'])->whereNumber('id');
        Route::post('tickets/{id}/responses', [SupportPortalController::class, 'reply'])->whereNumber('id')->middleware('throttle:20,1');
        Route::post('tickets/{id}/close', [SupportPortalController::class, 'close'])->whereNumber('id');
    });
});

Route::prefix('auth')->group(function () {
    Route::post('login', [AuthController::class, 'login']);
    Route::post('refresh', [AuthController::class, 'refresh']);
    Route::post('logout', [AuthController::class, 'logout']);
    Route::middleware('auth.jwt')->get('me', [AuthController::class, 'me']);
});

Route::middleware(['auth.jwt', 'section:documents_out'])->get('orders', [OrderController::class, 'index']);
Route::middleware(['auth.jwt', 'section:documents_out'])->post('orders', [OrderController::class, 'store']);
Route::middleware(['auth.jwt', 'section:documents_in'])->get('purchases', [OrderController::class, 'purchases']);
Route::middleware(['auth.jwt', 'section:documents_in'])->post('purchases', [OrderController::class, 'storePurchase']);
Route::middleware(['auth.jwt', 'section:price_check'])->get('price-check', [OrderController::class, 'priceCheck']);
Route::middleware(['auth.jwt', 'section:reports'])->get('sales', [OrderController::class, 'sales']);
Route::middleware(['auth.jwt', 'section:reports'])->get('sales-by-warehouse', [OrderController::class, 'salesByWarehouse']);
Route::middleware(['auth.jwt', 'section:reports'])->get('debts', [OrderController::class, 'debts']);
Route::middleware(['auth.jwt', 'section:dashboard'])->get('dashboard', [OrderController::class, 'dashboard']);
Route::middleware(['auth.jwt', 'section:reports'])->get('frozen-stock', [OrderController::class, 'frozenStock']);
Route::middleware(['auth.jwt', 'section:reports'])->get('abc', [OrderController::class, 'abc']);
Route::middleware(['auth.jwt', 'section:reports'])->get('overdue-debts', [OrderController::class, 'overdueDebts']);
Route::middleware(['auth.jwt', 'section:reports'])->get('sales-monthly', [OrderController::class, 'salesMonthly']);
Route::middleware(['auth.jwt', 'section:retail'])->get('retail-plan', [OrderController::class, 'retailPlan']);
Route::middleware(['auth.jwt', 'section:retail'])->get('retail-suppliers', [OrderController::class, 'retailSuppliers']);
Route::middleware(['auth.jwt', 'section:dashboard'])->get('cash-flow', [OrderController::class, 'cashFlow']);
Route::middleware(['auth.jwt', 'section:dashboard'])->get('cash-flow/debts', [OrderController::class, 'cashFlowDebts']);
Route::middleware(['auth.jwt', 'section:dashboard'])->get('lost-sales', [OrderController::class, 'lostSales']);
Route::middleware(['auth.jwt', 'section:dashboard'])->get('monthly-report', [OrderController::class, 'monthlyReport']);
Route::middleware(['auth.jwt', 'section:supplier_order'])->get('supplier-list', [OrderController::class, 'supplierList']);
Route::middleware(['auth.jwt', 'section:supplier_order'])->get('supplier-order', [OrderController::class, 'supplierOrder']);
Route::middleware(['auth.jwt', 'section:sales'])->prefix('sales')->group(function (): void {
    Route::get('taxpayer', [SalesController::class, 'taxpayer']);
    Route::get('device-login', [SalesController::class, 'deviceLogin']);
    Route::get('catalog', [CatalogController::class, 'index']);
    Route::get('stock', [CatalogController::class, 'stock']);
    Route::get('partners', [CatalogController::class, 'partners']);
    Route::get('orders', [SalesOrderController::class, 'index']);
    Route::post('orders', [SalesOrderController::class, 'store']);
    Route::get('orders/{order}', [SalesOrderController::class, 'show']);
    Route::put('orders/{order}', [SalesOrderController::class, 'update']);
    Route::delete('orders/{order}', [SalesOrderController::class, 'destroy']);
    Route::post('orders/{order}/send', [SalesOrderController::class, 'send']);
    Route::post('orders/{order}/device-result', [SalesOrderController::class, 'deviceResult']);
    Route::get('documents', [SalesController::class, 'documents']);
    Route::post('documents', [SalesController::class, 'store']);
    Route::post('documents/{document}/sign', [SalesController::class, 'sign']);
    Route::get('documents/{document}/sign-status', [SalesController::class, 'signStatus']);
    Route::get('sign-info', [SalesController::class, 'signInfo']);
    Route::post('documents/{document}/device-sign', [SalesController::class, 'deviceSign']);
    Route::get('ehdm', [EhdmController::class, 'index']);
    Route::post('ehdm/receipts', [EhdmController::class, 'store']);
    Route::get('ehdm/device', [EhdmController::class, 'device']);
    Route::post('ehdm/device-receipts', [EhdmController::class, 'storeDevice']);
    Route::get('ehdm/receipts/{receipt}', [EhdmController::class, 'show']);
    Route::post('ehdm/receipts/{receipt}/copy', [EhdmController::class, 'copy']);
    Route::get('ehdm/receipts/{receipt}/return-info', [EhdmController::class, 'returnInfo']);
    Route::post('ehdm/receipts/{receipt}/return', [EhdmController::class, 'storeReturn']);
});
Route::middleware(['auth.jwt', 'section:assistant'])->post('assistant/search', [AssistantController::class, 'search']);
Route::middleware(['auth.jwt', 'section:assistant'])->post('assistant/intent', [AssistantController::class, 'intent']);
Route::middleware(['auth.jwt', 'section:assistant'])->get('assistant/image/{source}', [AssistantController::class, 'image']);

// Flexit Lite: a shop without 1C, own products, receipts on the physical ՀԴՄ.
Route::middleware(['auth.jwt', 'section:lite'])->prefix('lite')->group(function (): void {
    Route::get('/', [LiteController::class, 'index']);
    Route::post('products', [LiteController::class, 'store']);
    Route::put('products/{product}', [LiteController::class, 'update']);
    Route::delete('products/{product}', [LiteController::class, 'destroy']);
    Route::get('receipts', [LiteController::class, 'receiptsIndex']);
    Route::get('receipts/{receipt}', [LiteController::class, 'receiptsShow']);
    Route::post('receipts/{receipt}/return', [LiteController::class, 'storeReturn']);
    Route::post('receipts', [EhdmController::class, 'storeDevice']);
    Route::get('device', [EhdmController::class, 'device']);
});
