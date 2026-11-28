<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\TerminalTelegram;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Connects a terminal user's Telegram to the terminal bot: the user gets a
 * one-time t.me link, presses Start, and the bot's webhook stores the chat.
 */
class TelegramLinkController extends Controller
{
    public function status(Request $request, TerminalTelegram $telegram): JsonResponse
    {
        $user = $request->user();
        $connected = filled($user->telegram_chat_id);

        return response()->json([
            // Only people who get messages see the button (or can switch them off).
            'available' => $telegram->enabled() && ($connected || self::getsMessages($user)),
            'connected' => $connected,
        ]);
    }

    // Reminded when idle (own setting or the company's), or the summary's receiver.
    public static function getsMessages(User $user): bool
    {
        return (int) ($user->inactivity_days ?? $user->dbEntry?->inactivity_days) > 0
            || \App\Models\DbEntry::where('inactivity_responsible_id', $user->id)->exists();
    }

    public function link(Request $request, TerminalTelegram $telegram): JsonResponse
    {
        if (! $telegram->enabled()) {
            return response()->json(['message' => 'Telegram is not set up'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $token = Str::random(32);
        $request->user()->forceFill(['telegram_link_token' => $token])->save();

        return response()->json(['url' => $telegram->linkUrl($token)]);
    }

    public function unlink(Request $request): JsonResponse
    {
        $request->user()->forceFill(['telegram_chat_id' => null, 'telegram_link_token' => null])->save();

        return response()->json(['connected' => false]);
    }

    public function webhook(Request $request, string $secret, TerminalTelegram $telegram): JsonResponse
    {
        $expected = (string) config('services.terminal_telegram.webhook_secret');
        if ($expected === '' || ! hash_equals($expected, $secret)
            || ! hash_equals($expected, (string) $request->header('X-Telegram-Bot-Api-Secret-Token'))) {
            abort(Response::HTTP_NOT_FOUND);
        }

        $chatId = (string) $request->input('message.chat.id', '');
        $text = trim((string) $request->input('message.text', ''));

        try {
            if ($chatId !== '' && preg_match('#^/start(?:\s+([A-Za-z0-9]{32}))?#', $text, $m)) {
                $user = isset($m[1]) ? User::where('telegram_link_token', $m[1])->first() : null;
                if ($user) {
                    $user->forceFill(['telegram_chat_id' => $chatId, 'telegram_link_token' => null])->save();
                    $telegram->say($chatId, '✅ Ծանուցումները միացված են, '.e($user->name).'։');
                } else {
                    $telegram->say($chatId, 'Միացնելու համար Flexit տերմինալի գլխավոր էջում սեղմեք «Միացնել Telegram ծանուցումները»։');
                }
            } elseif ($chatId !== '' && str_starts_with($text, '/stop')) {
                User::where('telegram_chat_id', $chatId)->update(['telegram_chat_id' => null]);
                $telegram->say($chatId, 'Ծանուցումները անջատված են։');
            }
        } catch (Throwable $e) {
            report($e);
        }

        // Always 200, or Telegram keeps resending the same update.
        return response()->json(['ok' => true]);
    }
}
