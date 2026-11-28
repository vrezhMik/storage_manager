<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->timestamp('last_seen_at')->nullable();
            $table->string('telegram_chat_id', 32)->nullable();
            $table->string('telegram_link_token', 64)->nullable()->unique();
            // null = the company's setting, 0 = no reminders for this user.
            $table->unsignedTinyInteger('inactivity_days')->nullable();
        });
        Schema::table('db_entries', function (Blueprint $table): void {
            // null/0 = off: working days without the terminal before reminders start.
            $table->unsignedTinyInteger('inactivity_days')->nullable();
            $table->foreignId('inactivity_responsible_id')->nullable()->constrained('users')->nullOnDelete();
        });

        // Everybody starts as active today, or the first run would remind them all.
        DB::table('users')->update(['last_seen_at' => now()]);
    }

    public function down(): void
    {
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('inactivity_responsible_id');
            $table->dropColumn('inactivity_days');
        });
        Schema::table('users', function (Blueprint $table): void {
            $table->dropUnique(['telegram_link_token']);
            $table->dropColumn(['last_seen_at', 'telegram_chat_id', 'telegram_link_token', 'inactivity_days']);
        });
    }
};
