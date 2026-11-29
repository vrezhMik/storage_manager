<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DbEntry;
use App\Services\DemoOneC;
use Carbon\Carbon;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;

class OrderController extends Controller
{
    public function index(Request $request): Response
    {
        return $this->proxy($request, 'orders');
    }

    public function purchases(Request $request): Response
    {
        return $this->proxy($request, 'purchases');
    }

    public function storePurchase(Request $request): Response
    {
        $user = $request->user();
        $dbEntry = $user?->dbEntry;

        if (! $dbEntry) {
            return response()->json([
                'message' => 'No DB config assigned to this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        if (! $dbEntry->api_post_purchases) {
            return response()->json([
                'message' => 'No POST purchases endpoint configured for this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        $validated = $request->validate([
            'Number' => ['required', 'string'],
            'ClientID' => ['nullable', 'string'],
            'Items' => ['required', 'array', 'min:1'],
            'Items.*.ItemID' => ['required', 'string'],
            'Items.*.Quantity' => ['required', 'numeric'],
        ]);

        // A demo company: nothing goes to 1C, the document is "saved".
        if ($dbEntry->is_demo) {
            return response()->json(['status' => 'ok', 'Number' => $validated['Number'] ?? null, 'demo' => true]);
        }

        $response = Http::withBasicAuth($dbEntry->username, $dbEntry->password)
            ->acceptJson()
            ->asJson()
            ->withHeaders(['Accept-Encoding' => 'identity'])
            ->withOptions(['http_errors' => false])
            ->post($dbEntry->api_post_purchases, $validated);

        if ($response->failed()) {
            return response()->json([
                'message' => 'Failed to post purchase',
                'status' => $response->status(),
                'body' => $response->json() ?? $response->body(),
            ], Response::HTTP_BAD_GATEWAY);
        }

        $status = $response->status();
        $data = $response->json();

        if ($data === null) {
            return response()->json($response->body(), $status);
        }

        return response()->json($data, $status);
    }

    public function store(Request $request): Response
    {
        $user = $request->user();
        $dbEntry = $user?->dbEntry;

        if (! $dbEntry) {
            return response()->json([
                'message' => 'No DB config assigned to this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        if (! $dbEntry->api_post_orders) {
            return response()->json([
                'message' => 'No POST orders endpoint configured for this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        $validated = $request->validate([
            'Number' => ['required', 'string'],
            'ClientID' => ['nullable', 'string'],
            'Items' => ['required', 'array', 'min:1'],
            'Items.*.ItemID' => ['required', 'string'],
            'Items.*.Quantity' => ['required', 'numeric'],
        ]);

        // A demo company: nothing goes to 1C, the document is "saved".
        if ($dbEntry->is_demo) {
            return response()->json(['status' => 'ok', 'Number' => $validated['Number'] ?? null, 'demo' => true]);
        }

        $response = Http::withBasicAuth($dbEntry->username, $dbEntry->password)
            ->acceptJson()
            ->asJson()
            ->withHeaders(['Accept-Encoding' => 'identity'])
            ->withOptions(['http_errors' => false])
            ->post($dbEntry->api_post_orders, $validated);

        if ($response->failed()) {
            return response()->json([
                'message' => 'Failed to post order',
                'status' => $response->status(),
                'body' => $response->json() ?? $response->body(),
            ], Response::HTTP_BAD_GATEWAY);
        }

        $status = $response->status();
        $data = $response->json();

        if ($data === null) {
            return response()->json($response->body(), $status);
        }

        return response()->json($data, $status);
    }

    public function priceCheck(Request $request): Response
    {
        $barcode = trim((string) $request->query('barcode', ''));

        if ($barcode === '' || mb_strlen($barcode) > 255) {
            return response()->json([
                'message' => 'Barcode is required',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($request->user()?->dbEntry?->is_demo) {
            return response()->json(DemoOneC::answer('price check', ['Barcode' => $barcode]));
        }

        $endpoint = $request->user()?->dbEntry?->api_price_check;

        // URL saved like ".../GET_ORDER?Barcode=" -> the barcode is appended to the end as is.
        if ($endpoint && str_ends_with($endpoint, '=')) {
            $dbEntry = $request->user()->dbEntry;

            if ($this->runsOnDevice($request, 'price check')) {
                return $this->deviceRequest($dbEntry, $endpoint.rawurlencode($barcode), self::PRICE_CHECK_ACCEPT);
            }

            $response = Http::withBasicAuth($dbEntry->username, $dbEntry->password)
                ->acceptJson()
                ->withHeaders(['Accept-Encoding' => 'identity'])
                ->withOptions(['http_errors' => false])
                ->get($endpoint.rawurlencode($barcode));

            if ($response->failed()) {
                return response()->json([
                    'message' => 'Failed to fetch price check',
                    'status' => $response->status(),
                    'body' => $response->json() ?? $response->body(),
                ], Response::HTTP_BAD_GATEWAY);
            }

            $data = $response->json();

            return response()->json($data ?? $response->body(), $response->status());
        }

        return $this->proxy($request, 'price check', ['Barcode' => $barcode]);
    }

    public function sales(Request $request): Response
    {
        return $this->dateRangeReport($request, 'sales');
    }

    public function salesByWarehouse(Request $request): Response
    {
        return $this->dateRangeReport($request, 'sales by warehouse');
    }

    public function debts(Request $request): Response
    {
        return $this->dateRangeReport($request, 'debts');
    }

    public function abc(Request $request): Response
    {
        return $this->dateRangeReport($request, 'abc');
    }

    /**
     * Optional ?group=manager|partner|item -> GroupBy=Manager|Partner|Item for 1C.
     * ?group=partner-item&partner=NAME -> GroupBy=PartnerItem&Partner=NAME: the
     * items one customer bought (customer card).
     */
    public function salesMonthly(Request $request): Response
    {
        $groups = ['manager' => 'Manager', 'partner' => 'Partner', 'item' => 'Item', 'partner-item' => 'PartnerItem'];
        $group = (string) $request->query('group', '');

        if ($group !== '' && ! isset($groups[$group])) {
            return response()->json([
                'message' => 'Invalid group, expected manager, partner, item or partner-item',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $extra = $group === '' ? [] : ['GroupBy' => $groups[$group]];

        if ($group === 'partner-item') {
            $partner = trim((string) $request->query('partner', ''));
            if ($partner === '' || mb_strlen($partner) > 300) {
                return response()->json([
                    'message' => 'partner is required for partner-item (up to 300 characters)',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $extra['Partner'] = $partner;
        }

        return $this->dateRangeReport($request, 'sales monthly', $extra);
    }

    /**
     * ?date=YYYY-MM-DD (optional, defaults to today) -> Date=DD.MM.YYYY for 1C.
     */
    public function overdueDebts(Request $request): Response
    {
        $date = $this->optionalDate($request);
        if ($date instanceof Response) {
            return $date;
        }

        return $this->proxy($request, 'overdue debts', ['Date' => $date->format('d.m.Y')]);
    }

    /**
     * ?date=YYYY-MM-DD (optional, defaults to today) -> Date=DD.MM.YYYY for 1C.
     */
    public function dashboard(Request $request): Response
    {
        $date = $this->optionalDate($request);
        if ($date instanceof Response) {
            return $date;
        }

        return $this->proxy($request, 'dashboard', ['Date' => $date->format('d.m.Y')]);
    }

    /**
     * Retail plan for the month of ?date=YYYY-MM-DD (optional, defaults to
     * today) -> Date=DD.MM.YYYY for 1C: sales from the 1st of the month up to
     * that date and the month's plan. The store comes from the user's account
     * (Store=...), never from the request, so a store user sees only its own
     * store; users without a store get all stores.
     */
    public function retailPlan(Request $request): Response
    {
        $date = $this->optionalDate($request);
        if ($date instanceof Response) {
            return $date;
        }

        return $this->proxy($request, 'retail plan', $this->withUserStore($request, ['Date' => $date->format('d.m.Y')]));
    }

    /**
     * Supplier deliveries to the user's store: posted goods receipts of the
     * ?days (30..365, default 90) days up to ?date -> Date, Days, Store for 1C.
     * The terminal works out each supplier's rhythm and lateness from them.
     */
    public function retailSuppliers(Request $request): Response
    {
        $date = $this->optionalDate($request);
        if ($date instanceof Response) {
            return $date;
        }

        $days = filter_var($request->query('days', 90), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 30, 'max_range' => 365],
        ]);

        if ($days === false) {
            return response()->json([
                'message' => 'Invalid days, expected a number from 30 to 365',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, 'retail suppliers', $this->withUserStore($request, [
            'Date' => $date->format('d.m.Y'),
            'Days' => $days,
        ]));
    }

    // ?month=YYYY-MM: the head's monthly summary data (sales, cost, customers, receipts) in one answer.
    public function monthlyReport(Request $request): Response
    {
        $month = (string) $request->query('month', '');
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            return response()->json(['message' => 'Invalid month, expected YYYY-MM'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, 'monthly report', $this->withUserStore($request, ['Month' => $month]));
    }

    // Cash balances, supplier debts by due date, planned payments, expenses and retail takings for the 13-week forecast.
    public function cashFlow(Request $request): Response
    {
        return $this->proxy($request, 'cash flow', []);
    }

    // Customer debts with due dates for the forecast: the Overdue Debts method as of today,
    // reachable with the Dashboard alone.
    public function cashFlowDebts(Request $request): Response
    {
        return $this->proxy($request, 'overdue debts', ['Date' => now()->format('d.m.Y')]);
    }

    // ?days=N (7..90, default 28): items that ran out, stand still or will run out, per store.
    public function lostSales(Request $request): Response
    {
        $days = filter_var($request->query('days', 28), FILTER_VALIDATE_INT, ['options' => ['min_range' => 7, 'max_range' => 90]]);
        if ($days === false) {
            return response()->json(['message' => 'Invalid days, expected a number from 7 to 90'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, 'lost sales', $this->withUserStore($request, ['Days' => $days]));
    }

    // Suppliers that delivered to the user's store in the last year.
    public function supplierList(Request $request): Response
    {
        return $this->proxy($request, 'supplier list', $this->withUserStore($request, []));
    }

    /**
     * ?supplier=<partner code> &days=N (1..365, default 30): the supplier's
     * goods with stock, sales over N days, minimum and pack size.
     */
    public function supplierOrder(Request $request): Response
    {
        $supplier = trim((string) $request->query('supplier', ''));
        if ($supplier === '' || mb_strlen($supplier) > 50) {
            return response()->json(['message' => 'Supplier is required'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $days = filter_var($request->query('days', 30), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 365],
        ]);
        if ($days === false) {
            return response()->json([
                'message' => 'Invalid days, expected a number from 1 to 365',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, 'supplier order', $this->withUserStore($request, [
            'Supplier' => $supplier,
            'Days' => $days,
        ]));
    }

    /**
     * Adds Store=<the user's store> for 1C. The store always comes from the
     * account, never from the request, so a store user sees only its own
     * store; users without a store get all stores.
     */
    private function withUserStore(Request $request, array $query): array
    {
        $store = trim((string) $request->user()?->retail_store);
        if ($store !== '') {
            $query['Store'] = $store;
        }

        return $query;
    }

    /**
     * ?date=YYYY-MM-DD (optional) &days=N (1..3650, default 60) -> Date / Days for 1C.
     */
    public function frozenStock(Request $request): Response
    {
        $date = $this->optionalDate($request);
        if ($date instanceof Response) {
            return $date;
        }

        $days = filter_var($request->query('days', 60), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 3650],
        ]);

        if ($days === false) {
            return response()->json([
                'message' => 'Invalid days, expected a number from 1 to 3650',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, 'frozen stock', [
            'Date' => $date->format('d.m.Y'),
            'Days' => $days,
        ]);
    }

    /**
     * Parses the optional ?date=YYYY-MM-DD (today when missing), or returns a 422 response.
     */
    private function optionalDate(Request $request): Carbon|Response
    {
        $raw = (string) $request->query('date', '');

        if ($raw === '') {
            return now()->startOfDay();
        }

        try {
            $parsed = Carbon::createFromFormat('!Y-m-d', $raw);
        } catch (\Throwable) {
            $parsed = false;
        }

        if (! $parsed || $parsed->format('Y-m-d') !== $raw) {
            return response()->json([
                'message' => 'Invalid date, expected YYYY-MM-DD',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $parsed;
    }

    /**
     * Reports that take ?start=YYYY-MM-DD&end=YYYY-MM-DD and pass them to 1C
     * as Datestart / Date in DD.MM.YYYY.
     */
    private function dateRangeReport(Request $request, string $type, array $extraQuery = []): Response
    {
        $dates = [];

        foreach (['start' => 'Datestart', 'end' => 'Date'] as $param => $key) {
            $raw = (string) $request->query($param, '');

            try {
                $date = Carbon::createFromFormat('!Y-m-d', $raw);
            } catch (\Throwable) {
                $date = false;
            }

            if (! $date || $date->format('Y-m-d') !== $raw) {
                return response()->json([
                    'message' => 'Invalid '.$param.' date, expected YYYY-MM-DD',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $dates[$key] = $date;
        }

        if ($dates['Datestart']->gt($dates['Date'])) {
            return response()->json([
                'message' => 'Start date must not be after end date',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $this->proxy($request, $type, [
            'Datestart' => $dates['Datestart']->format('d.m.Y'),
            'Date' => $dates['Date']->format('d.m.Y'),
        ] + $extraQuery);
    }

    // Reports the Flexit apps may call from the device itself (?device=1).
    private const DEVICE_TYPES = ['retail plan', 'retail suppliers'];

    // 1C answered 406 to the device's Accept: application/json on Price, and JSON to a browser.
    private const PRICE_CHECK_ACCEPT = '*/*';

    // Price check goes through the device only for users kept inside the company network.
    private function runsOnDevice(Request $request, string $type): bool
    {
        return $request->boolean('device') && (
            in_array($type, self::DEVICE_TYPES, true)
            || ($type === 'price check' && $request->user()?->network_restricted)
        );
    }

    private function deviceRequest(DbEntry $dbEntry, string $url, string $accept): Response
    {
        return response()->json([
            'url' => $url,
            'headers' => [
                'Authorization' => 'Basic '.base64_encode($dbEntry->username.':'.$dbEntry->password),
                'Accept' => $accept,
            ],
        ])->header('Cache-Control', 'no-store');
    }

    private function proxy(Request $request, string $type, ?array $query = null): Response
    {
        $user = $request->user();
        $dbEntry = $user?->dbEntry;

        if (! $dbEntry) {
            return response()->json([
                'message' => 'No DB config assigned to this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        // A demo company gets invented data in the same shape, without 1C.
        if ($dbEntry->is_demo) {
            $demo = DemoOneC::answer($type, $query ?? $request->query());

            return $demo === null
                ? response()->json(['message' => 'Not available in the demo'], Response::HTTP_NOT_FOUND)
                : response()->json($demo);
        }

        $endpoint = match ($type) {
            'purchases' => $dbEntry->api_get_purchase,
            'price check' => $dbEntry->api_price_check,
            'sales' => $dbEntry->api_sales,
            'sales by warehouse' => $dbEntry->api_sales_by_warehouse,
            'debts' => $dbEntry->api_debts,
            'dashboard' => $dbEntry->api_dashboard,
            'frozen stock' => $dbEntry->api_frozen_stock,
            'abc' => $dbEntry->api_abc,
            'overdue debts' => $dbEntry->api_overdue_debts,
            'sales monthly' => $dbEntry->api_sales_monthly,
            'retail plan' => $dbEntry->api_retail_plan,
            'retail suppliers' => $dbEntry->api_retail_suppliers,
            'supplier list' => $dbEntry->api_supplier_list,
            'supplier order' => $dbEntry->api_supplier_order,
            'monthly report' => $dbEntry->api_monthly_report,
            'cash flow' => $dbEntry->api_cash_flow,
            'lost sales' => $dbEntry->api_lost_sales,
            default => $dbEntry->api_get_orders,
        };

        if (! $endpoint) {
            return response()->json([
                'message' => 'No '.$type.' endpoint configured for this user',
            ], Response::HTTP_BAD_REQUEST);
        }

        $query ??= $request->query();

        $storedQuery = [];
        $baseUrl = $endpoint;

        $parts = parse_url($endpoint);
        if ($parts !== false) {
            $baseUrl = ($parts['scheme'] ?? '')
                ? ($parts['scheme'] . '://' . ($parts['host'] ?? '') . ($parts['port'] ?? '' ? ':' . $parts['port'] : '') . ($parts['path'] ?? ''))
                : ($parts['path'] ?? $endpoint);

            if (! empty($parts['query'])) {
                parse_str($parts['query'], $storedQuery);
            }
        }

        $mergedQuery = array_merge($storedQuery, $query);

        // ?device=1 (Retail block in the Flexit apps): the device calls 1C
        // itself, so 1C sees the device's IP. It gets the ready request; the
        // store and dates are still decided here, from the user's account.
        if ($this->runsOnDevice($request, $type)) {
            return $this->deviceRequest(
                $dbEntry,
                $baseUrl.'?'.http_build_query($mergedQuery, '', '&', PHP_QUERY_RFC3986),
                $type === 'price check' ? self::PRICE_CHECK_ACCEPT : 'application/json',
            );
        }

        try {
            $response = Http::withBasicAuth($dbEntry->username, $dbEntry->password)
                ->acceptJson()
                ->withHeaders(['Accept-Encoding' => 'identity'])
                ->withOptions(['http_errors' => false])
                ->get($baseUrl, $mergedQuery);
        } catch (ConnectionException $e) {
            // 1C did not answer in time or cannot be reached: say so instead of a bare 500.
            report($e);

            return response()->json([
                'message' => '1C did not answer ('.$type.')',
            ], Response::HTTP_GATEWAY_TIMEOUT);
        }

        if ($response->failed()) {
            return response()->json([
                'message' => 'Failed to fetch '.$type,
                'status' => $response->status(),
                'body' => $response->json() ?? $response->body(),
            ], Response::HTTP_BAD_GATEWAY);
        }

        $status = $response->status();
        $data = $response->json();

        if ($data === null) {
            // Fallback: return raw body but force JSON content type so the UI parses it.
            return response()->json($response->body(), $status);
        }

        return response()->json($data, $status);
    }
}
