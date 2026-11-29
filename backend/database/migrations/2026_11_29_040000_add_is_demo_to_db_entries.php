<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('db_entries', function (Blueprint $table): void {
            // Demo company: the terminal shows invented data, nothing is asked from 1C.
            $table->boolean('is_demo')->default(false)->after('name');
        });
    }

    public function down(): void
    {
        Schema::table('db_entries', function (Blueprint $table): void {
            $table->dropColumn('is_demo');
        });
    }
};
