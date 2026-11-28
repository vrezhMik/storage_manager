<?php

namespace Tests\Feature;

use App\Models\DbEntry;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SupplierOrderTest extends TestCase
{
    use RefreshDatabase;

    private function user(bool $canOrder, ?string $store = null): User
    {
        $entry = DbEntry::create([
            'name' => 'Test 1C',
            'username' => 'terminal',
            'password' => 'secret',
            'api_get_purchase' => 'http://1c.test/purchases',
            'api_get_orders' => 'http://1c.test/orders',
            'api_post_orders' => 'http://1c.test/orders',
            'api_post_purchases' => 'http://1c.test/purchases',
            'api_supplier_list' => 'http://1c.test/terminal/hs/Eportal/SupplierList',
            'api_supplier_order' => 'http://1c.test/terminal/hs/Eportal/SupplierOrder',
        ]);

        return User::create([
            'name' => 'Buyer',
            'email' => 'buyer@example.test',
            'password' => 'password',
            'db_entry_id' => $entry->id,
            'can_supplier_order' => $canOrder,
            'retail_store' => $store,
        ]);
    }

    private function headers(User $user): array
    {
        config(['app.jwt_secret' => 'test-secret']);

        return ['Authorization' => 'Bearer '.JWT::encode(['sub' => $user->id, 'type' => 'access', 'exp' => time() + 600], 'test-secret', 'HS256')];
    }

    public function test_the_section_is_off_by_default(): void
    {
        $user = $this->user(false);

        $this->assertFalse($user->fresh()->sections['supplier_order']);
        $this->getJson('/api/supplier-list', $this->headers($user))->assertForbidden();
        $this->getJson('/api/supplier-order?supplier=1', $this->headers($user))->assertForbidden();
    }

    public function test_the_list_goes_to_1c_with_the_users_store(): void
    {
        Http::fake(['1c.test/*' => Http::response(['Suppliers' => [['Code' => '00-1', 'Name' => 'Alfa']], 'ErrorMessage' => '200'])]);
        $user = $this->user(true, 'Մաշտոց 12');

        $this->getJson('/api/supplier-list?Store=Կոմիտաս', $this->headers($user))
            ->assertOk()
            ->assertJsonPath('Suppliers.0.Name', 'Alfa');

        Http::assertSent(fn ($request) => str_contains($request->url(), 'SupplierList') && $request['Store'] === 'Մաշտոց 12');
    }

    public function test_the_order_sends_supplier_days_and_store(): void
    {
        Http::fake(['1c.test/*' => Http::response(['Items' => [], 'ErrorMessage' => '200'])]);
        $user = $this->user(true, 'Մաշտոց 12');

        $this->getJson('/api/supplier-order?supplier=00-1&days=60', $this->headers($user))->assertOk();

        Http::assertSent(fn ($request) => str_contains($request->url(), 'SupplierOrder')
            && $request['Supplier'] === '00-1'
            && (int) $request['Days'] === 60
            && $request['Store'] === 'Մաշտոց 12');
    }

    public function test_1c_not_answering_gives_a_clear_timeout(): void
    {
        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('timed out'));
        $user = $this->user(true);

        $this->getJson('/api/supplier-list', $this->headers($user))
            ->assertStatus(504)
            ->assertJsonPath('message', '1C did not answer (supplier list)');
    }

    public function test_the_order_needs_a_supplier_and_valid_days(): void
    {
        $user = $this->user(true);

        $this->getJson('/api/supplier-order', $this->headers($user))->assertUnprocessable();
        $this->getJson('/api/supplier-order?supplier=1&days=0', $this->headers($user))->assertUnprocessable();
        $this->getJson('/api/supplier-order?supplier=1&days=400', $this->headers($user))->assertUnprocessable();
    }
}
