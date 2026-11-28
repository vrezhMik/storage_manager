<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('can_supplier_order')->default(false)->after('can_sales');
        });
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->string('api_supplier_list')->nullable()->after('api_retail_suppliers');
            $table->string('api_supplier_order')->nullable()->after('api_supplier_list');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('can_supplier_order');
        });
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->dropColumn(['api_supplier_list', 'api_supplier_order']);
        });
    }
};
