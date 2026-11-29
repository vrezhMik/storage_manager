<?php

namespace Tests\Feature;

use App\Models\DbEntry;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MonthlyReportTest extends TestCase
{
    use RefreshDatabase;

    private function user(bool $dashboard, ?string $store = null): User
    {
        $entry = DbEntry::create([
            'name' => 'Test 1C',
            'username' => 'terminal',
            'password' => 'secret',
            'api_get_purchase' => 'http://1c.test/purchases',
            'api_get_orders' => 'http://1c.test/orders',
            'api_post_orders' => 'http://1c.test/orders',
            'api_post_purchases' => 'http://1c.test/purchases',
            'api_monthly_report' => 'http://1c.test/terminal/hs/Eportal/MonthlyReport',
            'api_cash_flow' => 'http://1c.test/terminal/hs/Eportal/CashFlow',
            'api_lost_sales' => 'http://1c.test/terminal/hs/Eportal/LostSales',
        ]);

        return User::create([
            'name' => 'Head',
            'email' => 'head@example.test',
            'password' => 'password',
            'db_entry_id' => $entry->id,
            'can_dashboard' => $dashboard,
            'retail_store' => $store,
        ]);
    }

    private function headers(User $user): array
    {
        config(['app.jwt_secret' => 'test-secret']);

        return ['Authorization' => 'Bearer '.JWT::encode(['sub' => $user->id, 'type' => 'access', 'exp' => time() + 600], 'test-secret', 'HS256')];
    }

    public function test_sends_the_month_and_the_users_store(): void
    {
        Http::fake(['1c.test/*' => Http::response(['Sales' => [], 'ErrorMessage' => '200'])]);
        $user = $this->user(true, 'Մաշտոց 12');

        $this->getJson('/api/monthly-report?month=2026-10', $this->headers($user))->assertOk();

        Http::assertSent(fn ($r) => str_contains($r->url(), 'MonthlyReport') && $r['Month'] === '2026-10' && $r['Store'] === 'Մաշտոց 12');
    }

    public function test_needs_the_dashboard_and_a_valid_month(): void
    {
        $user = $this->user(false);
        $this->getJson('/api/monthly-report?month=2026-10', $this->headers($user))->assertForbidden();

        $user->update(['can_dashboard' => true]);
        $this->getJson('/api/monthly-report?month=2026-13', $this->headers($user))->assertUnprocessable();
        $this->getJson('/api/monthly-report', $this->headers($user))->assertUnprocessable();
    }

    public function test_cash_flow_and_lost_sales_go_to_their_1c_methods(): void
    {
        Http::fake(['1c.test/*' => Http::response(['ErrorMessage' => '200'])]);
        $user = $this->user(true, 'Մաշտոց 12');

        $this->getJson('/api/cash-flow', $this->headers($user))->assertOk();
        $this->getJson('/api/lost-sales?days=28', $this->headers($user))->assertOk();
        $this->getJson('/api/lost-sales?days=500', $this->headers($user))->assertUnprocessable();

        Http::assertSent(fn ($r) => str_contains($r->url(), 'CashFlow'));
        Http::assertSent(fn ($r) => str_contains($r->url(), 'LostSales') && (int) $r['Days'] === 28 && $r['Store'] === 'Մաշտոց 12');
    }
}
