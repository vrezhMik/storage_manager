<?php

namespace App\Console\Commands;

use App\Services\TerminalTelegram;
use Illuminate\Console\Command;

/**
 * Points the terminal bot at this server, so pressing Start links a user.
 */
class TerminalTelegramWebhook extends Command
{
    protected $signature = 'terminal:telegram-webhook';

    protected $description = 'Register the terminal bot webhook with Telegram';

    public function handle(TerminalTelegram $telegram): int
    {
        $secret = (string) config('services.terminal_telegram.webhook_secret');
        if (! $telegram->enabled() || ! preg_match('/^[A-Za-z0-9]{16,}$/', $secret)) {
            $this->error('Set TERMINAL_TELEGRAM_BOT_TOKEN, TERMINAL_TELEGRAM_BOT_USERNAME and TERMINAL_TELEGRAM_WEBHOOK_SECRET (16+ letters/digits) in .env first.');

            return self::FAILURE;
        }

        $url = rtrim((string) config('app.url'), '/').'/api/telegram/terminal/'.$secret;
        $answer = $telegram->setWebhook($url, $secret);
        $this->info(($answer['ok'] ?? false) ? 'Webhook set.' : 'Telegram said: '.json_encode($answer));

        return ($answer['ok'] ?? false) ? self::SUCCESS : self::FAILURE;
    }
}
