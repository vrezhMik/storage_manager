<?php

namespace Tests\Feature;

use App\Models\DbEntry;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class DemoModeTest extends TestCase
{
    use RefreshDatabase;

    private function demoUser(): User
    {
        $entry = DbEntry::create([
            'name' => 'Demo',
            'is_demo' => true,
            'username' => 'demo',
            'password' => 'demo',
            'api_get_purchase' => 'demo',
            'api_get_orders' => 'demo',
            'api_post_orders' => 'demo',
            'api_post_purchases' => 'demo',
        ]);

        return User::create([
            'name' => 'Demo',
            'email' => 'demo@example.test',
            'password' => 'password',
            'db_entry_id' => $entry->id,
            'can_dashboard' => true,
            'can_retail' => true,
            'can_sales' => true,
            'can_supplier_order' => true,
        ]);
    }

    private function headers(User $user): array
    {
        config(['app.jwt_secret' => 'test-secret']);

        return ['Authorization' => 'Bearer '.JWT::encode(['sub' => $user->id, 'type' => 'access', 'exp' => time() + 600], 'test-secret', 'HS256')];
    }

    public function test_every_report_answers_with_invented_data_and_nothing_goes_to_1c(): void
    {
        Http::fake();
        $user = $this->demoUser();
        $h = $this->headers($user);

        $this->getJson('/api/auth/me', $h)->assertOk()->assertJsonPath('demo', true);
        $this->getJson('/api/orders', $h)->assertOk()->assertJsonStructure(['Documents' => [['Number', 'Date', 'ClientName', 'Items']]]);
        $this->getJson('/api/purchases', $h)->assertOk()->assertJsonStructure(['Documents']);
        $this->getJson('/api/price-check?barcode=4850001000011', $h)->assertOk()->assertJsonPath('ItemName', 'Կաթ 3.2% 1լ');
        $this->getJson('/api/sales?start=2026-11-01&end=2026-11-07', $h)->assertOk()->assertJsonStructure(['Sales' => [['Период', 'Склад', 'Партнер', 'СуммаВыручки']]]);
        $this->getJson('/api/debts?start=2026-11-01&end=2026-11-07', $h)->assertOk()->assertJsonStructure(['Debts']);
        $this->getJson('/api/dashboard?date=2026-11-20', $h)->assertOk()->assertJsonStructure(['SalesMonth', 'SalesByDay', 'TopItems']);
        $this->getJson('/api/frozen-stock?date=2026-11-20&days=60', $h)->assertOk()->assertJsonStructure(['Stock']);
        $this->getJson('/api/abc?start=2026-11-01&end=2026-11-20', $h)->assertOk()->assertJsonStructure(['Items']);
        $this->getJson('/api/overdue-debts?date=2026-11-20', $h)->assertOk()->assertJsonStructure(['Debts' => [['Партнер', 'Долг', 'ДатаПогашения']]]);
        $this->getJson('/api/sales-monthly?start=2026-06-01&end=2026-11-30&group=partner', $h)->assertOk()->assertJsonStructure(['Sales']);
        $this->getJson('/api/retail-plan?date=2026-11-20', $h)->assertOk()->assertJsonCount(5, 'Stores');
        $this->getJson('/api/retail-suppliers?date=2026-11-20', $h)->assertOk()->assertJsonStructure(['Deliveries', 'Items']);
        $this->getJson('/api/supplier-list', $h)->assertOk()->assertJsonPath('Suppliers.0.Code', '00-0001');
        $this->getJson('/api/supplier-order?supplier=00-0002', $h)->assertOk()->assertJsonPath('ErrorMessage', '200');
        $this->getJson('/api/sales/partners', $h)->assertOk();
        $this->getJson('/api/sales/stock?codes=D-101,D-102', $h)->assertOk()->assertJsonCount(2);
        $this->postJson('/api/orders', ['Number' => 'ԵԼ-1', 'Items' => [['ItemID' => 'D-101', 'Quantity' => 2]]], $h)->assertOk()->assertJsonPath('demo', true);

        Http::assertNothingSent();
    }

    public function test_a_normal_company_is_not_a_demo(): void
    {
        $user = $this->demoUser();
        $user->dbEntry->update(['is_demo' => false]);

        $this->getJson('/api/auth/me', $this->headers($user->fresh()))->assertOk()->assertJsonPath('demo', false);
    }
}
