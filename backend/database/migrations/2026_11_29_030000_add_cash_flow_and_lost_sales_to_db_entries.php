<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->string('api_cash_flow')->nullable()->after('api_monthly_report');
            $table->string('api_lost_sales')->nullable()->after('api_cash_flow');
        });
    }

    public function down(): void
    {
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->dropColumn(['api_cash_flow', 'api_lost_sales']);
        });
    }
};
