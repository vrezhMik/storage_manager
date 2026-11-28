<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * The terminal's bot. A user links a Telegram chat by opening
 * t.me/<bot>?start=<token> and pressing Start; the bot then writes to that chat.
 */
class TerminalTelegram
{
    private const API = 'https://api.telegram.org/bot';

    public function enabled(): bool
    {
        return filled(config('services.terminal_telegram.token')) && filled($this->username());
    }

    public function username(): string
    {
        return ltrim(trim((string) config('services.terminal_telegram.username')), '@');
    }

    public function linkUrl(string $token): string
    {
        return 'https://t.me/'.$this->username().'?start='.$token;
    }

    public function say(string|int $chatId, string $html): void
    {
        $this->call('sendMessage', [
            'chat_id' => $chatId,
            'text' => $html,
            'parse_mode' => 'HTML',
            'disable_web_page_preview' => true,
        ]);
    }

    public function setWebhook(string $url, string $secret): array
    {
        return $this->call('setWebhook', [
            'url' => $url,
            'secret_token' => $secret,
            'allowed_updates' => ['message'],
        ])->json();
    }

    private function call(string $method, array $params): \Illuminate\Http\Client\Response
    {
        $response = Http::timeout(20)->asJson()
            ->post(self::API.config('services.terminal_telegram.token').'/'.$method, $params);
        if (! $response->successful() || ! $response->json('ok')) {
            throw new RuntimeException('Telegram '.$method.' failed: '.$response->status().' '.mb_substr($response->body(), 0, 300));
        }

        return $response;
    }
}
