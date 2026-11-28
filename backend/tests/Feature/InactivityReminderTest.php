<?php

namespace Tests\Feature;

use App\Console\Commands\TerminalInactivityNotify;
use App\Models\DbEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class InactivityReminderTest extends TestCase
{
    use RefreshDatabase;

    private DbEntry $entry;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'app.jwt_secret' => 'test-secret',
            'services.terminal_telegram.token' => 'bot-token',
            'services.terminal_telegram.username' => 'FlexitTerminalBot',
            'services.terminal_telegram.webhook_secret' => 'abcdefghijklmnop',
        ]);
        $this->entry = DbEntry::create([
            'name' => 'Shinmall',
            'username' => 'terminal',
            'password' => 'secret',
            'api_get_purchase' => 'http://1c.test/purchases',
            'api_get_orders' => 'http://1c.test/orders',
            'api_post_orders' => 'http://1c.test/orders',
            'api_post_purchases' => 'http://1c.test/purchases',
        ]);
    }

    private function user(string $name, array $extra = []): User
    {
        $user = User::create([
            'name' => $name,
            'email' => strtolower($name).'@example.test',
            'password' => 'password',
            'db_entry_id' => $this->entry->id,
        ]);
        // Chat id and last use are not mass assignable: the system sets them.
        $user->forceFill($extra)->save();

        return $user;
    }

    private function headers(User $user): array
    {
        return ['Authorization' => 'Bearer '.JWT::encode(['sub' => $user->id, 'type' => 'access', 'exp' => time() + 600], 'test-secret', 'HS256')];
    }

    public function test_working_days_skip_the_weekend(): void
    {
        $friday = CarbonImmutable::parse('2026-11-27 18:00', 'Asia/Yerevan');
        $day = fn (string $d) => CarbonImmutable::parse($d, 'Asia/Yerevan');

        $this->assertSame(0, TerminalInactivityNotify::workingDaysIdle($friday, $day('2026-11-30'))); // Monday
        $this->assertSame(1, TerminalInactivityNotify::workingDaysIdle($friday, $day('2026-12-01'))); // Tuesday
        $this->assertSame(2, TerminalInactivityNotify::workingDaysIdle($friday, $day('2026-12-02'))); // Wednesday
    }

    public function test_using_the_terminal_marks_the_user_active(): void
    {
        $user = $this->user('Aram', ['last_seen_at' => now()->subDays(3)]);

        $this->getJson('/api/telegram/status', $this->headers($user))->assertOk();

        $this->assertTrue($user->fresh()->last_seen_at->gt(now()->subMinute()));
    }

    public function test_the_button_shows_only_for_people_who_get_messages(): void
    {
        $aram = $this->user('Aram');
        $boss = $this->user('Boss');
        $status = fn (User $u) => $this->getJson('/api/telegram/status', $this->headers($u))->json('available');

        $this->assertFalse($status($aram));
        $this->assertFalse($status($boss));

        $this->entry->update(['inactivity_days' => 2, 'inactivity_responsible_id' => $boss->id]);
        $this->assertTrue($status($aram));
        $this->assertTrue($status($boss));

        // 0 on the user switches the reminders off for them.
        $aram->update(['inactivity_days' => 0]);
        $this->assertFalse($status($aram));
    }

    public function test_start_with_the_link_token_connects_the_chat(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => []])]);
        $user = $this->user('Aram');

        $url = $this->postJson('/api/telegram/link', [], $this->headers($user))->assertOk()->json('url');
        $this->assertStringStartsWith('https://t.me/FlexitTerminalBot?start=', $url);
        $token = substr($url, strpos($url, '=') + 1);

        $this->postJson('/api/telegram/terminal/abcdefghijklmnop', ['message' => ['chat' => ['id' => 555], 'text' => '/start '.$token]],
            ['X-Telegram-Bot-Api-Secret-Token' => 'abcdefghijklmnop'])->assertOk();

        $this->assertSame('555', $user->fresh()->telegram_chat_id);
        $this->assertNull($user->fresh()->telegram_link_token);
    }

    public function test_the_webhook_needs_the_secret(): void
    {
        $this->postJson('/api/telegram/terminal/wrong', ['message' => ['chat' => ['id' => 1], 'text' => '/start']])
            ->assertNotFound();
    }

    public function test_idle_users_and_the_responsible_person_get_messages_on_working_days(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => []])]);
        $this->travelTo(CarbonImmutable::parse('2026-12-02 10:00', 'Asia/Yerevan')); // Wednesday

        $boss = $this->user('Boss', ['telegram_chat_id' => '900']);
        $this->entry->update(['inactivity_days' => 2, 'inactivity_responsible_id' => $boss->id]);
        $this->user('Aram', ['telegram_chat_id' => '101', 'last_seen_at' => '2026-11-27 18:00']); // 2 working days
        $this->user('Anna', ['last_seen_at' => '2026-11-27 12:00']); // idle, no Telegram
        $this->user('Davit', ['telegram_chat_id' => '103', 'last_seen_at' => '2026-12-01 09:00']); // active
        $this->user('Off', ['telegram_chat_id' => '104', 'last_seen_at' => '2026-11-01', 'inactivity_days' => 0]);
        $boss->forceFill(['last_seen_at' => now()])->save();

        $this->artisan('terminal:inactivity-notify')->assertSuccessful();

        Http::assertSentCount(2);
        Http::assertSent(fn ($r) => $r['chat_id'] === '101' && str_contains($r['text'], '2 աշխատանքային օր'));
        Http::assertSent(fn ($r) => $r['chat_id'] === '900'
            && str_contains($r['text'], 'Aram — 2 օր')
            && str_contains($r['text'], 'Anna — 2 օր')
            && ! str_contains($r['text'], 'Davit'));
    }

    public function test_nothing_is_sent_at_the_weekend(): void
    {
        Http::fake();
        $this->travelTo(CarbonImmutable::parse('2026-11-28 10:00', 'Asia/Yerevan')); // Saturday
        $this->entry->update(['inactivity_days' => 1]);
        $this->user('Aram', ['telegram_chat_id' => '101', 'last_seen_at' => '2026-11-01']);

        $this->artisan('terminal:inactivity-notify')->assertSuccessful();

        Http::assertNothingSent();
    }
}
