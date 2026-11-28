<?php

namespace App\Console\Commands;

use App\Models\DbEntry;
use App\Models\User;
use App\Services\TerminalTelegram;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Throwable;

/**
 * Every working day: reminds users who have not used the terminal for the
 * set number of working days (their own setting, or the company's), and sends
 * the company's responsible person one summary. Repeats daily until they come back.
 */
class TerminalInactivityNotify extends Command
{
    protected $signature = 'terminal:inactivity-notify';

    protected $description = 'Telegram reminders for users who have not used the terminal';

    public const TIMEZONE = 'Asia/Yerevan';

    public function handle(TerminalTelegram $telegram): int
    {
        $today = CarbonImmutable::now(self::TIMEZONE)->startOfDay();
        if ($today->isWeekend()) {
            return self::SUCCESS;
        }
        if (! $telegram->enabled()) {
            $this->warn('TERMINAL_TELEGRAM_BOT_TOKEN / _USERNAME are not set.');

            return self::SUCCESS;
        }

        $terminalUrl = rtrim((string) config('services.terminal_url', 'https://terminal.flexit.am'), '/');

        DbEntry::with(['users', 'inactivityResponsible'])->get()->each(function (DbEntry $entry) use ($telegram, $today, $terminalUrl) {
            $idle = [];
            foreach ($entry->users as $user) {
                $limit = $user->inactivity_days ?? $entry->inactivity_days;
                if (! $limit) {
                    continue;
                }
                $days = self::workingDaysIdle($user->last_seen_at ?? $user->created_at, $today);
                if ($days < $limit) {
                    continue;
                }
                $idle[] = [$user, $days];
                if ($user->telegram_chat_id) {
                    $this->send($telegram, $user->telegram_chat_id,
                        '👋 '.e($user->name).', '.$days.' աշխատանքային օր է չեք օգտվել Flexit տերմինալից։'
                        ."\n\n".'Մտեք և ստուգեք ձեր տվյալները՝ '.$terminalUrl);
                }
            }

            $responsible = $entry->inactivityResponsible;
            if ($idle && $responsible?->telegram_chat_id) {
                $lines = array_map(fn ($row) => '• '.e($row[0]->name).' — '.$row[1].' օր', $idle);
                $this->send($telegram, $responsible->telegram_chat_id,
                    '📋 <b>'.e($entry->name).'</b>. Flexit տերմինալից չեն օգտվել (աշխատանքային օրեր).'."\n\n".implode("\n", $lines));
            }
        });

        return self::SUCCESS;
    }

    /**
     * Full working days (Mon-Fri) between the last use and today, both excluded:
     * last seen on Friday is 0 on Monday, 1 on Tuesday, 2 on Wednesday.
     */
    public static function workingDaysIdle(\DateTimeInterface $lastSeen, CarbonImmutable $today): int
    {
        $day = CarbonImmutable::instance($lastSeen)->setTimezone(self::TIMEZONE)->startOfDay()->addDay();
        $count = 0;
        for (; $day->lt($today); $day = $day->addDay()) {
            if (! $day->isWeekend()) {
                $count++;
            }
        }

        return $count;
    }

    private function send(TerminalTelegram $telegram, string $chatId, string $html): void
    {
        try {
            $telegram->say($chatId, $html);
        } catch (Throwable $e) {
            // A user who blocked the bot must not stop the others' reminders.
            report($e);
        }
    }
}
